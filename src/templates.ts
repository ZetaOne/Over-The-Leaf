// Built-in template library. Every template here was written for Over-The-Leaf
// (no third-party template text is copied). Templates that need a class not in
// the WebAssembly TeX Live bundles list it in `assets`: those official class
// files (LPPL / CC-BY, fetched by scripts/fetch-template-assets.mjs) are copied
// into the new project, as publisher templates on other platforms do.
import type { Engine } from './store';

export interface Template {
  category: string;
  description: string;
  engine?: Engine;
  assets?: string[]; // folders under public/template-assets/
  files: Record<string, string>;
}

const BIB = `@article{einstein1905,
  author  = {Einstein, Albert},
  title   = {Zur Elektrodynamik bewegter K{\\"o}rper},
  journal = {Annalen der Physik},
  volume  = {322},
  number  = {10},
  pages   = {891--921},
  year    = {1905}
}

@book{knuth1984,
  author    = {Knuth, Donald E.},
  title     = {The {\\TeX}book},
  publisher = {Addison-Wesley},
  year      = {1984}
}

@inproceedings{lamport1986,
  author    = {Lamport, Leslie},
  title     = {{\\LaTeX}: A Document Preparation System},
  booktitle = {Proceedings of an Imaginary Conference},
  pages     = {1--10},
  year      = {1986}
}
`;

const r = String.raw;

