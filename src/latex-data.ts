// Static data for autocompletion, the symbol palette and the formatting toolbar.

export const COMMANDS: [string, string?][] = [
  ['section{}', 'heading'], ['subsection{}', 'heading'], ['subsubsection{}', 'heading'], ['chapter{}', 'heading'],
  ['part{}', 'heading'], ['paragraph{}', 'heading'], ['section*{}', 'heading'], ['subsection*{}', 'heading'],
  ['textbf{}', 'bold'], ['textit{}', 'italic'], ['emph{}', 'emphasis'], ['underline{}'], ['texttt{}', 'monospace'],
  ['textsc{}', 'small caps'], ['textsf{}'], ['textrm{}'], ['textcolor{}{}'], ['footnote{}'], ['url{}'], ['href{}{}'],
  ['label{}'], ['ref{}'], ['eqref{}'], ['pageref{}'], ['cref{}'], ['Cref{}'], ['autoref{}'], ['nameref{}'],
  ['cite{}'], ['citep{}'], ['citet{}'], ['parencite{}'], ['textcite{}'], ['autocite{}'], ['nocite{}'],
  ['includegraphics[width=\\linewidth]{}'], ['input{}'], ['include{}'], ['includeonly{}'], ['usepackage{}'],
  ['usepackage[]{}'], ['documentclass{}'], ['documentclass[]{}'], ['title{}'], ['author{}'], ['date{}'],
  ['maketitle'], ['tableofcontents'], ['listoffigures'], ['listoftables'], ['newpage'], ['clearpage'],
  ['newcommand{}{}'], ['renewcommand{}{}'], ['newenvironment{}{}{}'], ['DeclareMathOperator{}{}'],
  ['caption{}'], ['centering'], ['item'], ['hline'], ['toprule'], ['midrule'], ['bottomrule'], ['cline{}'],
  ['multicolumn{}{}{}'], ['multirow{}{}{}'], ['bibliography{}'], ['bibliographystyle{}'], ['addbibresource{}'],
  ['printbibliography'], ['printindex'], ['makeindex'], ['index{}'], ['appendix'], ['frac{}{}'], ['dfrac{}{}'],
  ['sqrt{}'], ['sum'], ['prod'], ['int'], ['iint'], ['oint'], ['lim'], ['infty'], ['partial'], ['nabla'],
  ['mathbb{}'], ['mathcal{}'], ['mathbf{}'], ['mathrm{}'], ['mathit{}'], ['mathsf{}'], ['mathfrak{}'],
  ['boldsymbol{}'], ['operatorname{}'], ['text{}'], ['left('], ['right)'], ['left['], ['right]'],
  ['langle'], ['rangle'], ['cdot'], ['cdots'], ['ldots'], ['vdots'], ['ddots'], ['times'], ['div'], ['pm'],
  ['mp'], ['leq'], ['geq'], ['neq'], ['approx'], ['equiv'], ['sim'], ['propto'], ['in'], ['notin'],
  ['subset'], ['subseteq'], ['cup'], ['cap'], ['emptyset'], ['forall'], ['exists'], ['to'], ['mapsto'],
  ['rightarrow'], ['Rightarrow'], ['leftrightarrow'], ['Leftrightarrow'], ['hat{}'], ['bar{}'], ['vec{}'],
  ['tilde{}'], ['dot{}'], ['ddot{}'], ['overline{}'], ['underbrace{}_{}'], ['overbrace{}^{}'],
  ['alpha'], ['beta'], ['gamma'], ['delta'], ['epsilon'], ['varepsilon'], ['zeta'], ['eta'], ['theta'],
  ['vartheta'], ['iota'], ['kappa'], ['lambda'], ['mu'], ['nu'], ['xi'], ['pi'], ['rho'], ['sigma'], ['tau'],
  ['upsilon'], ['phi'], ['varphi'], ['chi'], ['psi'], ['omega'], ['Gamma'], ['Delta'], ['Theta'], ['Lambda'],
  ['Xi'], ['Pi'], ['Sigma'], ['Phi'], ['Psi'], ['Omega'], ['vspace{}'], ['hspace{}'], ['vfill'], ['hfill'],
  ['noindent'], ['linewidth'], ['textwidth'], ['small'], ['footnotesize'], ['large'], ['Large'], ['LARGE'],
  ['huge'], ['tiny'], ['normalsize'], ['today'], ['LaTeX'], ['TeX'], ['qquad'], ['quad'], ['\\'],
  ['frametitle{}'], ['pause'], ['tikz'], ['draw'], ['node'], ['setlength{}{}'], ['geometry{}'], ['hypersetup{}'],
];

export const ENVIRONMENTS = [
  'document', 'abstract', 'itemize', 'enumerate', 'description', 'figure', 'figure*', 'table', 'table*',
  'tabular', 'tabularx', 'longtable', 'center', 'flushleft', 'flushright', 'equation', 'equation*', 'align',
  'align*', 'gather', 'gather*', 'multline', 'split', 'cases', 'matrix', 'pmatrix', 'bmatrix', 'vmatrix',
  'array', 'verbatim', 'lstlisting', 'minted', 'quote', 'quotation', 'theorem', 'lemma', 'proof', 'definition',
  'corollary', 'proposition', 'remark', 'example', 'frame', 'block', 'columns', 'column', 'tikzpicture',
  'minipage', 'subfigure', 'thebibliography', 'appendices', 'algorithm', 'algorithmic', 'comment',
];

