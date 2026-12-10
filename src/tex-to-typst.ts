// Best-effort LaTeX → Typst conversion. Maths goes through tex2typst (MIT); document
// structure (sections, emphasis, lists, figures, tables, code, citations, labels,
// bibliography) is translated here. Commands with no Typst equivalent are dropped
// (their text is kept) and listed in a comment at the top, so nothing is lost silently.
import { tex2typst, symbolMap } from 'tex2typst';
import { texToUnicode } from './texttools';

// Commands tex2typst understands structurally (in addition to its symbol table).
const MATH_STRUCT = new Set(('frac dfrac tfrac sqrt left right big Big bigg Bigg bigl bigr Bigl Bigr middle mathrm mathbf mathit mathsf mathtt mathcal mathbb ' +
  'mathfrak boldsymbol bm text textrm textbf textit operatorname overline underline hat bar vec dot ddot tilde widehat widetilde overrightarrow ' +
  'begin end limits nolimits displaystyle textstyle scriptstyle quad qquad sum prod int iint oint lim max min sup inf log ln exp sin cos tan ' +
  'sinh cosh tanh arcsin arccos arctan det dim ker deg gcd Pr binom pmod bmod mod stackrel overset underset overbrace underbrace cdot cdots ldots dots vdots ddots').split(' '));

export function mathToTypst(tex: string): string {
  // Unknown macros (\qty, \qedhere, custom \newcommands...) would become undefined Typst
  // variables; turn them into upright operator names instead.
  let clean = tex.trim()
    .replace(/\\(label\{[^}]*\}|qedhere|nonumber|notag|tag\*?\{[^}]*\})/g, '').replace(/\\!/g, '')
    .replace(/\\([a-zA-Z]+)/g, (m, name: string) => (MATH_STRUCT.has(name) || symbolMap.has(name) ? m : `\\operatorname{${name}}`));
  // Multi-line bodies (align, eqnarray...) need an alignment environment for tex2typst.
  if (/&|\\\\/.test(clean) && !/\\begin\{/.test(clean)) clean = `\\begin{aligned}${clean.replace(/&=?&/g, '&')}\\end{aligned}`;
  // Names newer Typst renamed (the bundled compiler rejects the old ones).
  try { return tex2typst(clean).replace(/\b(times|plus|minus|dot|div)\.circle\b/g, '$1.o').replace(/\balef\b/g, 'aleph'); } catch { return `"${tex.trim().replace(/["\\]/g, ' ')}"`; }
}

/** Find the {...} argument starting at s[i] === '{'; returns [content, indexAfter]. */
function group(s: string, i: number): [string, number] {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '\\') { j++; continue; }
    if (s[j] === '{') depth++;
    else if (s[j] === '}' && --depth === 0) return [s.slice(i + 1, j), j + 1];
  }
  return [s.slice(i + 1), s.length];
}

/** Replace \cmd[opt]{arg} everywhere. */
function replaceCmd(s: string, names: string[], fn: (arg: string, opt?: string) => string): string {
  const re = new RegExp(`\\\\(${names.join('|')})\\*?\\s*((?:\\[[^\\]]*\\]\\s*)*)\\{`, 'g');
  let out = '', last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const [arg, end] = group(s, m.index + m[0].length - 1);
    const opts = [...(m[2] || '').matchAll(/\[([^\]]*)\]/g)].map((o) => o[1]);
    out += s.slice(last, m.index) + fn(arg, opts.length ? opts[opts.length - 1] : undefined);
    last = end; re.lastIndex = end;
  }
  return out + s.slice(last);
}

/** Remove \cmd and its first n {..} arguments, keeping whatever follows. */
function dropArgs(s: string, cmd: string, n: number): string {
  const re = new RegExp(`\\\\${cmd}\\*?\\s*(\\[[^\\]]*\\])?\\s*(?=\\{)`, 'g');
  let out = '', last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    let j = m.index + m[0].length;
    for (let k = 0; k < n && s[j] === '{'; k++) { j = group(s, j)[1]; while (s[j] === ' ') j++; }
    out += s.slice(last, m.index);
    last = j; re.lastIndex = j;
  }
  return out + s.slice(last);
}

