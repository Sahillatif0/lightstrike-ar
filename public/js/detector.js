// Lightweight YOLO11n Person-Only Detector powered by a dedicated Web Worker.
// Runs inference completely off the main thread so firing, recoil, and 60 FPS AR never stutter!

export class YoloPersonDetector {
  constructor({ modelUrl = '/models/yolo11n.onnx', inputSize = 320, confThreshold = 0.35 } = {}) {
    this.modelUrl = modelUrl;
    this.inputSize = inputSize;
    this.confThreshold = confThreshold;
    this.worker = null;
    this.isBusy = false;
    this.ready = false;
    this.lastInferenceMs = 0;
    this._reqSeq = 1;
    this._pendingResolve = null;

    this._canvas = document.createElement('canvas');
    this._ctx = this._canvas.getContext('2d', { willReadFrequently: true });
    this._canvas.width = inputSize;
    this._canvas.height = inputSize;
  }

  setInputSize(size) {
    const clamped = [256, 320, 416].includes(size) ? size : 320;
    if (clamped !== this.inputSize) {
      this.inputSize = clamped;
      this._canvas.width = clamped;
      this._canvas.height = clamped;
      if (this.worker && this.ready) {
        this.worker.postMessage({ type: 'resize', inputSize: clamped });
      }
    }
  }

  async _fetchModelWithProgress(onStatus) {
    const cdnUrl = 'https://huggingface.co/unileon-robotics/YOLO11-ONNX/resolve/main/dynamic/yolo11n.onnx';
    const urls = navigator.onLine ? [cdnUrl, this.modelUrl] : [this.modelUrl];

    if ('caches' in window) {
      try {
        const cache = await caches.open('lightstrike-models-v1');
        const cached = await cache.match('yolo11n.onnx');
        if (cached) {
          onStatus?.('Loading cached YOLO11n model...');
          return new Uint8Array(await cached.arrayBuffer());
        }
      } catch {}
    }

    let resp = null;
    for (const url of urls) {
      try {
        const r = await fetch(url);
        if (r.ok) {
          resp = r;
          break;
        }
      } catch {}
    }
    if (!resp) {
      throw new Error('Model download failed from both CDN and local server.');
    }

    const total = Number(resp.headers.get('X-Raw-Size') || resp.headers.get('Content-Length') || 11289250);
    let modelBytes;
    if (!resp.body || !resp.body.getReader) {
      onStatus?.('Downloading YOLO11n model...');
      modelBytes = new Uint8Array(await resp.arrayBuffer());
    } else {
      const reader = resp.body.getReader();
      const chunks = [];
      let received = 0;
      let lastUiUpdate = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        const now = performance.now();
        if (now - lastUiUpdate > 120) {
          lastUiUpdate = now;
          const pct = Math.min(99, Math.round((received / total) * 100));
          const mb = (received / (1024 * 1024)).toFixed(1);
          const totalMb = (total / (1024 * 1024)).toFixed(1);
          onStatus?.(`Downloading YOLO11n: ${pct}% (${mb} / ${totalMb} MB)...`);
        }
      }

      modelBytes = new Uint8Array(received);
      let offset = 0;
      for (const c of chunks) {
        modelBytes.set(c, offset);
        offset += c.byteLength;
      }
    }

    if ('caches' in window) {
      try {
        const cache = await caches.open('lightstrike-models-v1');
        await cache.put('yolo11n.onnx', new Response(modelBytes, {
          headers: { 'Content-Type': 'application/octet-stream' },
        }));
      } catch {}
    }

