// LaTeX compilation in the browser via texlyre-busytex (TeX Live 2026 → WebAssembly).
// The engine runs in a Web Worker; no source ever leaves the machine.
import { BusyTexRunner, type CompileResult, type FileInput } from 'texlyre-busytex';
import type { Engine, FileContent } from './store';
import { settings } from './store';
import { substituteFonts, type FontSubstitution } from './fontsubst';
import MINTED_STY from './tex/minted.sty?raw';

const BASE = `${import.meta.env.BASE_URL}core/busytex`.replace(/\/\//g, '/');
const PKG = (n: string) => `${BASE}/texlive-${n}.js`;

export interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  file?: string;
  line?: number;
  message: string;
  context?: string;
}

export interface CompileOutput {
  success: boolean;
  pdf?: Uint8Array;
  synctex?: Uint8Array;
  log: string;
  diagnostics: Diagnostic[];
  durationMs: number;
  /** TeX passes this compile ran (1 when the incremental fast path sufficed). */
  passes?: number;
}

/** percent/loaded/total are set while TeX Live is downloading. */
export type Status = (msg: string, percent?: number, loaded?: number, total?: number) => void;

let runner: BusyTexRunner | null = null;
let initPromise: Promise<void> | null = null;
let queue: Promise<unknown> = Promise.resolve();

// The three bundles are nested TeX Live installs (basic ⊂ recommended ⊂ extra), not layers.
const LEVELS = ['basic', 'recommended', 'extra'] as const;
type Level = (typeof LEVELS)[number];
const LEVEL_KEY = 'otl-auto-tex-level';

function packageConfig() {
  const choice = settings.get().texPackages;
  if (choice !== 'auto') return { preload: [PKG(choice)], catalog: [PKG(choice)] };
  // auto: start with the small bundle; escalate when a compile reports missing files.
  return { preload: [PKG(autoLevel())], catalog: LEVELS.map(PKG) };
}
/** The biggest bundle the automatic mode preloads. With the 340 MB "extra" bundle preloaded, busytex can no longer
 *  find the packages in it (pgfplots, siunitx, moderncv… all "not found"), while loaded on demand from the catalog they
 *  work, so automatic upgrades stop at "recommended". A browser already moved to "extra" is moved back. */
const MAX_AUTO: Level = 'recommended';
function autoLevel(): Level {
  const l = localStorage.getItem(LEVEL_KEY) as Level | null;
  if (!l || !LEVELS.includes(l)) return 'basic';
  return LEVELS.indexOf(l) > LEVELS.indexOf(MAX_AUTO) ? MAX_AUTO : l;
}

/** Log patterns that mean "a file/font is missing from this TeX Live bundle". */
/** Missing fonts don't stop TeX (it typesets blank text), so these count even when a PDF came out. */
const FONT_MISSING_RE = /Font \\?\S+ .*not loadable|Metric \(TFM\) file not found/i;
const MISSING_RE = /(File `[^']+' not found|cannot open (?:encoding )?file|Font \\?\S+ .*not loadable|Metric \(TFM\) file not found|could not find|I can't find file|not found in the database|kpathsea: Running mktex)/i;

/** Whether a failed run is worth retrying with a bigger TeX Live bundle: not when only the project's own files
 *  (a mistyped \\input, a missing image or .bib) are missing. */
function wantsBiggerBundle(log: string): boolean {
  if (!MISSING_RE.test(log)) return false;
  const names = [...log.matchAll(/(?:File `|I can't find file `)([^']+)'/g)].map((m) => m[1]);
  return !(names.length && names.every((n) => /\.(tex|png|jpe?g|pdf|eps|svg|gif|bib|csv|dat|txt|tikz|pgf)$/i.test(n)));
}

export function engineReady() {
  return !!runner?.isInitialized();
}

/** In production builds, large TeX files may be split into parts (GitHub Pages' 100 MB limit);
 *  public/sw.js reassembles them, so it must control the page before the engine starts. */