export const TEMPLATES: Record<string, Template> = {
  // ---------------------------------------------------------------- Basics
  'Blank document': {
    category: 'Basics', description: 'A minimal article.',
    files: { 'main.tex': '\\documentclass{article}\n\\begin{document}\n\nHello, world!\n\n\\end{document}\n' },
  },
  'Article': {
    category: 'Basics', description: 'Article with sections, maths, a figure placeholder and BibTeX.',
    files: {
      'main.tex': r`\documentclass[11pt]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage[margin=1in]{geometry}
\usepackage{hyperref}

\title{Your Paper Title}
\author{Your Name\\\small Your Institution}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
A short summary of the work.
\end{abstract}

\section{Introduction}\label{sec:intro}
Write your introduction here. Cite related work~\cite{knuth1984,lamport1986}.

\section{Method}
The famous identity is shown in Equation~\eqref{eq:euler}:
\begin{equation}
  e^{i\pi} + 1 = 0 \label{eq:euler}
\end{equation}

\begin{figure}[htbp]
  \centering
  \includegraphics[width=0.5\linewidth]{example-image}
  \caption{A placeholder figure.}\label{fig:example}
\end{figure}

\section{Conclusion}
See Section~\ref{sec:intro} and Figure~\ref{fig:example}.

\bibliographystyle{plain}
\bibliography{references}
\end{document}
`,
      'references.bib': BIB,
    },
  },
  'Article (BibLaTeX + Biber)': {
    category: 'Basics', description: 'Modern bibliography with biblatex, biber and cleveref.',
    files: {
      'main.tex': r`\documentclass[11pt]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{amsmath}
\usepackage[style=authoryear,backend=biber]{biblatex}
\addbibresource{references.bib}
\usepackage{hyperref}
\usepackage{cleveref}

\title{Using BibLaTeX}
\author{Your Name}
\begin{document}
\maketitle
\section{Introduction}\label{sec:intro}
As argued by \textcite{knuth1984}, typography matters \parencite{lamport1986}.
See \cref{sec:intro}.
\printbibliography
\end{document}
`,
      'references.bib': BIB,
    },
  },
  'Report (chapters in separate files)': {
    category: 'Basics', description: 'Report class with \\include’d chapters and a table of contents.',
    files: {
      'main.tex': r`\documentclass[12pt,a4paper]{report}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{amsmath,graphicx,hyperref}
\usepackage[margin=2.5cm]{geometry}
\title{Report Title}
\author{Author Name}
\begin{document}
\maketitle
\tableofcontents
\include{chapters/introduction}
\include{chapters/results}
\end{document}
`,
      'chapters/introduction.tex': '\\chapter{Introduction}\\label{ch:intro}\nIntroduction text.\n',
      'chapters/results.tex': '\\chapter{Results}\nAs described in Chapter~\\ref{ch:intro}.\n',
    },
  },
  'Book (memoir)': {
    category: 'Basics', description: 'Book with parts, chapters and front/main/back matter (memoir class).',
    files: {
      'main.tex': r`\documentclass[11pt,oneside]{memoir}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{graphicx}
\chapterstyle{veelo}
\title{The Book Title}
\author{Author Name}
\begin{document}
\frontmatter
\maketitle
\tableofcontents
\mainmatter
\part{Beginnings}
\chapter{First Chapter}
Text of the first chapter.
\section{A Section}
More text.
\chapter{Second Chapter}
Text of the second chapter.
\backmatter
\chapter{Afterword}
Closing words.
\end{document}
`,
    },
  },
  'Unicode text (XeLaTeX)': {
    category: 'Basics', description: 'fontspec with Unicode text, compiled with XeLaTeX.', engine: 'xelatex',
    files: {
      'main.tex': r`\documentclass{article}
\usepackage{fontspec}
\begin{document}
\section*{Unicode}
Unicode text works directly: café, naïve, Ελληνικά, Русский, Ångström.
\end{document}
`,
    },
  },
  'LuaLaTeX document': {
    category: 'Basics', description: 'LuaLaTeX with embedded Lua code.', engine: 'lualatex',
    files: {
      'main.tex': r`\documentclass{article}
\usepackage{fontspec}
\begin{document}
\section*{Computed with Lua}
The first squares are
\directlua{
  local t = {}
  for i = 1, 10 do table.insert(t, tostring(i*i)) end
  tex.sprint(table.concat(t, ", "))
}.

$\pi \approx \directlua{tex.sprint(math.floor(math.pi * 1e8) / 1e8)}$
\end{document}
`,
    },
  },

  // ---------------------------------------------------------------- Journals & conferences
  'IEEE conference paper': {
    category: 'Journals & conferences', description: 'Two-column IEEE conference layout (IEEEtran class).', assets: ['ieeetran'],
    files: {
      'main.tex': r`\documentclass[conference]{IEEEtran}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage{cite}
\begin{document}

\title{Paper Title for an IEEE Conference}
\author{\IEEEauthorblockN{First Author}
\IEEEauthorblockA{Department, University\\City, Country\\email@example.com}
\and
\IEEEauthorblockN{Second Author}
\IEEEauthorblockA{Company\\City, Country\\email@example.com}}
\maketitle

\begin{abstract}
This is the abstract of the paper.
\end{abstract}
\begin{IEEEkeywords}
keyword one, keyword two
\end{IEEEkeywords}

\section{Introduction}
Introduce the problem~\cite{knuth1984}.

\section{Method}
\begin{equation}
  y = Wx + b
\end{equation}

\section{Conclusion}
Summarise the findings~\cite{lamport1986}.

\bibliographystyle{IEEEtran}
\bibliography{references}
\end{document}
`,
      'references.bib': BIB,
    },
  },
  'IEEE journal article': {
    category: 'Journals & conferences', description: 'IEEE Transactions journal layout (IEEEtran class).', assets: ['ieeetran'],
    files: {
      'main.tex': r`\documentclass[journal]{IEEEtran}
\usepackage{amsmath,graphicx,cite}
\begin{document}
\title{Article Title for IEEE Transactions}
\author{First~Author,~\IEEEmembership{Member,~IEEE,} and Second~Author
\thanks{Manuscript received Month DD, YYYY.}}
\markboth{Journal of Something,~Vol.~X, No.~Y, Month~YYYY}{Author \MakeLowercase{\textit{et al.}}: Title}
\maketitle
\begin{abstract}
Abstract text.
\end{abstract}
\begin{IEEEkeywords}
IEEE, journal, \LaTeX.
\end{IEEEkeywords}
\section{Introduction}
\IEEEPARstart{T}{his} is the first paragraph~\cite{einstein1905}.
\section{Conclusion}
Conclusion text.
\bibliographystyle{IEEEtran}
\bibliography{references}
\end{document}
`,
      'references.bib': BIB,
    },
  },
  'ACM conference paper (acmart)': {
    category: 'Journals & conferences', description: 'ACM SIG proceedings format (acmart, sigconf).', assets: ['acmart'],
    files: {
      'main.tex': r`\documentclass[sigconf,nonacm]{acmart}
\begin{document}
\title{An ACM Conference Paper}
\author{First Author}
\affiliation{\institution{University}\city{City}\country{Country}}
\email{first@example.com}
\author{Second Author}
\affiliation{\institution{Company}\city{City}\country{Country}}
\begin{abstract}
Abstract text.
\end{abstract}
\keywords{keyword one, keyword two}
\maketitle
\section{Introduction}
Introduction~\cite{knuth1984}.
\section{Conclusion}
Conclusion~\cite{lamport1986}.
\bibliographystyle{ACM-Reference-Format}
\bibliography{references}
\end{document}
`,
      'references.bib': BIB,
    },
  },
  'Springer LNCS paper': {
    category: 'Journals & conferences', description: 'Lecture Notes in Computer Science format (llncs).', assets: ['llncs'],
    files: {
      'main.tex': r`\documentclass[runningheads]{llncs}
\usepackage[T1]{fontenc}
\usepackage{graphicx}
\begin{document}
\title{Contribution Title}
\author{First Author\inst{1} \and Second Author\inst{2}}
\authorrunning{F. Author et al.}
\institute{University, City, Country \email{first@example.com} \and
Company, City, Country}
\maketitle
\begin{abstract}
The abstract should briefly summarize the contents of the paper.
\keywords{First keyword \and Second keyword.}
\end{abstract}
\section{Introduction}
Introduction~\cite{knuth1984}.
\begin{theorem}
Every theorem needs a proof.
\end{theorem}
\begin{proof}
Trivial.
\end{proof}
\bibliographystyle{splncs04}
\bibliography{references}
\end{document}
`,
      'references.bib': BIB,
    },
  },
  'Elsevier journal article': {
    category: 'Journals & conferences', description: 'Elsevier submission format (elsarticle).', assets: ['elsarticle'],
    files: {
      'main.tex': r`\documentclass[preprint,12pt]{elsarticle}
\usepackage{amsmath,amssymb}
\journal{Journal Name}
\begin{document}
\begin{frontmatter}
\title{Article Title}
\author[a]{First Author}
\author[b]{Second Author}
\affiliation[a]{organization={University},city={City},country={Country}}
\affiliation[b]{organization={Institute},city={City},country={Country}}
\begin{abstract}
Abstract text.
\end{abstract}
\begin{keyword}
keyword one \sep keyword two
\end{keyword}
\end{frontmatter}
\section{Introduction}
Introduction~\cite{einstein1905}.
\bibliographystyle{elsarticle-num}
\bibliography{references}
\end{document}
`,
      'references.bib': BIB,
    },
  },
  'APS Physical Review (REVTeX)': {
    category: 'Journals & conferences', description: 'Physical Review style using REVTeX 4.2.', assets: ['revtex'],
    files: {
      'main.tex': r`\documentclass[aps,prl,reprint,amsmath,amssymb]{revtex4-2}
\usepackage{graphicx}
\begin{document}
\title{Manuscript Title}
\author{First Author}
\email{first@example.com}
\affiliation{Department of Physics, University, City, Country}
\author{Second Author}
\affiliation{Institute, City, Country}
\date{\today}
\begin{abstract}
An article usually includes an abstract.
\end{abstract}
\maketitle
\section{Introduction}
Special relativity~\cite{einstein1905}.
\begin{equation}
E = mc^2 .
\end{equation}
\bibliography{references}
\end{document}
`,
      'references.bib': BIB,
    },
  },
  'MNRAS (astronomy)': {
    category: 'Journals & conferences', description: 'Monthly Notices of the Royal Astronomical Society.', assets: ['mnras'],
    files: {
      'main.tex': r`\documentclass[fleqn,usenatbib]{mnras}
\usepackage[T1]{fontenc}
\usepackage{amssymb}
\title[Short title]{The full title of the paper}
\author[F. Author et al.]{First Author,$^{1}$\thanks{E-mail: first@example.com} Second Author$^{2}$\\
$^{1}$University, City, Country\\
$^{2}$Observatory, City, Country}
\date{Accepted XXX. Received YYY}
\pubyear{2026}
\begin{document}
\label{firstpage}
\pagerange{\pageref{firstpage}--\pageref{lastpage}}
\maketitle
\begin{abstract}
Abstract text.
\end{abstract}
\begin{keywords}
keyword1 -- keyword2
\end{keywords}
\section{Introduction}
See \citet{einstein1905}.
\bibliographystyle{mnras}
\bibliography{references}
\label{lastpage}
\end{document}
`,
      'references.bib': BIB,
    },
  },
  'AMS mathematics article': {
    category: 'Journals & conferences', description: 'amsart with theorem environments.',
    files: {
      'main.tex': r`\documentclass{amsart}
\usepackage{amssymb}
\newtheorem{theorem}{Theorem}[section]
\newtheorem{lemma}[theorem]{Lemma}
\theoremstyle{definition}
\newtheorem{definition}[theorem]{Definition}
\title{A Mathematics Article}
\author{Author Name}
\address{Department of Mathematics, University}
\email{author@example.com}
\subjclass[2020]{Primary 00A00}
\keywords{keyword}
\begin{document}
\begin{abstract}
Abstract.
\end{abstract}
\maketitle
\section{Introduction}
\begin{definition}
A number $n\in\mathbb{N}$ is \emph{even} if $2\mid n$.
\end{definition}
\begin{theorem}\label{thm:main}
There are infinitely many primes.
\end{theorem}
\begin{proof}
Suppose $p_1,\dots,p_k$ are all the primes and consider $p_1\cdots p_k+1$.
\end{proof}
\end{document}
`,
    },
  },
  'Preprint (two-column)': {
    category: 'Journals & conferences', description: 'Clean two-column preprint, standard classes only.',
    files: {
      'main.tex': r`\documentclass[10pt,twocolumn]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{amsmath,graphicx,booktabs}
\usepackage[margin=0.75in]{geometry}
\usepackage{hyperref}
\title{\bfseries A Two-Column Preprint}
\author{First Author \and Second Author}
\date{}
\begin{document}
\twocolumn[\maketitle\begin{center}\begin{minipage}{0.85\textwidth}
\textbf{Abstract.} A one-paragraph abstract spanning both columns.
\end{minipage}\end{center}\vspace{1em}]
\section{Introduction}
Body text.
\begin{table}[h]\centering
\begin{tabular}{lrr}\toprule Method & Accuracy & Time\\\midrule A & 0.91 & 1.2\\ B & 0.94 & 3.4\\\bottomrule\end{tabular}
\caption{Results.}
\end{table}
\section{Conclusion}
Conclusion.
\end{document}
`,
    },
  },

  // ---------------------------------------------------------------- Theses
  'Thesis / dissertation': {
    category: 'Theses', description: 'Thesis with title page, abstract, acknowledgements, chapters, appendices and bibliography.',
    files: {
      'main.tex': r`\documentclass[12pt,a4paper,oneside]{report}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{amsmath,amssymb,graphicx}
\usepackage[margin=2.5cm]{geometry}
\usepackage{setspace}
\usepackage[nottoc]{tocbibind}
\usepackage{hyperref}
\onehalfspacing
\begin{document}
\begin{titlepage}\centering
  \vspace*{3cm}{\Huge\bfseries Thesis Title\par}\vspace{2cm}
  {\Large Author Name\par}\vfill
  A thesis submitted for the degree of\par{\large Doctor of Philosophy\par}\vspace{1cm}
  Department, University\par\today
\end{titlepage}
\pagenumbering{roman}
\chapter*{Abstract}\addcontentsline{toc}{chapter}{Abstract}
Abstract of the thesis.
\chapter*{Acknowledgements}
Thanks to everyone.
\tableofcontents
\listoffigures
\listoftables
\clearpage\pagenumbering{arabic}
\include{chapters/introduction}
\include{chapters/literature}
\include{chapters/conclusion}
\appendix
\include{chapters/appendix}
\bibliographystyle{plain}
\bibliography{references}
\end{document}
`,
      'chapters/introduction.tex': '\\chapter{Introduction}\\label{ch:intro}\nMotivation and contributions~\\cite{knuth1984}.\n',
      'chapters/literature.tex': '\\chapter{Literature Review}\nPrior work~\\cite{einstein1905}.\n',
      'chapters/conclusion.tex': '\\chapter{Conclusion}\nSummary of Chapter~\\ref{ch:intro}.\n',
      'chapters/appendix.tex': '\\chapter{Supplementary Material}\nExtra derivations.\n',
      'references.bib': BIB,
    },
  },
  'KOMA-Script thesis (scrreprt)': {
    category: 'Theses', description: 'European-style thesis with KOMA-Script.',
    files: {
      'main.tex': r`\documentclass[12pt,a4paper,headings=standardclasses]{scrreprt}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{amsmath}
\usepackage{hyperref}
\subject{Master's Thesis}
\title{Thesis Title}
\author{Author Name}
\publishers{Supervised by Prof.~Supervisor}
\begin{document}
\maketitle
\tableofcontents
\chapter{Introduction}
Text.
\chapter{Conclusion}
Text.
\end{document}
`,
    },
  },

  // ---------------------------------------------------------------- Presentations & posters
  'Beamer presentation': {
    category: 'Presentations & posters', description: 'Slides with the Madrid theme, overlays and blocks.',
    files: {
      'main.tex': r`\documentclass{beamer}
\usetheme{Madrid}
\title{Presentation Title}
\author{Your Name}
\institute{Your Institution}
\date{\today}
\begin{document}
\frame{\titlepage}
\begin{frame}{Outline}\tableofcontents\end{frame}
\section{Introduction}
\begin{frame}{First slide}
  \begin{itemize}
    \item First point
    \pause
    \item Second point
  \end{itemize}
  \begin{block}{Key idea}
    Blocks highlight important content.
  \end{block}
\end{frame}
\section{Results}
\begin{frame}{Two columns}
  \begin{columns}
    \column{0.5\textwidth} Left column text.
    \column{0.5\textwidth} $\displaystyle \int_0^1 x^2\,dx = \frac13$
  \end{columns}
\end{frame}
\end{document}
`,
    },
  },
  'Beamer — Metropolis theme': {
    category: 'Presentations & posters', description: 'Modern flat slides (metropolis theme).',
    files: {
      'main.tex': r`\documentclass[aspectratio=169]{beamer}
\usetheme{metropolis}
\title{A Modern Presentation}
\subtitle{Using the metropolis theme}
\author{Your Name}
\date{\today}
\begin{document}
\maketitle
\section{Introduction}
\begin{frame}{Why?}
  \begin{itemize}
    \item Clean, minimal look
    \item Readable typography
  \end{itemize}
\end{frame}
\begin{frame}[standout]
  Questions?
\end{frame}
\end{document}
`,
    },
  },
  'Scientific poster (tikzposter)': {
    category: 'Presentations & posters', description: 'A0 conference poster with blocks in columns.',
    files: {
      'main.tex': r`\documentclass[25pt,a0paper,portrait]{tikzposter}
\usetheme{Simple}
\title{Poster Title}
\author{First Author, Second Author}
\institute{University}
\begin{document}
\maketitle
\begin{columns}
  \column{0.5}
  \block{Introduction}{Background and motivation of the research.}
  \block{Methods}{How the study was done. $$E = mc^2$$}
  \column{0.5}
  \block{Results}{Key findings with figures.}
  \block{Conclusions}{Take-home messages.}
\end{columns}
\end{document}
`,
    },
  },
  'Scientific poster (beamerposter)': {
    category: 'Presentations & posters', description: 'Landscape A0 poster built with beamer + beamerposter.',
    files: {
      'main.tex': r`\documentclass[final]{beamer}
\usepackage[size=a0,orientation=landscape,scale=1.4]{beamerposter}
\usetheme{default}
\setbeamercolor{block title}{bg=blue!60!black,fg=white}
\setbeamercolor{block body}{bg=blue!5}
\title{Poster Title}
\author{Author Names}
\institute{Institution}
\begin{document}
\begin{frame}[t]
\begin{center}{\Huge\bfseries\inserttitle}\\[0.5ex]{\Large\insertauthor\ --- \insertinstitute}\end{center}
\vspace{1cm}
\begin{columns}[t]
\column{0.3\linewidth}
\begin{block}{Introduction}Text.\end{block}
\column{0.3\linewidth}
\begin{block}{Results}Text.\end{block}
\column{0.3\linewidth}
\begin{block}{Conclusion}Text.\end{block}
\end{columns}
\end{frame}
\end{document}
`,
    },
  },

  // ---------------------------------------------------------------- CVs & letters
  'CV — moderncv': {
    category: 'CVs & letters', description: 'Classic CV with the moderncv class (banking style).',
    files: {
      'main.tex': r`\documentclass[11pt,a4paper,sans]{moderncv}
\moderncvstyle{banking}
\moderncvcolor{blue}
\usepackage[scale=0.8]{geometry}
\name{Jane}{Doe}
\title{Curriculum Vitae}
\email{jane@example.com}
\homepage{example.com}
\begin{document}
\makecvtitle
\section{Education}
\cventry{2020--2024}{PhD in Physics}{University}{City}{}{Thesis on something interesting.}
\cventry{2016--2020}{BSc in Physics}{College}{City}{}{}
\section{Experience}
\cventry{2024--now}{Research Scientist}{Company}{City}{}{Worked on things.}
\section{Skills}
\cvitem{Languages}{English, German}
\cvitem{Programming}{Python, C++, \LaTeX}
\end{document}
`,
    },
  },
  'CV — simple one page': {
    category: 'CVs & letters', description: 'One-page CV with standard packages only.',
    files: {
      'main.tex': r`\documentclass[11pt]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[margin=0.8in]{geometry}
\usepackage{enumitem,hyperref,titlesec}
\titleformat{\section}{\large\bfseries}{}{0pt}{}[\titlerule]
\pagestyle{empty}
\begin{document}
{\LARGE\bfseries Your Name}\\[2pt]
email@example.com \quad|\quad \url{https://github.com/you} \quad|\quad City, Country
\section*{Education}
\textbf{University} \hfill 2020--2024\\ BSc in Something, GPA 3.9/4.0
\section*{Experience}
\textbf{Software Engineer}, Company \hfill 2024--present
\begin{itemize}[leftmargin=*,nosep]
  \item Built a thing used by many people.
  \item Improved performance by 40\%.
\end{itemize}
\section*{Skills}
Python, TypeScript, \LaTeX, Git
\end{document}
`,
    },
  },
  'Cover letter (KOMA scrlttr2)': {
    category: 'CVs & letters', description: 'Formal letter with sender, recipient, subject and signature.',
    files: {
      'main.tex': r`\documentclass[fontsize=11pt,paper=a4,fromalign=right]{scrlttr2}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\setkomavar{fromname}{Your Name}
\setkomavar{fromaddress}{Street 1\\12345 City}
\setkomavar{fromemail}{you@example.com}
\setkomavar{subject}{Application for the position of Researcher}
\setkomavar{signature}{Your Name}
\begin{document}
\begin{letter}{Hiring Manager\\Company\\Street 2\\54321 City}
\opening{Dear Hiring Manager,}
I am writing to apply for the position advertised on your website.
\closing{Yours sincerely,}
\end{letter}
\end{document}
`,
    },
  },
  'Formal letter': {
    category: 'CVs & letters', description: 'Standard letter class.',
    files: {
      'main.tex': r`\documentclass{letter}
\signature{Your Name}
\address{Your Street \\ Your City}
\begin{document}
\begin{letter}{Recipient \\ Their Address}
\opening{Dear Sir or Madam,}
Body of the letter.
\closing{Yours faithfully,}
\end{letter}
\end{document}
`,
    },
  },

  // ---------------------------------------------------------------- Teaching & notes
  'Homework / problem set': {
    category: 'Teaching & notes', description: 'Problems and solutions with a header for course and name.',
    files: {
      'main.tex': r`\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath,amssymb,amsthm}
\usepackage{fancyhdr}
\pagestyle{fancy}
\fancyhf{}
\lhead{Course 101 --- Homework 1}
\rhead{Your Name}
\cfoot{\thepage}
\newtheorem*{problem}{Problem}
\newenvironment{solution}{\begin{proof}[Solution]}{\end{proof}}
\begin{document}
\begin{problem}[1]
Show that $\sum_{k=1}^{n} k = \frac{n(n+1)}{2}$.
\end{problem}
\begin{solution}
By induction on $n$. The base case $n=1$ holds. Assume it for $n$; then
\[ \sum_{k=1}^{n+1} k = \frac{n(n+1)}{2} + (n+1) = \frac{(n+1)(n+2)}{2}. \qedhere \]
\end{solution}
\end{document}
`,
    },
  },
  'Exam (exam class)': {
    category: 'Teaching & notes', description: 'Questions with points, parts, a grade table and solutions toggle.',
    files: {
      'main.tex': r`\documentclass[11pt,addpoints]{exam}
\usepackage{amsmath}
% \printanswers  % uncomment to show solutions
\begin{document}
\begin{center}{\Large Midterm Exam}\\[4pt] Course 101 --- \today\end{center}
\makebox[\textwidth]{Name:\enspace\hrulefill}
\begin{center}\gradetable[h][questions]\end{center}
\begin{questions}
\question[10] Compute $\int_0^1 x^2\,dx$.
\begin{solution} $1/3$. \end{solution}
\question Answer the following:
\begin{parts}
  \part[5] Define a group.
  \part[5] Give an example of a group.
\end{parts}
\question[5] Which is prime?
\begin{choices}\choice 4 \CorrectChoice 7 \choice 9\end{choices}
\end{questions}
\end{document}
`,
    },
  },
  'Lecture notes': {
    category: 'Teaching & notes', description: 'Notes with coloured theorem boxes (tcolorbox) and margin notes.',
    files: {
      'main.tex': r`\documentclass[11pt]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath,amssymb}
\usepackage[most]{tcolorbox}
\newtcbtheorem[number within=section]{theorem}{Theorem}{colback=green!5,colframe=green!45!black,fonttitle=\bfseries}{thm}
\newtcbtheorem[number within=section]{definition}{Definition}{colback=blue!5,colframe=blue!50!black,fonttitle=\bfseries}{def}
\title{Lecture Notes: Topic}
\author{Lecturer}
\begin{document}
\maketitle
\section{Basics}
\begin{definition}{Limit}{limit}
$\lim_{x\to a} f(x) = L$ if for every $\varepsilon>0$ there is $\delta>0$ such that \dots
\end{definition}
\begin{theorem}{Squeeze theorem}{squeeze}
If $g\le f\le h$ and $\lim g = \lim h = L$, then $\lim f = L$.
\end{theorem}
\marginpar{\footnotesize See Def.~\ref{def:limit}.}
\end{document}
`,
    },
  },
  'Tufte handout': {
    category: 'Teaching & notes', description: 'Wide-margin handout with side notes (tufte-handout).',
    files: {
      'main.tex': r`\documentclass{tufte-handout}
\usepackage{amsmath}
\title{A Tufte-Style Handout}
\author{Author}
\begin{document}
\maketitle
\begin{abstract}
Short abstract.
\end{abstract}
\section{Introduction}
Edward Tufte's books use wide margins for side notes.\sidenote{Like this one.}
Margin notes\marginnote{A margin note.} can hold figures and comments.
\end{document}
`,
    },
  },
  'Lab report': {
    category: 'Teaching & notes', description: 'Lab report with SI units (siunitx), data table and plot (pgfplots).',
    files: {
      'main.tex': r`\documentclass[11pt]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[margin=1in]{geometry}
\usepackage{siunitx,booktabs,pgfplots}
\pgfplotsset{compat=1.18}
\title{Lab Report: Measuring $g$ with a Pendulum}
\author{Student Name}
\begin{document}
\maketitle
\section{Objective}
Determine the gravitational acceleration $g = \qty{9.81}{\metre\per\second\squared}$.
\section{Data}
\begin{table}[h]\centering
\begin{tabular}{S[table-format=1.2] S[table-format=1.3]}\toprule
{Length (\unit{\metre})} & {Period (\unit{\second})}\\\midrule
0.25 & 1.003\\ 0.50 & 1.419\\ 0.75 & 1.738\\ 1.00 & 2.006\\\bottomrule
\end{tabular}\caption{Measurements.}\end{table}
\section{Analysis}
\begin{center}\begin{tikzpicture}
\begin{axis}[xlabel={$L$ (m)}, ylabel={$T^2$ (s$^2$)}, width=8cm]
\addplot[only marks] coordinates {(0.25,1.006) (0.5,2.014) (0.75,3.021) (1.0,4.024)};
\addplot[domain=0:1.05] {4.024*x};
\end{axis}\end{tikzpicture}\end{center}
\end{document}
`,
    },
  },
  'Cheat sheet (3 columns)': {
    category: 'Teaching & notes', description: 'Dense landscape reference sheet using multicol.',
    files: {
      'main.tex': r`\documentclass[9pt,landscape]{extarticle}
\usepackage[margin=0.4in]{geometry}
\usepackage{multicol,amsmath,amssymb}
\setlength{\parindent}{0pt}
\pagestyle{empty}
\begin{document}
\begin{multicols*}{3}
\section*{Derivatives}
$\frac{d}{dx}x^n = nx^{n-1}$\\ $\frac{d}{dx}e^x = e^x$\\ $\frac{d}{dx}\ln x = \frac1x$
\section*{Integrals}
$\int x^n\,dx = \frac{x^{n+1}}{n+1}+C$\\ $\int e^x\,dx = e^x + C$
\section*{Trigonometry}
$\sin^2x+\cos^2x = 1$\\ $\sin 2x = 2\sin x\cos x$
\end{multicols*}
\end{document}
`,
    },
  },

  // ---------------------------------------------------------------- Science & engineering
  'Algorithms & code': {
    category: 'Science & engineering', description: 'Pseudocode (algorithm2e) and syntax-highlighted listings.', assets: ['algorithm2e'],
    files: {
      'main.tex': r`\documentclass[11pt]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[ruled,vlined,linesnumbered]{algorithm2e}
\usepackage{listings,xcolor}
\lstset{basicstyle=\ttfamily\small,keywordstyle=\color{blue},commentstyle=\color{gray},frame=single,language=Python}
\begin{document}
\section{Pseudocode}
\begin{algorithm}[H]
\caption{Binary search}
\KwIn{Sorted array $A$, target $t$}
$lo \gets 0$, $hi \gets |A|-1$\;
\While{$lo \le hi$}{
  $mid \gets \lfloor (lo+hi)/2 \rfloor$\;
  \lIf{$A[mid] = t$}{\Return $mid$}
  \eIf{$A[mid] < t$}{$lo \gets mid+1$}{$hi \gets mid-1$}
}
\Return $-1$\;
\end{algorithm}
\section{Code}
\begin{lstlisting}
def fib(n):
    # iterative Fibonacci
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a
\end{lstlisting}
\end{document}
`,
    },
  },
  'Chemistry (chemfig + mhchem)': {
    category: 'Science & engineering', description: 'Structural formulae and reaction equations.', assets: ['mhchem', 'simplekv', 'chemgreek'],
    files: {
      'main.tex': r`\documentclass[11pt]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{chemfig}
\usepackage[version=4]{mhchem}
\begin{document}
\section*{Reactions}
\ce{2H2 + O2 -> 2H2O}\\[4pt]
\ce{CO2 + H2O <=> H2CO3}
\section*{Structures}
Ethanol: \chemfig{H-C(-[2]H)(-[6]H)-C(-[2]H)(-[6]H)-O-H}\qquad
Benzene: \chemfig{*6(=-=-=-)}
\end{document}
`,
    },
  },
  'Circuit diagrams (circuitikz)': {
    category: 'Science & engineering', description: 'Electrical circuits drawn with circuitikz.',
    files: {
      'main.tex': r`\documentclass[11pt]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[european]{circuitikz}
\begin{document}
\section*{RC low-pass filter}
\begin{center}\begin{circuitikz}
  \draw (0,0) to[sV, l=$V_{in}$] (0,3) to[R, l=$R$] (3,3) to[C, l=$C$] (3,0) -- (0,0);
  \draw (3,3) -- (5,3) node[right]{$V_{out}$};
\end{circuitikz}\end{center}
The cut-off frequency is $f_c = \frac{1}{2\pi RC}$.
\end{document}
`,
    },
  },
  'TikZ & pgfplots figures': {
    category: 'Science & engineering', description: 'Diagrams, function plots and a 3-D surface.',
    files: {
      'main.tex': r`\documentclass[11pt]{article}
\usepackage{tikz,pgfplots}
\pgfplotsset{compat=1.18}
\usetikzlibrary{arrows.meta,positioning}
\begin{document}
\section*{A flow diagram}
\begin{tikzpicture}[node distance=2cm, box/.style={draw, rounded corners, fill=blue!10, minimum width=2cm, minimum height=0.8cm}]
  \node[box] (a) {Input};
  \node[box, right=of a] (b) {Process};
  \node[box, right=of b] (c) {Output};
  \draw[-{Stealth}] (a) -- (b); \draw[-{Stealth}] (b) -- (c);
\end{tikzpicture}
\section*{Plots}
\begin{tikzpicture}
\begin{axis}[width=7cm, legend pos=north west]
  \addplot[domain=0:2*pi, samples=100, blue] {sin(deg(x))}; \addlegendentry{$\sin x$}
  \addplot[domain=0:2*pi, samples=100, red] {cos(deg(x))}; \addlegendentry{$\cos x$}
\end{axis}
\end{tikzpicture}
\begin{tikzpicture}
\begin{axis}[width=7cm, view={60}{30}]
  \addplot3[surf, domain=-2:2, samples=20] {exp(-x^2-y^2)};
\end{axis}
\end{tikzpicture}
\end{document}
`,
    },
  },
};

