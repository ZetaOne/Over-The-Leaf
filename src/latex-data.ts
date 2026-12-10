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
  // ‸ marks where the cursor goes after inserting.
  Calculus: [
    ['d/dx', '\\frac{\\mathrm{d}‸}{\\mathrm{d}x}'], ['dy/dx', '\\frac{\\mathrm{d}y}{\\mathrm{d}x}'], ['d²/dx²', '\\frac{\\mathrm{d}^2 ‸}{\\mathrm{d}x^2}'],
    ['∂/∂x', '\\frac{\\partial ‸}{\\partial x}'], ['∂²/∂x∂y', '\\frac{\\partial^2 ‸}{\\partial x \\partial y}'], ["f′", "f'(x)"],
    ['∫dx', '\\int ‸ \\, \\mathrm{d}x'], ['∫ₐᵇdx', '\\int_{a}^{b} ‸ \\, \\mathrm{d}x'], ['∭', '\\iiint'], ['lim→', '\\lim_{x \\to ‸}'],
    ['∑₀^∞', '\\sum_{n=0}^{\\infty}'], ['∇²', '\\nabla^2'], ['O(·)', '\\mathcal{O}(‸)'], ['f|ₐ', '\\left. ‸ \\right|_{x=a}'],
  ],
  'Linear algebra': [
    ['[▦]', '\\begin{bmatrix} ‸ & \\\\ & \\end{bmatrix}'], ['|▦|', '\\begin{vmatrix} ‸ & \\\\ & \\end{vmatrix}'], ['{ cases', '\\begin{cases} ‸ & \\text{if } \\\\ & \\text{otherwise} \\end{cases}'],
    ['Aᵀ', '^{\\top}'], ['A⁻¹', '^{-1}'], ['det', '\\det'], ['tr', '\\operatorname{tr}'], ['rank', '\\operatorname{rank}'],
    ['⟨a,b⟩', '\\langle ‸, \\rangle'], ['𝐈', '\\mathbf{I}'], ['diag', '\\operatorname{diag}(‸)'], ['ker', '\\ker'],
  ],
  'Probability & statistics': [
    ['𝔼[X]', '\\mathbb{E}[‸]'], ['Var', '\\operatorname{Var}(‸)'], ['Cov', '\\operatorname{Cov}(‸, )'], ['P(A)', 'P(‸)'], ['P(A|B)', 'P(‸ \\mid )'],
    ['𝒩', '\\mathcal{N}(\\mu, \\sigma^2)'], ['~ iid', '\\overset{\\text{iid}}{\\sim}'], ['x̄', '\\bar{x}'], ['β̂', '\\hat{\\beta}'], ['σ²', '\\sigma^2'],
    ['χ²', '\\chi^2'], ['ρ', '\\rho'], ['H₀', 'H_0'], ['n!', 'n!'], ['∣', '\\mid'],
  ],
  Physics: [
    ['ℏ', '\\hbar'], ['⟨ψ|', '\\langle ‸ |'], ['|ψ⟩', '| ‸ \\rangle'], ['⟨φ|ψ⟩', '\\langle ‸ | \\rangle'], ['⟨Â⟩', '\\langle ‸ \\rangle'], ['Ĥ', '\\hat{H}'],
    ['[A,B]', '[\\hat{A}, \\hat{B}]'], ['A†', '^{\\dagger}'], ['F⃗', '\\vec{F}'], ['n̂', '\\hat{\\mathbf{n}}'], ['∇·', '\\nabla \\cdot'], ['∇×', '\\nabla \\times'],
    ['ε₀', '\\varepsilon_0'], ['μ₀', '\\mu_0'], ['k_B', 'k_\\mathrm{B}'], ['N_A', 'N_\\mathrm{A}'], ['eⁱωt', 'e^{i \\omega t}'], ['ℒ', '\\mathcal{L}'],
    ['Δt', '\\Delta t'], ['Å', '\\mathring{\\mathrm{A}}'],
  ],
  Units: [
    ['m', '\\,\\mathrm{m}'], ['kg', '\\,\\mathrm{kg}'], ['s', '\\,\\mathrm{s}'], ['A', '\\,\\mathrm{A}'], ['K', '\\,\\mathrm{K}'], ['mol', '\\,\\mathrm{mol}'],
    ['N', '\\,\\mathrm{N}'], ['J', '\\,\\mathrm{J}'], ['W', '\\,\\mathrm{W}'], ['Pa', '\\,\\mathrm{Pa}'], ['Hz', '\\,\\mathrm{Hz}'], ['V', '\\,\\mathrm{V}'],
    ['Ω', '\\,\\Omega'], ['eV', '\\,\\mathrm{eV}'], ['µm', '\\,\\mu\\mathrm{m}'], ['nm', '\\,\\mathrm{nm}'], ['m/s', '\\,\\mathrm{m\\,s^{-1}}'], ['m/s²', '\\,\\mathrm{m\\,s^{-2}}'],
    ['°C', '\\,^{\\circ}\\mathrm{C}'], ['M', '\\,\\mathrm{mol\\,L^{-1}}'], ['L', '\\,\\mathrm{L}'], ['kDa', '\\,\\mathrm{kDa}'],
  ],
  Chemistry: [
    ['H₂O', '\\ce{‸}'], ['A+B→C', '\\ce{A + B -> C}'], ['⇌', '\\ce{<=>}'], ['→Δ', '\\ce{->[\\Delta]}'], ['→cat', '\\ce{->[\\text{cat.}]}'],
    ['Fe³⁺', '\\ce{Fe^3+}'], ['SO₄²⁻', '\\ce{SO4^2-}'], ['¹⁴C', '\\ce{^{14}_{6}C}'], ['e⁻', '\\ce{e-}'], ['H⁺', '\\ce{H+}'],
    ['(aq)', '\\ce{NaCl(aq)}'], ['↓', '\\ce{AgCl v}'], ['↑', '\\ce{CO2 ^}'], ['C=C', '\\ce{C=C}'], ['C≡C', '\\ce{C#C}'],
    ['·H₂O', '\\ce{CuSO4.5H2O}'], ['ΔH°', '\\Delta H^\\circ'], ['ΔG°', '\\Delta G^\\circ'], ['Kₐ', 'K_\\mathrm{a}'], ['pKₐ', '\\mathrm{p}K_\\mathrm{a}'],
    ['pH', '\\mathrm{pH}'], ['[X]', '[\\ce{‸}]'],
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

Object.assign(SYMBOL_WORDS, {
  '\\frac{\\mathrm{d}‸}{\\mathrm{d}x}': 'derivative d by dx differentiate', '\\frac{\\mathrm{d}y}{\\mathrm{d}x}': 'derivative dy dx',
  '\\frac{\\mathrm{d}^2 ‸}{\\mathrm{d}x^2}': 'second derivative', '\\frac{\\partial ‸}{\\partial x}': 'partial derivative',
  '\\frac{\\partial^2 ‸}{\\partial x \\partial y}': 'mixed second partial derivative', "f'(x)": 'prime derivative',
  '\\int ‸ \\, \\mathrm{d}x': 'integral dx indefinite', '\\int_{a}^{b} ‸ \\, \\mathrm{d}x': 'definite integral from a to b', '\\iiint': 'triple integral volume',
  '\\lim_{x \\to ‸}': 'limit tends to', '\\sum_{n=0}^{\\infty}': 'infinite series sum', '\\nabla^2': 'laplacian', '\\mathcal{O}(‸)': 'big o complexity order',
  '\\left. ‸ \\right|_{x=a}': 'evaluated at bar', '\\begin{bmatrix} ‸ & \\\\ & \\end{bmatrix}': 'matrix square brackets',
  '\\begin{vmatrix} ‸ & \\\\ & \\end{vmatrix}': 'determinant matrix', '\\begin{cases} ‸ & \\text{if } \\\\ & \\text{otherwise} \\end{cases}': 'cases piecewise function brace',
  '^{\\top}': 'transpose', '^{-1}': 'inverse', '\\det': 'determinant', '\\operatorname{tr}': 'trace', '\\operatorname{rank}': 'rank',
  '\\langle ‸, \\rangle': 'inner product', '\\mathbf{I}': 'identity matrix', '\\operatorname{diag}(‸)': 'diagonal matrix', '\\ker': 'kernel null space',
  '\\mathbb{E}[‸]': 'expectation expected value mean', '\\operatorname{Var}(‸)': 'variance', '\\operatorname{Cov}(‸, )': 'covariance',
  'P(‸)': 'probability', 'P(‸ \\mid )': 'conditional probability given', '\\mathcal{N}(\\mu, \\sigma^2)': 'normal gaussian distribution',
  '\\overset{\\text{iid}}{\\sim}': 'iid independent identically distributed', '\\bar{x}': 'sample mean average', '\\hat{\\beta}': 'estimate estimator regression coefficient',
  '\\sigma^2': 'variance sigma squared', '\\chi^2': 'chi squared test', '\\rho': 'correlation rho', 'H_0': 'null hypothesis', 'n!': 'factorial', '\\mid': 'given divides such that',
  '\\hbar': 'planck reduced h bar', '\\langle ‸ |': 'bra quantum', '| ‸ \\rangle': 'ket quantum state', '\\langle ‸ | \\rangle': 'braket inner product quantum',
  '\\langle ‸ \\rangle': 'expectation value average', '\\hat{H}': 'hamiltonian operator', '[\\hat{A}, \\hat{B}]': 'commutator', '^{\\dagger}': 'dagger adjoint hermitian conjugate',
  '\\vec{F}': 'vector force arrow', '\\hat{\\mathbf{n}}': 'unit vector normal', '\\nabla \\cdot': 'divergence', '\\nabla \\times': 'curl rotation',
  '\\varepsilon_0': 'permittivity vacuum epsilon', '\\mu_0': 'permeability vacuum', 'k_\\mathrm{B}': 'boltzmann constant', 'N_\\mathrm{A}': 'avogadro constant',
  'e^{i \\omega t}': 'complex exponential phase wave', '\\mathcal{L}': 'lagrangian laplace', '\\Delta t': 'time step interval change', '\\mathring{\\mathrm{A}}': 'angstrom',
  '\\,\\mathrm{m}': 'metre meter length unit', '\\,\\mathrm{kg}': 'kilogram mass unit', '\\,\\mathrm{s}': 'second time unit', '\\,\\mathrm{A}': 'ampere current unit',
  '\\,\\mathrm{K}': 'kelvin temperature unit', '\\,\\mathrm{mol}': 'mole amount unit', '\\,\\mathrm{N}': 'newton force unit', '\\,\\mathrm{J}': 'joule energy unit',
  '\\,\\mathrm{W}': 'watt power unit', '\\,\\mathrm{Pa}': 'pascal pressure unit', '\\,\\mathrm{Hz}': 'hertz frequency unit', '\\,\\mathrm{V}': 'volt voltage unit',
  '\\,\\Omega': 'ohm resistance unit', '\\,\\mathrm{eV}': 'electronvolt energy unit', '\\,\\mu\\mathrm{m}': 'micrometre micron unit', '\\,\\mathrm{nm}': 'nanometre unit',
  '\\,\\mathrm{m\\,s^{-1}}': 'metres per second speed velocity unit', '\\,\\mathrm{m\\,s^{-2}}': 'acceleration unit', '\\,^{\\circ}\\mathrm{C}': 'degrees celsius temperature',
  '\\,\\mathrm{mol\\,L^{-1}}': 'molar concentration molarity unit', '\\,\\mathrm{L}': 'litre liter volume unit', '\\,\\mathrm{kDa}': 'kilodalton protein mass unit',
  '\\ce{‸}': 'chemical formula molecule compound mhchem', '\\ce{A + B -> C}': 'chemical reaction equation arrow', '\\ce{<=>}': 'equilibrium reversible arrow',
  '\\ce{->[\\Delta]}': 'heat reaction arrow', '\\ce{->[\\text{cat.}]}': 'catalyst reaction arrow', '\\ce{Fe^3+}': 'ion cation charge',
  '\\ce{SO4^2-}': 'anion ion charge sulfate', '\\ce{^{14}_{6}C}': 'isotope nuclide mass number', '\\ce{e-}': 'electron', '\\ce{H+}': 'proton hydrogen ion acid',
  '\\ce{NaCl(aq)}': 'aqueous state solid liquid gas', '\\ce{AgCl v}': 'precipitate', '\\ce{CO2 ^}': 'gas evolved', '\\ce{C=C}': 'double bond', '\\ce{C#C}': 'triple bond',
  '\\ce{CuSO4.5H2O}': 'hydrate water of crystallisation', '\\Delta H^\\circ': 'enthalpy change standard', '\\Delta G^\\circ': 'gibbs free energy',
  'K_\\mathrm{a}': 'acid dissociation constant', '\\mathrm{p}K_\\mathrm{a}': 'pka acid', '\\mathrm{pH}': 'ph acidity', '[\\ce{‸}]': 'concentration square brackets',
});

/** Packages a symbol needs beyond plain LaTeX. */
export const SYMBOL_PKG: Record<string, string> = {
  '\\mathbb{N}': 'amssymb', '\\mathbb{Z}': 'amssymb', '\\mathbb{Q}': 'amssymb', '\\mathbb{R}': 'amssymb', '\\mathbb{C}': 'amssymb',
  '\\nexists': 'amssymb', '\\therefore': 'amssymb', '\\subsetneq': 'amssymb', '\\leqslant': 'amssymb', '\\geqslant': 'amssymb', '\\triangleq': 'amssymb',
  '\\implies': 'amsmath', '\\iff': 'amsmath', '\\iint': 'amsmath', '\\binom{}{}': 'amsmath', '\\text{}': 'amsmath', '\\lvert \\rvert': 'amsmath',
  '\\lVert \\rVert': 'amsmath', '\\begin{pmatrix}  \\end{pmatrix}': 'amsmath',
  '\\begin{bmatrix} ‸ & \\\\ & \\end{bmatrix}': 'amsmath', '\\begin{vmatrix} ‸ & \\\\ & \\end{vmatrix}': 'amsmath',
  '\\begin{cases} ‸ & \\text{if } \\\\ & \\text{otherwise} \\end{cases}': 'amsmath', '\\operatorname{tr}': 'amsmath', '\\operatorname{rank}': 'amsmath',
  '\\operatorname{diag}(‸)': 'amsmath', '\\operatorname{Var}(‸)': 'amsmath', '\\operatorname{Cov}(‸, )': 'amsmath', '\\mathbb{E}[‸]': 'amssymb',
  '\\overset{\\text{iid}}{\\sim}': 'amsmath', '\\iiint': 'amsmath', '\\mathring{\\mathrm{A}}': 'amsmath',
};

/** Entries that are not maths: written as they are, never wrapped in $…$. */
export const SYMBOL_TEXT = (cmd: string) => cmd.startsWith('\\ce{');

/** Typst forms where the automatic LaTeX → Typst conversion doesn't apply (chemistry). ‸ = cursor. */
export const SYMBOL_TYP: Record<string, string> = {
  '\\ce{‸}': '$upright(‸)$', '\\ce{A + B -> C}': '$"A" + "B" -> "C"$', '\\ce{<=>}': '$harpoons.rtlb$', '\\ce{->[\\Delta]}': '$limits(->)^Delta$',
  '\\ce{->[\\text{cat.}]}': '$limits(->)^"cat."$', '\\ce{Fe^3+}': '$"Fe"^(3+)$', '\\ce{SO4^2-}': '$"SO"_4^(2-)$', '\\ce{^{14}_{6}C}': '$attach("C", tl: 14, bl: 6)$',
  '\\ce{e-}': '$e^-$', '\\ce{H+}': '$"H"^+$', '\\ce{NaCl(aq)}': '$"NaCl"("aq")$', '\\ce{AgCl v}': '$"AgCl" arrow.b$', '\\ce{CO2 ^}': '$"CO"_2 arrow.t$',
  '\\ce{C=C}': '$"C"="C"$', '\\ce{C#C}': '$"C"≡"C"$', '\\ce{CuSO4.5H2O}': '$"CuSO"_4 dot 5"H"_2"O"$', '[\\ce{‸}]': '$[upright(‸)]$',
};

/** The package for an entry: mhchem for chemistry. */
export const symbolPackage = (cmd: string): string | undefined => (cmd.includes('\\ce{') ? 'mhchem' : SYMBOL_PKG[cmd]);

export { TEMPLATES } from './templates';