export const PACKAGES = [
  'amsmath', 'amssymb', 'amsthm', 'mathtools', 'graphicx', 'hyperref', 'cleveref', 'geometry', 'xcolor',
  'tikz', 'pgfplots', 'booktabs', 'tabularx', 'longtable', 'multirow', 'siunitx', 'biblatex', 'natbib',
  'inputenc', 'fontenc', 'babel', 'csquotes', 'microtype', 'lmodern', 'fontspec', 'listings', 'minted',
  'algorithm', 'algpseudocode', 'caption', 'subcaption', 'float', 'enumitem', 'fancyhdr', 'titlesec',
  'setspace', 'parskip', 'url', 'physics', 'bm', 'mhchem', 'chemfig', 'todonotes', 'lipsum', 'blindtext',
  'xparse', 'etoolbox', 'appendix', 'glossaries', 'makeidx', 'tcolorbox', 'framed', 'wrapfig',
];

export const SYMBOLS: Record<string, [string, string][]> = {
  Greek: [
    ['α', '\\alpha'], ['β', '\\beta'], ['γ', '\\gamma'], ['δ', '\\delta'], ['ε', '\\epsilon'], ['ϵ', '\\varepsilon'],
    ['ζ', '\\zeta'], ['η', '\\eta'], ['θ', '\\theta'], ['ϑ', '\\vartheta'], ['ι', '\\iota'], ['κ', '\\kappa'],
    ['λ', '\\lambda'], ['μ', '\\mu'], ['ν', '\\nu'], ['ξ', '\\xi'], ['π', '\\pi'], ['ρ', '\\rho'], ['σ', '\\sigma'],
    ['τ', '\\tau'], ['υ', '\\upsilon'], ['φ', '\\phi'], ['ϕ', '\\varphi'], ['χ', '\\chi'], ['ψ', '\\psi'],
    ['ω', '\\omega'], ['Γ', '\\Gamma'], ['Δ', '\\Delta'], ['Θ', '\\Theta'], ['Λ', '\\Lambda'], ['Ξ', '\\Xi'],
    ['Π', '\\Pi'], ['Σ', '\\Sigma'], ['Φ', '\\Phi'], ['Ψ', '\\Psi'], ['Ω', '\\Omega'],
  ],
  Operators: [
    ['±', '\\pm'], ['∓', '\\mp'], ['×', '\\times'], ['÷', '\\div'], ['·', '\\cdot'], ['∘', '\\circ'],
    ['∑', '\\sum'], ['∏', '\\prod'], ['∫', '\\int'], ['∬', '\\iint'], ['∮', '\\oint'], ['∂', '\\partial'],
    ['∇', '\\nabla'], ['√', '\\sqrt{}'], ['∞', '\\infty'], ['⊕', '\\oplus'], ['⊗', '\\otimes'], ['†', '\\dagger'],
  ],
  Relations: [
    ['≤', '\\leq'], ['≥', '\\geq'], ['≠', '\\neq'], ['≈', '\\approx'], ['≡', '\\equiv'], ['∼', '\\sim'],
    ['≃', '\\simeq'], ['∝', '\\propto'], ['≪', '\\ll'], ['≫', '\\gg'], ['∈', '\\in'], ['∉', '\\notin'],
    ['⊂', '\\subset'], ['⊆', '\\subseteq'], ['⊃', '\\supset'], ['⊇', '\\supseteq'], ['⊥', '\\perp'], ['∥', '\\parallel'],
  ],
  Arrows: [
    ['→', '\\rightarrow'], ['←', '\\leftarrow'], ['↔', '\\leftrightarrow'], ['⇒', '\\Rightarrow'], ['⇐', '\\Leftarrow'],
    ['⇔', '\\Leftrightarrow'], ['↦', '\\mapsto'], ['↑', '\\uparrow'], ['↓', '\\downarrow'], ['⟶', '\\longrightarrow'],
    ['⟹', '\\implies'], ['⟺', '\\iff'],
  ],
  Logic: [
    ['∀', '\\forall'], ['∃', '\\exists'], ['∄', '\\nexists'], ['¬', '\\neg'], ['∧', '\\wedge'], ['∨', '\\vee'],
    ['∅', '\\emptyset'], ['∪', '\\cup'], ['∩', '\\cap'], ['ℕ', '\\mathbb{N}'], ['ℤ', '\\mathbb{Z}'], ['ℚ', '\\mathbb{Q}'],
    ['ℝ', '\\mathbb{R}'], ['ℂ', '\\mathbb{C}'], ['ℵ', '\\aleph'], ['ℏ', '\\hbar'], ['ℓ', '\\ell'], ['∴', '\\therefore'],
  ],
  Accents: [
    ['â', '\\hat{a}'], ['ā', '\\bar{a}'], ['a⃗', '\\vec{a}'], ['ã', '\\tilde{a}'], ['ȧ', '\\dot{a}'], ['ä', '\\ddot{a}'],
    ['a̅', '\\overline{a}'], ['…', '\\ldots'], ['⋯', '\\cdots'], ['⋮', '\\vdots'], ['⋱', '\\ddots'], ['⟨⟩', '\\langle \\rangle'],
  ],
};

export { TEMPLATES } from './templates';
