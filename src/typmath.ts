// Typst maths rendered by the Typst compiler itself (so the preview matches the PDF exactly):
// the formula is compiled as a tiny page and drawn with pdf.js into an image.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { compileTypstSnippet } from './typst';

pdfjs.GlobalWorkerOptions.workerSrc ||= workerUrl;

const cache = new Map<string, string | null>();
const CSS_SCALE = 96 / 72;

/** The document's own single-line #import and #let definitions, so formulas that use them render. */
export function typPreamble(doc: string): string {
  const out: string[] = [];
  for (const line of doc.split('\n')) {
    if (!/^#(import|let)\b/.test(line)) continue;
    let d = 0;
    for (const c of line.replace(/"(\\.|[^"\\])*"/g, '')) { if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; }
    if (d === 0) out.push(line);
  }
  return out.join('\n');
}

/** A PNG data URL of the formula, or null if it doesn't compile. Cached by source. */
export async function typstMathImage(body: string, display: boolean, color: string, preamble: string): Promise<string | null> {
  const src = `${preamble}\n#set page(width: auto, height: auto, margin: (x: 3pt, y: 3pt), fill: none)\n#set text(size: 12pt, fill: rgb("${color}"))\n${display ? `$ ${body.trim()} $` : `$${body}$`}\n`;
  if (cache.has(src)) return cache.get(src)!;
  const pdf = await compileTypstSnippet(src);
  let url: string | null = null;
  if (pdf) {
    try {
      const task = pdfjs.getDocument({ data: pdf });
      try {
      const doc = await task.promise;
      const page = await doc.getPage(1);
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const vp = page.getViewport({ scale: CSS_SCALE * dpr });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
      await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport: vp, background: 'rgba(0,0,0,0)' } as never).promise;
      url = canvas.toDataURL('image/png');
      } finally { void task.destroy(); } // the whole document, not only its pages, or each preview stays in the pdf.js worker
    } catch { url = null; }
  }
  if (cache.size > 200) cache.delete(cache.keys().next().value!);
  cache.set(src, url);
  return url;
}

/** Device-independent CSS size of an image made by typstMathImage. */
export const imageCssScale = () => Math.max(1, window.devicePixelRatio || 1);
