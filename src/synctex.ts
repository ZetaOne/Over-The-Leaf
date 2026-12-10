// Minimal SyncTeX parser for forward (source → PDF) and inverse (PDF → source) search.
// Coordinates in the .synctex file are TeX scaled points measured from the
// top-left of the page; we convert to PDF big points (1bp = 65781.76sp).

const SP_PER_BP = 65781.76;

interface Box {
  kind: string; // '[' vbox, '(' hbox, 'h','v','x','k','g','$'
  input: number;
  line: number;
  page: number;
  x: number; // bp from left
  y: number; // bp from top (baseline)
  w: number;
  h: number;
  d: number;
}

export class SyncTex {
  inputs = new Map<number, string>();
  boxes: Box[] = [];

  static async fromGzip(data: Uint8Array): Promise<SyncTex> {
    let text: string;
    try {
      const ds = new DecompressionStream('gzip');
      text = await new Response(new Blob([data as BlobPart]).stream().pipeThrough(ds)).text();
    } catch {
      text = new TextDecoder().decode(data);
    }
    return new SyncTex(text);
  }

  constructor(text: string) {
    let unit = 1, xOff = 0, yOff = 0, mag = 1000, page = 0;
    const lines = text.split('\n');
    const scale = () => (unit * mag) / 1000 / SP_PER_BP;
    for (const raw of lines) {
      if (!raw) continue;
      const c = raw[0];
      if (raw.startsWith('Input:')) {
        const m = /^Input:(\d+):(.*)$/.exec(raw);
        if (m) this.inputs.set(+m[1], normalizePath(m[2]));
        continue;
      }
      if (raw.startsWith('Unit:')) { unit = +raw.slice(5); continue; }
      if (raw.startsWith('X Offset:')) { xOff = +raw.slice(9); continue; }
      if (raw.startsWith('Y Offset:')) { yOff = +raw.slice(9); continue; }
      if (raw.startsWith('Magnification:')) { mag = +raw.slice(14); continue; }
      if (c === '{') { page = parseInt(raw.slice(1), 10); continue; }
      if ('[(hvxkg$'.includes(c)) {
        const m = /^.(\d+),(\d+)(?::(-?\d+),(-?\d+))?(?::(-?\d+),(-?\d+),(-?\d+))?/.exec(raw);
        if (!m || m[3] === undefined) continue;
        const s = scale();
        this.boxes.push({
          kind: c, input: +m[1], line: +m[2], page,
          x: (+m[3] + xOff) * s, y: (+m[4] + yOff) * s,
          w: m[5] ? +m[5] * s : 0, h: m[6] ? +m[6] * s : 0, d: m[7] ? +m[7] * s : 0,
        });
      }
    }
  }

  private inputFor(file: string): number[] {
    const out: number[] = [];
    for (const [id, p] of this.inputs) if (p === file || p.endsWith('/' + file)) out.push(id);
    return out;
  }

  /** Source line → PDF rectangles (page is 1-based, coordinates in bp from top-left). */
  forward(file: string, line: number): { page: number; x: number; y: number; w: number; h: number }[] {
    const ids = new Set(this.inputFor(file));
    if (!ids.size) return [];
    let best: Box[] = [];
    let bestDelta = Infinity;
    for (const b of this.boxes) {
      if (!ids.has(b.input)) continue;
      const delta = Math.abs(b.line - line) + (b.line < line ? 0 : 0.5);
      if (delta < bestDelta) { bestDelta = delta; best = [b]; }
      else if (delta === bestDelta) best.push(b);
    }
    if (!best.length) return [];
    // Prefer hboxes (lines of text); merge into one rect per page.
    const hb = best.filter((b) => b.kind === '(' && b.w > 0);
    const use = hb.length ? hb : best;
    const byPage = new Map<number, Box[]>();
    for (const b of use) byPage.set(b.page, [...(byPage.get(b.page) || []), b]);
    return [...byPage.entries()].map(([page, bs]) => {
      const x0 = Math.min(...bs.map((b) => b.x));
      const x1 = Math.max(...bs.map((b) => b.x + (b.w || 20)));
      const y0 = Math.min(...bs.map((b) => b.y - (b.h || 10)));
      const y1 = Math.max(...bs.map((b) => b.y + b.d));
      return { page, x: x0, y: y0, w: x1 - x0, h: Math.max(y1 - y0, 8) };
    });
  }

  /** PDF point (1-based page, bp from top-left) → source location. */
  inverse(page: number, x: number, y: number): { file: string; line: number } | null {
    let best: Box | null = null;
    let bestScore = Infinity;
    for (const b of this.boxes) {
      if (b.page !== page) continue;
      const file = this.inputs.get(b.input);
      if (!file || file.startsWith('/texlive')) continue;
      let score: number;
      if (b.kind === '(' || b.kind === '[') {
        // A line of text (a short hbox) also counts a few bp above and below it: double-clicks between lines,
        // or just under the baseline, should pick that line rather than the whole page or environment around it.
        const pad = b.kind === '(' && b.h + b.d < 30 ? 5 : 0;
        const inside = x >= b.x && x <= b.x + b.w && y >= b.y - b.h - pad && y <= b.y + b.d + pad;
        if (!inside) continue;
        const off = y < b.y - b.h ? b.y - b.h - y : y > b.y + b.d ? y - b.y - b.d : 0;
        score = b.w * (b.h + b.d + 2 * off) * (b.kind === '[' ? 4 : 1); // smallest enclosing box wins
      } else {
        const dy = Math.abs(y - b.y), dx = x - b.x;
        if (dy > 14) continue;
        score = dy * 1000 + Math.abs(dx) + 1e7; // only used if no box encloses the point
      }
      if (score < bestScore) { bestScore = score; best = b; }
    }
    if (!best) return null;
    // Within the chosen box, refine to the nearest glyph/glue record on the same baseline.
    if (best.kind === '(') {
      let ref: Box | null = null, rd = Infinity;
      for (const b of this.boxes) {
        if (b.page !== page || b.input === undefined || '(['.includes(b.kind)) continue;
        if (Math.abs(b.y - best.y) > 1 || b.x < best.x - 1 || b.x > best.x + best.w + 1) continue;
        const d = Math.abs(b.x - x);
        const f = this.inputs.get(b.input);
        if (f && !f.startsWith('/texlive') && d < rd) { rd = d; ref = b; }
      }
      if (ref) best = ref;
    }
    return { file: this.inputs.get(best.input)!, line: best.line };
  }
}

function normalizePath(p: string) {
  return p.replace(/^.*?\/project_dir\//, '').replace(/^(\.\/)+/, '').replace(/\/\.\//g, '/');
}
