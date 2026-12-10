// Typst compilation in a Web Worker, using the official Typst compiler built for
// WebAssembly (typst.ts, Apache-2.0). Sources stay in memory on this machine; only
// @preview packages (Typst Universe) and, if not self-hosted, fonts are fetched.
import { createTypstCompiler, type TypstCompiler } from '@myriaddreamin/typst.ts/compiler';
import { loadFonts, withAccessModel, withPackageRegistry } from '@myriaddreamin/typst.ts/options.init';
import { MemoryAccessModel } from '@myriaddreamin/typst.ts/fs/memory';
import { FetchPackageRegistry } from '@myriaddreamin/typst.ts/fs/package';
import wasmUrl from '@myriaddreamin/typst-ts-web-compiler/wasm?url';
import { instrument, POSITIONS, POSITIONS_SELECTOR } from './typst-sync';

/** sync: compile an instrumented copy and return marker positions instead of a PDF (see typst-sync.ts). */
export interface TypstJob { id: number; files: Record<string, string | Uint8Array>; mainFile: string; fontBase: string; sync?: boolean; preview?: string }
export interface TypstDiag { severity: string; path: string; range: string; message: string; package?: string }
export interface TypstResult { id: number; pdf?: Uint8Array; diagnostics: TypstDiag[]; error?: string; ms: number; points?: unknown }

let compiler: TypstCompiler | null = null;
let ready: Promise<void> | null = null;
let shadowed = new Set<string>();

const CDN = { text: 'https://cdn.jsdelivr.net/gh/typst/typst-assets@v0.13.1/files/fonts/', _: 'https://cdn.jsdelivr.net/gh/typst/typst-dev-assets@v0.13.1/files/fonts/' };

async function init(fontBase: string) {
  // Prefer fonts hosted with the app (npm run typst-fonts); fall back to the CDN.
  const local = await fetch(`${fontBase}manifest.json`).then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r.json() : null)).catch(() => null) as string[] | null;
  const am = new MemoryAccessModel();
  const c = createTypstCompiler();
  await c.init({
    getModule: () => wasmUrl,
    beforeBuild: [
      local ? loadFonts(local.map((f) => fontBase + f), { assets: false }) : loadFonts([], { assets: ['text'], assetUrlPrefix: CDN }),
      withAccessModel(am),
      withPackageRegistry(new FetchPackageRegistry(am)),
    ],
  });
  compiler = c;
}

// One job at a time: they share one compiler, and a job waiting on a package download must not
// let another (the instrumented sync copy, a maths snippet) change the sources under it.
let chain: Promise<void> = Promise.resolve();
self.onmessage = (ev: MessageEvent<TypstJob>) => { chain = chain.then(() => handle(ev)).catch(() => {}); };

async function handle(ev: MessageEvent<TypstJob>) {
  const job = ev.data;
  const t0 = performance.now();
  try {
    ready ??= init(job.fontBase);
    await ready;
    const c = compiler!;
    if (job.preview !== undefined) {
      // A small standalone document (the maths preview): leave the project's files as they are.
      c.addSource('/' + job.mainFile, job.preview);
      const res = await c.compile({ mainFilePath: '/' + job.mainFile, format: 1, diagnostics: 'full' });
      const out: TypstResult = { id: job.id, pdf: res.result, diagnostics: (res.diagnostics || []) as TypstDiag[], ms: performance.now() - t0 };
      (self as unknown as Worker).postMessage(out, out.pdf ? [out.pdf.buffer] : []);
      return;
    }
    const next = new Set<string>();
    for (const [path, content] of Object.entries(job.files)) {
      if (path.startsWith('.overtheleaf/') || path.startsWith('.git/')) continue;
      const abs = '/' + path;
      next.add(abs);
      if (typeof content === 'string') c.addSource(abs, job.sync && path.endsWith('.typ') ? instrument(content, path) + (path === job.mainFile ? POSITIONS : '') : content);
      else c.mapShadow(abs, content);
    }
    for (const p of shadowed) if (!next.has(p)) c.unmapShadow(p);
    shadowed = next;
    if (job.sync) {
      // Compile and query the same snapshot (compiler.query alone would query an uncompiled one).
      type World = { compile(o: object): Promise<{ diagnostics?: TypstDiag[] } | undefined>; query(o: object): Promise<unknown> };
      const points = await (c as unknown as { runWithWorld(o: object, cb: (w: World) => Promise<unknown>): Promise<unknown> })
        .runWithWorld({ mainFilePath: '/' + job.mainFile }, async (w) => {
          // Return (not throw) the failure: typst.ts frees the snapshot only when the callback returns.
          const errs = ((await w.compile({ diagnostics: 'full' }))?.diagnostics || []).filter((d) => /error/i.test(d.severity));
          if (errs.length) return { failed: 'instrumented copy did not compile: ' + errs.map((d) => `${d.path}:${d.range} ${d.message}`).slice(0, 2).join('; ') };
          try { return await w.query({ selector: POSITIONS_SELECTOR, field: 'value' }); } catch (e) { return { failed: e instanceof Error ? e.message : String(e) }; }
        });
      if (points && typeof points === 'object' && 'failed' in (points as object)) throw new Error((points as { failed: string }).failed);
      (self as unknown as Worker).postMessage({ id: job.id, diagnostics: [], points, ms: performance.now() - t0 } satisfies TypstResult);
      return;
    }
    const res = await c.compile({ mainFilePath: '/' + job.mainFile, format: 1 /* pdf */, diagnostics: 'full' });
    const out: TypstResult = { id: job.id, pdf: res.result, diagnostics: (res.diagnostics || []) as TypstDiag[], ms: performance.now() - t0 };
    (self as unknown as Worker).postMessage(out, out.pdf ? [out.pdf.buffer] : []);
  } catch (e) {
    ready = compiler ? ready : null;
    (self as unknown as Worker).postMessage({ id: job.id, diagnostics: [], error: e instanceof Error ? e.message : String(e), ms: performance.now() - t0 } satisfies TypstResult);
  }
}
