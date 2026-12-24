// Background Web Worker for YOLO11n person detection
// Keeps the main UI thread 100% unblocked for silky 60 FPS firing, recoil, and AR drones!

importScripts('/ort/ort.wasm.min.js');

let session = null;
let inputName = 'images';
let outputName = 'output0';
let inputSize = 320;
let confThreshold = 0.35;
let iouThreshold = 0.45;
let inputBuffer = new Float32Array(3 * inputSize * inputSize);

function allocateBuffer(size) {
  inputSize = size;
  inputBuffer = new Float32Array(3 * size * size);
}

function iou(a, b) {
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

function nms(boxes) {
  boxes.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const box of boxes) {
    let overlap = false;
    for (const k of kept) {
      if (iou(box, k) > iouThreshold) {
        overlap = true;
        break;
      }
    }
    if (!overlap) kept.push(box);
    if (kept.length >= 6) break;
  }
  return kept;
}

function sampleTorsoRgb(rgba, size, padX, padY, nw, nh, box) {
  const cx = Math.floor(padX + ((box.x1 + box.x2) * 0.5) * nw);
  const cy = Math.floor(padY + (box.y1 + (box.y2 - box.y1) * 0.45) * nh);
  const r = 3;
  let sr = 0, sg = 0, sb = 0, count = 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const px = Math.max(0, Math.min(size - 1, cx + dx));
      const py = Math.max(0, Math.min(size - 1, cy + dy));
      const idx = (py * size + px) * 4;
      sr += rgba[idx];
      sg += rgba[idx + 1];
      sb += rgba[idx + 2];
      count++;
    }
  }
  return count > 0 ? [Math.round(sr / count), Math.round(sg / count), Math.round(sb / count)] : [128, 128, 128];
}

self.onmessage = async (e) => {
  const msg = e.data;

  if (msg.type === 'init') {
    try {
      allocateBuffer(msg.inputSize || 320);
      confThreshold = msg.confThreshold || 0.35;

      const cdnWasm = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
      ort.env.wasm.wasmPaths = msg.online ? cdnWasm : '/ort/';
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.simd = true;
      ort.env.wasm.proxy = false;

      const sessionOpts = {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
        enableMemPattern: true,
        enableCpuMemArena: true,
      };

      const modelBytes = new Uint8Array(msg.modelBuffer);
      try {
        session = await ort.InferenceSession.create(modelBytes, sessionOpts);
      } catch (err) {
        if (ort.env.wasm.wasmPaths !== '/ort/') {
          ort.env.wasm.wasmPaths = '/ort/';
          session = await ort.InferenceSession.create(modelBytes, sessionOpts);
        } else {
          throw err;
        }
      }

      inputName = session.inputNames[0] || 'images';
      outputName = session.outputNames[0] || 'output0';

      // Warmup
      const dummy = new ort.Tensor('float32', inputBuffer, [1, 3, inputSize, inputSize]);
      await session.run({ [inputName]: dummy });

      self.postMessage({ type: 'ready' });
    } catch (err) {
      self.postMessage({ type: 'error', message: err?.message || String(err) });
    }
    return;
  }

  if (msg.type === 'resize') {
    allocateBuffer(msg.inputSize || 320);
    return;
  }

  if (msg.type === 'detect') {
    if (!session) {
      self.postMessage({ type: 'result', id: msg.id, boxes: [], inferenceMs: 0 });
      return;
    }
    const t0 = performance.now();
    try {
      const size = msg.size;
      if (size !== inputSize) allocateBuffer(size);

      const rgba = new Uint8ClampedArray(msg.rgbaBuffer);
      const area = size * size;
      const buf = inputBuffer;

      // HWC RGBA [0..255] -> CHW RGB [0..1]
      for (let i = 0; i < area; i++) {
        const j = i * 4;
        buf[i] = rgba[j] / 255;
        buf[area + i] = rgba[j + 1] / 255;
        buf[2 * area + i] = rgba[j + 2] / 255;
      }

      const tensor = new ort.Tensor('float32', buf, [1, 3, size, size]);
      const outputs = await session.run({ [inputName]: tensor });
      const outTensor = outputs[outputName];
      const data = outTensor.data;
      const numProposals = outTensor.dims[2];

      const { padX, padY, nw, nh } = msg;
      const rowCx = 0;
      const rowCy = numProposals;
      const rowW = 2 * numProposals;
      const rowH = 3 * numProposals;
      const rowPerson = 4 * numProposals;

      const candidates = [];
      for (let i = 0; i < numProposals; i++) {
        const score = data[rowPerson + i];
        if (score < confThreshold) continue;

        const cx = data[rowCx + i];
        const cy = data[rowCy + i];
        const w = data[rowW + i];
        const h = data[rowH + i];

        const x1 = Math.max(0, Math.min(1, (cx - w / 2 - padX) / nw));
        const y1 = Math.max(0, Math.min(1, (cy - h / 2 - padY) / nh));
        const x2 = Math.max(0, Math.min(1, (cx + w / 2 - padX) / nw));
        const y2 = Math.max(0, Math.min(1, (cy + h / 2 - padY) / nh));

        if (x2 - x1 < 0.03 || y2 - y1 < 0.05) continue;
        candidates.push({ x1, y1, x2, y2, score });
      }

      const boxes = nms(candidates);
      for (const b of boxes) {
        b.torsoRgb = sampleTorsoRgb(rgba, size, padX, padY, nw, nh, b);
      }

      self.postMessage({
        type: 'result',
        id: msg.id,
        boxes,
        inferenceMs: Math.round(performance.now() - t0),
      });
    } catch (err) {
      self.postMessage({ type: 'result', id: msg.id, boxes: [], inferenceMs: 0 });
    }
  }
};
