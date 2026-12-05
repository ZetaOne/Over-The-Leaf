// Built-in Typst templates (written for Over-The-Leaf). They compile with the Typst
// WebAssembly compiler; the IEEE one pulls its package from Typst Universe on first use.
import type { Template } from './templates';

const CAT = 'Typst';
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
`;

const ty = (description: string, files: Record<string, string>): Template =>
  ({ category: CAT, engine: 'typst', main: 'main.typ', description, files });

export const TYPST_TEMPLATES: Record<string, Template> = {
  'Typst — article': ty('A clean Typst article: title block, abstract, numbered headings, math, a figure, a table and a bibliography. Compiles in milliseconds.', {
    'main.typ': String.raw`#set document(title: "Oscillations in excitatory–inhibitory networks", author: "Ada Lovelace")
#set page(paper: "a4", margin: (x: 2.2cm, y: 2.4cm), numbering: "1")
#set text(font: "New Computer Modern", size: 11pt, lang: "en")
#set par(justify: true, leading: 0.62em)
#set heading(numbering: "1.1")
#set math.equation(numbering: "(1)")
#show link: set text(fill: rgb("#1f6feb"))

#align(center)[
  #text(18pt, weight: "bold")[Oscillations in excitatory–inhibitory networks]
  #v(0.6em)
  Ada Lovelace#super[1] #h(1em) Alan Turing#super[2] \
  #text(9pt)[#super[1]Example University #h(1em) #super[2]Example Institute]
]

#pad(x: 1.5cm)[
  #set text(9.5pt)
  *Abstract.* Placeholder text. Excitatory–inhibitory circuits are a basic motif of cortical computation. We analyse a two-population rate model and show how proximity to a Hopf bifurcation shapes oscillations. Replace this with your abstract.
]

= Introduction
Rate models describe the mean activity of neural populations @wilson1972. Symmetric networks have attractor dynamics @hopfield1984. Placeholder text: describe the background and the question you answer.

= Model
We consider coupled populations
$ tau_E (d E)/(d t) = -E + S(w_(E E) E - w_(E I) I + h_E) $ <eq:e>
with sigmoidal gain $S(x) = 1 / (1 + e^(-x))$. A Hopf bifurcation occurs when $op("tr") J = 0$ and $det J > 0$ (see @eq:e).

= Results
#figure(
  table(
    columns: 3, align: (left, center, center), stroke: none,
    table.hline(),
    [*Parameter*], [*Value*], [*Meaning*],
    table.hline(stroke: 0.5pt),
    [$tau_E$], [10 ms], [excitatory time constant],
    [$tau_I$], [20 ms], [inhibitory time constant],
    [$w_(E E)$], [12], [recurrent excitation],
    table.hline(),
  ),
  caption: [Model parameters.],
) <tab:params>

Placeholder text. With the parameters in @tab:params the network shows damped oscillations that slow down near the bifurcation.

= Discussion
Placeholder text. Summarise what you found and why it matters.

#bibliography("references.bib", style: "ieee")
`,
    'references.bib': BIB,
  }),

  'Typst — IEEE paper (charged-ieee)': ty('Two-column IEEE-style paper using the community charged-ieee package from Typst Universe (fetched on first compile).', {
    'main.typ': String.raw`#import "@preview/charged-ieee:0.1.4": ieee

#show: ieee.with(
  title: [Constraining LLM Agents for Reliable Scientific Simulation],
  abstract: [
    Placeholder text. Large language models can write simulation code but fail in characteristic ways. We study constraint techniques that keep generated code physically and numerically valid.
  ],
  authors: (
    (name: "Ada Lovelace", department: [Theoretical Neuroscience], organization: [Example University], location: [City, Country], email: "ada@example.org"),
    (name: "Alan Turing", department: [Complex Systems], organization: [Example Institute], location: [City, Country], email: "alan@example.org"),
  ),
  index-terms: ("Scientific computing", "Large language models", "Simulation"),
  bibliography: bibliography("references.bib"),
)

= Introduction
Population rate models @wilson1972 are short to write but easy to get subtly wrong, which makes them a good benchmark. Placeholder text.

= Method
$ tau (d r)/(d t) = -r + F(sum_j w_j u_j) $
Placeholder text describing the method.

= Results
#figure(
  table(columns: 3, [*Method*], [*Valid*], [*Correct*], [Prompt only], [0.71], [0.42], [+ physics checks], [*0.93*], [*0.81*]),
  caption: [Pass rates (illustrative numbers).],
)

= Conclusion
Placeholder text. Symmetric networks have attractors @hopfield1984.
`,
    'references.bib': BIB,
  }),

  'Typst — slides': ty('16:9 presentation built with plain Typst (no packages): title slide, section slides, bullet points and math.', {
    'main.typ': String.raw`#set page(paper: "presentation-16-9", margin: 1.6cm, fill: rgb("#fbfdfb"))
