import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..');
const WWW = path.join(ROOT, 'www');

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

fs.rmSync(WWW, { recursive: true, force: true });
copyDir(path.join(ROOT, 'public'), WWW);
copyDir(path.join(ROOT, 'shared'), path.join(WWW, 'shared'));

// Copy ONLY the minimal ONNX Runtime Web WASM runtime files (keeps APK compact!)
const ortSrc = path.join(ROOT, 'node_modules', 'onnxruntime-web', 'dist');
const ortDst = path.join(WWW, 'ort');
fs.mkdirSync(ortDst, { recursive: true });
for (const file of [
  'ort.wasm.min.mjs',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
]) {
  fs.copyFileSync(path.join(ortSrc, file), path.join(ortDst, file));
}

console.log('Built offline www/ bundle for Android APK!');
