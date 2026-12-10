import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, PDFPageProxy, PDFDocumentLoadingTask } from 'pdfjs-dist';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type ZoomMode = 'fit-width' | 'fit-page' | number;

interface PageSlot {
  el: HTMLDivElement;
  canvas: HTMLCanvasElement;
  textLayer: HTMLDivElement;
  page?: PDFPageProxy;
  renderedScale?: number;
  width: number; // bp, as displayed (after the page's /Rotate)
  height: number;
  /** The page at scale 1, to convert between the displayed page and unrotated page coordinates. */
  vp: ReturnType<PDFPageProxy['getViewport']>;
}

// SyncTeX and Typst positions are in the page's own (unrotated) coordinates from its top-left corner, in bp;
// the page is shown rotated when it has /Rotate (landscape pages from pdflscape). These convert between the two.
type Viewport = PageSlot['vp'];
function toDisplay(vp: Viewport, r: { x: number; y: number; w: number; h: number }) {
  const [vx, , , vy1] = vp.viewBox;
  const [ax, ay] = vp.convertToViewportPoint(r.x + vx, vy1 - r.y);
  const [bx, by] = vp.convertToViewportPoint(r.x + r.w + vx, vy1 - r.y - r.h);
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
}
function toPage(vp: Viewport, x: number, y: number): [number, number] {
  const [px, py] = vp.convertToPdfPoint(x, y);
  return [px - vp.viewBox[0], vp.viewBox[3] - py];
}

export class PdfView {
  private doc: PDFDocumentProxy | null = null;
  private task: PDFDocumentLoadingTask | null = null;
  private pages: PageSlot[] = [];
  private zoom: ZoomMode = 'fit-width';
  private scale = 1;
  private observer: IntersectionObserver;
  private renderToken = 0;
  onInverseSearch: (page: number, x: number, y: number) => void = () => {};
  onZoomChange: (label: string) => void = () => {};