export const TEMPLATE_CATEGORIES = [...new Set(Object.values(TEMPLATES).map((t) => t.category))];

/** Copy the class files a template needs into its file set. */
export async function withAssets(t: Template): Promise<Record<string, string | Uint8Array>> {
  const files: Record<string, string | Uint8Array> = { ...t.files };
  if (!t.assets?.length) return files;
  const base = `${import.meta.env.BASE_URL}template-assets/`;
  const manifest: Record<string, string[]> = await fetch(base + 'manifest.json').then((r) => {
    if (!r.ok) throw new Error('Template class files are missing — run `npm run template-assets` and reload.');
    return r.json();
  });
  for (const pkg of t.assets) {
    for (const name of manifest[pkg] || []) {
      const res = await fetch(`${base}${pkg}/${name}`);
      if (!res.ok || (res.headers.get('content-type') || '').includes('text/html')) throw new Error(`Template file ${pkg}/${name} is missing — run \`npm run template-assets\` and restart the server.`);
      files[name] = /\.(pfb|tfm|vf|otf|ttf)$/i.test(name) ? new Uint8Array(await res.arrayBuffer()) : await res.text();
    }
  }
  return files;
}

/** Curated, open-licensed template repositories on GitHub (imported with their own license). */
export const GALLERY: { repo: string; title: string; category: string; license: string; engine?: Engine; main?: string; note?: string }[] = [
  { repo: 'jakegut/resume', title: "Jake's Résumé", category: 'CVs & letters', license: 'MIT', main: 'resume.tex' },
  { repo: 'sb2nov/resume', title: 'Software developer résumé', category: 'CVs & letters', license: 'MIT', main: 'sourabh_bajaj_resume.tex' },
  { repo: 'posquit0/Awesome-CV', title: 'Awesome CV', category: 'CVs & letters', license: 'LPPL-1.3c', engine: 'xelatex', main: 'examples/resume.tex' },
  { repo: 'deedy/Deedy-Resume', title: 'Deedy two-column résumé', category: 'CVs & letters', license: 'Apache-2.0', engine: 'xelatex' },
  { repo: 'billryan/resume', title: 'Elegant résumé (billryan)', category: 'CVs & letters', license: 'MIT', engine: 'xelatex' },
  { repo: 'dnl-blkv/mcdowell-cv', title: 'McDowell CV', category: 'CVs & letters', license: 'MIT' },
  { repo: 'jankapunkt/latexcv', title: 'latexcv collection', category: 'CVs & letters', license: 'MIT' },
  { repo: 'moderncv/moderncv', title: 'moderncv (with examples)', category: 'CVs & letters', license: 'LPPL-1.3c' },
  { repo: 'kks32/phd-thesis-template', title: 'Cambridge PhD thesis', category: 'Theses', license: 'MIT', main: 'thesis.tex' },
  { repo: 'fmarotta/kaobook', title: 'kaobook — books & theses with wide margins', category: 'Theses', license: 'LPPL-1.3c' },
  { repo: 'suchow/Dissertate', title: 'Dissertate', category: 'Theses', license: 'AGPL-3.0', engine: 'xelatex' },
  { repo: 'HolgerGerhardt/TeXTemplates', title: 'Academic templates (articles, theses, posters)', category: 'Theses', license: '0BSD' },
  { repo: 'ElegantLaTeX/ElegantBook', title: 'ElegantBook', category: 'Theses', license: 'LPPL-1.3c', engine: 'xelatex' },
  { repo: 'ElegantLaTeX/ElegantPaper', title: 'ElegantPaper (working papers)', category: 'Journals & conferences', license: 'LPPL-1.3c', engine: 'xelatex' },
  { repo: 'kourgeorge/arxiv-style', title: 'arXiv preprint style (NeurIPS-like)', category: 'Journals & conferences', license: 'MIT' },
  { repo: 'borisveytsman/acmart', title: 'ACM official acmart samples', category: 'Journals & conferences', license: 'LPPL-1.3c' },
  { repo: 'anishathalye/gemini', title: 'Gemini beamerposter theme', category: 'Presentations & posters', license: 'MIT', main: 'poster.tex' },
  { repo: 'anishathalye/auriga', title: 'Auriga minimalist beamer theme', category: 'Presentations & posters', license: 'MIT' },
  { repo: 'NguyenLabJHU/LaTeX-Templates', title: 'Article, report and beamer templates', category: 'Basics', license: 'MIT' },
  { repo: 'Wandmalfarbe/pandoc-latex-template', title: 'Eisvogel (pandoc LaTeX)', category: 'Basics', license: 'BSD-3-Clause', note: 'Designed for pandoc; contains example .tex output.' },
];
