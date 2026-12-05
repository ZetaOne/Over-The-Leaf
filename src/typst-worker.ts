// Typst compilation in a Web Worker, using the official Typst compiler built for
// WebAssembly (typst.ts, Apache-2.0). Sources stay in memory on this machine; only
// @preview packages (Typst Universe) and, if not self-hosted, fonts are fetched.
import { createTypstCompiler, type TypstCompiler } from '@myriaddreamin/typst.ts/compiler';
import { loadFonts, withAccessModel, withPackageRegistry } from '@myriaddreamin/typst.ts/options.init';
import { MemoryAccessModel } from '@myriaddreamin/typst.ts/fs/memory';
import { FetchPackageRegistry } from '@myriaddreamin/typst.ts/fs/package';
import wasmUrl from '@myriaddreamin/typst-ts-web-compiler/wasm?url';

export interface TypstJob { id: number; files: Record<string, string | Uint8Array>; mainFile: string; fontBase: string }
export interface TypstDiag { severity: string; path: string; range: string; message: string; package?: string }
export interface TypstResult { id: number; pdf?: Uint8Array; diagnostics: TypstDiag[]; error?: string; ms: number }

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

self.onmessage = async (ev: MessageEvent<TypstJob>) => {
  const job = ev.data;
  const t0 = performance.now();
  try {
    ready ??= init(job.fontBase);
    await ready;
    const c = compiler!;
    const next = new Set<string>();
    for (const [path, content] of Object.entries(job.files)) {
      if (path.startsWith('.overtheleaf/') || path.startsWith('.git/')) continue;
      const abs = '/' + path;
      next.add(abs);
      if (typeof content === 'string') c.addSource(abs, content);
      else c.mapShadow(abs, content);
    }
    for (const p of shadowed) if (!next.has(p)) c.unmapShadow(p);
    shadowed = next;
    const res = await c.compile({ mainFilePath: '/' + job.mainFile, format: 1 /* pdf */, diagnostics: 'full' });
    const out: TypstResult = { id: job.id, pdf: res.result, diagnostics: (res.diagnostics || []) as TypstDiag[], ms: performance.now() - t0 };
    (self as unknown as Worker).postMessage(out, out.pdf ? [out.pdf.buffer] : []);
  } catch (e) {
    ready = compiler ? ready : null;
    (self as unknown as Worker).postMessage({ id: job.id, diagnostics: [], error: e instanceof Error ? e.message : String(e), ms: performance.now() - t0 } satisfies TypstResult);
  }
};