async function ensureServiceWorker() {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL });
    if (navigator.serviceWorker.controller) return;
    await new Promise<void>((resolve) => {
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
      setTimeout(resolve, 8000);
    });
  } catch (e) {
    console.warn('Service worker unavailable; split TeX files cannot load', e);
  }
}

// Everyone waiting for the engine hears its download progress, including a compile that starts
// while a background warm-up (started from the dashboard) is already downloading.
const listeners = new Set<Status>();
let lastProgress: Parameters<Status> | null = null;
const emit: Status = (...a) => { lastProgress = a; for (const l of listeners) l(...a); };

export async function initEngine(onStatus?: Status): Promise<void> {
  if (onStatus && !engineReady()) {
    listeners.add(onStatus);
    if (lastProgress) onStatus(...lastProgress);
  }
  try { await startEngine(); } finally { if (onStatus) listeners.delete(onStatus); }
}

async function startEngine(): Promise<void> {
  if (initPromise) return initPromise;
  await ensureServiceWorker();
  if (initPromise) return initPromise;
  const onStatus = emit;
  const cfg = packageConfig();
  runner = new BusyTexRunner({
    busytexBasePath: BASE,
    preloadDataPackages: cfg.preload,
    catalogDataPackages: cfg.catalog,
    onDownloadProgress: (p) => onStatus(`Downloading TeX Live… ${p.percent.toFixed(0)}%`, p.percent, p.loaded, p.total),
  });
  onStatus('Starting TeX engine (first run downloads ~130 MB, then works offline)…');
  initPromise = runner.initialize(true).then(() => { lastProgress = null; }, (e) => {
    initPromise = null;
    runner = null;
    lastProgress = null;
    throw e;
  });
  return initPromise;
}

function dropEngine() {
  runner?.terminate();
  runner = null;
  initPromise = null;
  lastProgress = null;
}

/** Ends the compile in progress (if any) when the engine is restarted from outside, so the queue doesn't wait for a dead worker. */
let abortCompile: ((e: Error) => void) | null = null;

export function resetEngine() {
  abortCompile?.(new Error('The TeX engine was restarted; compile again.'));
  abortCompile = null;
  dropEngine();
}

export interface CompileRequest {
  files: Record<string, FileContent>;
  mainFile: string;
  engine: Engine;
  draft?: boolean;
  /** Identifies the document across compiles (e.g. project id); enables incremental compiles. */
  cacheKey?: string;
  /** Files added to the TeX run but not part of the project (vendored TeX Live packages). */
  extraFiles?: Record<string, FileContent>;
}

// ---- Incremental compiles -------------------------------------------------------------------
// busytex starts every compile in an empty folder, so by itself it must rebuild .aux/.toc/.bbl
// with 3–4 TeX passes each time. Like latexmk, we keep those files between compiles and run a
// single pass, adding passes only when cross-references actually changed, and BibTeX/makeindex
// only when citations, .bib files or index entries changed.
const AUX_RE = /\.(aux|bbl|toc|lof|lot|out|nav|snm|vrb|ind|gls|acr|thm|loa|lol|bcf|mtc\d*|maf|tdo|lox|nls)$/i;
const RERUN_RE = /Rerun to get|Label\(s\) may have changed|Rerun LaTeX|run LaTeX again|Please rerun/; // not the bare package name “rerunfilecheck”, which every hyperref log lists
interface AuxState { files: Record<string, Uint8Array>; bibSig: string; idxSig: string }
const auxCache = new Map<string, AuxState>();
export function forgetAux(key?: string) { if (key === undefined) auxCache.clear(); else for (const k of auxCache.keys()) if (k.startsWith(key)) auxCache.delete(k); }