/** \cmd[ ... ] with nested brackets/braces → its content. */
function unwrapBracket(s: string, cmd: string): string {
  let i: number;
  while ((i = s.indexOf(`\\${cmd}[`)) >= 0) {
    let depth = 0, j = i + cmd.length + 1;
    for (; j < s.length; j++) { if (s[j] === '[' || s[j] === '{') depth++; else if ((s[j] === ']' || s[j] === '}') && --depth === 0) break; }
    s = s.slice(0, i) + s.slice(i + cmd.length + 2, j) + s.slice(j + 1);
  }
  return s;
}

const MATH_ENVS = 'equation|equation\\*|align|align\\*|gather|gather\\*|multline|multline\\*|displaymath|eqnarray|eqnarray\\*|flalign|flalign\\*';
const CODE_ENVS = 'lstlisting|verbatim|minted|Verbatim';
const ENV_ARGS: Record<string, number> = { minipage: 1, multicols: 1, adjustwidth: 2, wrapfigure: 2, tabularx: 2 };
const LEVEL: Record<string, number> = { part: 1, chapter: 1, section: 1, subsection: 2, subsubsection: 3, paragraph: 4, subparagraph: 5 };
const TABULAR = /\\begin\{(tabular\*?|tabularx)\}\s*(?:\[[^\]]*\]\s*)?(?:(?<=(?:tabular\*|tabularx)\}\s*(?:\[[^\]]*\]\s*)?)\{[^{}]*\}\s*)?(?:\[[^\]]*\]\s*)?\{((?:[^{}]|\{[^{}]*\})*)\}([\s\S]*?)\\end\{\1\}/;

interface Ctx { files: string[]; bib: string[]; hasChapters: boolean; alias: Map<string, string>; dropped: Set<string>; defined: Set<string>; usesThm: boolean }

function tableToTypst(spec: string, body: string): string {
  spec = spec.replace(/\*\{(\d+)\}\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_m, n: string, x: string) => x.repeat(Math.min(+n, 50)));
  const cols = (spec.replace(/\{[^}]*\}/g, '').match(/[lcrpXmbSL]/g) || []).length || 1;
  const rows = body.replace(/\\(hline|toprule|midrule|bottomrule|cline\{[^}]*\}|cmidrule(\([^)]*\))?\{[^}]*\})/g, '').split(/\u0002/).map((r) => r.trim()).filter(Boolean);
  const cells = rows.flatMap((r) => r.split(/(?<!\\)&/).map((c) => {
    const mc = /^\\multicolumn\{(\d+)\}\{(?:[^{}]|\{[^{}]*\})*\}\{([\s\S]*)\}$/.exec(c.trim());
    return mc ? `table.cell(colspan: ${mc[1]})[${mc[2]}]` : `[${c.trim()}]`;
  }));
  return `table(\n    columns: ${cols},\n    stroke: none,\n    table.hline(),\n    ${cells.join(', ')},\n    table.hline(),\n  )`;
}

/** A key Typst's <label> syntax accepts (letters, digits, _ : . -). */
function typKey(k: string) { return k.replace(/[^\w:.-]/g, '-'); }

/** Text for a Typst string argument: drop the escape markers added for markup. */
function plainArg(a: string) { return a.replace(/\u0004/g, '').replace(/\u0006/g, '#').replace(/\u0005/g, '%'); }

/** Square brackets that are text ("the interval [0, 1)"), not LaTeX optional arguments, escaped for Typst. */
function escapeTextBrackets(s: string): string {
  let out = '';
  const stack: boolean[] = [];
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '[') {
      // An optional argument follows a command name, a closing brace/bracket or a row break.
      let j = i - 1;
      while (j >= 0 && /[a-zA-Z*]/.test(s[j])) j--;
      const opt = (j >= 0 && s[j] === '\\' && j < i - 1) || /[}\]\u0002]/.test(s[i - 1] || '');
      stack.push(!opt);
      out += opt ? ch : '\u0004[';
    } else if (ch === ']') {
      const esc = stack.length ? stack.pop()! : true;
      out += esc ? '\u0004]' : ch;
    } else out += ch;
  }
  return out;
}

