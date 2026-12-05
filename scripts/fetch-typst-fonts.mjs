// Download the fonts the Typst compiler needs into public/typst-fonts/, so Typst
// documents compile offline and without contacting a CDN. All fonts are OFL/GPL-FE/
// Apache licensed (see the README written next to them).
//   node scripts/fetch-typst-fonts.mjs
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';

const out = new URL('../public/typst-fonts/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const A = 'https://cdn.jsdelivr.net/gh/typst/typst-assets@v0.13.1/files/fonts/';
const D = 'https://cdn.jsdelivr.net/gh/typst/typst-dev-assets@v0.13.1/files/fonts/';
const F = 'https://cdn.jsdelivr.net/gh/mozilla/Fira@4.202/otf/';
const FONTS = [
  ...['DejaVuSansMono-Bold.ttf', 'DejaVuSansMono-BoldOblique.ttf', 'DejaVuSansMono-Oblique.ttf', 'DejaVuSansMono.ttf',
    'LibertinusSerif-Bold.otf', 'LibertinusSerif-BoldItalic.otf', 'LibertinusSerif-Italic.otf', 'LibertinusSerif-Regular.otf',
    'LibertinusSerif-Semibold.otf', 'LibertinusSerif-SemiboldItalic.otf',
    'NewCM10-Bold.otf', 'NewCM10-BoldItalic.otf', 'NewCM10-Italic.otf', 'NewCM10-Regular.otf',
    'NewCMMath-Bold.otf', 'NewCMMath-Book.otf', 'NewCMMath-Regular.otf'].map((f) => A + f),
  ...['InriaSerif-Bold.ttf', 'InriaSerif-BoldItalic.ttf', 'InriaSerif-Italic.ttf', 'InriaSerif-Regular.ttf', 'Roboto-Regular.ttf'].map((f) => D + f),
  ...['FiraSans-Regular.otf', 'FiraSans-Italic.otf', 'FiraSans-Bold.otf', 'FiraSans-BoldItalic.otf', 'FiraSans-Light.otf', 'FiraSans-SemiBold.otf'].map((f) => F + f),
];

const names = [];
for (const url of FONTS) {
  const name = url.split('/').pop();
  names.push(name);
  if (existsSync(out + name)) continue;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  writeFileSync(out + name, Buffer.from(await res.arrayBuffer()));
  process.stdout.write(`  ${name}\n`);
}
writeFileSync(out + 'manifest.json', JSON.stringify(names, null, 1));
writeFileSync(out + 'README.md', `# Typst fonts\n\nFetched by \`scripts/fetch-typst-fonts.mjs\` so Typst works offline.\n\n- New Computer Modern, Libertinus, DejaVu Sans Mono, Inria Serif, Roboto: from typst/typst-assets and typst-dev-assets (OFL / GUST / Apache-2.0 / Bitstream Vera licences).\n- Fira Sans: Mozilla (SIL Open Font License 1.1).\n`);
console.log(`${names.length} Typst fonts in public/typst-fonts/`);
