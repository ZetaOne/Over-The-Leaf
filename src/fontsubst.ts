// System-font substitution for XeLaTeX/LuaLaTeX in the browser.
// The WebAssembly engines have no system fonts and no fontconfig, so \setmainfont{Arial} or
// \fontspec{Calibri} fails. We rewrite those names, on a copy of the sources, to free fonts with the
// same metrics that ship with TeX Live (fetched on demand), and let fonts uploaded to the project be
// used by their family name too.

interface Face { ext: string; R: string; B: string; I: string; BI: string }
const gyre = (n: string): Face => ({ ext: '.otf', R: `texgyre${n}-regular`, B: `texgyre${n}-bold`, I: `texgyre${n}-italic`, BI: `texgyre${n}-bolditalic` });
const std = (n: string, ext = '.ttf'): Face => ({ ext, R: `${n}-Regular`, B: `${n}-Bold`, I: `${n}-Italic`, BI: `${n}-BoldItalic` });
const dejavu = (n: string): Face => ({ ext: '.ttf', R: n, B: `${n}-Bold`, I: `${n}-Oblique`, BI: `${n}-BoldOblique` });

/** Proprietary/system family → [substitute's display name, its files]. Metric-compatible where one exists. */
const SUBST: Record<string, [string, Face]> = {
  'arial': ['Arimo', std('Arimo')],
  'helvetica': ['TeX Gyre Heros', gyre('heros')],
  'helvetica neue': ['TeX Gyre Heros', gyre('heros')],
  'liberation sans': ['Arimo', std('Arimo')],
  'times new roman': ['Tinos', std('Tinos')],
  'times': ['TeX Gyre Termes', gyre('termes')],
  'liberation serif': ['Tinos', std('Tinos')],
  'courier new': ['TeX Gyre Cursor', gyre('cursor')],
  'courier': ['TeX Gyre Cursor', gyre('cursor')],
  'calibri': ['Carlito', std('Carlito')],
  'cambria': ['Caladea', std('Caladea')],
  'georgia': ['Gelasio', std('Gelasio', '.otf')],
  'palatino': ['TeX Gyre Pagella', gyre('pagella')],
  'palatino linotype': ['TeX Gyre Pagella', gyre('pagella')],
  'book antiqua': ['TeX Gyre Pagella', gyre('pagella')],
  'verdana': ['DejaVu Sans', dejavu('DejaVuSans')],
  'tahoma': ['DejaVu Sans', dejavu('DejaVuSans')],
  'dejavu sans': ['DejaVu Sans', dejavu('DejaVuSans')],
  'consolas': ['DejaVu Sans Mono', { ext: '.ttf', R: 'DejaVuSansMono', B: 'DejaVuSansMono-Bold', I: 'DejaVuSansMono-Oblique', BI: 'DejaVuSansMono-BoldOblique' }],
  'dejavu sans mono': ['DejaVu Sans Mono', { ext: '.ttf', R: 'DejaVuSansMono', B: 'DejaVuSansMono-Bold', I: 'DejaVuSansMono-Oblique', BI: 'DejaVuSansMono-BoldOblique' }],
};

const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, '');

/** Fonts uploaded to the project, by normalised family name ("Source Serif 4" ↔ SourceSerif4-Regular.ttf). */
function uploadedFaces(paths: string[]): Map<string, Face & { dir: string }> {
  const groups = new Map<string, Map<string, string>>(); // key → style → file stem
  const meta = new Map<string, { dir: string; ext: string }>();
  for (const p of paths) {
    const m = p.match(/^(.*\/)?([^/]+)\.(ttf|otf)$/i);
    if (!m) continue;
    const [, dir = '', stem, ext] = m;
    const sm = stem.match(/^(.*?)[-_ ]?(Regular|Roman|Book|BoldItalic|BoldOblique|Bold|Italic|Oblique)?$/i)!;
    const fam = norm(sm[1] || stem), style = (sm[2] || 'Regular').toLowerCase();
    const key = `${dir}|${fam}`;
    if (!groups.has(key)) { groups.set(key, new Map()); meta.set(key, { dir, ext: '.' + ext }); }
    groups.get(key)!.set(/bold(italic|oblique)/.test(style) ? 'BI' : style === 'bold' ? 'B' : /italic|oblique/.test(style) ? 'I' : 'R', stem);
  }
  const out = new Map<string, Face & { dir: string }>();
  for (const [key, st] of groups) {
    const { dir, ext } = meta.get(key)!;
    const R = st.get('R') || [...st.values()][0];
    const fam = key.split('|')[1];
    if (!out.has(fam)) out.set(fam, { dir, ext, R, B: st.get('B') || '', I: st.get('I') || '', BI: st.get('BI') || '' });
  }
  return out;
}

