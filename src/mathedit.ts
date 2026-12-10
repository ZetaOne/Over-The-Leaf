// A click-to-edit equation editor: MathLive (MIT, runs entirely in the browser, no account or
// network) in a small floating panel. The document stays LaTeX (or Typst): the formula is loaded
// into the editor and written back as source when you press Done or Enter.
import type { MathfieldElement, VirtualKeyboardLayout } from 'mathlive';

export interface MathEditOptions {
  /** Starting formula, as LaTeX. */
  latex: string;
  display: boolean;
  /** Screen rectangle to place the panel near. */
  near: { left: number; top: number; bottom: number };
  /** Offer the inline/display choice (new formulas only). */
  chooseDisplay?: boolean;
  /** Called with the edited LaTeX (and the display choice). */
  onDone(latex: string, display: boolean): void;
  onClose?(): void;
}

let loading: Promise<typeof import('mathlive')> | null = null;

/** Science keyboards next to MathLive's own (numbers, symbols, letters, Greek). */
const key = (latex: string, label?: string, tooltip?: string) => ({ latex, insert: latex, ...(label ? { label } : {}), ...(tooltip ? { tooltip } : {}) });
const LAYOUTS: VirtualKeyboardLayout[] = [
  {
    label: 'Calculus', tooltip: 'Derivatives, integrals, limits, series',
    rows: [
      [key('\\frac{\\mathrm{d}#@}{\\mathrm{d}#?}', 'd/dx', 'derivative'), key('\\frac{\\partial #@}{\\partial #?}', '∂/∂x', 'partial derivative'), key('\\frac{\\mathrm{d}^2#@}{\\mathrm{d}#?^2}', 'd²/dx²'), key("#@'", "f′"), key('\\dot{#@}'), key('\\ddot{#@}'), key('\\nabla'), key('\\nabla^2', '∇²', 'Laplacian')],
      [key('\\int_{#?}^{#?}#@\\,\\mathrm{d}#?', '∫ₐᵇ dx'), key('\\iint'), key('\\iiint'), key('\\oint'), key('\\lim_{#?\\to#?}', 'lim'), key('\\sum_{#?}^{#?}'), key('\\prod_{#?}^{#?}'), key('\\infty')],
      [key('\\to'), key('\\mapsto'), key('\\approx'), key('\\sim'), key('\\propto'), key('\\mathcal{O}(#?)', 'O(·)', 'big O'), key('\\left.#@\\right|_{#?}', 'f|ₓ', 'evaluated at'), key('\\partial')],
    ],
  },
  {
    label: 'Algebra', tooltip: 'Matrices, vectors, sets, logic',
    rows: [
      [key('\\begin{pmatrix}#? & #?\\\\ #? & #?\\end{pmatrix}', '(▦)', 'matrix'), key('\\begin{bmatrix}#? & #?\\\\ #? & #?\\end{bmatrix}', '[▦]'), key('\\begin{vmatrix}#? & #?\\\\ #? & #?\\end{vmatrix}', '|▦|', 'determinant'), key('#@^{\\top}', 'Aᵀ', 'transpose'), key('#@^{-1}', 'A⁻¹', 'inverse'), key('\\det'), key('\\operatorname{tr}', 'tr'), key('\\mathbf{#?}', '𝐯', 'bold vector')],
      [key('\\vec{#@}'), key('\\hat{#@}'), key('\\lVert #? \\rVert', '‖x‖', 'norm'), key('\\langle #?, #? \\rangle', '⟨a,b⟩', 'inner product'), key('\\cdot'), key('\\times'), key('\\otimes'), key('\\oplus')],
      [key('\\in'), key('\\notin'), key('\\subseteq'), key('\\cup'), key('\\cap'), key('\\forall'), key('\\exists'), key('\\Rightarrow'), key('\\Leftrightarrow'), key('\\mathbb{R}')],
    ],
  },
  {
    label: 'Physics', tooltip: 'Quantum, vectors, constants, units',
    rows: [
      [key('\\hbar'), key('\\langle #? |', '⟨ψ|', 'bra'), key('| #? \\rangle', '|ψ⟩', 'ket'), key('\\langle #? | #? \\rangle', '⟨φ|ψ⟩', 'bra-ket'), key('\\langle #? \\rangle', '⟨A⟩', 'expectation value'), key('\\hat{H}', 'Ĥ', 'Hamiltonian'), key('[#?, #?]', '[A,B]', 'commutator'), key('#@^{\\dagger}', 'A†')],
      [key('\\nabla\\cdot', '∇·', 'divergence'), key('\\nabla\\times', '∇×', 'curl'), key('\\epsilon_0'), key('\\mu_0'), key('k_{\\mathrm{B}}', 'k_B', 'Boltzmann'), key('N_{\\mathrm{A}}', 'N_A', 'Avogadro'), key('\\Delta'), key('\\omega')],
      [key('\\,\\mathrm{m}', 'm'), key('\\,\\mathrm{kg}', 'kg'), key('\\,\\mathrm{s}', 's'), key('\\,\\mathrm{K}', 'K'), key('\\,\\mathrm{J}', 'J'), key('\\,\\mathrm{eV}', 'eV'), key('\\,\\mathrm{m\\,s^{-1}}', 'm/s'), key('^{\\circ}\\mathrm{C}', '°C'), key('\\,\\Omega', 'Ω')],
    ],
  },
  {
    label: 'Statistics', tooltip: 'Probability and statistics',
    rows: [
      [key('\\mathbb{E}[#?]', 'E[X]', 'expectation'), key('\\operatorname{Var}(#?)', 'Var'), key('\\operatorname{Cov}(#?, #?)', 'Cov'), key('P(#?)', 'P(A)'), key('P(#? \\mid #?)', 'P(A|B)', 'conditional'), key('\\binom{#?}{#?}'), key('#?!', 'n!')],
      [key('\\bar{#@}', 'x̄', 'mean'), key('\\hat{#@}', 'β̂', 'estimate'), key('\\sigma^2', 'σ²'), key('\\mathcal{N}(#?, #?)', '𝒩(μ,σ²)', 'normal distribution'), key('\\sim'), key('\\chi^2', 'χ²'), key('\\sqrt{#?}'), key('\\pm')],
    ],
  },
];