#set text(font: "Fira Sans", size: 22pt)
#let accent = rgb("#2e8b3e")
#let slide(title, body) = {
  pagebreak(weak: true)
  text(30pt, weight: "bold", fill: accent, title)
  v(0.4em)
  line(length: 100%, stroke: 2pt + accent)
  v(0.6em)
  body
}

#align(center + horizon)[
  #text(40pt, weight: "bold", fill: accent)[Oscillations and Criticality]
  #v(0.4em)
  #text(24pt)[in excitatory–inhibitory networks]
  #v(1.2em)
  Ada Lovelace · Example University · 2026
]

#slide[Motivation][
  - Cortical activity switches between asynchronous and oscillatory states
  - Near a transition, activity forms *avalanches*
  - Question: what sets the operating point?
]

#slide[Model][
  $ tau_E (d E)/(d t) = -E + S(w_(E E) E - w_(E I) I + h_E) $
  A Hopf bifurcation occurs when $op("tr") J = 0$ with $det J > 0$.
]

#slide[Take-home][
  + Two populations suffice for oscillations
  + Damping measures distance to criticality
  + Testable with existing recordings
]
`,
  }),

  'Typst — CV': ty('One-page academic CV in Typst: header with contact line, sections for positions, education, publications and skills.', {
    'main.typ': String.raw`#set page(paper: "a4", margin: (x: 1.8cm, y: 1.6cm))
#set text(font: "New Computer Modern", size: 10.5pt)
#let accent = rgb("#1f5d99")
#show heading.where(level: 2): it => [
  #v(0.6em)
  #text(12pt, weight: "bold", fill: accent, upper(it.body))
  #v(-0.5em)
  #line(length: 100%, stroke: 0.6pt + accent)
]
#let entry(when, what, where, ..rest) = {
  let details = rest.pos().at(0, default: none)
  grid(
    columns: (2.6cm, 1fr), gutter: 0.6em,
    text(fill: luma(90), when),
    [*#what*, #where #if details != none [ \ #text(9.5pt, details)]],
  )
}

#align(center)[
  #text(24pt, weight: "bold")[Ada Lovelace]
  #v(-0.4em)
  Postdoctoral Researcher in Theoretical Neuroscience \
  #text(9.5pt)[ada\@example.org · example.org · City, Country]
]

== Positions
#entry[2024–now][Postdoctoral researcher][Example University][Population dynamics and criticality]
#entry[2023][Visiting researcher][Example Institute]

== Education
#entry[2018–2023][PhD in Physics][Example University][Thesis: _Placeholder thesis title_]
#entry[2014–2018][BSc in Mathematics][Example College]

== Selected publications
+ Lovelace A, Turing A (2026). Placeholder article title. _Journal Name_ 12:1–20.
+ Lovelace A (2025). Another placeholder title. _Preprint_.

== Skills
*Programming:* Python, Julia, C++ · *Methods:* dynamical systems, statistical physics, Bayesian inference
`,
  }),

  'Typst — lecture notes': ty('Lecture notes with a contents page, theorem/definition boxes made with plain Typst functions, and exercises.', {
    'main.typ': String.raw`#set page(paper: "a4", margin: 2.2cm, numbering: "1", header: context { if counter(page).get().first() > 1 [_Neural Dynamics — Lecture notes_ #h(1fr) #counter(page).display()] })
#set text(font: "New Computer Modern", size: 11pt)
#set heading(numbering: "1.1")
#set math.equation(numbering: "(1)")
#let box-env(name, color) = (body) => block(fill: color.lighten(88%), stroke: (left: 3pt + color), inset: 10pt, width: 100%, radius: 2pt)[*#name.* #body]
#let definition = box-env("Definition", rgb("#1f6feb"))
#let theorem = box-env("Theorem", rgb("#2e8b3e"))
#let exercise = box-env("Exercise", rgb("#b35900"))

#align(center)[#text(22pt, weight: "bold")[Neural Dynamics] \ Lecture notes · Ada Lovelace]
#outline(indent: auto)
#pagebreak()

= Planar systems
#definition[A *fixed point* of $dot(x) = f(x)$ is a point $x^*$ with $f(x^*) = 0$.]
#theorem[If $op("tr") J$ crosses zero transversally while $det J > 0$, periodic orbits bifurcate from $x^*$.]
Placeholder text explaining the idea.

= Population models
$ tau (d r)/(d t) = -r + F(I) $
#exercise[Find the fixed points for $F(I) = tanh(I)$ and classify their stability.]
`,
  }),
};
