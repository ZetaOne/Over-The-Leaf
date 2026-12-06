// Vite dev-server plugin: serves busytex's on-demand TeX Live requests at /texlive/<format>/<name>
// by downloading the right package from CTAN (cached in node_modules/.cache/texlive/).
// The production equivalent is worker/texlive-proxy.js.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { CTAN, parseIndex, candidates, untar, pick, contentType } from '../worker/texlive-core.js';

export function texliveDevEndpoint() {
  const root = new URL('../', import.meta.url).pathname;
  const cache = root + 'node_modules/.cache/texlive/pkgs/';
  let index = null;
  const unpacked = new Map(); // pkg → Map<path, bytes>, most recent last
  const load = async (pkg) => {
    if (unpacked.has(pkg)) { const v = unpacked.get(pkg); unpacked.delete(pkg); unpacked.set(pkg, v); return v; }
    mkdirSync(cache, { recursive: true });
    const arc = `${cache}${pkg}.tar.xz`;
    if (!existsSync(arc)) {
      const res = await fetch(`${CTAN}/${pkg}.tar.xz`);
      if (!res.ok) throw new Error(`${pkg}: CTAN ${res.status}`);
      writeFileSync(arc, Buffer.from(await res.arrayBuffer()));
    }
    const entries = untar(new Uint8Array(execFileSync('xz', ['-dc', arc], { maxBuffer: 1 << 30 })));
    unpacked.set(pkg, entries);
    if (unpacked.size > 40) unpacked.delete(unpacked.keys().next().value);
    return entries;
  };
  return {
    name: 'texlive-dev-endpoint',
    configureServer(server) {
      server.middlewares.use('/texlive/', async (req, res) => {
        try {
          const [format, ...rest] = decodeURIComponent((req.url || '').replace(/^\//, '').split('?')[0]).split('/');
          const name = rest.join('/');
          index ??= parseIndex(readFileSync(root + 'public/texlive-index.txt', 'utf8'));
          for (const base of candidates(Number(format), name)) {
            const pkg = index.get(base);
            if (!pkg) continue;
            const data = pick(await load(pkg), base);
            if (!data) continue;
            server.config.logger.info(`[texlive] ${base} ← ${pkg}`, { timestamp: true });
            res.writeHead(200, { 'Content-Type': contentType(base), 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' });
            return res.end(Buffer.from(data));
          }
          res.writeHead(404, { 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' }); res.end();
        } catch (e) {
          res.writeHead(502, { 'Access-Control-Allow-Origin': '*' }); res.end(String(e));
        }
      });
    },
  };
}