async function load() {
  loading ??= (async () => {
    // KaTeX's stylesheet provides the fonts MathLive uses (same KaTeX_* families), so nothing is fetched.
    await import('katex/dist/katex.min.css');
    const ml = await import('mathlive');
    ml.MathfieldElement.fontsDirectory = null;
    ml.MathfieldElement.soundsDirectory = null;
    ml.MathfieldElement.keypressSound = null;
    ml.MathfieldElement.plonkSound = null;
    const kb = window.mathVirtualKeyboard;
    if (kb) kb.layouts = ['numeric', 'symbols', 'alphabetic', 'greek', ...LAYOUTS];
    return ml;
  })();
  return loading;
}

let open: { close(): void } | null = null;

/** Show the equation editor; resolves once it is on screen. */
let openSeq = 0;
export async function openMathEditor(o: MathEditOptions): Promise<void> {
  open?.close();
  const seq = ++openSeq;
  await load();
  // Asked twice while MathLive was loading: only the latest one opens.
  if (seq !== openSeq) return;
  open?.close();
  const panel = document.createElement('div');
  panel.className = 'math-editor';
  panel.innerHTML = `<div class="me-head"><span class="me-title">Equation editor</span><span class="me-hint">Type maths as you'd say it: “sqrt”, “alpha”, “/” for a fraction, “^” to raise. Enter to finish, Esc to cancel.</span></div>`;
  const mf = document.createElement('math-field') as MathfieldElement;
  mf.className = 'me-field';
  mf.setAttribute('math-virtual-keyboard-policy', 'manual');
  mf.smartFence = true;
  mf.value = o.latex;
  const src = document.createElement('code');
  src.className = 'me-src';
  src.textContent = o.latex;
  const row = document.createElement('div');
  row.className = 'me-row';
  let display = o.display;
  if (o.chooseDisplay) {
    const seg = document.createElement('div');
    seg.className = 'me-seg';
    for (const [d, label] of [[false, 'In the text'], [true, 'On its own line']] as const) {
      const b = document.createElement('button');
      b.textContent = label;
      b.className = d === display ? 'on' : '';
      b.onmousedown = (e) => e.preventDefault(); // keep focus in the field, or its blur "change" would finish the edit
      b.onclick = () => { display = d; seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); mf.focus(); };
      seg.append(b);
    }
    row.append(seg);
  }
  const kbBtn = document.createElement('button');
  kbBtn.className = 'btn small-btn';
  kbBtn.textContent = '⌨ Keyboard';
  kbBtn.title = 'On-screen keyboard: numbers, symbols, Greek, calculus, algebra, physics, statistics';
  kbBtn.onmousedown = (e) => e.preventDefault();
  kbBtn.onclick = () => {
    const kb = window.mathVirtualKeyboard;
    mf.focus();
    if (kb.visible) { kb.hide(); return; }
    kb.show();
    // Keep the panel above the keyboard.
    setTimeout(() => {
      const kh = kb.boundingRect?.height || 0, r = panel.getBoundingClientRect();
      if (kh && r.bottom > window.innerHeight - kh - 8) panel.style.top = `${Math.max(8, window.innerHeight - kh - r.height - 8)}px`;
    }, 350);
  };
  const spacer = document.createElement('span');
  spacer.className = 'grow';
  const cancel = document.createElement('button');
  cancel.className = 'btn';
  cancel.textContent = 'Cancel';
  const done = document.createElement('button');
  done.className = 'btn primary';
  done.textContent = 'Done';
  // Pressing a button must not take the focus from the field first: MathLive sends "change" on blur, which finishes the edit.
  cancel.onmousedown = done.onmousedown = (e) => e.preventDefault();
  row.append(kbBtn, spacer, cancel, done);
  panel.append(mf, src, row);
  document.body.append(panel);

  // Place it below the formula (or above, if there's no room), inside the window.
  const w = Math.min(560, window.innerWidth - 24);
  panel.style.width = `${w}px`;
  panel.style.left = `${Math.max(12, Math.min(o.near.left - 20, window.innerWidth - w - 12))}px`;
  const h = panel.offsetHeight;
  panel.style.top = `${o.near.bottom + 8 + h < window.innerHeight - 8 ? o.near.bottom + 8 : Math.max(8, o.near.top - h - 8)}px`;

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    window.mathVirtualKeyboard?.hide();
    panel.remove();
    document.removeEventListener('mousedown', outside, true);
    open = null;
    o.onClose?.();
  };
  const finish = () => {
    if (closed) return; // MathLive can send "change" twice for one Enter
    const latex = mf.getValue('latex-unstyled').trim();
    close();
    o.onDone(latex, display);
  };
  const outside = (e: MouseEvent) => {
    const t = e.target as Node;
    if (panel.contains(t) || (t as Element).closest?.('.ML__keyboard, .MLK__backdrop, .ML__menu, .ui-menu-container')) return;
    finish(); // clicking elsewhere keeps the edit, as in Word
  };
  mf.addEventListener('input', () => { src.textContent = mf.getValue('latex-unstyled'); });
  // Enter: finish after this key event is over, or its newline would land in the document.
  mf.addEventListener('change', () => setTimeout(finish, 0));
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setTimeout(close, 0); } }, true);
  cancel.onclick = close;
  done.onclick = finish;
  setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
  open = { close };
  mf.focus();
  mf.executeCommand('moveToMathfieldEnd');
  // The click that opened the panel can still hand the focus back to the text; take it again.
  setTimeout(() => { if (!closed && !panel.contains(document.activeElement)) mf.focus(); }, 60);
}

export const mathEditorOpen = () => !!open;