function hash(str: string) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + ':' + str.length; }
const dec = new TextDecoder();
const asText = (c: FileContent) => (typeof c === 'string' ? c : dec.decode(c));
/** What BibTeX/biber output depends on: the citations and bib settings in the .aux files, plus the .bib/.bst files. */
function bibSignature(out: Record<string, Uint8Array>, inputs: FileInput[]) {
  const cites = Object.entries(out).filter(([p]) => /\.(aux|bcf)$/i.test(p)).sort().map(([, c]) =>
    dec.decode(c).split('\n').filter((l) => /\\(citation|bibdata|bibstyle|abx@aux@cite|abx@aux@refcontext)|<bcf:(datasource|citekey)/.test(l)).join('\n')).join('\n');
  const bibs = inputs.filter((f) => /\.(bib|bst|bbx|cbx)$/i.test(f.path)).sort((a, b) => (a.path < b.path ? -1 : 1)).map((f) => f.path + hash(asText(f.content))).join();
  return hash(cites + '|' + bibs);
}
function sameAux(a: Record<string, Uint8Array>, b: Record<string, Uint8Array>) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)].filter((k) => !/\.(bbl|ind|bcf)$/i.test(k)));
  for (const k of keys) { const x = a[k], y = b[k]; if (!x || !y || x.length !== y.length || x.some((v, i) => v !== y[i])) return false; }
  return true;
}

function detectBib(files: Record<string, FileContent>) {
  let bibtex = false, biber = false, makeindex = false;
  for (const [p, c] of Object.entries(files)) {
    if (typeof c !== 'string' || !/\.(tex|ltx|sty|cls)$/.test(p)) continue;
    const src = c.replace(/(^|[^\\])%.*$/gm, '$1');
    if (/\\usepackage(\[[^\]]*\])?\{[^}]*\bbiblatex\b/.test(src)) {
      biber = !/backend\s*=\s*bibtex/.test(src);
      bibtex ||= !biber;
    } else if (/\\bibliography\{/.test(src)) bibtex = true;
    if (/\\makeindex\b|\\printindex\b/.test(src)) makeindex = true;
  }
  return { bibtex, biber, makeindex };
}

export function compile(req: CompileRequest, onStatus: Status = () => {}): Promise<CompileOutput> {
  // Typst documents go to the Typst worker (loaded on first use); it is fast and independent of TeX.
  if (req.engine === 'typst' || req.mainFile.endsWith('.typ')) {
    onStatus('Compiling with Typst…');
    return import('./typst').then((m) => m.compileTypst(req.files, req.mainFile));
  }
  // Serialize compiles: the engine handles one job at a time.
  const job = queue.then(() => Promise.race([
    doCompile(req, onStatus),
    new Promise<never>((_, reject) => { abortCompile = reject; }),
  ]).finally(() => { abortCompile = null; }));
  queue = job.catch(() => {});
  return job;
}