const CMD = /(\\(?:setmainfont|setsansfont|setmonofont|setromanfont|setmathrm|setmathsf|setmathtt|setboldmathrm|fontspec|(?:new|renew|set|provide)fontfamily\s*\{?\\[A-Za-z@]+\}?|(?:new|renew|set|provide)fontface\s*\{?\\[A-Za-z@]+\}?)\s*)(\[[^\]]*\])?(\s*)\{([^{}]+)\}((?:\s*\[[^\]]*\])?)/g;
/** Options that name font files; ours replace them. */
const FILE_OPTS = /^\s*(UprightFont|BoldFont|ItalicFont|BoldItalicFont|SlantedFont|BoldSlantedFont|SmallCapsFont|Extension|Path)\s*=/i;

function options(face: Face & { dir?: string }, ...user: (string | undefined)[]) {
  const own = [face.dir ? `Path=${face.dir}` : '', `Extension=${face.ext}`, `UprightFont=${face.R}`,
    face.B && `BoldFont=${face.B}`, face.I && `ItalicFont=${face.I}`, face.BI && `BoldItalicFont=${face.BI}`].filter(Boolean);
  const keep: string[] = [];
  for (const u of user) if (u) for (const o of u.trim().replace(/^\[|\]$/g, '').split(/,(?![^{]*\})/)) if (o.trim() && !FILE_OPTS.test(o)) keep.push(o.trim());
  return `[${[...own, ...keep].join(', ')}]`;
}

export interface FontSubstitution { file: string; from: string; to: string }

/** Rewrite fontspec font names in .tex/.sty/.cls sources. Returns new contents only for changed files. */
export function substituteFonts(files: Record<string, string | Uint8Array>): { changed: Record<string, string>; subs: FontSubstitution[] } {
  const uploads = uploadedFaces(Object.keys(files));
  const changed: Record<string, string> = {};
  const subs: FontSubstitution[] = [];
  for (const [path, content] of Object.entries(files)) {
    if (typeof content !== 'string' || !/\.(tex|sty|cls|ltx)$/i.test(path) || !content.includes('font')) continue;
    const next = content.replace(CMD, (all, cmd: string, pre: string | undefined, _gap: string, name: string, post: string) => {
      const n = name.trim();
      // Already a file name (Extension option or *.otf) or a macro: leave it alone.
      if (/\.(otf|ttf|ttc)$/i.test(n) || n.includes('\\') || /Extension\s*=/.test(`${pre || ''}${post}`)) return all;
      const up = uploads.get(norm(n));
      if (up) {
        subs.push({ file: path, from: n, to: `${up.dir}${up.R}${up.ext} (uploaded)` });
        return `${cmd}{${up.R.replace(/-(Regular|Roman|Book)$/i, '')}}${options(up, pre, post)}`;
      }
      const hit = SUBST[n.toLowerCase().replace(/\s+/g, ' ')];
      if (!hit) return all;
      subs.push({ file: path, from: n, to: hit[0] });
      return `${cmd}{${hit[0]}}${options(hit[1], pre, post)}`;
    });
    if (next !== content) changed[path] = next;
  }
  return { changed, subs };
}