  constructor(public container: HTMLElement) {
    container.classList.add('pdf-scroll');
    this.observer = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) this.renderPage(+(e.target as HTMLElement).dataset.page!);
    }, { root: container, rootMargin: '600px 0px' });
    new ResizeObserver(() => { if (typeof this.zoom !== 'number') this.relayout(); }).observe(container);
    container.addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      this.setZoom(Math.min(5, Math.max(0.25, this.scale * (e.deltaY < 0 ? 1.1 : 0.9))));
    }, { passive: false });
  }

  get pageCount() { return this.doc?.numPages || 0; }

  async load(data: Uint8Array) {
    const token = ++this.renderToken;
    // Keep reading position across recompiles.
    const c = this.container;
    const ratio = c.scrollHeight > c.clientHeight ? c.scrollTop / (c.scrollHeight - c.clientHeight) : 0;
    const left = c.scrollLeft;
    const task = pdfjs.getDocument({ data: data.slice() });
    const doc = await task.promise;
    if (token !== this.renderToken) { task.destroy(); return; }
    const slots: PageSlot[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      const el = document.createElement('div');
      el.className = 'pdf-page';
      el.dataset.page = String(i);
      const canvas = document.createElement('canvas');
      const textLayer = document.createElement('div');
      textLayer.className = 'textLayer';
      el.append(canvas, textLayer);
      el.addEventListener('dblclick', (e) => {
        const r = el.getBoundingClientRect();
        const [x, y] = toPage(vp, (e.clientX - r.left) / this.scale, (e.clientY - r.top) / this.scale);
        this.onInverseSearch(i, x, y);
      });
      slots.push({ el, canvas, textLayer, page, width: vp.width, height: vp.height, vp });
    }
    // A newer PDF arrived while this one's pages were being read: drop this one (it was never shown).
    if (token !== this.renderToken) { task.destroy(); return; }
    const oldTask = this.task;
    this.doc = doc;
    this.task = task;
    this.observer.disconnect();
    this.pages = slots;
    c.replaceChildren(...slots.map((s) => s.el));
    this.relayout();
    for (const s of slots) this.observer.observe(s.el);
    c.scrollTop = ratio * (c.scrollHeight - c.clientHeight);
    c.scrollLeft = left;
    oldTask?.destroy();
  }

  clear() {
    this.task?.destroy();
    this.task = null;
    this.doc = null;
    this.pages = [];
    this.container.replaceChildren();
  }

  setZoom(z: ZoomMode) {
    const c = this.container;
    const center = (c.scrollTop + c.clientHeight / 2) / (c.scrollHeight || 1);
    this.zoom = z;
    this.relayout();
    c.scrollTop = center * c.scrollHeight - c.clientHeight / 2;
  }

  zoomBy(f: number) { this.setZoom(Math.min(5, Math.max(0.25, this.scale * f))); }

  private relayout() {
    if (!this.pages.length) return;
    const first = this.pages[0];
    const avail = this.container.clientWidth - 32;
    if (this.zoom === 'fit-width') this.scale = avail / first.width;
    else if (this.zoom === 'fit-page') this.scale = Math.min(avail / first.width, (this.container.clientHeight - 24) / first.height);
    else this.scale = this.zoom;
    this.scale = Math.max(0.1, this.scale);
    for (const s of this.pages) {
      s.el.style.width = `${s.width * this.scale}px`;
      s.el.style.height = `${s.height * this.scale}px`;
      s.el.style.setProperty('--scale-factor', String(this.scale));
    }
    this.onZoomChange(`${Math.round(this.scale * 100)}%`);
    // Re-render visible pages at the new scale.
    const top = this.container.scrollTop, bottom = top + this.container.clientHeight;
    this.pages.forEach((s, i) => {
      const y = s.el.offsetTop;
      if (y + s.el.offsetHeight > top - 600 && y < bottom + 600) this.renderPage(i + 1);
    });
  }

  private async renderPage(n: number) {
    const s = this.pages[n - 1];
    if (!s?.page || s.renderedScale === this.scale) return;
    const scale = this.scale;
    s.renderedScale = scale;
    const dpr = window.devicePixelRatio || 1;
    const vp = s.page.getViewport({ scale: scale * dpr });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    canvas.style.width = `${s.width * scale}px`;
    canvas.style.height = `${s.height * scale}px`;
    try {
      await s.page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport: vp } as never).promise;
    } catch { return; }
    if (s.renderedScale !== scale) return;
    s.el.replaceChild(canvas, s.canvas);
    s.canvas = canvas;
    // Text layer: selectable / searchable text.
    try {
      const tl = document.createElement('div');
      tl.className = 'textLayer';
      const textLayer = new pdfjs.TextLayer({
        textContentSource: s.page.streamTextContent(),
        container: tl,
        viewport: s.page.getViewport({ scale }),
      });
      await textLayer.render();
      s.el.replaceChild(tl, s.textLayer);
      s.textLayer = tl;
    } catch { /* text layer is optional */ }
  }

  /** Highlight rectangles (bp, from top-left) and scroll the first into view. */
  highlight(rects: { page: number; x: number; y: number; w: number; h: number }[]) {
    if (!rects.length) return;
    this.container.querySelectorAll('.synctex-mark').forEach((e) => e.remove());
    for (const r of rects) {
      const slot = this.pages[r.page - 1];
      if (!slot) continue;
      const m = document.createElement('div');
      m.className = 'synctex-mark';
      const d = toDisplay(slot.vp, r);
      Object.assign(m.style, {
        left: `${d.x * this.scale - 4}px`, top: `${d.y * this.scale - 3}px`,
        width: `${d.w * this.scale + 8}px`, height: `${d.h * this.scale + 6}px`,
      });
      slot.el.appendChild(m);
      setTimeout(() => m.remove(), 2500);
    }
    const r = rects[0];
    const slot = this.pages[r.page - 1];
    if (slot) {
      this.container.scrollTo({ top: slot.el.offsetTop + toDisplay(slot.vp, r).y * this.scale - this.container.clientHeight / 3, behavior: 'smooth' });
    }
  }

  /** Text items of a page in top-left bp coordinates (used for Typst, which has no SyncTeX). */
  private async items(pageNo: number) {
    const slot = this.pages[pageNo - 1];
    if (!slot?.page) return [];
    const tc = await slot.page.getTextContent();
    return tc.items.flatMap((it) => ('str' in it && it.str.trim() ? [{
      str: it.str, x: it.transform[4] - slot.vp.viewBox[0], y: slot.vp.viewBox[3] - it.transform[5] - (it.height || 10), w: it.width, h: it.height || 10,
    }] : []));
  }

  /** The line of text nearest to a point (bp, top-left origin). */
  async textAt(pageNo: number, x: number, y: number): Promise<string> {
    const items = await this.items(pageNo);
    if (!items.length) return '';
    const dist = (i: (typeof items)[number]) => Math.abs(i.y + i.h / 2 - y) * 4 + (x < i.x ? i.x - x : x > i.x + i.w ? x - i.x - i.w : 0);
    const best = items.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    return items.filter((i) => Math.abs(i.y - best.y) < best.h * 0.6).sort((a, b) => a.x - b.x).map((i) => i.str).join(' ');
  }

  /** The text line that starts at (or nearest after) a point, as one rectangle: snaps a Typst
   *  sync marker (which sits at the start of a source line) onto the text it belongs to. */
  async lineRect(pageNo: number, x: number, y: number): Promise<{ page: number; x: number; y: number; w: number; h: number } | null> {
    const items = await this.items(pageNo);
    if (!items.length) return null;
    const dist = (i: (typeof items)[number]) => {
      const dy = y < i.y - 3 ? i.y - y : y > i.y + i.h + 3 ? y - i.y - i.h : 0; // marker within the item's line box?
      const dx = i.x + i.w < x - 2 ? x - i.x - i.w + 50 : Math.max(0, i.x - x); // prefer text starting at/after the marker
      return dy * 6 + dx;
    };
    const best = items.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    if (dist(best) > 400) return null;
    const line = items.filter((i) => Math.abs(i.y - best.y) < best.h * 0.6 && i.x + i.w >= best.x - 1);
    const x0 = Math.min(...line.map((i) => i.x)), x1 = Math.max(...line.map((i) => i.x + i.w));
    const y0 = Math.min(...line.map((i) => i.y)), y1 = Math.max(...line.map((i) => i.y + i.h));
    return { page: pageNo, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  /** Find a phrase in the PDF text; returns the matching item's rectangle. */
  async findText(phrase: string): Promise<{ page: number; x: number; y: number; w: number; h: number } | null> {
    const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const want = norm(phrase);
    if (want.length < 3) return null;
    for (let p = 1; p <= this.pages.length; p++) {
      for (const it of await this.items(p)) {
        const n = norm(it.str);
        if (n.length >= 3 && (n.includes(want) || (want.includes(n) && n.length >= Math.min(12, want.length)))) return { page: p, x: it.x, y: it.y, w: it.w, h: it.h };
      }
    }
    return null;
  }

  /** Current page in view (1-based). */
  currentPage(): number {
    const mid = this.container.scrollTop + this.container.clientHeight / 2;
    for (let i = 0; i < this.pages.length; i++) {
      const el = this.pages[i].el;
      if (el.offsetTop + el.offsetHeight >= mid) return i + 1;
    }
    return this.pages.length;
  }

  goToPage(n: number) {
    const s = this.pages[n - 1];
    if (s) this.container.scrollTo({ top: s.el.offsetTop - 8 });
  }
}

/** Render page 1 of a PDF to a PNG data URL (used for template thumbnails). */
export async function firstPagePng(data: Uint8Array, width = 400): Promise<string> {
  const task = pdfjs.getDocument({ data: data.slice() });
  try {
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport: vp } as never).promise;
  return canvas.toDataURL('image/png');
  } finally { void task.destroy(); }
}
