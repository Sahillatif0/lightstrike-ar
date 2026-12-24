import * as ort from 'onnxruntime-web';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const modelPath = path.join(__dirname, '..', 'public', 'models', 'yolo11n.onnx');

const modelBytes = fs.readFileSync(modelPath);
console.log(`Loaded model: ${(modelBytes.byteLength / (1024 * 1024)).toFixed(2)} MB`);

ort.env.wasm.numThreads = 1;
const session = await ort.InferenceSession.create(modelBytes, {
  executionProviders: ['wasm'],
});

console.log('Input names:', session.inputNames);
console.log('Output names:', session.outputNames);

for (const size of [256, 320, 416]) {
  const buf = new Float32Array(1 * 3 * size * size);
  const tensor = new ort.Tensor('float32', buf, [1, 3, size, size]);
  const t0 = performance.now();
  const res = await session.run({ [session.inputNames[0]]: tensor });
  const ms = Math.round(performance.now() - t0);
  const out = res[session.outputNames[0]];
  console.log(`Inference @ ${size}x${size}: output dims = [${out.dims.join(', ')}] in ${ms} ms`);
}
