// Lightweight YOLO11n Person-Only Detector using onnxruntime-web
// Optimized for low-RAM mobile devices: reusable buffers, letterbox scaling,
// class-0 (person) fast path, and zero per-frame allocations.

export class YoloPersonDetector {
  constructor({ modelUrl = '/models/yolo11n.onnx', inputSize = 320, confThreshold = 0.35 } = {}) {
    this.modelUrl = modelUrl;
    this.inputSize = inputSize;
    this.confThreshold = confThreshold;
    this.iouThreshold = 0.45;
    this.session = null;
    this.inputName = 'images';
    this.outputName = 'output0';
    this.isBusy = false;
    this.ready = false;
    this.lastInferenceMs = 0;

    // Reusable buffers to avoid GC spikes on 2-3GB RAM phones
    this._canvas = document.createElement('canvas');
    this._ctx = this._canvas.getContext('2d', { willReadFrequently: true });
    this._allocateBuffers(inputSize);
  }

  _allocateBuffers(size) {
    this.inputSize = size;
    this._canvas.width = size;
    this._canvas.height = size;
    this._inputBuffer = new Float32Array(3 * size * size);
  }

  setInputSize(size) {
    const clamped = [256, 320, 416].includes(size) ? size : 320;
    if (clamped !== this.inputSize) {
      this._allocateBuffers(clamped);
    }
  }

  async _fetchModelWithProgress(onStatus) {
    const cdnUrl = 'https://huggingface.co/unileon-robotics/YOLO11-ONNX/resolve/main/dynamic/yolo11n.onnx';
    const urls = navigator.onLine ? [cdnUrl, this.modelUrl] : [this.modelUrl];

    // 1. Check browser Cache API first (instant load after first download)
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

    // 2. Download from fast CDN (bypasses throttled free tunnels), fallback to local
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

    // 3. Persist in browser Cache API so next launch is instant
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
    const ort = window.ort;
    if (!ort) {
      throw new Error('onnxruntime-web failed to load');
    }

    // Use fast Brotli-compressed CDN for the 14MB WASM runtime when online,
    // avoiding slow free-tunnel bottlenecks; falls back to local /ort/ if needed.
    const cdnWasm = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
    ort.env.wasm.wasmPaths = navigator.onLine ? cdnWasm : '/ort/';
    // Single-threaded WASM avoids SharedArrayBuffer / COOP-COEP requirements & keeps RAM low
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.simd = true;
    ort.env.wasm.proxy = false;

    const modelBytes = await this._fetchModelWithProgress(onStatus);

    onStatus?.('Initializing ONNX WASM engine...');
    const sessionOpts = {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
      enableMemPattern: true,
      enableCpuMemArena: true,
    };

    try {
      this.session = await ort.InferenceSession.create(modelBytes, sessionOpts);
    } catch (cdnErr) {
      if (ort.env.wasm.wasmPaths !== '/ort/') {
        onStatus?.('CDN fallback: loading local WASM engine...');
        ort.env.wasm.wasmPaths = '/ort/';
        this.session = await ort.InferenceSession.create(modelBytes, sessionOpts);
      } else {
        throw cdnErr;
      }
    }

    this.inputName = this.session.inputNames[0] || 'images';
    this.outputName = this.session.outputNames[0] || 'output0';

    // Warmup run with blank tensor so first shot has zero cold-start delay
    onStatus?.('Warming up YOLO11n engine...');
    const dummy = new ort.Tensor('float32', this._inputBuffer, [1, 3, this.inputSize, this.inputSize]);
    await this.session.run({ [this.inputName]: dummy });

    this.ready = true;
    onStatus?.('YOLO11n Ready');
  }

