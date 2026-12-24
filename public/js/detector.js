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
    const isBundledLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    const cdnUrl = 'https://huggingface.co/unileon-robotics/YOLO11-ONNX/resolve/main/dynamic/yolo11n.onnx';
    const urls = (isBundledLocal || !navigator.onLine) ? [this.modelUrl, cdnUrl] : [cdnUrl, this.modelUrl];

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
    if (this.ready) return;
    if (this._initPromise) return this._initPromise;
    this._initPromise = this._doInit(onStatus).finally(() => {
      this._initPromise = null;
    });
    return this._initPromise;
  }

  async _doInit(onStatus) {
    const modelBytes = await this._fetchModelWithProgress(onStatus);
    onStatus?.('Starting background YOLO11n worker...');

    if (this.worker) {
      try { this.worker.terminate(); } catch {}
      this.worker = null;
    }

    // Try dedicated ES module Web Worker first (keeps UI 100% silky 60 FPS)
    try {
      this.worker = new Worker('/js/detector.worker.js', { type: 'module' });
      const workerCopy = modelBytes.slice();

      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Worker init timed out')), 25000);
        this.worker.onmessage = (e) => {
          const msg = e.data;
          if (msg.type === 'ready') {
            clearTimeout(timer);
            this.ready = true;
            this._useMainThread = false;
            resolve();
          } else if (msg.type === 'error') {
            clearTimeout(timer);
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
        this.worker.onerror = (err) => {
          clearTimeout(timer);
          reject(new Error(err?.message || 'Worker script error'));
        };

        const buf = workerCopy.buffer;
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
      return;
    } catch (workerErr) {
      if (this.worker) {
        try { this.worker.terminate(); } catch {}
        this.worker = null;
      }
      // Graceful fallback for older mobile browsers without module Worker support
      onStatus?.('Switching to direct WASM engine...');
      const ort = await import('/ort/ort.wasm.min.mjs');
      this._ort = ort;
      const cdnWasm = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
      ort.env.wasm.wasmPaths = navigator.onLine ? cdnWasm : '/ort/';
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.simd = true;
      ort.env.wasm.proxy = false;

      const sessionOpts = {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
        enableMemPattern: true,
        enableCpuMemArena: true,
      };
      try {
        this._session = await ort.InferenceSession.create(modelBytes, sessionOpts);
      } catch {
        ort.env.wasm.wasmPaths = '/ort/';
        this._session = await ort.InferenceSession.create(modelBytes, sessionOpts);
      }
      this._inputName = this._session.inputNames[0] || 'images';
      this._outputName = this._session.outputNames[0] || 'output0';
      this._mainBuf = new Float32Array(3 * this.inputSize * this.inputSize);
      const dummy = new ort.Tensor('float32', this._mainBuf, [1, 3, this.inputSize, this.inputSize]);
      await this._session.run({ [this._inputName]: dummy });

      this._useMainThread = true;
      this.ready = true;
      onStatus?.('YOLO11n Ready');
    }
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

    const imgData = this._ctx.getImageData(0, 0, size, size).data;

    if (this._useMainThread) {
      return this._detectMainThread(imgData, size, padX, padY, nw, nh);
    }

    const rgbaBuffer = imgData.buffer;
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

  async _detectMainThread(rgba, size, padX, padY, nw, nh) {
    const t0 = performance.now();
    try {
      const area = size * size;
      if (!this._mainBuf || this._mainBuf.length !== 3 * area) {
        this._mainBuf = new Float32Array(3 * area);
      }
      const buf = this._mainBuf;
      for (let i = 0; i < area; i++) {
        const j = i * 4;
        buf[i] = rgba[j] / 255;
        buf[area + i] = rgba[j + 1] / 255;
        buf[2 * area + i] = rgba[j + 2] / 255;
      }
      const tensor = new this._ort.Tensor('float32', buf, [1, 3, size, size]);
      const outputs = await this._session.run({ [this._inputName]: tensor });
      const outTensor = outputs[this._outputName];
      const data = outTensor.data;
      const n = outTensor.dims[2];
      const candidates = [];
      for (let i = 0; i < n; i++) {
        const score = data[4 * n + i];
        if (score < this.confThreshold) continue;
        const cx = data[i];
        const cy = data[n + i];
        const w = data[2 * n + i];
        const h = data[3 * n + i];
        const x1 = Math.max(0, Math.min(1, (cx - w / 2 - padX) / nw));
        const y1 = Math.max(0, Math.min(1, (cy - h / 2 - padY) / nh));
        const x2 = Math.max(0, Math.min(1, (cx + w / 2 - padX) / nw));
        const y2 = Math.max(0, Math.min(1, (cy + h / 2 - padY) / nh));
        if (x2 - x1 < 0.03 || y2 - y1 < 0.05) continue;
        candidates.push({ x1, y1, x2, y2, score });
      }
      candidates.sort((a, b) => b.score - a.score);
      const boxes = [];
      for (const c of candidates) {
        let overlap = false;
        for (const k of boxes) {
          const ix = Math.max(0, Math.min(c.x2, k.x2) - Math.max(c.x1, k.x1));
          const iy = Math.max(0, Math.min(c.y2, k.y2) - Math.max(c.y1, k.y1));
          const inter = ix * iy;
          const ua = (c.x2 - c.x1) * (c.y2 - c.y1) + (k.x2 - k.x1) * (k.y2 - k.y1) - inter;
          if (inter / (ua + 1e-6) > 0.45) { overlap = true; break; }
        }
        if (!overlap) boxes.push(c);
        if (boxes.length >= 6) break;
      }
      const sampleBand = (b, ys, ye, xp) => {
        const px1 = padX + b.x1 * nw, py1 = padY + b.y1 * nh;
        const bw = (b.x2 - b.x1) * nw, bh = (b.y2 - b.y1) * nh;
        const x0 = Math.max(0, Math.floor(px1 + bw * xp)), x1 = Math.min(size - 1, Math.ceil(px1 + bw * (1 - xp)));
        const y0 = Math.max(0, Math.floor(py1 + bh * ys)), y1 = Math.min(size - 1, Math.ceil(py1 + bh * ye));
        let sr = 0, sg = 0, sb = 0, cnt = 0;
        for (let y = y0; y <= y1; y += Math.max(1, Math.floor((y1 - y0) / 5))) {
          for (let x = x0; x <= x1; x += Math.max(1, Math.floor((x1 - x0) / 5))) {
            const k = (y * size + x) * 4;
            sr += rgba[k]; sg += rgba[k + 1]; sb += rgba[k + 2]; cnt++;
          }
        }
        return cnt ? [Math.round(sr / cnt), Math.round(sg / cnt), Math.round(sb / cnt)] : null;
      };
      for (const b of boxes) {
        b.signature = {
          head: sampleBand(b, 0.03, 0.16, 0.28),
          shirt: sampleBand(b, 0.28, 0.56, 0.22),
          pants: sampleBand(b, 0.64, 0.90, 0.24),
          aspectRatio: Number(((b.x2 - b.x1) / Math.max(0.01, b.y2 - b.y1)).toFixed(2)),
        };
        b.torsoRgb = b.signature.shirt;
      }
      this.lastInferenceMs = Math.round(performance.now() - t0);
      return { boxes, inferenceMs: this.lastInferenceMs };
    } finally {
      this.isBusy = false;
    }
  }

  checkCrosshairHit(boxes, videoEl, viewportW, viewportH, aimRadius = 0.045, mirrored = false, zoomScale = 1) {
    if (!boxes || boxes.length === 0 || !videoEl || !videoEl.videoWidth) return null;

    const screenBoxes = boxes.map((b) => this.mapBoxToViewport(b, videoEl, viewportW, viewportH, mirrored, zoomScale));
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

  mapBoxToViewport(box, videoEl, viewportW, viewportH, mirrored = false, zoomScale = 1) {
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

    let sx1 = offsetX + box.x1 * drawW;
    let sx2 = offsetX + box.x2 * drawW;
    let sy1 = offsetY + box.y1 * drawH;
    let sy2 = offsetY + box.y2 * drawH;

    if (mirrored) {
      const mx1 = viewportW - sx2;
      const mx2 = viewportW - sx1;
      sx1 = mx1;
      sx2 = mx2;
    }

    if (zoomScale !== 1) {
      const cx = viewportW * 0.5;
      const cy = viewportH * 0.5;
      sx1 = cx + (sx1 - cx) * zoomScale;
      sx2 = cx + (sx2 - cx) * zoomScale;
      sy1 = cy + (sy1 - cy) * zoomScale;
      sy2 = cy + (sy2 - cy) * zoomScale;
    }

    return { ...box, sx1, sy1, sx2, sy2 };
  }
}