async function doCompile(req: CompileRequest, onStatus: Status): Promise<CompileOutput> {
  const t0 = performance.now();
  await initEngine(onStatus);
  onStatus(`Compiling with ${req.engine}…`);
  const files: FileInput[] = [];
  for (const [path, content] of Object.entries(req.files)) {
    if (path.startsWith('.overtheleaf/') || path.startsWith('.git/')) continue;
    let c = content;
    if (path === req.mainFile && req.draft && typeof c === 'string') {
      c = c.replace(/\\documentclass(\[[^\]]*\])?/, (m, opts) =>
        opts ? m.replace('[', '[draft,') : '\\documentclass[draft]');
    }
    files.push({ path, content: c });
  }
  // XeLaTeX/LuaLaTeX: system fonts (Arial, Calibri…) don't exist here; use metric-compatible free fonts.
  let fontSubs: FontSubstitution[] = [];
  if (req.engine === 'xelatex' || req.engine === 'lualatex') {
    const { changed, subs } = substituteFonts(Object.fromEntries(files.map((f) => [f.path, f.content as string | Uint8Array])));
    for (const f of files) if (f.path in changed) f.content = changed[f.path];
    fontSubs = subs;
  }
  // minted needs Python through shell escape; stand in with a listings-based minted.sty.
  const MINTED_RE = /\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{[^}]*\bminted\b[^}]*\}|\\tcbuselibrary\s*\{[^}]*\bminted\b/;
  const mintedShim = !files.some((f) => f.path.split('/').pop() === 'minted.sty') && files.some((f) => typeof f.content === 'string' && /\.(tex|sty|cls)$/.test(f.path) && MINTED_RE.test(f.content));
  if (mintedShim) files.push({ path: 'minted.sty', content: MINTED_STY });
  // Read by the patched busytex pipeline (scripts/patch-busytex.mjs): restores --halt-on-error.
  if (settings.get().stopOnFirstError) files.push({ path: '.otl-halt-on-error', content: '' });
  const extra = Object.entries(req.extraFiles || {}).filter(([p]) => !(p in req.files)).map(([path, content]) => ({ path, content }));
  const inputs = [...files, ...extra];
  const inputPaths = new Set(inputs.map((f) => f.path));
  const bib = detectBib(req.files);
  const driver =
    req.engine === 'xelatex' ? 'xetex_bibtex8_dvipdfmx' : req.engine === 'lualatex' ? 'luahbtex_bibtex8' : 'pdftex_bibtex8';
  const key = req.cacheKey ? `${req.cacheKey}|${req.mainFile}|${req.engine}|${req.draft ? 1 : 0}` : '';
  let res: CompileResult;
  let passes = 0;
  /** One busytex run: `full` = the complete pipeline (TeX, BibTeX, makeindex, reruns); otherwise a single TeX pass. */
  const run = async (aux: Record<string, Uint8Array>, full: boolean) => {
    const withAux = [...inputs, ...Object.entries(aux).filter(([p]) => !inputPaths.has(p)).map(([path, content]) => ({ path, content }))];
    const ep = settings.get().texliveEndpoint.trim();
    const endpoint = ep ? new URL(ep, location.href).href.replace(/\/$/, '') : undefined;
    const go = (level: Level | null) => full
      ? runner!.compile(withAux, req.mainFile, bib.bibtex, bib.biber, bib.makeindex, true, 'silent', driver as never, level ? [PKG(level)] : null, endpoint)
      : runner!.compile(withAux, req.mainFile, false, false, false, false, 'silent', driver as never, level ? [PKG(level)] : null, endpoint);
    const auto = settings.get().texPackages === 'auto';
    let level: Level = auto ? autoLevel() : (settings.get().texPackages as Level);
    let r = await go(auto ? level : null);
    // Without --halt-on-error a missing font still yields a PDF (with blank text), so look at the log, not just the PDF.
    while (auto && (r.pdf?.byteLength ? FONT_MISSING_RE.test(texLog(r)) : wantsBiggerBundle(texLog(r))) && level !== MAX_AUTO) {
      level = LEVELS[LEVELS.indexOf(level) + 1];
      localStorage.setItem(LEVEL_KEY, level);
      onStatus(`Document needs more of TeX Live — fetching the “${level}” bundle (one-time download)…`);
      // Restart the engine with the bigger bundle preloaded. Passing it per compile is not enough:
      // busytex attaches a bundle only for \usepackage names it resolves there, so files that the
      // smaller bundle half-provides (e.g. times.sty present, its Times .tfm metrics missing) never load.
      dropEngine();
      await initEngine(onStatus);
      r = await go(level);
    }
    passes += full ? (r.logs || []).filter((l) => /^(pdf|xe|lua)\S*latex/.test(l.cmd)).length : 1;
    return r;
  };
  /** The auxiliary files the last run left behind (.aux, .toc, .bbl…), or null if they can't be read. */
  const harvest = async (): Promise<Record<string, Uint8Array> | null> => {
    if (!key) return null;
    try {
      const out: Record<string, Uint8Array> = {};
      for (const f of await runner!.readProjectFiles()) if (AUX_RE.test(f.path) && !inputPaths.has(f.path) && f.content instanceof Uint8Array) out[f.path] = f.content;
      return Object.keys(out).length ? out : null;
    } catch { return null; }
  };
  const idxSig = async () => (bib.makeindex ? hash((await runner!.readProjectFiles().catch(() => [])).filter((f) => /\.idx$/.test(f.path)).map((f) => asText(f.content as FileContent)).join()) : '');
  const ok = (r: CompileResult) => !!r.pdf?.byteLength;
  try {
    // Without BibTeX/makeindex, a first compile is just passes until the .aux settles (usually 2), not busytex's fixed 3–4.
    const prev = key ? auxCache.get(key) ?? (bib.bibtex || bib.biber || bib.makeindex ? undefined : { files: {}, bibSig: '', idxSig: '' }) : undefined;
    let aux: Record<string, Uint8Array> | null = null;
    if (prev) {
      // Fast path: one pass on top of the previous auxiliary files.
      res = await run(prev.files, false);
      // A stale .aux can itself cause errors (e.g. a package was removed); then start clean.
      if (!ok(res) && /\.(aux|toc|out|nav|bbl|lof|lot)\b/.test(parseLog(res.log || '', req.mainFile).filter((d) => d.severity === 'error').map((d) => `${d.file} ${d.context || ''}`).join(' '))) {
        auxCache.delete(key);
        res = await run({}, true);
        aux = await harvest();
      } else if (ok(res) && (aux = await harvest())) {
        const sig = bibSignature(aux, inputs), isig = await idxSig();
        if (((bib.bibtex || bib.biber) && sig !== prev.bibSig) || (bib.makeindex && isig !== prev.idxSig)) {
          onStatus('Citations or index changed — running BibTeX/makeindex…');
          res = await run(aux, true);
          aux = await harvest();
        } else {
          let before = prev.files;
          for (let i = 0; i < 3 && aux && (RERUN_RE.test(res.log || '') || !sameAux(before, aux)); i++) {
            onStatus(`Cross-references changed — pass ${i + 2}…`);
            before = aux;
            res = await run(aux, false);
            if (!ok(res)) break;
            aux = await harvest();
          }
        }
      }
    } else {
      res = await run({}, true);
      aux = await harvest();
    }
    if (key && ok(res) && aux) auxCache.set(key, { files: aux, bibSig: bibSignature(aux, inputs), idxSig: await idxSig() });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { success: false, log: msg, diagnostics: [{ severity: 'error', message: msg }], durationMs: performance.now() - t0, passes };
  }
  // The main .log of the last TeX pass is the most useful one.
  const texLogs = (res.logs || []).filter((l) => l.log);
  const mainLog = texLogs.length ? texLogs[texLogs.length - 1].log : res.log;
  const fullLog = mainLog || res.log || '';
  const diagnostics = parseLog(fullLog, req.mainFile);
  for (const l of res.logs || []) if (/^(bibtex|biber)/.test(l.cmd)) diagnostics.push(...parseBibLog(`${l.log || ''}\n${l.stdout || ''}`));
  if (mintedShim) diagnostics.push({ severity: 'info', message: 'minted needs Python (shell escape), which the browser cannot run; its code blocks are typeset with listings instead.', context: 'Highlighting is simpler than Pygments. Add your own minted.sty to the project to override.' });
  const seenSub = new Set<string>();
  for (const s of fontSubs) if (!seenSub.has(s.from)) {
    seenSub.add(s.from);
    diagnostics.push({ severity: 'info', file: s.file, message: `Font “${s.from}” is not available in the browser; using ${s.to} instead.`, context: s.to.endsWith('(uploaded)') ? undefined : 'Upload the real .ttf/.otf files to the project to use the original font.' });
  }
  const success = !!res.pdf && res.pdf.byteLength > 0;
  if (!success && !diagnostics.some((d) => d.severity === 'error')) {
    const tail = (res.log || '').split('\n').filter(Boolean).slice(-6).join('\n');
    diagnostics.unshift({ severity: 'error', message: 'Compilation failed — no PDF produced.', context: tail });
  }
  return {
    success,
    pdf: res.pdf,
    synctex: res.synctex,
    log: [fullLog, ...(res.logs || []).filter((l) => l.stderr || l.stdout).map((l) => `\n--- ${l.cmd} ---\n${l.stdout}\n${l.stderr}`)].join('\n'),
    diagnostics,
    durationMs: performance.now() - t0,
    passes,
  };
}