  /**
   * Runs person-only detection on a video element.
   * Returns { boxes: Array<{x1,y1,x2,y2,score,torsoRgb}>, inferenceMs }
   * Coordinates are normalized [0..1] relative to the video frame.
   */
  async detect(videoEl) {
    if (!this.ready || this.isBusy || !videoEl || videoEl.videoWidth === 0) {
      return null;
    }
    this.isBusy = true;
    const t0 = performance.now();

    try {
      const vw = videoEl.videoWidth;
      const vh = videoEl.videoHeight;
      const size = this.inputSize;

      // Letterbox draw into reusable square canvas
      const scale = Math.min(size / vw, size / vh);
      const nw = Math.round(vw * scale);
      const nh = Math.round(vh * scale);
      const padX = Math.floor((size - nw) / 2);
      const padY = Math.floor((size - nh) / 2);

      this._ctx.fillStyle = '#727272';
      this._ctx.fillRect(0, 0, size, size);
      this._ctx.drawImage(videoEl, 0, 0, vw, vh, padX, padY, nw, nh);

      const imgData = this._ctx.getImageData(0, 0, size, size).data;
      const area = size * size;
      const buf = this._inputBuffer;

      // HWC RGBA [0..255] -> CHW RGB [0..1]
      for (let i = 0; i < area; i++) {
        const j = i * 4;
        buf[i] = imgData[j] / 255;
        buf[area + i] = imgData[j + 1] / 255;
        buf[2 * area + i] = imgData[j + 2] / 255;
      }

      const tensor = new window.ort.Tensor('float32', buf, [1, 3, size, size]);
      const outputs = await this.session.run({ [this.inputName]: tensor });
      const outTensor = outputs[this.outputName];
      const data = outTensor.data;
      const dims = outTensor.dims; // [1, 84, N]

      const numProposals = dims[2];
      const candidates = [];

      // Fast path: COCO class 0 = "person" lives strictly at row 4
      const rowCx = 0;
      const rowCy = numProposals;
      const rowW = 2 * numProposals;
      const rowH = 3 * numProposals;
      const rowPerson = 4 * numProposals;

      for (let i = 0; i < numProposals; i++) {
        const score = data[rowPerson + i];
        if (score < this.confThreshold) continue;

        const cx = data[rowCx + i];
        const cy = data[rowCy + i];
        const w = data[rowW + i];
        const h = data[rowH + i];

        // Convert from letterboxed model coords back to normalized [0..1] video coords
        const x1 = Math.max(0, Math.min(1, (cx - w / 2 - padX) / nw));
        const y1 = Math.max(0, Math.min(1, (cy - h / 2 - padY) / nh));
        const x2 = Math.max(0, Math.min(1, (cx + w / 2 - padX) / nw));
        const y2 = Math.max(0, Math.min(1, (cy + h / 2 - padY) / nh));

        if (x2 - x1 < 0.03 || y2 - y1 < 0.05) continue;
        candidates.push({ x1, y1, x2, y2, score });
      }

      const boxes = this._nms(candidates);

      // Sample average torso RGB from already-captured canvas pixels (0 extra cost)
      for (const b of boxes) {
        b.torsoRgb = this._sampleTorsoRgb(imgData, size, padX, padY, nw, nh, b);
      }

      this.lastInferenceMs = Math.round(performance.now() - t0);
      return { boxes, inferenceMs: this.lastInferenceMs };
    } finally {
      this.isBusy = false;
    }
  }

  _sampleTorsoRgb(imgData, size, padX, padY, nw, nh, box) {
    const cx = Math.floor(padX + ((box.x1 + box.x2) * 0.5) * nw);
    const cy = Math.floor(padY + (box.y1 + (box.y2 - box.y1) * 0.45) * nh);
    const r = 3;
    let sr = 0, sg = 0, sb = 0, count = 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const px = Math.max(0, Math.min(size - 1, cx + dx));
        const py = Math.max(0, Math.min(size - 1, cy + dy));
        const idx = (py * size + px) * 4;
        sr += imgData[idx];
        sg += imgData[idx + 1];
        sb += imgData[idx + 2];
        count++;
      }
    }
    return count > 0 ? [Math.round(sr / count), Math.round(sg / count), Math.round(sb / count)] : [128, 128, 128];
  }

  _nms(boxes) {
    boxes.sort((a, b) => b.score - a.score);
    const kept = [];
    for (const box of boxes) {
      let overlap = false;
      for (const k of kept) {
        if (this._iou(box, k) > this.iouThreshold) {
          overlap = true;
          break;
        }
      }
      if (!overlap) kept.push(box);
      if (kept.length >= 6) break;
    }
    return kept;
  }

  _iou(a, b) {
    const ix1 = Math.max(a.x1, b.x1);
    const iy1 = Math.max(a.y1, b.y1);
    const ix2 = Math.min(a.x2, b.x2);
    const iy2 = Math.min(a.y2, b.y2);
    const iw = Math.max(0, ix2 - ix1);
    const ih = Math.max(0, iy2 - iy1);
    const inter = iw * ih;
    const areaA = (a.x2 - a.x1) * (a.y2 - a.y1);
    const areaB = (b.x2 - b.x1) * (b.y2 - b.y1);
    return inter / (areaA + areaB - inter + 1e-6);
  }

  /**
   * Checks whether a screen-space crosshair (default 0.5, 0.5) hits a detected person.
   * Accounts for object-fit: cover mapping between video and viewport.
   */
  checkCrosshairHit(boxes, videoEl, viewportW, viewportH, aimRadius = 0.035) {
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
          bestHit = { ...sb, isHeadshot };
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
