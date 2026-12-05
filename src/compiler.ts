// LaTeX compilation in the browser via texlyre-busytex (TeX Live 2026 → WebAssembly).
// The engine runs in a Web Worker; no source ever leaves the machine.
import { BusyTexRunner, type CompileResult, type FileInput } from 'texlyre-busytex';
import type { Engine, FileContent } from './store';
import { settings } from './store';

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
}

type Status = (msg: string, percent?: number) => void;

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
function autoLevel(): Level {
  const l = localStorage.getItem(LEVEL_KEY) as Level | null;
  return l && LEVELS.includes(l) ? l : 'basic';
}

/** Log patterns that mean "a file/font is missing from this TeX Live bundle". */
const MISSING_RE = /(File `[^']+' not found|cannot open (?:encoding )?file|Font \\?\S+ .*not loadable|Metric \(TFM\) file not found|could not find|I can't find file|not found in the database|kpathsea: Running mktex)/i;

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

export async function initEngine(onStatus: Status = () => {}): Promise<void> {
  if (initPromise) return initPromise;
  await ensureServiceWorker();
  if (initPromise) return initPromise;
  const cfg = packageConfig();
  runner = new BusyTexRunner({
    busytexBasePath: BASE,
    preloadDataPackages: cfg.preload,
    catalogDataPackages: cfg.catalog,
    onDownloadProgress: (p) => onStatus(`Downloading TeX Live… ${p.percent.toFixed(0)}%`, p.percent),
  });
  onStatus('Starting TeX engine (first run downloads ~130 MB, then works offline)…');
  initPromise = runner.initialize(true).catch((e) => {
    initPromise = null;
    runner = null;
    throw e;
  });
  return initPromise;
}

export function resetEngine() {
  runner?.terminate();
  runner = null;
  initPromise = null;
}

export interface CompileRequest {
  files: Record<string, FileContent>;
  mainFile: string;
  engine: Engine;
  draft?: boolean;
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
  const job = queue.then(() => doCompile(req, onStatus));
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
  const bib = detectBib(req.files);
  const driver =
    req.engine === 'xelatex' ? 'xetex_bibtex8_dvipdfmx' : req.engine === 'lualatex' ? 'luahbtex_bibtex8' : 'pdftex_bibtex8';
  let res: CompileResult;
  const run = (level: Level | null) =>
    runner!.compile(files, req.mainFile, bib.bibtex, bib.biber, bib.makeindex, true, 'silent', driver as never, level ? [PKG(level)] : null);
  try {
    const auto = settings.get().texPackages === 'auto';
    let level: Level = auto ? autoLevel() : (settings.get().texPackages as Level);
    res = await run(auto ? level : null);
    while (auto && !res.pdf?.byteLength && MISSING_RE.test(res.log || '') && level !== 'extra') {
      level = LEVELS[LEVELS.indexOf(level) + 1];
      localStorage.setItem(LEVEL_KEY, level);
      onStatus(`Document needs more of TeX Live — fetching the “${level}” bundle (one-time download)…`);
      res = await run(level);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { success: false, log: msg, diagnostics: [{ severity: 'error', message: msg }], durationMs: performance.now() - t0 };
  }
  // The main .log of the last TeX pass is the most useful one.
  const texLogs = (res.logs || []).filter((l) => l.log);
  const mainLog = texLogs.length ? texLogs[texLogs.length - 1].log : res.log;
  const fullLog = mainLog || res.log || '';
  const diagnostics = parseLog(fullLog, req.mainFile);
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
  };
}

/** A pragmatic TeX log parser: tracks the open-file stack via parentheses and extracts errors, warnings and bad boxes. */
export function parseLog(log: string, mainFile: string): Diagnostic[] {
  const out: Diagnostic[] = [];
  // TeX hard-wraps log lines at 79 chars; unwrap the obvious cases.
  const lines = log.split(/\r?\n/);
  const stack: string[] = [];
  const currentFile = () => {
    for (let i = stack.length - 1; i >= 0; i--) if (stack[i]) return normalize(stack[i]);
    return mainFile;
  };
  const normalize = (f: string) => f.replace(/^\.\//, '').replace(/^\/[^ ]*?\/project\//, '');
  const fileRe = /\(((?:\.\/|\/)?[^\s(){}]+\.(?:tex|sty|cls|bbl|aux|ltx|def|cfg|clo|fd|bib|toc|lof|lot|out))/g;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Track file stack: '(' + filename opens, ')' closes.
    let j = 0;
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
      if (/^(Undefined control sequence|LaTeX Error)/.test(message) && ctx[0] && !ctx[0].startsWith('l.')) {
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
