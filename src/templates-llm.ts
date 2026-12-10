// "Created by LLM" templates. Written by Claude for Over-The-Leaf, modelled on the
// venues and books in the user's own reading library (computational neuroscience,
// statistical physics, dynamical systems, machine learning). They imitate the
// *layout conventions* of those venues (section order, front matter, typography)
// using only standard LaTeX packages. They are not official publisher templates
// and use no publisher logos or class files: check your journal's author guide
// before submitting.
import type { Template } from './templates';

const CAT = 'Created by LLM';
const NOTE = ' Unofficial look-alike written by an LLM; check the author guide before submitting.';

// Real, accurately cited references from the field, so citations render meaningfully.
const BIB = String.raw`@article{wilson1972,
  author  = {Wilson, Hugh R. and Cowan, Jack D.},
  title   = {Excitatory and inhibitory interactions in localized populations of model neurons},
  journal = {Biophysical Journal},
  volume  = {12},
  number  = {1},
  pages   = {1--24},
  year    = {1972}
}

@article{hopfield1984,
  author  = {Hopfield, John J.},
  title   = {Neurons with graded response have collective computational properties like those of two-state neurons},
  journal = {Proceedings of the National Academy of Sciences},
  volume  = {81},
  number  = {10},
  pages   = {3088--3092},
  year    = {1984}
}

@article{sompolinsky1988,
  author  = {Sompolinsky, Haim and Crisanti, Andrea and Sommers, Hans-J{\"u}rgen},
  title   = {Chaos in random neural networks},
  journal = {Physical Review Letters},
  volume  = {61},
  number  = {3},
  pages   = {259--262},
  year    = {1988}
}

@article{beggs2003,
  author  = {Beggs, John M. and Plenz, Dietmar},
  title   = {Neuronal avalanches in neocortical circuits},
  journal = {Journal of Neuroscience},
  volume  = {23},
  number  = {35},
  pages   = {11167--11177},
  year    = {2003}
}

@article{hafting2005,
  author  = {Hafting, Torkel and Fyhn, Marianne and Molden, Sturla and Moser, May-Britt and Moser, Edvard I.},
  title   = {Microstructure of a spatial map in the entorhinal cortex},
  journal = {Nature},
  volume  = {436},
  pages   = {801--806},
  year    = {2005}
}

@article{macdonald2011,
  author  = {MacDonald, Christopher J. and Lepage, Kyle Q. and Eden, Uri T. and Eichenbaum, Howard},
  title   = {Hippocampal \lq\lq time cells'' bridge the gap in memory for discontiguous events},
  journal = {Neuron},
  volume  = {71},
  number  = {4},
  pages   = {737--749},
  year    = {2011}
}

@book{dayan2001,
  author    = {Dayan, Peter and Abbott, L. F.},
  title     = {Theoretical Neuroscience: Computational and Mathematical Modeling of Neural Systems},
  publisher = {MIT Press},
  address   = {Cambridge, MA},
  year      = {2001}
}

@book{ermentrout2010,
  author    = {Ermentrout, G. Bard and Terman, David H.},
  title     = {Mathematical Foundations of Neuroscience},
  publisher = {Springer},
  address   = {New York},
  year      = {2010}
}
`;

// Placeholder prose so every template previews as a full-looking paper. It reads like
// a paper but is invented filler: replace it with your own text.
const FILL = [
  String.raw`Placeholder text. Over the past decade, large-scale recordings have made it possible to monitor thousands of neurons simultaneously across behavioural states. These data reveal low-dimensional structure in population activity, slow drift of single-neuron tuning, and transitions between asynchronous and oscillatory regimes that depend on arousal and task demands. A central open question is which circuit mechanisms set the operating point of a network, and how that operating point constrains coding and memory.`,
  String.raw`Placeholder text. In this work we take a deliberately minimal approach. We reduce a recurrent circuit to two interacting populations, characterise its fixed points and their stability, and ask which qualitative behaviours survive the addition of noise, heterogeneity and slow adaptation. The resulting picture is simple enough to analyse with pen and paper, yet rich enough to reproduce a range of experimentally observed phenomena.`,
  String.raw`Placeholder text. Across all parameter sets we tested ($n = 240$ random draws), the damping rate of oscillations decreased monotonically as the network approached the bifurcation, while the oscillation frequency changed by less than 8\%. Adding independent noise to each population broadened the spectral peak but did not shift it, consistent with a stochastic resonance interpretation. Sweeping the inhibitory time constant moved the transition point smoothly, with no evidence of hysteresis in this regime.`,
  String.raw`Placeholder text. Several limitations should be noted. The rate description ignores spike timing and therefore cannot capture synchrony at fine time scales. Our analysis also assumes stationary inputs, whereas sensory drive in behaving animals is strongly time dependent. Finally, the parameters were chosen for analytical convenience rather than fitted to a specific preparation; a quantitative comparison with recordings is left for future work.`,
  String.raw`Placeholder text. Despite these caveats, the framework makes concrete, testable predictions. It predicts that pharmacologically strengthening inhibition should increase oscillation damping, that avalanche exponents should depend on behavioural state, and that tuning drift should be strongest when the network operates closest to the transition. Each of these predictions can be tested with existing recording and perturbation techniques.`,
];

// pgfplots figure: damped E/I oscillation (illustrative, analytic curves).
const FIG = (width = '\\linewidth') => String.raw`\begin{tikzpicture}
\begin{axis}[width=${width}, height=0.6*${width}, xlabel={time $t/\tau$}, ylabel={rate},
  legend style={draw=none, fill=none, font=\footnotesize}, legend pos=north east,
  tick label style={font=\footnotesize}, label style={font=\footnotesize}, axis lines=left]
\addplot[domain=0:20, samples=160, thick, color=red!70!black] {0.5+0.35*exp(-x/8)*cos(deg(1.1*x))};
\addlegendentry{$E(t)$}
\addplot[domain=0:20, samples=160, thick, dashed, color=blue!70!black] {0.4+0.3*exp(-x/8)*cos(deg(1.1*x-0.9))};
\addlegendentry{$I(t)$}
\end{axis}
\end{tikzpicture}`;

const MODEL = String.raw`We consider coupled excitatory ($E$) and inhibitory ($I$) populations \cite{wilson1972},
\begin{align}
  \tau_E \frac{dE}{dt} &= -E + S\!\left(w_{EE}E - w_{EI}I + h_E\right), \label{eq:E}\\
  \tau_I \frac{dI}{dt} &= -I + S\!\left(w_{IE}E - w_{II}I + h_I\right), \label{eq:I}
\end{align}
with sigmoidal gain $S(x) = 1/(1+e^{-x})$. Linearising Eqs.~\eqref{eq:E}--\eqref{eq:I} around a fixed point $(E^*,I^*)$ gives the Jacobian $J$; a Hopf bifurcation occurs when $\operatorname{tr}J = 0$ with $\det J > 0$.

${FILL[1]}`;

const RESULTS = (ref: string) => String.raw`Figure~\ref{${ref}} shows damped oscillations as the network approaches the bifurcation. Near criticality, activity propagates in scale-free cascades, as observed in cortical slices \cite{beggs2003}. In large random networks the same mechanism produces a transition to chaos \cite{sompolinsky1988}, while symmetric couplings yield attractor dynamics \cite{hopfield1984}.

${FILL[2]}`;

const DISCUSSION = String.raw`Population models of this kind remain a compact description of cortical dynamics. Extending them to spatially structured inputs links them to grid cells in the entorhinal cortex \cite{hafting2005} and to sequential \lq\lq time cell'' activity in the hippocampus \cite{macdonald2011}.

${FILL[0]}

${FILL[3]}

${FILL[4]}`;