/** The TeX passes' own logs (not BibTeX's or busytex's banner), for spotting missing files. */
function texLog(r: CompileResult) {
  const tex = (r.logs || []).filter((l) => /latex/.test(l.cmd)).map((l) => `${l.log}\n${l.stdout}`).join('\n');
  return tex || r.log || '';
}

/** BibTeX / Biber problems: database syntax errors, missing entries, missing fields. */
export function parseBibLog(log: string): Diagnostic[] {
  const out: Diagnostic[] = [];
  const lines = log.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const at = /---line (\d+) of file (\S+)/.exec(l) || /---line (\d+) of file (\S+)/.exec(lines[i + 1] || '') || /---line (\d+) of file (\S+)/.exec(lines[i + 2] || '');
    if (/^I was expecting|^I'm skipping whatever remains|^Illegal, another \\bib|^You're missing a field name|^I couldn't open/.test(l)) {
      out.push({ severity: 'error', file: at ? at[2].replace(/^\.\//, '') : undefined, line: at ? +at[1] : undefined, message: `BibTeX: ${l.replace(/---line \d+ of file \S+/, '').trim()}` });
    } else if (/^Warning--/.test(l)) {
      out.push({ severity: 'warning', message: `BibTeX: ${l.replace(/^Warning--/, '').trim()}` });
    } else {
      const b = /^(?:\[\d+\] )?\S*:?(ERROR|WARN) - (.*)$/.exec(l);
      if (b) {
        const loc = /([^\s'"/]+\.bib)[^\s,]*,? .*?line (\d+)/.exec(b[2]);
        out.push({ severity: b[1] === 'ERROR' ? 'error' : 'warning', file: loc?.[1], line: loc ? +loc[2] : undefined, message: `Biber: ${b[2].trim()}` });
      }
    }
  }
  return out;
}

/** A pragmatic TeX log parser: tracks the open-file stack via parentheses and extracts errors, warnings and bad boxes. */
export function parseLog(log: string, mainFile: string): Diagnostic[] {
  const out: Diagnostic[] = [];
  // TeX hard-wraps log lines at 79 chars; join a file name that was cut in two.
  const lines: string[] = [];
  for (const l of log.split(/\r?\n/)) {
    const prev = lines[lines.length - 1];
    if (prev !== undefined && prev.length >= 79 && /\((?:\.\/|\/)[^\s(){}]*$/.test(prev) && !/\.(tex|sty|cls|bbl|aux|ltx|def|cfg|clo|fd|bib|toc|lof|lot|out)$/.test(prev)) lines[lines.length - 1] = prev + l;
    else lines.push(l);
  }
  // busytex runs TeX in the main file's folder, so "./ch/one.tex" is relative to it.
  const mainDir = mainFile.includes('/') ? mainFile.slice(0, mainFile.lastIndexOf('/') + 1) : '';
  let skipParens = 0;
  const stack: string[] = [];
  const currentFile = () => {
    for (let i = stack.length - 1; i >= 0; i--) if (stack[i]) return normalize(stack[i]);
    return mainFile;
  };
  const normalize = (f: string) => {
    if (/^\/[^ ]*?\/project\//.test(f)) return f.replace(/^\/[^ ]*?\/project\//, '');
    const parts: string[] = [];
    for (const seg of (mainDir + f.replace(/^\.\//, '')).split('/')) { if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg); }
    return parts.join('/');
  };
  const fileRe = /\(((?:\.\/|\/)?[^\s(){}]+\.(?:tex|sty|cls|bbl|aux|ltx|def|cfg|clo|fd|bib|toc|lof|lot|out))/g;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Typeset text in bad-box reports and source lines shown after "l.N" can hold stray brackets: don't count them.
    if (/^(Overfull|Underfull) \\[hv]box/.test(line)) skipParens = -1;
    else if (skipParens === -1 && !line.trim()) skipParens = 0;
    else if (/^l\.\d+/.test(line)) skipParens = 2;
    const countParens = skipParens === 0 || (skipParens === -1 && /^(Overfull|Underfull)/.test(line));
    if (skipParens > 0) skipParens--;
    // Track file stack: '(' + filename opens, ')' closes.
    let j = countParens ? 0 : line.length;
    while (j < line.length) {
      const ch = line[j];
      if (ch === '(') {
        fileRe.lastIndex = j;
        const m = fileRe.exec(line);
        if (m && m.index === j) {
          stack.push(m[1].includes('texmf') || m[1].startsWith('/usr') ? '' : m[1]);
          j += m[0].length;
          continue;
        }
        stack.push('');
      } else if (ch === ')') stack.pop();
      j++;
    }

    if (line.startsWith('! ') || /^!\s*(pdfTeX|XeTeX|LuaTeX) error/.test(line)) {
      let message = line.replace(/^!\s*/, '');
      if (/^(pdfTeX|XeTeX|LuaTeX) error/.test(message) && lines[i + 1] && !lines[i + 1].startsWith(' ==>')) message += lines[i + 1];
      let lineNo: number | undefined;
      const ctx: string[] = [];
      for (let k = i + 1; k < Math.min(i + 12, lines.length); k++) {
        const m = /^l\.(\d+)\s?(.*)$/.exec(lines[k]);
        if (m) {
          lineNo = parseInt(m[1], 10);
          ctx.push(lines[k]);
          if (lines[k + 1]) ctx.push(lines[k + 1]);
          break;
        }
        if (lines[k].trim()) ctx.push(lines[k]);
      }
      if (/==> Fatal error occurred|^Emergency stop/.test(message.trim()) && (out.some((d) => d.severity === 'error') || i > 0)) {
        if (out.some((d) => d.severity === 'error')) continue;
      }
      if (/^(Undefined control sequence|LaTeX Error)/.test(message) && ctx[0] && !ctx[0].startsWith('l.') && !/^(See the |Type {2}H|You're in trouble)/.test(ctx[0].trim())) {
        message += ' ' + ctx[0].trim().slice(0, 80);
      }
      out.push({ severity: 'error', file: currentFile(), line: lineNo, message, context: ctx.join('\n') });
      continue;
    }

    const lua = /^\[\\(?:directlua|latelua)\]:\d+: (.*)$/.exec(line) || /^\[\\?[\w.]+\]:\d+: (.*)$/.exec(line);
    if (lua) {
      const ln = lines.slice(i + 1, i + 6).map((l) => /^l\.(\d+)/.exec(l)).find(Boolean);
      out.push({ severity: 'error', file: currentFile(), line: ln ? parseInt(ln[1], 10) : undefined, message: 'Lua error: ' + lua[1] });
      continue;
    }

    let m = /^(?:LaTeX|Package (\S+)|Class (\S+)) (Warning|Info): (.*)$/.exec(line);
    if (m && m[3] === 'Warning') {
      let msg = m[4];
      let k = i + 1;
      while (k < lines.length && /^\(\S+\)\s+/.test(lines[k])) {
        msg += ' ' + lines[k].replace(/^\(\S+\)\s+/, '');
        k++;
      }
      while (k < lines.length && lines[k].trim() && !/[.:]$/.test(msg) && k < i + 4) {
        msg += lines[k];
        k++;
      }
      if (/Shell escape feature is not enabled/.test(msg)) continue; // epstopdf noise: shell escape is never available in the browser
      const ln = /on input line (\d+)/.exec(msg);
      out.push({
        severity: 'warning',
        file: currentFile(),
        line: ln ? parseInt(ln[1], 10) : undefined,
        message: (m[1] ? `[${m[1]}] ` : m[2] ? `[${m[2]}] ` : '') + msg.trim(),
      });
      continue;
    }

    m = /^(Overfull|Underfull) \\[hv]box .*?(?:at lines? (\d+)(?:--\d+)?)?$/.exec(line);
    if (m) {
      out.push({ severity: 'info', file: currentFile(), line: m[2] ? parseInt(m[2], 10) : undefined, message: line });
    }
  }
  // De-duplicate.
  const seen = new Set<string>();
  return out.filter((d) => {
    const k = `${d.severity}|${d.file}|${d.line}|${d.message}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