    return modelBytes;
  }

  async init(onStatus) {
    const modelBytes = await this._fetchModelWithProgress(onStatus);
    onStatus?.('Starting background YOLO11n worker...');

    this.worker = new Worker('/js/detector.worker.js');

    await new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => {
        const msg = e.data;
        if (msg.type === 'ready') {
          this.ready = true;
          resolve();
        } else if (msg.type === 'error') {
          reject(new Error(msg.message));
        } else if (msg.type === 'result') {
          this.isBusy = false;
          this.lastInferenceMs = msg.inferenceMs;
          if (this._pendingResolve) {
            const fn = this._pendingResolve;
            this._pendingResolve = null;
            fn({ boxes: msg.boxes, inferenceMs: msg.inferenceMs });
          }
        }
      };
      this.worker.onerror = (err) => reject(new Error(err.message || 'Worker failed'));

      // Transfer model ArrayBuffer with zero copy!
      const buf = modelBytes.buffer;
      this.worker.postMessage(
        {
          type: 'init',
          modelBuffer: buf,
          inputSize: this.inputSize,
          confThreshold: this.confThreshold,
          online: navigator.onLine,
        },
        [buf]
      );
    });

    onStatus?.('YOLO11n Ready (Background Thread)');
  }

  async detect(videoEl) {
    if (!this.ready || this.isBusy || !videoEl || videoEl.videoWidth === 0) {
      return null;
    }
    this.isBusy = true;

    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const size = this.inputSize;

    const scale = Math.min(size / vw, size / vh);
    const nw = Math.round(vw * scale);
    const nh = Math.round(vh * scale);
    const padX = Math.floor((size - nw) / 2);
    const padY = Math.floor((size - nh) / 2);

    this._ctx.fillStyle = '#727272';
    this._ctx.fillRect(0, 0, size, size);
    this._ctx.drawImage(videoEl, 0, 0, vw, vh, padX, padY, nw, nh);

    const rgbaBuffer = this._ctx.getImageData(0, 0, size, size).data.buffer;

    return new Promise((resolve) => {
      this._pendingResolve = resolve;
      this.worker.postMessage(
        {
          type: 'detect',
          id: this._reqSeq++,
          rgbaBuffer,
          size,
          padX,
          padY,
          nw,
          nh,
        },
        [rgbaBuffer]
      );
    });
  }

  checkCrosshairHit(boxes, videoEl, viewportW, viewportH, aimRadius = 0.045) {
    if (!boxes || boxes.length === 0 || !videoEl || !videoEl.videoWidth) return null;

    const screenBoxes = boxes.map((b) => this.mapBoxToViewport(b, videoEl, viewportW, viewportH));
    const cx = viewportW * 0.5;
    const cy = viewportH * 0.5;
    const rad = Math.min(viewportW, viewportH) * aimRadius;

    let bestHit = null;
    for (const sb of screenBoxes) {
      const hitX = cx >= sb.sx1 - rad && cx <= sb.sx2 + rad;
      const hitY = cy >= sb.sy1 - rad && cy <= sb.sy2 + rad;
      if (hitX && hitY) {
        const boxH = Math.max(1, sb.sy2 - sb.sy1);
        const relY = (cy - sb.sy1) / boxH;
        const isHeadshot = relY <= 0.24;
        if (!bestHit || sb.score > bestHit.score) {
          bestHit = {
            ...sb,
            isHeadshot,
            signature: sb.signature || (sb.torsoRgb ? { shirt: sb.torsoRgb } : null),
          };
        }
      }
    }
    return bestHit;
  }

  mapBoxToViewport(box, videoEl, viewportW, viewportH) {
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const videoAspect = vw / vh;
    const viewAspect = viewportW / viewportH;

    let drawW, drawH, offsetX, offsetY;
    if (viewAspect > videoAspect) {
      drawW = viewportW;
      drawH = viewportW / videoAspect;
      offsetX = 0;
      offsetY = (viewportH - drawH) * 0.5;
    } else {
      drawH = viewportH;
      drawW = viewportH * videoAspect;
      offsetX = (viewportW - drawW) * 0.5;
      offsetY = 0;
    }

    return {
      ...box,
      sx1: offsetX + box.x1 * drawW,
      sy1: offsetY + box.y1 * drawH,
      sx2: offsetX + box.x2 * drawW,
      sy2: offsetY + box.y2 * drawH,
    };
  }
}
