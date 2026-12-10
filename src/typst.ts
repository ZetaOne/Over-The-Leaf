// Main-thread side of Typst compilation: owns the worker and maps results to the
// same CompileOutput shape the LaTeX engine produces, so the UI treats both alike.
import type { CompileOutput, Diagnostic } from './compiler';
import type { FileContent } from './store';
import type { TypstJob, TypstResult } from './typst-worker';
import { parsePoints, type SyncPoint } from './typst-sync';

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, (r: TypstResult) => void>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./typst-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<TypstResult>) => { pending.get(e.data.id)?.(e.data); pending.delete(e.data.id); };
    worker.onerror = (e) => { for (const [id, cb] of pending) cb({ id, diagnostics: [], error: e.message || 'Typst worker crashed', ms: 0 }); pending.clear(); worker?.terminate(); worker = null; };
  }
  return worker;
}

/** Typst positions are "line:col-line:col" (0-based); report 1-based lines like TeX. */
function toDiag(d: TypstResult['diagnostics'][number]): Diagnostic {
  const m = /^(\d+):(\d+)/.exec(d.range || '');
  return {
    severity: d.severity === 'Error' || d.severity === 'error' ? 'error' : 'warning',
    file: d.package ? `${d.package}/${d.path.replace(/^\//, '')}` : d.path.replace(/^\//, ''),
    line: m ? Number(m[1]) + 1 : undefined,
    message: d.message,
  };
}

export async function compileTypst(files: Record<string, FileContent>, mainFile: string): Promise<CompileOutput> {
  const id = ++seq;
  const plain: Record<string, string | Uint8Array> = {};
  for (const [p, c] of Object.entries(files)) plain[p] = c as string | Uint8Array;
  const job: TypstJob = { id, files: plain, mainFile, fontBase: new URL(`${import.meta.env.BASE_URL}typst-fonts/`, location.href).href };
  const res = await new Promise<TypstResult>((resolve) => { pending.set(id, resolve); getWorker().postMessage(job); });
  if (res.error) {
    return { success: false, log: res.error, diagnostics: [{ severity: 'error', message: `Typst: ${res.error}` }], durationMs: res.ms };
  }
  const diagnostics = res.diagnostics.map(toDiag);
  const success = !!res.pdf?.byteLength;
  const log = [
    `Typst (WebAssembly) — ${mainFile} — ${success ? 'compiled' : 'failed'} in ${Math.round(res.ms)} ms`,
    ...diagnostics.map((d) => `${d.severity}: ${d.file ?? ''}${d.line ? `:${d.line}` : ''}: ${d.message}`),
  ].join('\n');
  if (!success && !diagnostics.some((d) => d.severity === 'error')) diagnostics.unshift({ severity: 'error', message: 'Typst produced no PDF.' });
  return { success, pdf: res.pdf, log, diagnostics, durationMs: res.ms };
}

export const isTypstProject = (engine: string, mainFile: string) => engine === 'typst' || mainFile.endsWith('.typ');

/** Where every markup line of the sources lands in the PDF (for exact PDF ↔ source jumps). Empty if the
 *  instrumented copy doesn't compile, in which case callers fall back to matching text. */
export async function typstSyncPoints(files: Record<string, FileContent>, mainFile: string): Promise<SyncPoint[]> {
  const id = ++seq;
  const plain: Record<string, string | Uint8Array> = {};
  for (const [p, c] of Object.entries(files)) plain[p] = c as string | Uint8Array;
  const job: TypstJob = { id, files: plain, mainFile, sync: true, fontBase: new URL(`${import.meta.env.BASE_URL}typst-fonts/`, location.href).href };
  const res = await new Promise<TypstResult>((resolve) => { pending.set(id, resolve); getWorker().postMessage(job); });
  if (res.error) { console.debug('[typst-sync] falling back to text matching:', res.error); return []; }
  try { return parsePoints(typeof res.points === 'string' ? JSON.parse(res.points) : res.points); } catch { return []; }
}

/** Compile a small standalone Typst document (used for the maths preview); the PDF, or null on errors. */
export async function compileTypstSnippet(source: string): Promise<Uint8Array | null> {
  const id = ++seq;
  const job: TypstJob = { id, files: {}, mainFile: '.otl-math-preview.typ', preview: source, fontBase: new URL(`${import.meta.env.BASE_URL}typst-fonts/`, location.href).href };
  const res = await new Promise<TypstResult>((resolve) => { pending.set(id, resolve); getWorker().postMessage(job); });
  return !res.error && res.pdf?.byteLength && !res.diagnostics.some((d) => /error/i.test(d.severity)) ? res.pdf : null;
}