function convert(input: string, ctx: Ctx): string {
  let s = input;
  const kept: string[] = [];
  const keep = (t: string) => `\u0000${kept.push(t) - 1}\u0000`;

  // 1. Verbatim code and maths are protected first.
  s = s.replace(new RegExp(`\\\\begin\\{(${CODE_ENVS})\\}((?:\\[[^\\]]*\\]|\\{[^}]*\\})*)\\n?([\\s\\S]*?)\\\\end\\{\\1\\}`, 'g'), (_m, env: string, opt: string, code: string) => {
    const lang = /language=(\w+)/.exec(opt || '')?.[1] || (env === 'minted' ? (/\{(\w+)\}/.exec(opt || '')?.[1] ?? '') : '');
    return '\n' + keep('```' + lang.toLowerCase() + '\n' + code.replace(/\s+$/, '') + '\n```') + '\n';
  });
  s = s.replace(/\\(?:lstinline|verb)\*?([^a-zA-Z\s{])([^]*?)\1/g, (_m, _d, code: string) => keep('`' + code + '`'));
  // A % in a link is part of the address, not a comment.
  s = s.replace(/\\(url|href)\s*\{([^}]*)\}/g, (_m, c: string, u: string) => `\\${c}{${u.replace(/%/g, '\u0005')}}`);
  // Comments go before maths is picked out, so a $ in a comment can't pair with a real one.
  s = s.replace(/(^|[^\\])((?:\\\\)*)%(.*)$/gm, (_m, a: string, b: string, c: string) => `${a}${b}${c.trim() ? keep(`// ${c.trim()}`) : ''}`);
  // Accented letters (Caf\'e, na\"{\i}ve) as Unicode; keys and labels Typst can read.
  s = texToUnicode(s);
  s = s.replace(/\\(label|ref|eqref|autoref|cref|Cref|pageref)\s*\{([^}]*)\}/g, (_m, c: string, k: string) => `\\${c}{${k.split(',').map((x) => typKey(x.trim())).join(',')}}`);
  s = s.replace(new RegExp(`\\\\begin\\{(${MATH_ENVS})\\}([\\s\\S]*?)\\\\end\\{\\1\\}`, 'g'), (_m, _env, body: string) => {
    const labs = [...body.matchAll(/\\label\{([^}]+)\}/g)].map((m) => m[1]);
    for (const l of labs.slice(1)) ctx.alias.set(l, labs[0]);
    if (labs[0]) ctx.defined.add(labs[0]);
    return '\n' + keep(`$ ${mathToTypst(body)} $${labs.length ? ` <${labs[0]}>` : ''}`) + '\n';
  });
  s = s.replace(/\\\[([\s\S]*?)\\\]/g, (_m, b: string) => '\n' + keep(`$ ${mathToTypst(b)} $`) + '\n');
  s = s.replace(/\$\$([\s\S]*?)\$\$/g, (_m, b: string) => '\n' + keep(`$ ${mathToTypst(b)} $`) + '\n');
  s = s.replace(/\\\(([\s\S]*?)\\\)/g, (_m, b: string) => keep(`$${mathToTypst(b)}$`));
  s = s.replace(/(?<!\\)\$([^$]+?)(?<!\\)\$/g, (_m, b: string) => keep(`$${mathToTypst(b)}$`));

  // 2. Characters that are markup in Typst but text in LaTeX (comments are already gone).
  s = s.replace(/(?<!\\)\\ /g, ' ').replace(/\\#/g, '\u0006');
  // (placeholders now, real Typst escapes at the end, so LaTeX syntax like @{} still parses)
  s = s.replace(/(?<!\\[a-zA-Z]+)\*/g, '\u0004*').replace(/[#@<>`]/g, (c) => `\u0004${c}`).replace(/^(\s*)([=+-]|\/)(?=\s)/gm, '$1\u0004$2');
  // Row/line breaks: \u0002 marks them (tables split on it; elsewhere it becomes a Typst line break).
  s = s.replace(/\\\\(\[[^\]]*\])?\s*/g, '\u0002').replace(/\\newline\b\s*/g, '\u0002');
  s = escapeTextBrackets(s);

  // 3. Layout-only commands: drop spacing; keep only the content of boxes and colours.
  s = s.replace(/\\(vspace|hspace)\*?\s*\{[^}]*\}/g, '');
  s = s.replace(/\\par\b\s*/g, '\n\n');
  s = unwrapBracket(s, 'twocolumn').replace(/\\onecolumn\b/g, '');
  s = s.replace(/\\(bigskip|medskip|smallskip|vfill|hfill|linenumbers|nolinenumbers|raggedright|raggedleft|centering|noindent|indent|null|selectfont|maketitle|small|footnotesize|scriptsize|tiny|large|Large|LARGE|huge|Huge|normalsize|bfseries|itshape|sffamily|rmfamily|ttfamily|scshape|mdseries|upshape|appendix|frontmatter|mainmatter|backmatter|printindex|makeindex|hrule|hrulefill)\b\s*/g, '');
  s = s.replace(/\\(quad|qquad|enspace|thinspace)\b\s*/g, ' ').replace(/\\([,;:!])/g, ' ');
  s = s.replace(/\\fontsize\{[^}]*\}\{[^}]*\}/g, '');
  for (const [cmd, n] of [['colorbox', 1], ['textcolor', 1], ['color', 1], ['parbox', 1], ['fcolorbox', 2], ['rule', 2], ['setlength', 2], ['addtolength', 2], ['setcounter', 2], ['bibliographystyle', 1], ['pagestyle', 1], ['thispagestyle', 1], ['definecolor', 3], ['index', 1], ['titleformat', 5], ['newcommand', 2], ['renewcommand', 2]] as const) s = dropArgs(s, cmd, n);
  s = replaceCmd(s, ['marginpar', 'margin', 'sidenote'], (a) => `#footnote[${a}]`);
  s = replaceCmd(s, ['textsuperscript'], (a) => `#super[${a}]`);
  s = replaceCmd(s, ['textsubscript'], (a) => `#sub[${a}]`);
  s = replaceCmd(s, ['fbox', 'framebox'], (a) => `#box(stroke: 0.5pt, inset: 4pt)[${a}]`);
  s = replaceCmd(s, ['mbox', 'makebox', 'hbox'], (a) => a);

  // 4. Floats and environments.
  s = s.replace(/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/g, (_m, b: string) => `#block(inset: (x: 1.5em))[\n  *Abstract.* ${b.trim()}\n]`);
  s = s.replace(/\\begin\{figure\*?\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{figure\*?\}/g, (_m, b: string) => {
    const img = /\\includegraphics\s*(?:\[([^\]]*)\])?\s*\{([^}]+)\}/.exec(b);
    const capM = /\\caption\s*(?:\[[^\]]*\])?\s*\{/.exec(b);
    const cap = capM ? group(b, capM.index + capM[0].length - 1)[0] : '';
    const lab = /\\label\{([^}]+)\}/.exec(b);
    const w = img?.[1] && /([\d.]+)\\(linewidth|textwidth|columnwidth)/.exec(img[1]);
    const file = img ? ctx.files.find((f) => f === img[2] || f.replace(/\.\w+$/, '') === img[2]) : undefined;
    const width = w ? `${Math.round(parseFloat(w[1]) * 100)}%` : '80%';
    const fig = file ? `image("${file}", width: ${width})` : `rect(width: ${width}, height: 4cm, fill: luma(235))[#align(center + horizon)[Figure${img ? `: ${img[2].replace(/[\\#"[\]]/g, '')}` : ''}]]`;
    if (lab) ctx.defined.add(lab[1]);
    return `#figure(\n  ${fig},\n  caption: [${cap}],\n)${lab ? ` <${lab[1]}>` : ''}`;
  });
  s = s.replace(/\\begin\{table\*?\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{table\*?\}/g, (_m, b: string) => {
    const tab = TABULAR.exec(b);
    const capM = /\\caption\s*(?:\[[^\]]*\])?\s*\{/.exec(b);
    const cap = capM ? group(b, capM.index + capM[0].length - 1)[0] : '';
    const lab = /\\label\{([^}]+)\}/.exec(b);
    if (tab && lab) ctx.defined.add(lab[1]);
    return tab ? `#figure(\n  ${tableToTypst(tab[2], tab[3])},\n  caption: [${cap}],\n)${lab ? ` <${lab[1]}>` : ''}` : b;
  });
  s = s.replace(new RegExp(TABULAR.source, 'g'), (_m, _e, spec: string, body: string) => `#${tableToTypst(spec, body)}`);
  for (let k = 0; k < 5; k++) {
    s = s.replace(/\\begin\{(itemize|enumerate|description)\}(?:\[[^\]]*\])?((?:(?!\\begin\{(?:itemize|enumerate|description)\})[\s\S])*?)\\end\{\1\}/g, (_m, env: string, b: string) => {
      const mark = env === 'enumerate' ? '+' : env === 'description' ? '/' : '-';
      return '\n' + b.split(/\\item\b/).slice(1).map((it) => {
        let t = it.trim();
        if (mark === '/') { const lm = /^\[([^\]]*)\]\s*/.exec(t); t = lm ? `${lm[1]}: ${t.slice(lm[0].length)}` : `: ${t}`; }
        else t = t.replace(/^\[[^\]]*\]\s*/, '');
        return `${mark} ${t.replace(/\n/g, '\n  ')}`;
      }).join('\n') + '\n';
    });
    s = s.replace(/\\begin\{(center|flushleft|flushright|quote|quotation)\}((?:(?!\\begin\{(?:center|flushleft|flushright|quote|quotation)\})[\s\S])*?)\\end\{\1\}/g, (_m, env: string, b: string) =>
      env === 'quote' || env === 'quotation' ? `#quote(block: true)[${b.trim()}]` : `#align(${env === 'center' ? 'center' : env === 'flushleft' ? 'left' : 'right'})[${b.trim()}]`);
  }
  for (const thm of ['theorem', 'lemma', 'proposition', 'corollary', 'definition', 'example', 'remark', 'proof', 'exercise']) {
    s = s.replace(new RegExp(`\\\\begin\\{${thm}\\}(?:\\[([^\\]]*)\\])?([\\s\\S]*?)\\\\end\\{${thm}\\}`, 'g'), (_m, title: string | undefined, b: string) => {
      const lab = /\\label\{([^}]+)\}/.exec(b);
      const name = thm[0].toUpperCase() + thm.slice(1);
      const content = `#strong[${name}${title ? ` (${title})` : ''}.] ${b.replace(/\\label\{[^}]+\}/, '').trim()}${thm === 'proof' ? ' #h(1fr) $square$' : ''}`;
      if (thm === 'proof') return `#block(width: 100%)[${content}]`;
      ctx.usesThm = true;
      if (lab) ctx.defined.add(lab[1]);
      // A figure of kind "thm" makes the block numbered and referenceable (@label → "Theorem 1").
      return `#figure(kind: "thm", supplement: [${name}], block(width: 100%, inset: (left: 0.8em), stroke: (left: 1.5pt + luma(150)))[${content}])${lab ? ` <${lab[1]}>` : ''}`;
    });
  }
  // Environments we don't translate: keep the content, drop the wrapper and its arguments.
  s = s.replace(/\\begin\{([a-zA-Z*]+)\}((?:\s*\[[^\]]*\])*)((?:\s*\{(?:[^{}]|\{[^{}]*\})*\})*)/g, (_m, env: string, _o, args: string) => {
    ctx.dropped.add(`\\begin{${env}}`);
    const groups = args.match(/\{(?:[^{}]|\{[^{}]*\})*\}/g) || [];
    return groups.slice(ENV_ARGS[env] ?? 0).join('');
  });
  s = s.replace(/\\end\{[a-zA-Z*]+\}/g, '');

  // 5. Sectioning (with chapters, sections move one level down).
  for (const [cmd, lv] of Object.entries(LEVEL)) {
    const depth = ctx.hasChapters && cmd !== 'part' && cmd !== 'chapter' ? lv + 1 : lv;
    s = replaceCmd(s, [cmd], (a) => `\n${'='.repeat(depth)} ${a.replace(/\s*\n\s*/g, ' ')}\n`);
  }

  // 6. Inline formatting, links, notes, citations and references.
  s = replaceCmd(s, ['textbf'], (a) => `#strong[${a}]`);
  s = replaceCmd(s, ['textit', 'emph', 'textsl'], (a) => `#emph[${a}]`);
  s = replaceCmd(s, ['texttt'], (a) => `#raw("${plainArg(a).replace(/\\(.)/g, '$1').replace(/"/g, '\\"')}")`);
  s = replaceCmd(s, ['underline'], (a) => `#underline[${a}]`);
  s = replaceCmd(s, ['textsc'], (a) => `#smallcaps[${a}]`);
  s = replaceCmd(s, ['url'], (a) => `#link("${plainArg(a).replace(/\\/g, '').replace(/"/g, '%22')}")`);
  s = s.replace(/\\href\s*\{([^}]*)\}\s*\{([^}]*)\}/g, (_m, u: string, t: string) => `#link("${plainArg(u).replace(/\\/g, '').replace(/"/g, '%22')}")[${t}]`);
  s = replaceCmd(s, ['footnote', 'thanks'], (a) => `#footnote[${a}]`);
  s = replaceCmd(s, ['cite', 'citep', 'citet', 'parencite', 'textcite', 'autocite', 'citeauthor', 'citeyear'], (a, opt) =>
    a.split(',').map((k) => k.trim()).filter(Boolean).map((k) => `#cite(${/^[\w:.-]+$/.test(k) ? `<${k}>` : `label("${k.replace(/"/g, '\\"')}")`}${opt ? `, supplement: [${opt}]` : ''})`).join(''));
  // A remaining \label is kept only right after a heading (Typst can reference headings); others are dropped.
  { const re = /\\label\s*\{([^}]+)\}/g; let out = '', last = 0, m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      const before = s.slice(Math.max(0, m.index - 300), m.index);
      const onHeading = /\n=+ [^\n]*\n?[ \t]*$/.test(before);
      if (onHeading) ctx.defined.add(m[1].trim());
      const text = s.slice(last, m.index);
      out += onHeading ? `${text.replace(/\n[ \t]*$/, '')} <${m[1].trim()}>\n` : text;
      last = m.index + m[0].length;
    }
    s = out + s.slice(last); }
  s = replaceCmd(s, ['pageref'], () => '');
  s = replaceCmd(s, ['ref', 'eqref', 'autoref', 'cref', 'Cref'], (a) => { const k = ctx.alias.get(a.trim()) ?? a.trim(); return ctx.defined.has(k) ? `#ref(<${k}>)` : '??'; });
  s = replaceCmd(s, ['includegraphics'], (a, opt) => {
    const f = ctx.files.find((x) => x === a || x.replace(/\.\w+$/, '') === a);
    const w = opt && /([\d.]+)\\(linewidth|textwidth|columnwidth)/.exec(opt);
    return f ? `#image("${f}"${w ? `, width: ${Math.round(parseFloat(w[1]) * 100)}%` : ''})` : `#rect(width: 60%, height: 3cm, fill: luma(235))[${a.replace(/[\\#"[\]]/g, '')}]`;
  });
  s = replaceCmd(s, ['bibliography'], (a) => {
    const list = a.split(',').map((b) => `"${b.trim().replace(/\.bib$/, '')}.bib"`);
    return `#bibliography(${list.length > 1 ? `(${list.join(', ')})` : list[0]})`;
  });
  s = s.replace(/\\printbibliography(\[[^\]]*\])?/g, () => `#bibliography("${ctx.bib[0] || 'references.bib'}")`);
  s = s.replace(/\\(addbibresource)\{[^}]*\}/g, '');
  s = s.replace(/\\tableofcontents\b/g, '#outline()').replace(/\\(newpage|clearpage|cleardoublepage|pagebreak)\b/g, '#pagebreak()');
  s = s.replace(/\\(input|include|subfile)\{([^}]+)\}/g, (_m, _c, f: string) => `#include "${f.replace(/\.tex$/, '')}.typ"`);
  s = s.replace(/\\lq\\lq\s*|``|''/g, '"').replace(/---/g, '—').replace(/(?<!-)--(?!-)/g, '–');
  s = s.replace(/\\(LaTeX|TeX)\b(\{\})?/g, '$1').replace(/\\(ldots|dots)\b(\{\})?/g, '…').replace(/\\today\b/g, '#datetime.today().display()');
  s = s.replace(/\\([&%{}])/g, '$1');

  // 7. Whatever is left has no Typst counterpart: drop the command, keep its text, report it.
  for (let k = 0; k < 3; k++) {
    s = s.replace(/\\([a-zA-Z]+)\*?((?:\s*\[[^\]]*\])*)((?:\{[^{}]*\})*)/g, (_m, c: string, _o, args: string) => { ctx.dropped.add(`\\${c}`); return args.replace(/[{}]/g, ''); });
  }
  s = s.replace(/(?<!\\)[{}]/g, ''); // bare TeX grouping braces would be code blocks in Typst
  s = s.replace(/\u0002/g, ' \\\n').replace(/\u0006/g, '\\#').replace(/\u0004/g, '\\').replace(/\u0005/g, '%');
  for (let k = 0; k < 3; k++) s = s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => kept[+i]);
  return s;
}

