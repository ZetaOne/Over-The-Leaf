// On-demand TeX Live files for production deployments of Over-The-Leaf.
// When TeX can't find a file in the in-browser bundles, busytex requests
// GET <this worker>/<format>/<name>; we find the TeX Live package that ships it
// (texlive-index.txt), fetch that package from CTAN, unpack it and return the file.
// Responses are cached at Cloudflare's edge and, with long Cache-Control, in the browser.
//
// Deploy (Cloudflare Workers, free tier is enough):
//   cd worker && npm i xz-decompress && npx wrangler deploy texlive-proxy.js --name otl-texlive --compatibility-date 2026-01-01
// Variables:
//   INDEX_URL       URL of texlive-index.txt (your app serves it: https://<you>.github.io/Over-The-Leaf/texlive-index.txt)
//   ALLOWED_ORIGIN  your app's origin, e.g. https://<you>.github.io (default: *)
// Then set the worker URL in Settings → Compiler → "Fetch missing TeX files from", or build the
// app with VITE_TEXLIVE_ENDPOINT=<worker URL>.
import { XzReadableStream } from 'xz-decompress';
import { CTAN, parseIndex, candidates, untar, pick, contentType } from './texlive-core.js';

let indexPromise = null;
const unpacked = new Map(); // small per-isolate cache of unpacked packages

async function loadPackage(pkg) {
  if (unpacked.has(pkg)) return unpacked.get(pkg);
  const res = await fetch(`${CTAN}/${pkg}.tar.xz`, { cf: { cacheTtl: 86400 * 30, cacheEverything: true } });
  if (!res.ok || !res.body) throw new Error(`${pkg}: CTAN ${res.status}`);
  const tar = new Uint8Array(await new Response(new XzReadableStream(res.body)).arrayBuffer());
  const entries = untar(tar);
  unpacked.set(pkg, entries);
  if (unpacked.size > 8) unpacked.delete(unpacked.keys().next().value);
  return entries;
}

export default {
  async fetch(request, env, ctx) {
    const cors = { 'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*' };
    if (request.method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, HEAD' } });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: cors });
    const cache = caches.default;
    const hit = await cache.match(request);
    if (hit) return hit;
    const [format, ...rest] = decodeURIComponent(new URL(request.url).pathname.replace(/^\/+/, '')).split('/');
    const name = rest.join('/');
    if (!/^\d+$/.test(format) || !name) return new Response('Usage: /<kpathsea format>/<file name>', { status: 400, headers: cors });
    if (!env.INDEX_URL) return new Response('INDEX_URL is not configured', { status: 500, headers: cors });
    indexPromise ??= fetch(env.INDEX_URL).then((r) => { if (!r.ok) throw new Error(`index ${r.status}`); return r.text(); }).then(parseIndex).catch((e) => { indexPromise = null; throw e; });
    try {
      const index = await indexPromise;
      for (const base of candidates(Number(format), name)) {
        const pkg = index.get(base);
        if (!pkg) continue;
        const data = pick(await loadPackage(pkg), base);
        if (!data) continue;
        const res = new Response(data, { headers: { ...cors, 'Content-Type': contentType(base), 'Cache-Control': 'public, max-age=31536000, immutable', 'X-TeX-Package': pkg } });
        ctx.waitUntil(cache.put(request, res.clone()));
        return res;
      }
      const miss = new Response(null, { status: 404, headers: { ...cors, 'Cache-Control': 'public, max-age=86400' } });
      ctx.waitUntil(cache.put(request, miss.clone()));
      return miss;
    } catch (e) {
      return new Response(String(e), { status: 502, headers: cors });
    }
  },
};
