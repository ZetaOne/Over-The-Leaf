// Build public/texlive-index.txt: which TeX Live package contains each runtime file.
// The on-demand TeX Live endpoint (vite dev server, or worker/texlive-proxy.js) uses it to
// answer "TeX is missing ptmr8t.tfm" with the right package archive from CTAN.
//   node scripts/build-texlive-index.mjs
// Format: one line per package, "pkg<TAB>file1<TAB>file2…" (basenames of its runfiles).
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';

const MIRROR = process.env.CTAN_MIRROR || 'https://mirrors.ctan.org/systems/texlive/tlnet';
const out = new URL('../public/texlive-index.txt', import.meta.url).pathname;
const cache = new URL('../node_modules/.cache/texlive/', import.meta.url).pathname;
mkdirSync(cache, { recursive: true });
const xz = cache + 'texlive.tlpdb.xz';
if (!existsSync(xz)) {
  const res = await fetch(`${MIRROR}/tlpkg/texlive.tlpdb.xz`);
  if (!res.ok) throw new Error(`texlive.tlpdb.xz: ${res.status}`);
  writeFileSync(xz, Buffer.from(await res.arrayBuffer()));
}
const tlpdb = execFileSync('xz', ['-dc', xz], { maxBuffer: 1 << 30 }).toString();

// Files TeX, BibTeX, makeindex and the font machinery look up through kpathsea.
const RUNTIME = /\.(sty|cls|clo|def|cfg|fd|tex|ltx|dtx|ins|bst|bbx|cbx|lbx|dbx|ldf|ist|tfm|vf|ofm|ovf|pfb|pfm|afm|enc|map|otf|ttf|ttc|lua|fea|cmap|sfd|cnf|pro|rtx|code\.tex|mkii|mkiv|lfg|cbx|csl)$/i;
const seen = new Set();
const lines = [];
let pkg = '', files = [], inRun = false;
const flush = () => { if (pkg && files.length && !pkg.includes('.')) lines.push([pkg, ...files].join('\t')); files = []; };
for (const line of tlpdb.split('\n')) {
  if (line.startsWith('name ')) { flush(); pkg = line.slice(5).trim(); inRun = false; continue; }
  if (/^runfiles\b/.test(line)) { inRun = true; continue; }
  if (!line.startsWith(' ')) { inRun = false; continue; }
  if (!inRun) continue;
  const path = line.trim().split(' ')[0];
  if (!/^(texmf-dist|RELOC)\//.test(path) || path.includes('/doc/') || path.includes('/source/')) continue;
  const base = path.split('/').pop();
  // Classes also load their own logos and frame definitions (e.g. nwejm-logo-NB.pdf, md-frame-1.mdf).
  const asset = /\/tex\//.test(path) && /\.(pdf|png|jpe?g|eps|mps|mdf|tikz|xmp|dat)$/i.test(base);
  if (!(RUNTIME.test(base) || asset) || seen.has(base)) continue; // first package to ship a basename wins
  seen.add(base);
  files.push(base);
}
flush();
writeFileSync(out, lines.join('\n') + '\n');
console.log(`texlive-index.txt: ${seen.size} files in ${lines.length} packages`);
