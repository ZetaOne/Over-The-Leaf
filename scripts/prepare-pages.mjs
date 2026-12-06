#!/usr/bin/env node
// Prepares dist/ for static hosts with a per-file size limit (GitHub Pages: 100 MB).
// 1. Makes sure the TeX Live WASM assets are in dist/core/busytex (downloads them if not).
// 2. Splits every file larger than CHUNK_MB into numbered parts and writes chunks.json.
//    public/sw.js (a service worker) stitches the parts back together in the browser,
//    so the engine still sees one file.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync, openSync, readSync, writeSync, closeSync, unlinkSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const core = join(dist, 'core');
const dir = join(core, 'busytex');
const CHUNK = Number(process.env.CHUNK_MB || 90) * 1024 * 1024;

if (!existsSync(dist)) throw new Error('Run `npm run build` first');
if (!existsSync(join(dir, 'busytex.wasm'))) {
  mkdirSync(core, { recursive: true });
  console.log('Downloading TeX Live WASM assets…');
  execFileSync('npx', ['texlyre-busytex', 'download-assets', core], { stdio: 'inherit' });
}
// LaTeX errors keep the PDF (see scripts/patch-busytex.mjs).
execFileSync('node', [new URL('./patch-busytex.mjs', import.meta.url).pathname, join(dir, 'busytex_pipeline.js')], { stdio: 'inherit' });

const manifest = {};
for (const name of readdirSync(dir)) {
  const p = join(dir, name);
  const size = statSync(p).size;
  if (size <= CHUNK || name.includes('.part')) continue;
  const parts = Math.ceil(size / CHUNK);
  const fd = openSync(p, 'r');
  const buf = Buffer.alloc(CHUNK);
  for (let i = 0; i < parts; i++) {
    const n = readSync(fd, buf, 0, CHUNK, i * CHUNK);
    const out = openSync(`${p}.part${i}`, 'w');
    writeSync(out, buf, 0, n);
    closeSync(out);
  }
  closeSync(fd);
  unlinkSync(p);
  manifest[name] = { size, parts, chunk: CHUNK };
  console.log(`Split ${name} (${(size / 1048576).toFixed(0)} MB) into ${parts} parts`);
}
writeFileSync(join(dir, 'chunks.json'), JSON.stringify(manifest, null, 1));
writeFileSync(join(dist, '.nojekyll'), '');
let total = 0, biggest = 0;
const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); const s = statSync(p); if (s.isDirectory()) walk(p); else { total += s.size; biggest = Math.max(biggest, s.size); } } };
walk(dist);
console.log(`✓ dist ready: ${(total / 1048576).toFixed(0)} MB total, largest file ${(biggest / 1048576).toFixed(0)} MB`);
