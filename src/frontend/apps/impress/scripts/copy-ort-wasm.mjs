/**
 * Copies the WebAssembly runtime of the outline matcher (onnxruntime-web, used
 * by @huggingface/transformers) beside the app, so the pages load it from
 * their own origin rather than from a CDN: it works under a strict
 * Content-Security-Policy and does not depend on a third party being up.
 *
 * `yarn dev` copies it into `public/`, `yarn build` straight into the export
 * (`out/`): the source tree of a build stays free of generated files.
 */
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
// onnxruntime-web is a dependency of transformers: resolve it from there, so
// the copied runtime is the very version the bundle expects
const transformers = require.resolve('@huggingface/transformers');
const ortDist = dirname(createRequire(transformers).resolve('onnxruntime-web'));
const root = process.argv[2] === 'out' ? '../out' : '../public';
const target = join(
  dirname(fileURLToPath(import.meta.url)),
  root,
  'assets/ort',
);

mkdirSync(target, { recursive: true });
for (const file of [
  'ort-wasm-simd-threaded.asyncify.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
]) {
  copyFileSync(join(ortDist, file), join(target, file));
}