const AUTHORS_PLAIN = String.raw`Ada Lovelace\textsuperscript{1,*}, Alan Turing\textsuperscript{2}, Emmy Noether\textsuperscript{1}`;
const AFFILS_PLAIN = String.raw`\textsuperscript{1}Department of Theoretical Neuroscience, Example University, City, Country\\
\textsuperscript{2}Institute for Complex Systems, Example Institute, City, Country\\
\textsuperscript{*}Corresponding author: ada@example.org`;
const TITLE = 'Oscillations and criticality in excitatory--inhibitory networks';
const ABSTRACT = 'Excitatory--inhibitory (E--I) circuits are a basic motif of cortical computation. Here we analyse a two-population rate model, derive the conditions for a Hopf bifurcation, and show how proximity to this transition shapes oscillations and avalanche-like activity. Replace this paragraph with your abstract (typically 150--250 words).';

const MATH = String.raw`\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage{pgfplots}
\pgfplotsset{compat=1.18}
\usepackage[hidelinks]{hyperref}`;

const t = (description: string, files: Record<string, string>, engine?: Template['engine']): Template =>
  ({ category: CAT, description: description + NOTE, engine, files: { ...files, 'references.bib': files['references.bib'] ?? BIB } });

export const LLM_TEMPLATES: Record<string, Template> = {
  'PLOS-style research article': t('Wide left margin, shaded abstract, Author summary, numbered citations, line numbers. Modelled on PLOS Computational Biology.', {
    'main.tex': String.raw`\documentclass[10pt,letterpaper]{article}
\usepackage[top=0.85in,left=2.75in,right=0.6in,bottom=1in,footskip=0.75in,marginparwidth=2in,marginparsep=0.25in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\renewcommand{\familydefault}{\sfdefault}
\usepackage{xcolor}
${MATH}
\usepackage[numbers,square,sort&compress]{natbib}
\usepackage{lineno}
\usepackage[labelfont=bf,labelsep=period,justification=raggedright,singlelinecheck=off]{caption}
\usepackage{titlesec}
\titleformat{\section}{\normalfont\Large\bfseries}{}{0pt}{}
\titleformat{\subsection}{\normalfont\large\bfseries}{}{0pt}{}
\definecolor{plosgray}{gray}{0.92}
\raggedright
\setlength{\parindent}{0.5cm}
\linenumbers

\begin{document}
\vspace*{0.2in}
\begin{flushleft}
{\Large\textbf{${TITLE}}}
\newline\\
${AUTHORS_PLAIN}
\\\bigskip
${AFFILS_PLAIN}
\end{flushleft}

\section*{Abstract}
\noindent\colorbox{plosgray}{\parbox{\dimexpr\linewidth-2\fboxsep}{${ABSTRACT}}}

\section*{Author summary}
A plain-language summary of 150--200 words for a non-specialist audience: what question you asked, what you found, and why it matters.

\section*{Introduction}
Rate models describe the mean activity of neural populations \cite{wilson1972,dayan2001}. ${DISCUSSION}

\section*{Materials and methods}
\subsection*{Model}
${MODEL}

\section*{Results}
${RESULTS('fig1')}

\begin{figure}[htbp]
\centering
${FIG('0.7\\linewidth')}
\caption{{\bf Damped E--I oscillations.} Excitatory (solid) and inhibitory (dashed) rates relax to the fixed point through a spiral.}
\label{fig1}
\end{figure}

\section*{Discussion}
${DISCUSSION}

\section*{Supporting information}
\paragraph*{S1 Fig.} {\bf Bifurcation diagram.} Description of the supplementary figure.

\section*{Acknowledgments}
We thank our colleagues for discussions.

\nolinenumbers
\bibliographystyle{unsrtnat}
\bibliography{references}
\end{document}
`,
  }),

  'eLife-style research article': t('Large sans title, eLife digest, margin metadata column, author-year citations. Modelled on eLife.', {
    'main.tex': String.raw`\documentclass[10pt]{article}
\usepackage[a4paper,left=6.2cm,right=1.6cm,top=2cm,bottom=2.2cm,marginparwidth=4.2cm,marginparsep=0.6cm,reversemarginpar]{geometry}
\usepackage[T1]{fontenc}
\usepackage[scaled]{helvet}
\renewcommand{\familydefault}{\sfdefault}
\usepackage{xcolor}
${MATH}
\usepackage[round]{natbib}
\usepackage{titlesec}
\usepackage[labelfont={bf,color=elifeblue},labelsep=period,font=small]{caption}
\definecolor{elifeblue}{HTML}{0072BC}
\titleformat{\section}{\color{elifeblue}\Large\bfseries}{}{0pt}{}
\titleformat{\subsection}{\large\bfseries}{}{0pt}{}
\setlength{\parindent}{0pt}\setlength{\parskip}{0.6em}
\newcommand{\sidenote}[1]{\marginpar{\raggedright\scriptsize #1}}

\begin{document}
\sidenote{\textbf{*For correspondence:}\\ada@example.org\\[1ex]\textbf{Competing interests:} The authors declare no competing interests.\\[1ex]\textbf{Funding:} See page 4\\[1ex]\textbf{Received:} 1 January 2026\\\textbf{Accepted:} 1 June 2026}
{\color{elifeblue}\fontsize{22}{26}\selectfont\bfseries ${TITLE}\par}
\vspace{1em}
{\large ${AUTHORS_PLAIN}\par}
\vspace{0.6em}
{\footnotesize ${AFFILS_PLAIN}\par}
\vspace{1.2em}
{\color{elifeblue}\rule{\linewidth}{0.8pt}}
\textbf{\color{elifeblue}Abstract}\quad ${ABSTRACT}

\textbf{\color{elifeblue}eLife digest}\quad A longer plain-language summary (300--400 words) aimed at readers outside the field. Explain the background, what you did, and the implications.
{\color{elifeblue}\rule{\linewidth}{0.8pt}}

\section{Introduction}
Rate models describe population activity \citep{wilson1972}. ${DISCUSSION}

\section{Results}
\subsection{A two-population model}
${MODEL}

\subsection{Approach to the bifurcation}
${RESULTS('fig:dyn')}

\begin{figure}[htbp]
\centering
${FIG('0.8\\linewidth')}
\caption{\textbf{Damped oscillations near the Hopf point.} Solid, excitatory rate; dashed, inhibitory rate.}
\label{fig:dyn}
\end{figure}

\section{Discussion}
${DISCUSSION}

\section{Methods}
Simulations used forward Euler integration with $\Delta t = 0.01\,\tau$.

\section*{Acknowledgements}
We thank our colleagues.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
  }),

  'Cell Press-style article (Neuron, Cell Reports)': t('Highlights, In Brief, graphical abstract box, Summary, STAR Methods with key resources table. Modelled on Cell Press journals.', {
    'main.tex': String.raw`\documentclass[10pt]{article}
\usepackage[letterpaper,margin=0.9in]{geometry}
\usepackage[T1]{fontenc}
\usepackage[scaled]{helvet}
\renewcommand{\familydefault}{\sfdefault}
\usepackage{xcolor}
${MATH}
\usepackage[round]{natbib}
\usepackage{titlesec,booktabs,tabularx,multicol}
\usepackage[labelfont=bf,font=small]{caption}
\definecolor{cellblue}{HTML}{00A0DF}
\titleformat{\section}{\color{cellblue}\large\bfseries\MakeUppercase}{}{0pt}{}
\titleformat{\subsection}{\normalsize\bfseries}{}{0pt}{}
\setlength{\parindent}{1em}
\newcommand{\cellbox}[2]{\par\noindent{\color{cellblue}\bfseries #1}\par\vspace{2pt}{\small #2}\par\vspace{8pt}}

\begin{document}
{\color{cellblue}\large\bfseries Article}\par\vspace{6pt}
{\LARGE\bfseries ${TITLE}\par}
\vspace{10pt}
\noindent\begin{minipage}[t]{0.58\linewidth}
\cellbox{Graphical abstract}{\fbox{\parbox[c][5.5cm][c]{\dimexpr\linewidth-2\fboxsep-2\fboxrule}{\centering ${FIG('0.85\\linewidth')}}}}
\cellbox{Highlights}{\begin{itemize}\setlength\itemsep{1pt}
\item E--I rate models undergo a Hopf bifurcation
\item Proximity to the bifurcation sets oscillation damping
\item Near-critical networks produce avalanche-like activity
\item Up to four bullets of at most 85 characters
\end{itemize}}
\end{minipage}\hfill
\begin{minipage}[t]{0.38\linewidth}
\cellbox{Authors}{Ada Lovelace, Alan Turing, Emmy Noether}
\cellbox{Correspondence}{ada@example.org}
\cellbox{In brief}{Lovelace et al.\ show that a two-population model captures oscillatory and critical regimes of cortical activity. An In Brief of about 50 words summarises the paper for a broad audience.}
\end{minipage}

\newpage
\section{Summary}
${ABSTRACT}

\section{Introduction}
${DISCUSSION}

\section{Results}
\subsection{Model}
${MODEL}
\subsection{Dynamics near criticality}
${RESULTS('fig1')}
\begin{figure}[htbp]\centering ${FIG('0.6\\linewidth')}
\caption{\textbf{Damped E--I oscillations.} (A) Excitatory and inhibitory rates.}\label{fig1}\end{figure}

\section{Discussion}
${DISCUSSION}
\subsection{Limitations of the study}
State the main limitations here.

\section{\texorpdfstring{STAR$\star$Methods}{STAR Methods}}
\subsection{Key resources table}
\noindent\begin{tabularx}{\linewidth}{@{}Xll@{}}
\toprule
REAGENT or RESOURCE & SOURCE & IDENTIFIER\\
\midrule
\multicolumn{3}{@{}l}{\textit{Software and algorithms}}\\
Python 3.12 & Python Software Foundation & RRID:SCR\_008394\\
Simulation code & This paper & doi:10.5281/zenodo.0000000\\
\bottomrule
\end{tabularx}
\subsection{Resource availability}
\textbf{Lead contact.} Requests should be directed to the lead contact, Ada Lovelace (ada@example.org).
\subsection{Method details}
Rate equations were integrated numerically.
\subsection{Quantification and statistical analysis}
Describe statistical tests.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
  }),

  'Journal of Neuroscience-style article': t('Two columns, Times, Significance Statement, Abstract, author-year citations. Modelled on J. Neurosci.', {
    'main.tex': String.raw`\documentclass[10pt,twocolumn]{article}
\usepackage[letterpaper,margin=0.75in,columnsep=0.25in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{mathptmx}
\usepackage[scaled=0.9]{helvet}
${MATH}
\usepackage[round]{natbib}
\usepackage{titlesec}
\usepackage[labelfont=bf,font=small,labelsep=period]{caption}
\titleformat{\section}{\normalsize\bfseries}{}{0pt}{}
\titleformat{\subsection}{\normalsize\itshape}{}{0pt}{}
\titlespacing*{\section}{0pt}{1.2ex}{0.6ex}

\begin{document}
\twocolumn[{%
\noindent{\small\sffamily Research Articles: Systems/Circuits}\par\vspace{8pt}
\noindent{\LARGE ${TITLE}\par}\vspace{8pt}
\noindent{\sffamily ${AUTHORS_PLAIN}}\par\vspace{4pt}
\noindent{\footnotesize ${AFFILS_PLAIN}}\par\vspace{10pt}
\noindent\begin{minipage}{\textwidth}\small ${ABSTRACT}

\medskip\noindent\textit{Key words:} criticality; E--I balance; oscillations; rate models\end{minipage}
\par\vspace{8pt}
\noindent\fbox{\begin{minipage}{\dimexpr\textwidth-2\fboxsep-2\fboxrule}\small\textbf{Significance Statement}\par
A 120-word statement for a general scientific audience explaining why the findings matter.\end{minipage}}
\vspace{14pt}}]

\section*{Introduction}
${DISCUSSION}

\section*{Materials and Methods}
\subsection*{Network model}
${MODEL}

\section*{Results}
${RESULTS('fig1')}
\begin{figure}[t]\centering ${FIG()}
\caption{Damped E--I oscillations. Solid, excitatory; dashed, inhibitory.}\label{fig1}\end{figure}

\section*{Discussion}
${DISCUSSION}

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
  }),

  'PNAS-style research article': t('Two columns, Significance box, colored drop-in section rules, numbered references. Modelled on PNAS.', {
    'main.tex': String.raw`\documentclass[10pt,twocolumn]{article}
\usepackage[letterpaper,top=0.75in,bottom=0.8in,left=0.65in,right=0.65in,columnsep=0.25in]{geometry}
\usepackage[T1]{fontenc}
\usepackage[scaled]{helvet}
\renewcommand{\familydefault}{\sfdefault}
\usepackage{xcolor}
${MATH}
\usepackage[numbers,super,sort&compress]{natbib}
\usepackage{titlesec,lettrine}
\usepackage[labelfont=bf,font=footnotesize,labelsep=period]{caption}
\definecolor{pnasblue}{RGB}{0,101,164}
\titleformat{\section}{\color{pnasblue}\normalsize\bfseries}{}{0pt}{}
\titleformat{\subsection}{\small\bfseries}{}{0pt}{}

\begin{document}
\twocolumn[{%
\noindent{\color{pnasblue}\rule{\textwidth}{2pt}}\par\vspace{6pt}
\noindent{\huge\bfseries ${TITLE}\par}\vspace{8pt}
\noindent{\small ${AUTHORS_PLAIN}}\par\vspace{4pt}
\noindent{\scriptsize ${AFFILS_PLAIN}}\par\vspace{10pt}
\noindent\begin{minipage}[t]{0.62\textwidth}\small\bfseries ${ABSTRACT}\par\medskip
\mdseries\footnotesize neural networks \textbar{} criticality \textbar{} oscillations\end{minipage}\hfill
\colorbox{pnasblue!10}{\begin{minipage}[t]{0.33\textwidth}\footnotesize{\color{pnasblue}\bfseries Significance}\par
A 120-word statement of significance written for an undergraduate-educated reader.\end{minipage}}
\vspace{14pt}}]

\lettrine[lines=2]{N}{eural} circuits balance excitation and inhibition \cite{wilson1972}. ${DISCUSSION}

\section*{Results}
\subsection*{Model}
${MODEL}
\subsection*{Approach to criticality}
${RESULTS('fig1')}
\begin{figure}[t]\centering ${FIG()}
\caption{Damped E--I oscillations.}\label{fig1}\end{figure}

\section*{Discussion}
${DISCUSSION}

\section*{Materials and Methods}
Simulation details. Data and code availability statement.

\footnotesize
\bibliographystyle{unsrtnat}
\bibliography{references}
\end{document}
`,
  }),

  'Nature-style article (Nature, Nature Neuroscience)': t('Bold summary paragraph, compact two-column body, superscript citations, Methods after references. Modelled on Nature journals.', {
    'main.tex': String.raw`\documentclass[10pt]{article}
\usepackage[a4paper,margin=0.8in,columnsep=0.22in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{mathptmx}
\usepackage[scaled=0.92]{helvet}
${MATH}
\usepackage[numbers,super,sort&compress]{natbib}
\usepackage{multicol,titlesec}
\usepackage[labelfont=bf,font=small,labelsep=period,figurename=Fig.]{caption}
\titleformat{\section}{\sffamily\bfseries}{}{0pt}{}
\titleformat{\subsection}{\sffamily\small\bfseries}{}{0pt}{}

\begin{document}
\noindent{\sffamily\small Article}\par\vspace{6pt}
\noindent{\sffamily\fontsize{24}{28}\selectfont\bfseries ${TITLE}\par}\vspace{10pt}
\noindent{\sffamily\small ${AUTHORS_PLAIN}}\par\vspace{12pt}
\noindent{\bfseries ${ABSTRACT}}\par\vspace{12pt}

\begin{figure}[b]\centering ${FIG('0.55\\linewidth')}
\caption{\textbf{Damped E--I oscillations.} Solid, excitatory; dashed, inhibitory.}\label{fig1}\end{figure}

\begin{multicols}{2}
Rate models capture cortical population dynamics\cite{wilson1972}. ${DISCUSSION}

\section*{A two-population model}
${MODEL}

\section*{Dynamics near the bifurcation}
${RESULTS('fig1')}

\section*{Discussion}
${DISCUSSION}
\end{multicols}

{\small
\bibliographystyle{unsrtnat}
\bibliography{references}}

\section*{Methods}
\subsection*{Simulations}
Online Methods go here, after the main references.
\subsection*{Data availability}
State where data can be found.
\subsection*{Code availability}
State where code can be found.
\end{document}
`,
  }),

  'Physical Review Letter (REVTeX, theory)': {
    category: CAT, assets: ['revtex'],
    description: 'Four-page PRL-format letter (REVTeX 4.2, prl option) with a statistical-physics-of-networks sample.' + NOTE,
    files: {
      'main.tex': String.raw`\documentclass[aps,prl,twocolumn,superscriptaddress,showpacs,amsmath,amssymb,reprint]{revtex4-2}
\usepackage{graphicx}
\usepackage{pgfplots}
\pgfplotsset{compat=1.18}
\usepackage[hidelinks]{hyperref}
\begin{document}
\title{${TITLE}}
\author{Ada Lovelace}
\email{ada@example.org}
\affiliation{Department of Theoretical Neuroscience, Example University, City, Country}
\author{Alan Turing}
\affiliation{Institute for Complex Systems, Example Institute, City, Country}
\date{\today}
\begin{abstract}
${ABSTRACT}
\end{abstract}
\maketitle

\emph{Introduction.}---Random recurrent networks show a transition to chaos \cite{sompolinsky1988}. ${DISCUSSION}

\emph{Model.}---${MODEL}

\emph{Results.}---${RESULTS('fig1')}
\begin{figure}[t]${FIG('\\columnwidth')}
\caption{Damped E--I oscillations near the Hopf point.}\label{fig1}\end{figure}

\emph{Conclusion.}---${DISCUSSION}

\begin{acknowledgments}
We thank our colleagues.
\end{acknowledgments}
\bibliography{references}
\end{document}
`,
      'references.bib': BIB,
    },
  },

  'Frontiers-style article': t('Colored sans title, keywords, numbered sections, author-year references. Modelled on Frontiers journals.', {
    'main.tex': String.raw`\documentclass[10pt]{article}
\usepackage[a4paper,margin=2.2cm]{geometry}
\usepackage[T1]{fontenc}
\usepackage[scaled]{helvet}
\renewcommand{\familydefault}{\sfdefault}
\usepackage{xcolor}
${MATH}
\usepackage[round]{natbib}
\usepackage{titlesec,lineno}
\usepackage[labelfont=bf,font=small]{caption}
\definecolor{frontblue}{HTML}{1F5D99}
\titleformat{\section}{\color{frontblue}\large\bfseries}{\thesection}{1em}{\MakeUppercase}
\titleformat{\subsection}{\bfseries}{\thesubsection}{1em}{}
\linenumbers

\begin{document}
\noindent{\small\color{frontblue}\bfseries ORIGINAL RESEARCH}\par\vspace{8pt}
\noindent{\color{frontblue}\LARGE\bfseries ${TITLE}\par}\vspace{8pt}
\noindent{\bfseries ${AUTHORS_PLAIN}}\par\vspace{4pt}
\noindent{\footnotesize ${AFFILS_PLAIN}}\par\vspace{12pt}
\noindent\textbf{Abstract}\par ${ABSTRACT}\par\medskip
\noindent\textbf{Keywords:} rate model, Wilson--Cowan, criticality, oscillations, E--I balance

\section{Introduction}
${DISCUSSION}
\section{Materials and Methods}
${MODEL}
\section{Results}
${RESULTS('fig1')}
\begin{figure}[htbp]\centering ${FIG('0.6\\linewidth')}\caption{Damped E--I oscillations.}\label{fig1}\end{figure}
\section{Discussion}
${DISCUSSION}

\section*{Conflict of Interest}
The authors declare that the research was conducted in the absence of any commercial or financial relationships that could be construed as a potential conflict of interest.
\section*{Author Contributions}
AL and AT designed the study; EN performed the analysis.
\section*{Data Availability Statement}
The code is available at a public repository.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
  }),

  'Journal of Neurophysiology-style review': t('Review layout with NEW & NOTEWORTHY box, small-caps section heads, Times. Modelled on J. Neurophysiol. reviews.', {
    'main.tex': String.raw`\documentclass[10pt,twocolumn]{article}
\usepackage[letterpaper,margin=0.8in,columnsep=0.25in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{mathptmx}
${MATH}
\usepackage[round]{natbib}
\usepackage{titlesec}
\usepackage[labelfont=bf,font=small]{caption}
\titleformat{\section}{\normalsize\scshape}{}{0pt}{}
\titleformat{\subsection}{\normalsize\itshape}{}{0pt}{}

\begin{document}
\twocolumn[{%
\noindent{\small\bfseries REVIEW}\quad{\small\itshape Theoretical perspectives}\par\vspace{8pt}
\noindent{\LARGE\bfseries Fifty years of population models: from Wilson--Cowan to criticality\par}\vspace{8pt}
\noindent ${AUTHORS_PLAIN}\par\vspace{3pt}
\noindent{\footnotesize ${AFFILS_PLAIN}}\par\vspace{10pt}
\noindent\begin{minipage}{\textwidth}\small ${ABSTRACT}\par\smallskip
\textbf{\textit{Keywords:}} mean-field theory; neural field models; oscillations\end{minipage}\par\vspace{8pt}
\noindent\fbox{\begin{minipage}{\dimexpr\textwidth-2\fboxsep-2\fboxrule}\small\textbf{NEW \& NOTEWORTHY}\enspace A 75-word summary of what is new in this article.\end{minipage}}\vspace{14pt}}]

\section*{Introduction}
${DISCUSSION}
\section*{The Wilson--Cowan Equations}
${MODEL}
\section*{Oscillations and Criticality}
${RESULTS('fig1')}
\begin{figure}[t]\centering ${FIG()}\caption{Damped E--I oscillations.}\label{fig1}\end{figure}
\section*{Outlook}
${DISCUSSION}
\section*{Grants}
List funding sources.
\section*{Disclosures}
No conflicts of interest, financial or otherwise, are declared by the authors.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
  }),

  'Springer journal-style article (Biological Cybernetics)': t('Single column, small abstract and keywords block, numbered sections, numbered citations. Modelled on Springer life-science journals.', {
    'main.tex': String.raw`\documentclass[11pt]{article}
\usepackage[a4paper,margin=2.5cm]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
${MATH}
\usepackage{amsthm}
\usepackage[numbers,square,sort&compress]{natbib}
\usepackage{titlesec}
\usepackage[labelfont=bf,font=small,labelsep=space]{caption}
\titleformat{\section}{\large\bfseries}{\thesection}{1em}{}
\titleformat{\subsection}{\normalsize\bfseries}{\thesubsection}{1em}{}
\newtheorem{proposition}{Proposition}
\renewenvironment{abstract}{\small\noindent\textbf{Abstract}\enspace}{\par}

\begin{document}
\noindent{\small ORIGINAL ARTICLE}\par\vspace{10pt}
\noindent{\LARGE\bfseries ${TITLE}\par}\vspace{10pt}
\noindent ${AUTHORS_PLAIN}\par\vspace{6pt}
\noindent{\footnotesize Received: date / Accepted: date}\par\vspace{12pt}
\begin{abstract}${ABSTRACT}\end{abstract}
\smallskip\noindent{\small\textbf{Keywords}\enspace Neural mass models $\cdot$ Hopf bifurcation $\cdot$ Criticality}
\vspace{6pt}\hrule

\section{Introduction}
${DISCUSSION}
\section{Model}
${MODEL}
\begin{proposition}The fixed point loses stability through a Hopf bifurcation when $\operatorname{tr}J$ changes sign with $\det J>0$.\end{proposition}
\begin{proof}Follows from the eigenvalues $\lambda_\pm = \tfrac12\left(\operatorname{tr}J \pm \sqrt{(\operatorname{tr}J)^2 - 4\det J}\right)$.\end{proof}
\section{Results}
${RESULTS('fig1')}
\begin{figure}[htbp]\centering ${FIG('0.6\\linewidth')}\caption{Damped E--I oscillations.}\label{fig1}\end{figure}
\section{Discussion}
${DISCUSSION}

\paragraph{Acknowledgements} Funding sources.
\paragraph{Declarations} Conflict of interest: the authors declare none.

\bibliographystyle{unsrtnat}
\bibliography{references}
\end{document}
`,
  }),

  'SIAM-style applied dynamics article': t('Small-caps title, theorem-heavy, AMS subject classifications, footnoted affiliations. Modelled on SIAM J. Applied Dynamical Systems.', {
    'main.tex': String.raw`\documentclass[10pt]{article}
\usepackage[letterpaper,textwidth=5.2in,textheight=8.3in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
${MATH}
\usepackage{amsthm}
\usepackage{titlesec}
\usepackage[numbers,square]{natbib}
\titleformat{\section}{\normalsize\bfseries}{\thesection.}{0.5em}{}
\titleformat{\subsection}{\normalsize\bfseries}{\thesubsection.}{0.5em}{}
\theoremstyle{plain}
\newtheorem{theorem}{Theorem}[section]
\newtheorem{lemma}[theorem]{Lemma}
\theoremstyle{definition}
\newtheorem{definition}[theorem]{Definition}
\theoremstyle{remark}
\newtheorem{remark}[theorem]{Remark}

\begin{document}
\begin{center}
{\large\scshape Mixed-mode oscillations in excitatory--inhibitory networks with multiple timescales\par}
\vspace{10pt}
{\scshape Ada Lovelace\footnote{Department of Mathematics, Example University (ada@example.org).}\ and Alan Turing\footnote{Institute for Complex Systems, Example Institute.}}
\end{center}
\vspace{6pt}
{\small\noindent\textbf{Abstract.} ${ABSTRACT}

\smallskip\noindent\textbf{Key words.} slow--fast systems, canards, Hopf bifurcation, neural mass models

\smallskip\noindent\textbf{AMS subject classifications.} 34C23, 34E15, 92C20}

\section{Introduction}
Geometric singular perturbation theory gives a rigorous account of neural rhythms \cite{ermentrout2010}. ${DISCUSSION}

\section{Setting}
${MODEL}
\begin{definition}A point $(E^*,I^*)$ is a \emph{fixed point} if the right-hand sides of \eqref{eq:E}--\eqref{eq:I} vanish.\end{definition}
\begin{theorem}\label{thm:hopf}Suppose $\operatorname{tr}J(\mu_0)=0$, $\det J(\mu_0)>0$ and $\frac{d}{d\mu}\operatorname{tr}J(\mu_0)\neq0$. Then a family of periodic orbits emerges at $\mu=\mu_0$.\end{theorem}
\begin{proof}Apply the Hopf bifurcation theorem to the planar system.\end{proof}
\begin{remark}The criticality of the bifurcation is determined by the first Lyapunov coefficient.\end{remark}

\section{Numerical continuation}
${RESULTS('fig1')}
\begin{figure}[htbp]\centering ${FIG('0.7\\linewidth')}\caption{Damped oscillations before the Hopf point.}\label{fig1}\end{figure}

\section{Conclusions}
${DISCUSSION}

\bibliographystyle{siam}
\bibliography{references}
\end{document}
`,
  }),

  'IOP-style article (J. Stat. Mech., J. Phys. A)': t('Sans title block, contents list, numbered sections, Harvard citations. Modelled on IOP statistical-physics journals.', {
    'main.tex': String.raw`\documentclass[11pt]{article}
\usepackage[a4paper,margin=2.6cm]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
${MATH}
\usepackage[round]{natbib}
\usepackage{titlesec}
\usepackage[font=small,labelfont=bf]{caption}
\titleformat{\section}{\sffamily\large\bfseries}{\thesection.}{0.6em}{}
\titleformat{\subsection}{\sffamily\bfseries}{\thesubsection.}{0.6em}{}

\begin{document}
\noindent{\sffamily\small PAPER}\par\vspace{8pt}
\noindent{\sffamily\LARGE ${TITLE}\par}\vspace{10pt}
\noindent ${AUTHORS_PLAIN}\par\vspace{4pt}
\noindent{\footnotesize ${AFFILS_PLAIN}}\par\vspace{12pt}
\noindent{\sffamily\bfseries Abstract.} ${ABSTRACT}\par\medskip
\noindent{\sffamily\bfseries Keywords:} self-organized criticality, neuronal networks, avalanches
\vspace{6pt}\hrule
{\small\tableofcontents}
\hrule

\section{Introduction}
${DISCUSSION}
\section{Model}
${MODEL}
\section{Avalanche statistics}
${RESULTS('fig1')} Avalanche sizes follow $P(s) \propto s^{-3/2}$ at criticality.
\begin{figure}[htbp]\centering ${FIG('0.65\\linewidth')}\caption{Damped E--I oscillations.}\label{fig1}\end{figure}
\section{Conclusions}
${DISCUSSION}
\section*{Acknowledgments}
Funding statement.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
  }),

  'Neural Computation-style letter': t('Single column letter, centered title block, Times, author-year citations. Modelled on Neural Computation (MIT Press).', {
    'main.tex': String.raw`\documentclass[11pt]{article}
\usepackage[letterpaper,margin=1.25in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{mathptmx}
${MATH}
\usepackage[round]{natbib}
\usepackage{titlesec}
\titleformat{\section}{\normalsize\bfseries}{\thesection}{1em}{}
\titleformat{\subsection}{\normalsize\itshape}{\thesubsection}{1em}{}

\begin{document}
\noindent{\small LETTER}\quad\hrulefill\par\vspace{14pt}
\begin{center}
{\Large ${TITLE}\par}\vspace{12pt}
{\scshape Ada Lovelace}\\{\small ada@example.org}\\{\small Example University, City, Country}\\[6pt]
{\scshape Alan Turing}\\{\small Example Institute, City, Country}
\end{center}
\vspace{6pt}
{\small\noindent ${ABSTRACT}\par}

\section{Introduction}
${DISCUSSION}
\section{Model}
${MODEL}
\section{Results}
${RESULTS('fig1')}
\begin{figure}[htbp]\centering ${FIG('0.6\\linewidth')}\caption{Damped E--I oscillations.}\label{fig1}\end{figure}
\section{Discussion}
${DISCUSSION}
\section*{Acknowledgments}
Funding statement.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
  }),

  'bioRxiv preprint (line numbers, figures at end)': t('Double-spaced, line-numbered manuscript with figure legends and figures at the end, as many journals request for submission.', {
    'main.tex': String.raw`\documentclass[11pt]{article}
\usepackage[a4paper,margin=2.5cm]{geometry}
\usepackage[T1]{fontenc}
\usepackage[scaled]{helvet}
\renewcommand{\familydefault}{\sfdefault}
${MATH}
\usepackage[round]{natbib}
\usepackage{lineno,setspace}
\usepackage[labelfont=bf]{caption}
\doublespacing
\linenumbers

\begin{document}
\begin{center}
{\Large\bfseries ${TITLE}\par}\vspace{1em}
${AUTHORS_PLAIN}\par\vspace{0.5em}
{\small ${AFFILS_PLAIN}}
\end{center}

\section*{Abstract}
${ABSTRACT}

\section*{Introduction}
${DISCUSSION}
\section*{Results}
${MODEL}

${RESULTS('fig1')}
\section*{Discussion}
${DISCUSSION}
\section*{Methods}
Methods in enough detail to reproduce the work.
\section*{Data and code availability}
Repository links.

\bibliographystyle{plainnat}
\bibliography{references}

\clearpage
\nolinenumbers
\section*{Figures}
\begin{figure}[htbp]\centering ${FIG('0.7\\linewidth')}
\caption{\textbf{Damped E--I oscillations.} Full legend text.}\label{fig1}\end{figure}
\end{document}
`,
  }),

  'arXiv preprint (theory, single column)': t('Clean single-column preprint for physics.bio-ph / q-bio.NC / cond-mat: centred title block, abstract, numbered sections, appendix.', {
    'main.tex': String.raw`\documentclass[11pt]{article}
\usepackage[a4paper,margin=1in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{microtype}
${MATH}
\usepackage{amsthm}
\usepackage[numbers,square,sort&compress]{natbib}
\usepackage{authblk}
\newtheorem{proposition}{Proposition}
\title{${TITLE}}
\author[1]{Ada Lovelace\thanks{ada@example.org}}
\author[2]{Alan Turing}
\affil[1]{Department of Theoretical Neuroscience, Example University}
\affil[2]{Institute for Complex Systems, Example Institute}
\date{\today}

\begin{document}
\maketitle
\begin{abstract}
${ABSTRACT}
\end{abstract}

\section{Introduction}
${DISCUSSION}
\section{Model}
${MODEL}
\section{Results}
${RESULTS('fig1')}
\begin{figure}[htbp]\centering ${FIG('0.6\\linewidth')}\caption{Damped E--I oscillations.}\label{fig1}\end{figure}
\section{Discussion}
${DISCUSSION}

\bibliographystyle{unsrtnat}
\bibliography{references}

\appendix
\section{Linear stability analysis}
The eigenvalues of $J$ are $\lambda_\pm = \tfrac12\left(\operatorname{tr}J \pm \sqrt{(\operatorname{tr}J)^2-4\det J}\right)$.
\end{document}
`,
  }),

  'ML conference paper (NeurIPS / ICLR look)': t('Single column, Times, 5.5in text block, centred title between rules, anonymous author block, checklist section. Mirrors the common ML conference layout.', {
    'main.tex': String.raw`\documentclass[10pt]{article}
\usepackage[letterpaper,textwidth=5.5in,textheight=9in,top=1in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{mathptmx}
\usepackage{microtype,booktabs,xcolor}
${MATH}
\usepackage[numbers,square,sort&compress]{natbib}
\usepackage{titlesec}
\titleformat{\section}{\large\bfseries}{\thesection}{1em}{}
\titleformat{\subsection}{\normalsize\bfseries}{\thesubsection}{1em}{}
\setlength{\parindent}{0pt}\setlength{\parskip}{5.5pt}

\begin{document}
\begin{center}
\rule{\textwidth}{4pt}\par\vspace{0.2in}
{\Large\bfseries Constraining LLM agents for reliable scientific simulation\par}
\vspace{0.15in}\rule{\textwidth}{1pt}\par\vspace{0.2in}
{\bfseries Anonymous Author(s)}\\Affiliation\\Address\\\texttt{email}
\end{center}
\vspace{0.1in}
\begin{center}\textbf{\large Abstract}\end{center}
\begin{quote}
Large language models can write simulation code but fail in characteristic ways. We study constraint techniques that keep an agent's code physically and numerically valid, using neural population models as a test bed. Replace with your abstract.
\end{quote}

\section{Introduction}
Population rate models \cite{wilson1972} are a good benchmark: they are short to write but easy to get subtly wrong.
\section{Method}
${MODEL}
\section{Experiments}
\begin{table}[htbp]\centering\caption{Pass rate on simulation tasks (illustrative numbers).}
\begin{tabular}{lcc}\toprule Method & Valid code & Correct dynamics\\\midrule
Prompt only & 0.71 & 0.42\\ + unit tests & 0.88 & 0.63\\ + physics checks & \textbf{0.93} & \textbf{0.81}\\\bottomrule\end{tabular}\end{table}
\section{Related work}
${DISCUSSION}
\section{Conclusion}
Summarise contributions and limitations.

\bibliographystyle{unsrtnat}
\bibliography{references}

\appendix
\section{Paper checklist}
\begin{enumerate}
\item \textbf{Claims.} Do the main claims reflect the contributions? \textcolor{blue}{[Yes]}
\item \textbf{Limitations.} Are limitations discussed? \textcolor{blue}{[Yes]}
\item \textbf{Reproducibility.} Is code released? \textcolor{blue}{[Yes]}
\end{enumerate}
\end{document}
`,
  }),

  'Review article (Trends / Current Opinion look)': t('Review with Highlights, numbered Boxes, Glossary sidebar, Outstanding Questions and annotated references. Modelled on Trends and Current Opinion journals.', {
    'main.tex': String.raw`\documentclass[10pt]{article}
\usepackage[a4paper,margin=2cm]{geometry}
\usepackage[T1]{fontenc}
\usepackage[scaled]{helvet}
\renewcommand{\familydefault}{\sfdefault}
\usepackage{xcolor}
${MATH}
\usepackage[numbers,square,sort&compress]{natbib}
\usepackage{titlesec,multicol}
\definecolor{trend}{HTML}{E5541B}
\titleformat{\section}{\color{trend}\large\bfseries}{}{0pt}{}
\newcommand{\infobox}[2]{\par\medskip\noindent\colorbox{trend!10}{\begin{minipage}{\dimexpr\linewidth-2\fboxsep}\small{\color{trend}\bfseries #1}\par\smallskip #2\end{minipage}}\par\medskip}

\begin{document}
\noindent{\color{trend}\small\bfseries Review}\par\vspace{6pt}
\noindent{\LARGE\bfseries Time cells, grid cells and the geometry of memory\par}\vspace{8pt}
\noindent ${AUTHORS_PLAIN}\par\vspace{10pt}
\noindent\begin{minipage}[t]{0.64\linewidth}
\textbf{Abstract}\par ${ABSTRACT}
\end{minipage}\hfill
\begin{minipage}[t]{0.32\linewidth}
\infobox{Highlights}{\begin{itemize}\setlength\itemsep{0pt}\item Time cells tile delay periods.\item Grid cells provide a metric for space.\item Shared population geometry links both codes.\end{itemize}}
\end{minipage}

\begin{figure}[b]\centering ${FIG('0.5\\linewidth')}\caption{Damped E--I oscillations.}\label{fig1}\end{figure}

\begin{multicols}{2}
\section{Introduction}
Hippocampal neurons fire at successive moments of a delay \cite{macdonald2011}, while entorhinal grid cells tile space \cite{hafting2005}.

\infobox{Box 1. Rate models in brief}{${MODEL}}

\section{Mechanisms}
${RESULTS('fig1')}

\section{Concluding remarks}
${DISCUSSION}

\infobox{Glossary}{\textbf{Attractor:} a set of states to which nearby trajectories converge.\\\textbf{Criticality:} operation near a phase transition.}
\infobox{Outstanding questions}{\begin{itemize}\setlength\itemsep{0pt}\item Do time and space share one population code?\item How is criticality maintained?\end{itemize}}
\end{multicols}

\section{References and recommended reading}
{\small Papers of particular interest are marked $\bullet$; of outstanding interest $\bullet\bullet$.}
\bibliographystyle{unsrtnat}
\bibliography{references}
\end{document}
`,
  }),

  'Supplementary information (S1 figures, tables)': t('Supplementary document with S-prefixed figures, tables, equations and sections, cross-referenced from the main paper.', {
    'main.tex': String.raw`\documentclass[11pt]{article}
\usepackage[a4paper,margin=2.5cm]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
${MATH}
\usepackage[numbers,square]{natbib}
\usepackage{booktabs}
\usepackage[labelfont=bf]{caption}
\renewcommand{\thefigure}{S\arabic{figure}}
\renewcommand{\thetable}{S\arabic{table}}
\renewcommand{\theequation}{S\arabic{equation}}
\renewcommand{\thesection}{S\arabic{section}}

\begin{document}
\begin{center}
{\Large\bfseries Supplementary Information for\\[4pt] \lq\lq ${TITLE}''\par}\vspace{8pt}
Ada Lovelace, Alan Turing, Emmy Noether
\end{center}
\tableofcontents

\section{Derivation of the Jacobian}
${MODEL}
\begin{equation}
J = \begin{pmatrix} (-1 + w_{EE}S'_E)/\tau_E & -w_{EI}S'_E/\tau_E \\ w_{IE}S'_I/\tau_I & (-1 - w_{II}S'_I)/\tau_I \end{pmatrix}.
\end{equation}

\section{Supplementary figures}
\begin{figure}[htbp]\centering ${FIG('0.6\\linewidth')}\caption{Damped E--I oscillations for the parameters in Table~\ref{tab:params}.}\label{fig:s1}\end{figure}

\section{Supplementary tables}
\begin{table}[htbp]\centering\caption{Model parameters.}\label{tab:params}
\begin{tabular}{lll}\toprule Symbol & Value & Meaning\\\midrule
$\tau_E$ & 10 ms & excitatory time constant\\ $\tau_I$ & 20 ms & inhibitory time constant\\ $w_{EE}$ & 12 & E$\to$E coupling\\\bottomrule\end{tabular}\end{table}

\bibliographystyle{unsrtnat}
\bibliography{references}
\end{document}
`,
  }),

  'Response to reviewers': t('Point-by-point response letter: reviewer comments in shaded boxes, responses below, changes quoted in blue.', {
    'main.tex': String.raw`\documentclass[11pt]{article}
\usepackage[a4paper,margin=2.5cm]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{xcolor,amsmath}
\usepackage[hidelinks]{hyperref}
\definecolor{revbg}{gray}{0.93}
\newcounter{comment}[section]
\newcommand{\reviewer}[1]{\par\medskip\refstepcounter{comment}\noindent\colorbox{revbg}{\begin{minipage}{\dimexpr\linewidth-2\fboxsep}\textbf{Comment \thesection.\thecomment}\quad\itshape #1\end{minipage}}\par\smallskip}
\newcommand{\response}[1]{\noindent\textbf{Response:} #1\par}
\newcommand{\change}[1]{\begin{quote}\color{blue!60!black}#1\end{quote}}
\renewcommand{\thesection}{\arabic{section}}

\begin{document}
\noindent\textbf{Manuscript:} ${TITLE}\\
\textbf{Journal:} Journal name\quad\textbf{ID:} JN-0000-2026
\bigskip

Dear Editor,

We thank you and the reviewers for the careful reading of our manuscript. Below we respond point by point; changes in the manuscript are shown in blue.

\section*{Reviewer 1}\stepcounter{section}
\reviewer{The authors should clarify the choice of the sigmoid gain function.}
\response{We agree. We now state the gain function explicitly and discuss alternatives.}
\change{\lq\lq We use $S(x) = 1/(1+e^{-x})$; a threshold-linear gain gives qualitatively similar results (Fig.~S2).''}

\reviewer{How robust is the Hopf bifurcation to noise?}
\response{We added simulations with additive noise (new Fig.~S3).}

\section*{Reviewer 2}\stepcounter{section}
\reviewer{Please relate the results to experimental avalanche data.}
\response{We now compare with cortical slice recordings (Beggs and Plenz, 2003).}

\bigskip
Sincerely,\\[4pt]
Ada Lovelace, on behalf of all authors
\end{document}
`,
  }),

  'Research proposal (Specific Aims)': t('Grant-style proposal: one-page Specific Aims, Significance, Innovation, Approach with timeline table, references.', {
    'main.tex': String.raw`\documentclass[11pt]{article}
\usepackage[letterpaper,margin=0.5in]{geometry}
\usepackage[T1]{fontenc}
\usepackage[scaled]{helvet}
\renewcommand{\familydefault}{\sfdefault}
\usepackage{xcolor,booktabs,enumitem}
${MATH}
\usepackage[numbers,square,sort&compress]{natbib}
\usepackage{titlesec}
\titleformat{\section}{\large\bfseries}{\thesection.}{0.5em}{}
\titleformat{\subsection}{\bfseries}{\thesubsection}{0.5em}{}
\setlength{\parskip}{4pt}\setlength{\parindent}{0pt}

\begin{document}
\begin{center}{\Large\bfseries Specific Aims}\end{center}
Cortical circuits operate near transitions between quiescence, oscillation and chaos \cite{beggs2003,sompolinsky1988}. \textbf{The long-term goal} is to understand how circuits regulate their distance to criticality. \textbf{The objective of this proposal} is to combine rate models \cite{wilson1972} with recordings to test this.

\textbf{Aim 1. Map the bifurcation structure of E--I circuits.} \textit{Hypothesis:} \dots
\textbf{Aim 2. Relate distance-to-criticality to memory performance.} \textit{Hypothesis:} \dots
\textbf{Aim 3. Build an open simulation toolkit.} \dots

\textbf{Expected outcomes.} State the impact in two or three sentences.
\newpage

\section{Significance}
${DISCUSSION}
\section{Innovation}
\begin{itemize}[nosep]\item First joint model of oscillations and avalanches.\item Open, reproducible toolkit.\end{itemize}
\section{Approach}
\subsection{Aim 1}
${MODEL}
\textbf{Potential pitfalls and alternatives.} \dots
\subsection{Timeline}
\begin{tabular}{lcccc}\toprule & Y1 & Y2 & Y3 & Y4\\\midrule
Aim 1 & $\bullet$ & $\bullet$ & & \\ Aim 2 & & $\bullet$ & $\bullet$ & \\ Aim 3 & $\bullet$ & $\bullet$ & $\bullet$ & $\bullet$\\\bottomrule\end{tabular}

\bibliographystyle{unsrtnat}
\bibliography{references}
\end{document}
`,
  }),

  'Textbook with margin notes (Theoretical Neuroscience look)': t('Book with wide outer margin for notes and equation references, chapter openers, boxed key equations and end-of-chapter exercises.', {
    'main.tex': String.raw`\documentclass[10pt,twoside,openany]{book}
\usepackage[paperwidth=7.5in,paperheight=9.5in,inner=0.8in,outer=2.3in,top=0.9in,bottom=0.9in,marginparwidth=1.5in,marginparsep=0.25in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{mathptmx}
\usepackage{xcolor}
${MATH}
\usepackage[round]{natbib}
\usepackage{titlesec}
\usepackage{fancyhdr}
\usepackage[font=small,labelfont=bf]{caption}
\definecolor{chap}{HTML}{8B1A1A}
\titleformat{\chapter}[display]{\normalfont\bfseries}{\color{chap}\fontsize{48}{48}\selectfont\thechapter}{6pt}{\Huge}
\titleformat{\section}{\Large\bfseries}{\thesection}{1em}{}
\newcommand{\margin}[1]{\marginpar{\raggedright\footnotesize\itshape #1}}
\newcommand{\keyeq}[1]{\par\smallskip\noindent\fcolorbox{chap}{white}{\begin{minipage}{\dimexpr\linewidth-2\fboxsep-2\fboxrule}#1\end{minipage}}\par\smallskip}
\newenvironment{exercises}{\section*{Exercises}\begin{enumerate}}{\end{enumerate}}
\pagestyle{fancy}\fancyhf{}
\fancyhead[LE]{\thepage\quad\leftmark}\fancyhead[RO]{\rightmark\quad\thepage}
\renewcommand{\headrulewidth}{0pt}

\begin{document}
\frontmatter
\begin{titlepage}\centering\vspace*{2in}
{\Huge\bfseries Neural Dynamics\par}\vspace{0.3in}{\Large A Theoretical Introduction\par}\vfill{\large Ada Lovelace}\end{titlepage}
\tableofcontents
\mainmatter
\chapter{Population Models}
\section{Firing rates}
Rate models replace spikes by a continuous rate \citep{dayan2001}.\margin{Firing rate $r(t)$ averages spikes over trials or neurons.}
${MODEL}
\keyeq{\[\tau\frac{dr}{dt} = -r + F\!\left(\textstyle\sum_j w_j u_j\right)\]}
\section{Oscillations}
${RESULTS('fig:osc')}\margin{See Ermentrout and Terman (2010) for a geometric treatment.}
\begin{figure}[htbp]\centering ${FIG('0.85\\linewidth')}\caption{Damped E--I oscillations.}\label{fig:osc}\end{figure}
\begin{exercises}
\item Derive the Jacobian of Eqs.~\eqref{eq:E}--\eqref{eq:I}.
\item Find the condition for a Hopf bifurcation when $w_{II}=0$.
\item Simulate the model and plot the phase portrait.
\end{exercises}
\chapter{Networks}
\section{Attractors}
Symmetric networks have Lyapunov functions \citep{hopfield1984}.
\backmatter
\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
  }),

  'Lecture-notes book with exercises (Entropy, Order Parameters look)': t('Physics lecture-notes book: chapter epigraphs, numbered exercises with difficulty tags, boxed asides, solutions at the end.', {
    'main.tex': String.raw`\documentclass[11pt,oneside]{book}
\usepackage[a4paper,margin=1in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{xcolor}
${MATH}
\usepackage[numbers,square]{natbib}
\usepackage{titlesec}
\definecolor{aside}{HTML}{EEF3F8}
\titleformat{\chapter}[hang]{\Huge\bfseries}{\thechapter\quad}{0pt}{}
\newcommand{\epigraph}[2]{\begin{flushright}\begin{minipage}{0.6\linewidth}\itshape #1\par\raggedleft\upshape--- #2\end{minipage}\end{flushright}\bigskip}
\newcommand{\aside}[2]{\par\medskip\noindent\colorbox{aside}{\begin{minipage}{\dimexpr\linewidth-2\fboxsep}\textbf{#1}\par #2\end{minipage}}\par\medskip}
\newcounter{exercise}[chapter]
\renewcommand{\theexercise}{\thechapter.\arabic{exercise}}
\newcommand{\exercise}[2]{\par\smallskip\refstepcounter{exercise}\noindent\textbf{(\theexercise) #1.}\ #2\par}

\begin{document}
\title{Statistical Mechanics of Neural Networks\\[6pt]\large Lecture notes}
\author{Ada Lovelace}
\date{Draft, \today}
\maketitle
\tableofcontents

\chapter{Random walks and emergent properties}
\epigraph{More is different.}{P. W. Anderson}
Collective behaviour emerges from many simple interacting units.
\aside{Why rate models?}{${MODEL}}
\section{Transition to chaos}
${RESULTS('fig:c1')}
\begin{figure}[htbp]\centering ${FIG('0.6\\linewidth')}\caption{Damped E--I oscillations.}\label{fig:c1}\end{figure}
\section*{Exercises}
\exercise{Hopf point \textnormal{(Mathematics, $\circledS$)}}{Show that a pair of complex eigenvalues crosses the imaginary axis when $\operatorname{tr}J=0$.}
\exercise{Avalanches \textnormal{(Computation, $\circledS\circledS$)}}{Simulate a branching process and estimate the exponent of $P(s)$ \cite{beggs2003}.}

\chapter{Solutions}
\textbf{1.1} The eigenvalues are $\lambda_\pm = \tfrac12(\operatorname{tr}J \pm \sqrt{\cdots})$; their real part vanishes when $\operatorname{tr}J = 0$.

\bibliographystyle{unsrtnat}
\bibliography{references}
\end{document}
`,
  }),

  'Mathematical monograph (theorems, proofs, index)': t('Monograph in the style of mathematical-neuroscience books: numbered theorem family, proofs, examples, notation list, and an index.', {
    'main.tex': String.raw`\documentclass[11pt]{book}
\usepackage[a4paper,margin=1.1in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
${MATH}
\usepackage{amsthm}
\usepackage[numbers,square]{natbib}
\usepackage{makeidx}
\makeindex
\theoremstyle{plain}
\newtheorem{theorem}{Theorem}[chapter]
\newtheorem{lemma}[theorem]{Lemma}
\newtheorem{proposition}[theorem]{Proposition}
\theoremstyle{definition}
\newtheorem{definition}[theorem]{Definition}
\newtheorem{example}[theorem]{Example}

\begin{document}
\frontmatter
\title{Mathematical Foundations of Neural Rhythms}
\author{Ada Lovelace \and Alan Turing}
\date{}
\maketitle
\tableofcontents
\chapter*{Notation}
\begin{tabular}{ll}
$E, I$ & excitatory and inhibitory rates\\ $J$ & Jacobian matrix\\ $S$ & gain function\\
\end{tabular}
\mainmatter
\chapter{Planar Systems}
\begin{definition}\index{fixed point}A \emph{fixed point} of $\dot x = f(x)$ is a point $x^*$ with $f(x^*)=0$.\end{definition}
${MODEL}
\begin{theorem}[Hopf]\index{Hopf bifurcation}Let $\operatorname{tr}J(\mu)$ cross zero transversally at $\mu_0$ with $\det J(\mu_0)>0$. Then periodic orbits bifurcate from $x^*$ \cite{ermentrout2010}.\end{theorem}
\begin{proof}See any text on bifurcation theory.\end{proof}
\begin{example}For $w_{II}=0$ the condition reduces to $w_{EE}S'_E = 1 + \tau_E/\tau_I$.\end{example}
\chapter{Phase Reduction}
\begin{lemma}\index{isochron}Near a stable limit cycle each point lies on a unique isochron.\end{lemma}
\begin{proof}Follows from the stable manifold theorem.\end{proof}
\backmatter
\bibliographystyle{unsrtnat}
\bibliography{references}
\printindex
\end{document}
`,
  }),

  'Book draft (chapters in separate files)': t('Multi-file book manuscript: one file per chapter, draft watermark-free page with version line, todo notes, and a shared preamble.', {
    'main.tex': String.raw`\documentclass[11pt]{book}
\input{preamble}
\begin{document}
\frontmatter
\begin{titlepage}\centering\vspace*{2in}{\Huge\bfseries Dynamical Systems in Neuroscience\par}\vspace{0.4in}{\Large Draft manuscript\par}\vfill{\large Ada Lovelace}\\[4pt]{\small Version of \today}\end{titlepage}
\tableofcontents
\mainmatter
\include{chapters/introduction}
\include{chapters/excitability}
\backmatter
\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
    'preamble.tex': String.raw`\usepackage[a4paper,margin=1.1in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{xcolor}
${MATH}
\usepackage[round]{natbib}
\newcommand{\todo}[1]{\textcolor{red}{[\textbf{TODO:} #1]}}
`,
    'chapters/introduction.tex': String.raw`\chapter{Introduction}
Neurons are excitable dynamical systems. ${DISCUSSION}
\todo{add overview figure}
`,
    'chapters/excitability.tex': String.raw`\chapter{Excitability}
\section{Population models}
${MODEL}
\section{Oscillations}
${RESULTS('fig:exc')}
\begin{figure}[htbp]\centering ${FIG('0.65\\linewidth')}\caption{Damped E--I oscillations.}\label{fig:exc}\end{figure}
`,
  }),

  'Paper reading notes (journal club)': t('Structured notes on one paper: citation block, summary, key equations, figures, critique, and questions. Matches a PaperGnome focus folder.', {
    'main.tex': String.raw`\documentclass[11pt]{article}
\usepackage[a4paper,margin=2cm]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{xcolor,enumitem}
${MATH}
\usepackage[round]{natbib}
\usepackage{titlesec}
\titleformat{\section}{\large\bfseries\color{teal!70!black}}{}{0pt}{}
\setlength{\parindent}{0pt}\setlength{\parskip}{4pt}

\begin{document}
{\Large\bfseries Reading notes: Wilson \& Cowan (1972)\par}
\smallskip
\fbox{\begin{minipage}{\dimexpr\linewidth-2\fboxsep-2\fboxrule}\small
\textbf{Citation:} \citet{wilson1972}, \textit{Biophys.\ J.} 12:1--24.\\
\textbf{Read on:} \today\quad\textbf{Rating:} $\star\star\star\star\star$\quad\textbf{Tags:} mean field, E--I, oscillations
\end{minipage}}

\section{One-sentence summary}
Coupled E and I populations with sigmoidal gain explain hysteresis and limit-cycle oscillations.
\section{Key equations}
${MODEL}
\section{Main results}
\begin{itemize}[nosep]\item Multiple stable states (hysteresis).\item Limit cycles via Hopf bifurcation.\end{itemize}
\section{Critique}
\begin{itemize}[nosep]\item[+] Analytically tractable.\item[--] Ignores spatial structure.\end{itemize}
\section{Questions for journal club}
\begin{enumerate}[nosep]\item How does noise change the bifurcation?\item Link to avalanches \citep{beggs2003}?\end{enumerate}

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
  }),
};