export function latexToTypst(src: string, opts: { bib?: string[]; files?: string[] } = {}): string {
  const text = src.replace(/\r\n/g, '\n');
  const noComments = text.replace(/(^|[^\\])%.*$/gm, '$1');
  const ctx: Ctx = { files: opts.files || [], bib: opts.bib || [], hasChapters: /\\chapter\b/.test(noComments), alias: new Map(), dropped: new Set(), defined: new Set(), usesThm: false };
  const arg = (cmd: string) => { const m = new RegExp(`\\\\${cmd}\\s*(?:\\[[^\\]]*\\])?\\s*\\{`).exec(noComments); return m ? group(noComments, m.index + m[0].length - 1)[0] : ''; };
  const title = arg('title'), author = arg('author'), date = arg('date');
  const start = text.indexOf('\\begin{document}');
  let body = start >= 0 ? text.slice(start + '\\begin{document}'.length) : text;
  body = body.replace(/\\end\{document\}[\s\S]*$/, '');
  const converted = convert(body, ctx).replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  const head: string[] = [];
  if (title || author) {
    const t = convert(title, ctx).replace(/\s*\\\n\s*/g, ' ').trim();
    const authors = convert(author.replace(/\\and\b/g, '\u0001'), ctx).split('\u0001').map((x) => x.trim()).filter(Boolean);
    head.push(`#align(center)[\n  #text(17pt, weight: "bold")[${t}]\n  #v(0.6em)\n  ${authors.map((x) => `#box[${x}]`).join(' #h(2em) ')}${date && !/\\today/.test(date) ? `\n  #v(0.4em)\n  ${convert(date, ctx).trim()}` : ''}\n]\n`);
  }
  const dropped = [...ctx.dropped].filter((d) => !/^\\(begin\{document\}|item)$/.test(d)).sort();
  return [
    '// Converted from LaTeX by Over-The-Leaf (best effort): review the result.',
    ...(dropped.length ? [`// Not converted (text kept, command dropped): ${dropped.join(' ')}`] : []),
    '#set page(paper: "a4", margin: 2.5cm, numbering: "1")',
    '#set text(font: "New Computer Modern", size: 11pt)',
    '#set par(justify: true)',
    '#set heading(numbering: "1.1")',
    '#set math.equation(numbering: "(1)")',
    ...(ctx.usesThm ? ['#show figure.where(kind: "thm"): set align(left)'] : []),
    '',
    ...head,
    converted,
    '',
  ].join('\n');
}
