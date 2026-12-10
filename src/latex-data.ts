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
  'Sets & more': [
    ['∖', '\\setminus'], ['⊊', '\\subsetneq'], ['≅', '\\cong'], ['≺', '\\prec'], ['≻', '\\succ'], ['⩽', '\\leqslant'], ['⩾', '\\geqslant'],
    ['≜', '\\triangleq'], ['⊢', '\\vdash'], ['⊨', '\\models'], ['∠', '\\angle'], ['△', '\\triangle'], ['°', '^\\circ'], ['′', '^\\prime'],
    ['ℜ', '\\Re'], ['ℑ', '\\Im'], ['℘', '\\wp'], ['⋂', '\\bigcap'], ['⋃', '\\bigcup'], ['⨁', '\\bigoplus'], ['⋆', '\\star'], ['∗', '\\ast'],
  ],
  Structures: [
    ['a⁄b', '\\frac{}{}'], ['x²', '^{}'], ['xᵢ', '_{}'], ['ⁿ√', '\\sqrt[]{}'], ['(ⁿₖ)', '\\binom{}{}'], ['lim', '\\lim_{}'],
    ['∑ᵢⁿ', '\\sum_{}^{}'], ['∫ₐᵇ', '\\int_{}^{}'], ['( )', '\\left( \\right)'], ['[ ]', '\\left[ \\right]'], ['|x|', '\\lvert \\rvert'],
    ['‖x‖', '\\lVert \\rVert'], ['⌊x⌋', '\\lfloor \\rfloor'], ['⌈x⌉', '\\lceil \\rceil'], ['abc', '\\text{}'], ['𝐱', '\\mathbf{}'],
    ['𝒜', '\\mathcal{}'], ['(⋱)', '\\begin{pmatrix}  \\end{pmatrix}'],
  ],
  Accents: [
    ['â', '\\hat{a}'], ['ā', '\\bar{a}'], ['a⃗', '\\vec{a}'], ['ã', '\\tilde{a}'], ['ȧ', '\\dot{a}'], ['ä', '\\ddot{a}'],
    ['a̅', '\\overline{a}'], ['…', '\\ldots'], ['⋯', '\\cdots'], ['⋮', '\\vdots'], ['⋱', '\\ddots'], ['⟨⟩', '\\langle \\rangle'],
  ],
};

/** Extra search words for symbols (the command name and group are always searched). */
export const SYMBOL_WORDS: Record<string, string> = {
  '\\pm': 'plus minus', '\\mp': 'minus plus', '\\times': 'multiply cross product', '\\div': 'divide division', '\\cdot': 'dot multiply product',
  '\\circ': 'compose ring', '\\sum': 'sum sigma series', '\\prod': 'product pi', '\\int': 'integral', '\\iint': 'double integral', '\\oint': 'contour integral',
  '\\partial': 'partial derivative', '\\nabla': 'gradient del nabla', '\\sqrt{}': 'square root', '\\infty': 'infinity infinite',
  '\\leq': 'less than or equal', '\\geq': 'greater than or equal', '\\neq': 'not equal different', '\\approx': 'approximately about',
  '\\equiv': 'equivalent identical congruent', '\\sim': 'similar tilde distributed', '\\propto': 'proportional', '\\ll': 'much less', '\\gg': 'much greater',
  '\\in': 'element member belongs', '\\notin': 'not element', '\\subset': 'subset', '\\subseteq': 'subset equal', '\\perp': 'perpendicular orthogonal',
  '\\rightarrow': 'arrow right to', '\\leftarrow': 'arrow left', '\\Rightarrow': 'implies double arrow', '\\mapsto': 'maps to', '\\implies': 'implies then',
  '\\iff': 'if and only if equivalent', '\\forall': 'for all every', '\\exists': 'there exists some', '\\neg': 'not negation', '\\wedge': 'and conjunction',
  '\\vee': 'or disjunction', '\\emptyset': 'empty set', '\\cup': 'union', '\\cap': 'intersection', '\\mathbb{N}': 'natural numbers',
  '\\mathbb{Z}': 'integers', '\\mathbb{Q}': 'rationals rational numbers', '\\mathbb{R}': 'real numbers reals', '\\mathbb{C}': 'complex numbers',
  '\\hbar': 'planck h bar', '\\ell': 'script l length', '\\therefore': 'therefore so', '\\hat{a}': 'hat estimate', '\\bar{a}': 'bar mean average',
  '\\vec{a}': 'vector arrow', '\\tilde{a}': 'tilde', '\\dot{a}': 'dot time derivative', '\\ddot{a}': 'double dot second derivative',
  '\\ldots': 'dots ellipsis', '\\cdots': 'centered dots ellipsis', '\\langle \\rangle': 'angle brackets expectation bra ket',
  '\\setminus': 'set minus difference', '\\cong': 'congruent isomorphic', '^\\circ': 'degree degrees', '^\\prime': 'prime derivative',
  '\\frac{}{}': 'fraction divide over', '^{}': 'superscript power exponent', '_{}': 'subscript index', '\\sqrt[]{}': 'nth root',
  '\\binom{}{}': 'binomial choose', '\\lim_{}': 'limit', '\\sum_{}^{}': 'sum with limits', '\\int_{}^{}': 'definite integral limits',
  '\\left( \\right)': 'parentheses brackets big', '\\lvert \\rvert': 'absolute value modulus', '\\lVert \\rVert': 'norm',
  '\\lfloor \\rfloor': 'floor', '\\lceil \\rceil': 'ceiling', '\\text{}': 'text words in maths', '\\mathbf{}': 'bold vector',
  '\\mathcal{}': 'calligraphic script', '\\begin{pmatrix}  \\end{pmatrix}': 'matrix', '\\triangleq': 'defined as equal by definition',
};

/** Packages a symbol needs beyond plain LaTeX. */
export const SYMBOL_PKG: Record<string, string> = {
  '\\mathbb{N}': 'amssymb', '\\mathbb{Z}': 'amssymb', '\\mathbb{Q}': 'amssymb', '\\mathbb{R}': 'amssymb', '\\mathbb{C}': 'amssymb',
  '\\nexists': 'amssymb', '\\therefore': 'amssymb', '\\subsetneq': 'amssymb', '\\leqslant': 'amssymb', '\\geqslant': 'amssymb', '\\triangleq': 'amssymb',
  '\\implies': 'amsmath', '\\iff': 'amsmath', '\\iint': 'amsmath', '\\binom{}{}': 'amsmath', '\\text{}': 'amsmath', '\\lvert \\rvert': 'amsmath',
  '\\lVert \\rVert': 'amsmath', '\\begin{pmatrix}  \\end{pmatrix}': 'amsmath',
};

export { TEMPLATES } from './templates';
