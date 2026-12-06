// Downloads the in-browser Mithi Tiny voice (Apache-2.0; espeak-ng is GPL-3.0, see public/mithi/vendor/espeak/COPYING) into
// public/mithi so Vercel serves it as static files. Pinned to exact revisions; skipped when already present. Never fails the build.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'mithi');
const SPACE = 'https://huggingface.co/spaces/Oomni/mithi-tiny-demo/resolve/3638bcfb4a32ba0c0953e0fae7bfbfcb48b8c587/';
const MODEL = 'https://huggingface.co/Oomni/mithi-tiny/resolve/b56ed156bbcbd059bc70985542c01c16ed1d06ef/';
const files = [
  ...['worker.mjs', 'decoder_worker.mjs', 'engine.mjs', 'espeak_g2p.mjs', 'mithi_en.zip', 'mithi_py.zip',
    'vendor/espeak/COPYING', 'vendor/espeak/espeak-ng.data', 'vendor/espeak/espeak-ng.js',
    'vendor/ort/ort-wasm-simd-threaded.mjs', 'vendor/ort/ort.wasm.min.mjs'].map(path => [SPACE + path, path]),
  ...['decoder.onnx.gz', 'reader.onnx.gz', 'word_encoder.onnx.gz', 'writer_kv.onnx.gz', 'writer_mem.onnx.gz', 'depth.bin.gz', 'depth.json',
    'files.json', 'mithi.json', 'old2new.npy.gz', 'spiece.model.gz', 'voices.json'].map(path => [MODEL + 'onnx/' + path, 'onnx/' + path]),
];
if (existsSync(join(root, 'onnx', 'files.json')) && existsSync(join(root, 'worker.mjs'))) process.exit(0);
try {
  await Promise.all(files.map(async ([url, path]) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error(path + ': HTTP ' + response.status);
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    let bytes = Buffer.from(await response.arrayBuffer());
    if (path === 'worker.mjs') {
      // Some servers (Vite dev) add Content-Encoding: gzip to *.gz files, so the browser has already decoded them; only inflate raw gzip.
      const from = 'url.endsWith(".gz")&&(body=';
      if (!bytes.toString().includes(from)) throw new Error('worker.mjs changed upstream; review the gzip patch');
      bytes = Buffer.from(bytes.toString().replace(from, 'url.endsWith(".gz")&&!/gzip/i.test(r.headers.get("content-encoding")||"")&&(body='));
    }
    writeFileSync(target, bytes);
  }));
  console.log('[mithi] browser voice assets ready');
} catch (error) {
  console.warn('[mithi] could not fetch browser voice assets; the app will fall back to server/browser speech.', error.message);
}
