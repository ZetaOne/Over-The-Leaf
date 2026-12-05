#!/usr/bin/env node
// Downloads LaTeX classes/packages that the WebAssembly TeX Live bundles do not
// include (publisher classes, a few popular packages) from CTAN's TeX Live
// archive, and stores their runtime files in public/template-assets/<pkg>/.
// Templates that need them copy these files into the new project, exactly like
// Overleaf templates ship their .cls files. All are freely redistributable
// (LPPL / CC-BY); each folder keeps the package's original files unmodified.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, statSync, copyFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join, basename, extname } from 'node:path';
import { tmpdir } from 'node:os';

const MIRROR = process.env.CTAN_MIRROR || 'https://mirrors.ctan.org/systems/texlive/tlnet/archive';
export const PACKAGES = ['ieeetran', 'acmart', 'llncs', 'elsarticle', 'revtex', 'mnras', 'aastex', 'jmlr', 'algorithm2e', 'mhchem', 'chemgreek', 'simplekv', 'physics'];
const KEEP = new Set(['.cls', '.sty', '.bst', '.clo', '.def', '.cfg', '.fd', '.tex', '.rtx', '.cbx', '.bbx', '.lbx', '.dbx', '.enc', '.map', '.tfm', '.vf', '.pfb', '.otf', '.ttf', '.afm']);
const out = new URL('../public/template-assets/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

function walk(dir, files = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, files); else files.push(p);
  }
  return files;
}

const manifest = {};
for (const pkg of PACKAGES) {
  const dest = join(out, pkg);
  if (existsSync(join(dest, '.done'))) { manifest[pkg] = readdirSync(dest).filter((f) => f !== '.done'); continue; }
  const tmp = mkdtempSync(join(tmpdir(), 'otl-'));
  try {
    process.stdout.write(`Fetching ${pkg}… `);
    execFileSync('curl', ['-sSfL', '-o', join(tmp, 'p.tar.xz'), `${MIRROR}/${pkg}.tar.xz`]);
    execFileSync('tar', ['-xJf', join(tmp, 'p.tar.xz'), '-C', tmp]);
    const files = walk(tmp).filter((f) => /\/(tex|bibtex|fonts)\//.test(f) && KEEP.has(extname(f).toLowerCase()) && !/\/(doc|source)\//.test(f));
    rmSync(dest, { recursive: true, force: true });
    mkdirSync(dest, { recursive: true });
    for (const f of files) copyFileSync(f, join(dest, basename(f)));
    writeFileSync(join(dest, '.done'), '');
    manifest[pkg] = files.map((f) => basename(f));
    console.log(`${files.length} files`);
  } catch (e) {
    console.log(`failed (${e.message.split('\n')[0]})`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log('✓ template assets in public/template-assets/');
