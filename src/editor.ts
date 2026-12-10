import { EditorState, EditorSelection, Compartment, StateEffect, StateField, RangeSet, Transaction, type Extension } from '@codemirror/state';
import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection,
  dropCursor, rectangularSelection, crosshairCursor, highlightSpecialChars, gutter, GutterMarker,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo, isolateHistory } from '@codemirror/commands';
import {
  StreamLanguage, syntaxHighlighting, HighlightStyle, bracketMatching, foldGutter, foldKeymap,
  foldService, indentOnInput,
} from '@codemirror/language';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { typst_lezer } from 'codemirror-lang-typst/lezer';
import { searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
import {
  autocompletion, completionKeymap, startCompletion, closeBrackets, closeBracketsKeymap, snippetCompletion,
  type CompletionContext, type CompletionResult, type Completion,
} from '@codemirror/autocomplete';
import { lintGutter, lintKeymap, setDiagnostics, type Diagnostic as CMDiagnostic } from '@codemirror/lint';
import { tags as t } from '@lezer/highlight';
import { vim } from '@replit/codemirror-vim';
import { emacs } from '@replit/codemirror-emacs';
import { yCollab } from 'y-codemirror.next';
import type * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';
import { settings, type Settings } from './store';
import type { Diagnostic } from './compiler';
import { COMMANDS, ENVIRONMENTS, PACKAGES } from './latex-data';
import { trackField, trackConfig, trackExtension, setChanges, untracked, trackAs, acceptChanges, rejectChanges, validChanges, minimalChanges, type Change } from './track';
import { visualMode } from './visual';
import { refHover, citeLabel, refLabel } from './refcards';
import type { BibEntry, LabelInfo } from './texttools';
import * as RE from './richedit';
import { keyLabel } from './platform';
import { autoFormat, mathPreview, typstMathPreview, selectionBubble, slashSource, mathSpanAt, typMathAt, type BubbleAct } from './assist';

// ---------- languages ----------
const latexLang = StreamLanguage.define(stex);
let typstSupport: ReturnType<typeof typst_lezer> | null = null;
const typstLang = () => (typstSupport ??= typst_lezer());

const bibtexLang = StreamLanguage.define<{ inEntry: boolean }>({
  name: 'bibtex',
  startState: () => ({ inEntry: false }),
  token(stream, state) {
    if (stream.eatSpace()) return null;
    if (stream.match(/^%.*/)) return 'comment';
    if (stream.match(/^@\w+/)) { state.inEntry = true; return 'keyword'; }
    if (stream.match(/^\w[\w-]*(?=\s*=)/)) return 'propertyName';
    if (stream.match(/^\d+/)) return 'number';
    if (stream.match(/^"(?:[^"\\]|\\.)*"/)) return 'string';
    if (stream.match(/^\\[a-zA-Z]+/)) return 'tag';
    if (stream.match(/^[{}]/)) return 'bracket';
    if (stream.match(/^[^\s,{}=]+(?=\s*,)/) && state.inEntry) return 'atom';
    stream.next();
    return null;
  },
});

const highlight = HighlightStyle.define([
  { tag: [t.tagName, t.keyword], color: 'var(--syn-cmd)' },
  { tag: [t.atom, t.special(t.variableName)], color: 'var(--syn-env)' },
  { tag: [t.string], color: 'var(--syn-string)' },
  { tag: [t.number], color: 'var(--syn-num)' },
  { tag: [t.comment], color: 'var(--syn-comment)', fontStyle: 'italic' },
  { tag: [t.bracket], color: 'var(--syn-brace)' },
  { tag: [t.propertyName], color: 'var(--syn-key)' },
  { tag: [t.invalid], color: 'var(--danger)' },
  { tag: [t.heading], fontWeight: 'bold' },
]);

const baseTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--bg)', color: 'var(--fg)' },
  '.cm-content': { caretColor: 'var(--cursor)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--cursor)', borderLeftWidth: '2px' },
  // Selection: a translucent wash of the theme's accent, strong enough to see on any theme.
  '.cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'color-mix(in srgb, var(--accent) 26%, transparent) !important' },
  '&.cm-focused .cm-selectionBackground, &.cm-focused .cm-content ::selection': { backgroundColor: 'color-mix(in srgb, var(--accent) 40%, transparent) !important' },
  // The active line sits above the selection layer, so it must be see-through or it hides the selection.
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--fg) 5%, transparent)' },
  '.cm-gutters': { backgroundColor: 'var(--bg-2)', color: 'var(--fg-2)', borderRight: '1px solid var(--border)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--bg-3)' },
  '.cm-panels': { backgroundColor: 'var(--bg-2)', color: 'var(--fg)' },
  '.cm-tooltip': { backgroundColor: 'var(--panel)', border: '1px solid var(--border)', color: 'var(--fg)' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' },
  '.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--warn) 35%, transparent)' },
  '.cm-matchingBracket': { backgroundColor: 'var(--bg-3)', outline: '1px solid var(--fg-2)' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--bg-3)', border: 'none', color: 'var(--fg-2)' },
});

// ---------- folding: \begin...\end and sectioning ----------
const SECTION_LEVEL: Record<string, number> = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5 };
const latexFold = foldService.of((state, from, to) => {
  const line = state.doc.lineAt(from);
  const text = line.text;
  const begin = /\\begin\{([^}]+)\}/.exec(text);
  if (begin && !text.includes(`\\end{${begin[1]}}`)) {
    let depth = 0;
    for (let n = line.number + 1; n <= state.doc.lines; n++) {
      const l = state.doc.line(n).text;
      if (l.includes(`\\begin{${begin[1]}}`)) depth++;
      if (l.includes(`\\end{${begin[1]}}`)) {
        if (depth === 0) return n - 1 > line.number ? { from: to, to: state.doc.line(n - 1).to } : null;
        depth--;
      }
    }
  }
  const sec = /^\s*\\(part|chapter|section|subsection|subsubsection|paragraph)\*?[[{]/.exec(text);
  if (sec) {
    const level = SECTION_LEVEL[sec[1]];
    let end = state.doc.lines;
    for (let n = line.number + 1; n <= state.doc.lines; n++) {
      const m = /^\s*\\(part|chapter|section|subsection|subsubsection|paragraph)\*?[[{]|^\s*\\end\{document\}/.exec(state.doc.line(n).text);
      if (m && (m[1] === undefined || SECTION_LEVEL[m[1]] <= level)) { end = n - 1; break; }
    }
    if (end > line.number) return { from: to, to: state.doc.line(end).to };
  }
  return null;
});

// ---------- comment markers in gutter ----------
const setCommentLines = StateEffect.define<number[]>();
class CommentMarker extends GutterMarker {
  toDOM() {
    const s = document.createElement('span');
    s.textContent = '💬';
    s.className = 'cm-comment-marker';
    return s;
  }
}
const commentMarker = new CommentMarker();
const commentField = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(value, tr) {
    value = value.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setCommentLines)) {
        const ranges = e.value
          .filter((n) => n >= 1 && n <= tr.state.doc.lines)
          .sort((a, b) => a - b)
          .map((n) => commentMarker.range(tr.state.doc.line(n).from));
        value = RangeSet.of(ranges, true);
      }
    }
    return value;
  },
});

// ---------- autocompletion ----------
export interface CompletionSources {
  labels(): string[];
  citeKeys(): { key: string; info?: string }[];
  files(): string[];
  /** For hover cards and visual-mode chips. */
  bib(): Map<string, BibEntry>;
  labelMap(): Map<string, LabelInfo>;
  go(file: string, at: number, key?: string): void;
}

function latexCompletions(src: CompletionSources) {
  const cmdOptions: Completion[] = COMMANDS.map(([c, detail]) => {
    if (c.includes('{}') || c.includes('[]')) {
      let i = 0;
      const tpl = c.replace(/\{\}|\[\]/g, (m) => (m === '{}' ? `{\${${++i}}}` : `[\${${++i}}]`));
      return snippetCompletion('\\' + tpl, { label: '\\' + c.replace(/\{\}/g, '{…}').replace(/\[\]/g, '[…]'), detail, type: 'keyword' });
    }
    return { label: '\\' + c, detail, type: 'keyword' };
  });
  const envOptions = (env: string): Completion =>
    snippetCompletion(`\\begin{${env}}\n\t\${}\n\\end{${env}}`, { label: `\\begin{${env}}`, type: 'class', boost: -1 });

  return (ctx: CompletionContext): CompletionResult | null => {
    // Argument completions: \ref{..}, \cite{..}, \input{..}, \usepackage{..}, \begin{..}
    const arg = ctx.matchBefore(/\\([a-zA-Z]+\*?)(?:\[[^\]]*\])*\{([^}]*)$/);
    if (arg) {
      const cmd = /\\([a-zA-Z]+)/.exec(arg.text)![1];
      const inner = arg.text.slice(arg.text.lastIndexOf('{') + 1);
      const lastComma = inner.lastIndexOf(',');
      const from = arg.to - inner.length + (lastComma + 1);
      let options: Completion[] | null = null;
      if (/^(c|C)?ref$|^(eq|page|auto|name|v|V)ref$|^cpageref$|^labelcref$/.test(cmd))
        options = src.labels().map((l) => ({ label: l, type: 'variable' }));
      else if (/cite|^nocite$/i.test(cmd))
        options = src.citeKeys().map((k) => ({ label: k.key, info: k.info, type: 'text' }));
      else if (/^(input|include|includeonly|subfile)$/.test(cmd))
        options = src.files().filter((f) => f.endsWith('.tex')).map((f) => ({ label: cmd === 'input' ? f : f.replace(/\.tex$/, ''), type: 'text' }));
      else if (cmd === 'includegraphics')
        options = src.files().filter((f) => /\.(png|jpe?g|pdf|eps|svg|gif)$/i.test(f)).map((f) => ({ label: f, type: 'text' }));
      else if (/^(bibliography|addbibresource)$/.test(cmd))
        options = src.files().filter((f) => f.endsWith('.bib')).map((f) => ({ label: cmd === 'bibliography' ? f.replace(/\.bib$/, '') : f, type: 'text' }));
      else if (/^(usepackage|RequirePackage)$/.test(cmd))
        options = PACKAGES.map((p) => ({ label: p, type: 'namespace' }));
      else if (/^(begin|end)$/.test(cmd))
        options = ENVIRONMENTS.map((e) => ({ label: e, type: 'class' }));
      if (options) return { from, options, validFor: /^[^},]*$/ };
    }
    const word = ctx.matchBefore(/\\[a-zA-Z]*/);
    if (!word || (word.from === word.to && !ctx.explicit)) return null;
    return { from: word.from, options: [...cmdOptions, ...ENVIRONMENTS.map(envOptions)], validFor: /^\\[a-zA-Z]*$/ };
  };
}

// ---------- the editor ----------
export class Editor {
  view: EditorView;
  path: string | null = null;
  private states = new Map<string, EditorState>();
  private comp = {
    lang: new Compartment(), keymap: new Compartment(), wrap: new Compartment(), font: new Compartment(),
    spell: new Compartment(), ac: new Compartment(), brackets: new Compartment(), numbers: new Compartment(),
    readonly: new Compartment(), collab: new Compartment(), track: new Compartment(), visual: new Compartment(), assist: new Compartment(),
  };
  private trackCfg = { on: false, author: 'Me' };
  private visualOn = false;
  /** Resolves project files for visual mode (images). */
  fileUrl: (path: string) => string | null = () => null;
  onTrackChange: (path: string, list: Change[]) => void = () => {};
  onChange: (path: string, content: string) => void = () => {};
  onCursor: (path: string, line: number) => void = () => {};

  constructor(parent: HTMLElement, private sources: CompletionSources) {
    this.view = new EditorView({ parent, state: EditorState.create({ doc: '', extensions: this.extensions(false) }) });
    this.offSettings = settings.on((_s, changed) => this.applySettings(changed));
  }

  private offSettings: () => void;

  /** Leaving the project: let go of the view and the settings listener. */
  destroy() { this.offSettings?.(); this.view.destroy(); }

  private extensions(readOnly: boolean, collab?: Extension): Extension[] {
    const s = settings.get();
    return [
      this.comp.keymap.of(this.keymapFor(s)),
      this.comp.numbers.of(s.lineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []),
      gutter({ class: 'cm-comment-gutter', markers: (v) => v.state.field(commentField) }),
      commentField,
      foldGutter(),
      lintGutter(),
      highlightSpecialChars(),
      history(),
      drawSelection(),
      dropCursor(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      syntaxHighlighting(highlight),
      bracketMatching(),
      this.comp.brackets.of(s.closeBrackets ? closeBrackets() : []),
      this.comp.ac.of(s.autocomplete ? autocompletion({ override: [latexCompletions(this.sources)], activateOnTyping: true }) : []),
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      latexFold,
      keymap.of([
        // Ctrl/⌘+Enter compiles (handled app-wide); don't let the default keymap also insert a blank line.
        { key: 'Mod-Enter', run: () => true },
        // Word-style formatting (before the default keymap, which binds Mod-u to "undo selection").
        { key: 'Mod-b', run: (v) => this.fmt(v, 'bold') },
        { key: 'Mod-i', run: (v) => this.fmt(v, 'italic') },
        { key: 'Mod-u', run: (v) => this.fmt(v, 'underline') },
        { key: 'Mod-k', run: () => { if (!this.lang) return false; this.onLink?.(); return true; } },
        { key: 'Mod-Alt-0', run: () => this.setStyle('p') },
        { key: 'Mod-Alt-1', run: () => this.setStyle('section') },
        { key: 'Mod-Alt-2', run: () => this.setStyle('subsection') },
        { key: 'Mod-Alt-3', run: () => this.setStyle('subsubsection') },
        { key: 'Mod-Alt-4', run: () => this.setStyle('paragraph') },
        { key: 'Mod-Shift-7', run: () => this.list('enumerate') },
        { key: 'Mod-Shift-8', run: () => this.list('itemize') },
        RE.listEnter(() => this.lang),
        // Alt+= opens the equation editor, as in Word.
        { key: 'Alt-=', run: () => { if (!this.lang || !this.onEditMath) return false; this.onEditMath(); return true; } },
        // Tab / Shift-Tab on a list item nests it under the item above or moves it back out (Word/Docs).
        { key: 'Tab', run: (v) => !!this.lang && RE.nestItems(v, this.lang), shift: (v) => !!this.lang && RE.unnestItems(v, this.lang) },
        ...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap,
        ...completionKeymap, ...lintKeymap, indentWithTab,
        { key: 'Mod-/', run: toggleComment },
        { key: 'Shift-Alt-f', run: () => { if (!this.isTypst) return false; this.formatTypst(); return true; } },
      ]),
      this.comp.lang.of(latexLang),
      this.comp.wrap.of(s.lineWrap ? EditorView.lineWrapping : []),
      this.comp.font.of(fontTheme(s)),
      this.comp.spell.of(EditorView.contentAttributes.of({ spellcheck: String(s.spellcheck), autocorrect: 'off', autocapitalize: 'off' })),
      this.comp.readonly.of(EditorState.readOnly.of(readOnly)),
      this.comp.collab.of(collab || []),
      trackExtension(), this.comp.track.of(trackConfig.of(this.trackCfg)),
      this.comp.visual.of([]),
      this.comp.assist.of([]),
      baseTheme,
      // In Typst files, pasted LaTeX maths ($..$, \[..\], \(..\), equation/align) becomes Typst maths.
      EditorView.domEventHandlers({
        drop: (e, view) => {
          const files = [...(e.dataTransfer?.files || [])].filter((f) => /\.(png|jpe?g|pdf|gif|svg|webp|eps)$/i.test(f.name) || f.type.startsWith('image/'));
          if (!this.lang || !files.length || !this.onFiles) return false;
          e.preventDefault();
          const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }) ?? view.state.selection.main.head;
          view.dispatch({ selection: { anchor: pos } });
          this.onFiles(files);
          return true;
        },
        paste: (e, view) => {
          const imgs = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
          if (this.lang && imgs.length && this.onFiles) { e.preventDefault(); this.onFiles(imgs); return true; }
          const plain = e.clipboardData?.getData('text/plain')?.trim() || '';
          const sel = view.state.selection.main;
          // Pasting a web address over selected text makes it a link, as in Docs.
          if (this.lang && !sel.empty && /^(https?:\/\/|mailto:)\S+$/.test(plain) && !/\n/.test(view.state.sliceDoc(sel.from, sel.to))) {
            e.preventDefault();
            view.dispatch({ changes: { from: sel.from, to: sel.to, insert: RE.linkMarkup(this.lang, plain, view.state.sliceDoc(sel.from, sel.to)) }, userEvent: 'input.paste' });
            return true;
          }
          if (!this.isTypst) return this.pasteHtml(e, view);
          const text = e.clipboardData?.getData('text/plain') || '';
          const m = /^\s*(?:\$\$([\s\S]+)\$\$|\$([^$]+)\$|\\\[([\s\S]+)\\\]|\\\(([\s\S]+)\\\)|\\begin\{(?:equation|align|gather)\*?\}([\s\S]+)\\end\{(?:equation|align|gather)\*?\})\s*$/.exec(text);
          if (!m || !/\\[a-zA-Z]+|[\^_]/.test(text)) return this.pasteHtml(e, view);
          e.preventDefault();
          const display = !m[2] && !m[4];
          import('./tex-to-typst').then(({ mathToTypst }) => {
            const body = mathToTypst((m[1] || m[2] || m[3] || m[4] || m[5]).replace(/\\label\{[^}]*\}/g, ''));
            const ins = display ? `$ ${body} $` : `$${body}$`;
            view.dispatch(view.state.replaceSelection(ins));
            this.onNotice?.(`Pasted LaTeX maths was converted to Typst (${keyLabel('Mod-z')} to undo)`);
          });
          return true;
        },
      }),
      EditorView.updateListener.of((u) => {
        if (!this.path) return;
        if (u.docChanged) this.onChange(this.path, u.state.doc.toString());
        if (u.startState.field(trackField) !== u.state.field(trackField)) this.onTrackChange(this.path, u.state.field(trackField));
        if (u.selectionSet || u.docChanged) this.onCursor(this.path, u.state.doc.lineAt(u.state.selection.main.head).number);
      }),
    ];
  }

  /** Typst brings its own completion sources (functions, symbols, math); LaTeX uses ours. */
  private acFor(s: Settings, typ = this.isTypst): Extension {
    const slash = s.autoFormat ? [slashSource(() => this.lang, (id) => this.onSlash?.(id))] : [];
    if (!s.autocomplete) return slash.length ? autocompletion({ override: slash, activateOnTyping: true }) : [];
    return typ ? [autocompletion({ activateOnTyping: true }), EditorState.languageData.of(() => slash.map((autocomplete) => ({ autocomplete })))]
      : autocompletion({ override: [...slash, latexCompletions(this.sources)], activateOnTyping: true });
  }

  private visualOpts() {
    const on = () => settings.get().refCards;
    return {
      fileUrl: (p: string) => this.fileUrl(p), onEditTable: (pos: number) => this.onEditTable?.(pos),
      cite: (cmd: string, keys: string[]) => (on() ? citeLabel(cmd, keys, this.sources.bib()) : null),
      ref: (keys: string[]) => (on() ? refLabel(keys, this.sources.labelMap()) : null),
    };
  }

  /** Writing aids for .tex/.typ files: auto-format, the selection bubble and the maths preview. */
  private assistFor(s: Settings, path = this.path): Extension {
    const tex = !!path && /\.(tex|ltx)$/.test(path), typ = !!path?.endsWith('.typ');
    if (!tex && !typ) return [];
    return [
      s.autoFormat && tex ? autoFormat(() => this.lang) : [],
      s.selectionBar ? selectionBubble({ lang: () => this.lang, act: (a) => this.onBubble?.(a) }) : [],
      s.mathPreview ? (tex ? mathPreview(() => this.onEditMath?.()) : typstMathPreview(() => this.onEditMath?.())) : [],
      s.refCards ? refHover({ lang: () => this.lang, bib: () => this.sources.bib(), labels: () => this.sources.labelMap(), go: (f, at, key) => this.sources.go(f, at, key) }) : [],
    ];
  }

  /** Paste from Word, Docs or a web page: paste the plain text at once, then swap in converted markup
   *  as a separate undo step (so one undo gives back the plain text). */
  private pasteHtml(e: ClipboardEvent, view: EditorView): boolean {
    const L = this.lang, dt = e.clipboardData;
    if (!L || !settings.get().richPaste || !dt) return false;
    const html = dt.getData('text/html'), plain = (dt.getData('text/plain') || '').replace(/\r\n?/g, '\n');
    if (!plain.trim() || dt.types.includes('vscode-editor-data')) return false;
    const sel = view.state.selection.main;
    const ctx = view.state.doc.sliceString(Math.max(0, sel.from - 4000), sel.from);
    if (RE.mathAt(ctx, ctx.length, L) || (L === 'tex' && RE.insideEnv(ctx, ctx.length, 'verbatim|lstlisting|minted|comment'))) return false;
    // Bare web addresses in LaTeX prose become \url{…} (not in source someone copied, nor inside an argument).
    const links = L === 'tex' && !/\\/.test(plain) && !RE.inArgument(ctx, ctx.length) ? RE.linkifyTex(plain) : null;
    // LaTeX or Typst source copied from a page is pasted as it is.
    const source = (L === 'tex' && /\\(begin|end|section|usepackage|documentclass)\b|\\[a-zA-Z]+\{|\$[^$\n]+\$/.test(plain)) || (L === 'typ' && /^\s*#(set|show|let|import)\b/m.test(plain));
    const rich = !!html && !source;
    if (!rich && !links) return false;
    e.preventDefault();
    const from = sel.from, path = this.path;
    view.dispatch({ changes: { from, to: sel.to, insert: plain }, selection: { anchor: from + plain.length }, userEvent: 'input.paste', scrollIntoView: true });
    /** Swap the plain text just pasted for `text`, as its own undo step. */
    const swap = (text: string, packages: string[], note: string) => {
      if (this.path !== path || text === plain || this.view.state.sliceDoc(from, from + plain.length) !== plain) return;
      this.view.dispatch({
        changes: { from, to: from + plain.length, insert: text }, selection: { anchor: from + text.length },
        userEvent: 'input.paste', annotations: isolateHistory.of('before'), scrollIntoView: true,
      });
      packages.forEach((p) => this.onNeedPackage?.(p));
      this.onNotice?.(`${note} ${keyLabel('Mod-z')} gives plain text; ${keyLabel('Mod-Shift-v')} always pastes plain.`);
    };
    const linked = () => { if (links) swap(links, ['hyperref'], 'Web addresses became links.'); };
    if (!rich) { linked(); return true; }
    import('./htmlpaste').then(({ htmlToMarkup }) => {
      const out = htmlToMarkup(html, L);
      if (out) swap(out.text, out.packages, 'Kept the formatting from the clipboard.'); else linked();
    }).catch(() => {});
    return true;
  }


  private keymapFor(s: Settings): Extension {
    return s.keymap === 'vim' ? vim() : s.keymap === 'emacs' ? emacs() : [];
  }

  private applySettings(changed: (keyof Settings)[]) {
    const s = settings.get();
    const effects: StateEffect<unknown>[] = [];
    if (changed.includes('keymap')) effects.push(this.comp.keymap.reconfigure(this.keymapFor(s)));
    if (changed.includes('lineWrap')) effects.push(this.comp.wrap.reconfigure(s.lineWrap ? EditorView.lineWrapping : []));
    if (changed.includes('fontSize') || changed.includes('fontFamily')) effects.push(this.comp.font.reconfigure(fontTheme(s)));
    if (changed.includes('spellcheck')) effects.push(this.comp.spell.reconfigure(EditorView.contentAttributes.of({ spellcheck: String(s.spellcheck), autocorrect: 'off', autocapitalize: 'off' })));
    if (changed.includes('autocomplete') || changed.includes('autoFormat')) effects.push(this.comp.ac.reconfigure(this.acFor(s)));
    if (changed.some((k) => k === 'autoFormat' || k === 'selectionBar' || k === 'mathPreview' || k === 'refCards')) effects.push(this.comp.assist.reconfigure(this.assistFor(s)));
    if (changed.includes('closeBrackets')) effects.push(this.comp.brackets.reconfigure(s.closeBrackets ? closeBrackets() : []));
    if (changed.includes('lineNumbers')) effects.push(this.comp.numbers.reconfigure(s.lineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []));
    if (effects.length) this.view.dispatch({ effects });
    this.states.clear(); // cached states have stale config; history is lost only for background files
  }

  /** Open a file. When `ytext` is given the document is bound to a shared Yjs text (live collaboration). */
  open(path: string, content: string, opts: { readOnly?: boolean; ytext?: Y.Text; awareness?: Awareness } = {}) {
    if (this.path) this.states.set(this.path, this.view.state);
    this.path = null; // suppress onChange while swapping
    let state: EditorState | undefined;
    if (opts.ytext) {
      state = EditorState.create({ doc: opts.ytext.toString(), extensions: this.extensions(!!opts.readOnly, yCollab(opts.ytext, opts.awareness || null)) });
    } else {
      const cached = this.states.get(path);
      state = cached && cached.doc.toString() === content ? cached
        : EditorState.create({ doc: content, extensions: this.extensions(!!opts.readOnly) });
    }
    this.view.setState(state);
    const typ = path.endsWith('.typ');
    const s = settings.get();
    this.view.dispatch({ effects: [
      this.comp.lang.reconfigure(typ ? typstLang() : path.endsWith('.bib') ? bibtexLang : /\.(tex|sty|cls|ltx|dtx|bbl|def)$/.test(path) ? latexLang : []),
      this.comp.ac.reconfigure(this.acFor(s, typ)),
      this.comp.track.reconfigure(trackConfig.of(this.trackCfg)),
      this.comp.assist.reconfigure(this.assistFor(s, path)),
      this.comp.visual.reconfigure(this.visualOn && /\.(tex|ltx)$/.test(path) ? visualMode(this.visualOpts()) : []),
    ] });
    this.path = path;
  }

  forget(path: string) { this.states.delete(path); }
  dropCache() { this.states.clear(); }

  /** Replace the document content (external change, e.g. an agent or the local folder). Keeps the cursor near where it was. */
  replaceContent(content: string, trackAuthor?: string) {
    const cur = this.view.state.doc.toString();
    if (cur === content) return;
    if (trackAuthor) {
      const path = this.path;
      this.path = null;
      this.view.dispatch({ changes: minimalChanges(cur, content), annotations: trackAs.of(trackAuthor) });
      this.path = path;
      if (path) this.onTrackChange(path, this.view.state.field(trackField));
      return;
    }
    // Minimal diff: common prefix/suffix.
    let a = 0;
    while (a < cur.length && a < content.length && cur[a] === content[a]) a++;
    let b = 0;
    while (b < cur.length - a && b < content.length - a && cur[cur.length - 1 - b] === content[content.length - 1 - b]) b++;
    const path = this.path;
    this.path = null;
    this.view.dispatch({ changes: { from: a, to: cur.length - b, insert: content.slice(a, content.length - b) }, annotations: untracked.of(true) });
    this.path = path;
  }

  // ---------- track changes ----------
  setTracking(on: boolean, author: string) {
    this.trackCfg = { on, author };
    this.view.dispatch({ effects: this.comp.track.reconfigure(trackConfig.of(this.trackCfg)) });
  }
  get tracking() { return this.trackCfg.on; }
  /** Show the stored changes of the open file (without reporting them back as a change). */
  setTrackChanges(list: Change[] | undefined) {
    const valid = validChanges(list, this.view.state.doc.toString());
    const cur = this.view.state.field(trackField);
    if (JSON.stringify(cur) === JSON.stringify(valid)) return;
    const path = this.path;
    this.path = null;
    this.view.dispatch({ effects: setChanges.of(valid) });
    this.path = path;
  }
  trackChanges(): Change[] { return this.view.state.field(trackField); }
  acceptChanges(ids: string[]) { acceptChanges(this.view, ids); }
  rejectChanges(ids: string[]) { rejectChanges(this.view, ids); }

  // ---------- visual mode ----------
  setVisual(on: boolean) {
    this.visualOn = on;
    this.view.dispatch({ effects: this.comp.visual.reconfigure(on && this.path && /\.(tex|ltx)$/.test(this.path) ? visualMode(this.visualOpts()) : []) });
  }
  get visual() { return this.visualOn; }

  content() { return this.view.state.doc.toString(); }

  gotoLine(line: number, focus = true) {
    const doc = this.view.state.doc;
    const l = doc.line(Math.max(1, Math.min(line, doc.lines)));
    this.view.dispatch({ selection: { anchor: l.from }, effects: EditorView.scrollIntoView(l.from, { y: 'center' }) });
    if (focus) this.view.focus();
  }

  cursorLine() { return this.view.state.doc.lineAt(this.view.state.selection.main.head).number; }
  lineText(n: number) { const d = this.view.state.doc; return n >= 1 && n <= d.lines ? d.line(n).text : ''; }
  get isTypst() { return !!this.path?.endsWith('.typ'); }
  /** 'tex' or 'typ' for documents the formatting commands apply to; null for other files (.bib, .sty…). */
  get lang(): RE.Lang | null { return this.path?.endsWith('.typ') ? 'typ' : this.path && /\.(tex|ltx)$/.test(this.path) ? 'tex' : null; }
  /** Called for Ctrl+K: the app shows the link dialog. */
  onLink?: () => void;
  /** Image files dropped or pasted into the editor (the app saves them and inserts a figure). */
  onFiles?: (files: File[]) => void;
  /** Visual mode's "Edit table" button. */
  onEditTable?: (pos: number) => void;

  private fmt(v: EditorView, kind: RE.InlineKind) { if (!this.lang) return false; return RE.toggleInline(v, this.lang, kind); }
  toggleFormat(kind: RE.InlineKind) { this.fmt(this.view, kind); this.view.focus(); }
  textColor(color: string | null) { if (!this.lang) return; RE.setTextColor(this.view, this.lang, color); this.view.focus(); }
  toggleHighlight() { if (!this.lang) return; RE.toggleHighlight(this.view, this.lang); this.view.focus(); }
  setStyle(style: RE.BlockStyle) { if (!this.lang) return false; RE.setBlockStyle(this.view, this.lang, style); this.view.focus(); return true; }
  list(kind: 'itemize' | 'enumerate') { if (!this.lang) return false; RE.toggleList(this.view, this.lang, kind); this.view.focus(); return true; }
  /** What the toolbar should show as active at the cursor. */
  formatState() {
    const L = this.lang, st = this.view.state;
    if (!L) return null;
    return {
      bold: RE.inlineActive(st, L, 'bold'), italic: RE.inlineActive(st, L, 'italic'), underline: RE.inlineActive(st, L, 'underline'), mono: RE.inlineActive(st, L, 'mono'),
      style: RE.blockStyleAt(st, L), list: RE.listKindAt(st, L),
      color: RE.colorActive(st, L), hl: RE.highlightActive(st, L),
    };
  }
  linkAt() { return this.lang ? RE.linkAt(this.view.state, this.lang) : null; }
  replaceRange(from: number, to: number, insert: string, select?: [number, number]) {
    this.view.dispatch({ changes: { from, to, insert }, selection: select ? EditorSelection.range(from + select[0], from + select[1]) : { anchor: from + insert.length }, scrollIntoView: true, userEvent: 'input' });
    this.view.focus();
  }
  get doc() { return this.view.state.doc.toString(); }
  /** Opens the equation editor (Alt+=, the preview's Edit button). */
  onEditMath?: () => void;
  /** The formula at the cursor: where its body is and the body as LaTeX for an equation editor. */
  mathAtCursor(): { from: number; to: number; innerFrom: number; innerTo: number; body: string; display: boolean; env: string } | null {
    const st = this.view.state, pos = st.selection.main.head, L = this.lang;
    if (L === 'typ') {
      const m = typMathAt(st, pos);
      return m ? { from: m.from, to: m.to, innerFrom: m.from + 1, innerTo: m.to - 1, body: m.tex, display: m.display, env: '' } : null;
    }
    if (L !== 'tex') return null;
    const m = mathSpanAt(st, pos);
    if (!m) return null;
    const s = st.sliceDoc(m.from, m.to);
    const env = /^\\begin\{([^}]*)\}/.exec(s);
    const open = env ? env[0].length : s.startsWith('$$') || s.startsWith('\\[') || s.startsWith('\\(') ? 2 : 1;
    const close = env ? `\\end{${env[1]}}`.length : open;
    return { from: m.from, to: m.to, innerFrom: m.from + open, innerTo: m.to - close, body: st.sliceDoc(m.from + open, m.to - close), display: m.display, env: env?.[1] || '' };
  }
  selectionRange() { const r = this.view.state.selection.main; return { from: r.from, to: r.to }; }
  /** Screen box of a document range (for placing popups). */
  boxOf(from: number, to: number) {
    const a = this.view.coordsAtPos(from), b = this.view.coordsAtPos(to) || a;
    if (!a) return null;
    return { left: a.left, top: Math.min(a.top, b!.top), bottom: Math.max(a.bottom, b!.bottom) };
  }
  /** Move the text [from, to) so it starts at `at` (one undo step); the cursor goes to its new start. */
  moveBlock(from: number, to: number, at: number, text = this.view.state.sliceDoc(from, to)) {
    const start = at <= from ? at : at - (to - from);
    this.view.dispatch({ changes: [{ from: at, insert: text }, { from, to }], selection: { anchor: start }, scrollIntoView: true, userEvent: 'move.section' });
    this.view.focus();
  }
  /** Insert without moving the cursor (e.g. a \usepackage line in the preamble). */
  insertAt(pos: number, text: string) {
    // Not an undo step of its own: undoing what needed the package (a pasted link, a figure) must not just remove the package.
    this.view.dispatch({ changes: { from: pos, insert: text }, userEvent: 'input', annotations: Transaction.addToHistory.of(false) });
  }
  get cursor() { return this.view.state.selection.main.head; }
  undo() { undo(this.view); this.view.focus(); }
  toggleLineComment() { toggleComment(this.view); this.view.focus(); }
  redo() { redo(this.view); this.view.focus(); }
  onNotice?: (msg: string) => void;
  /** A button in the selection bubble. */
  onBubble?: (a: BubbleAct) => void;
  /** An entry picked from the "/" insert menu. */
  onSlash?: (id: string) => void;
  /** Pasted markup needs a package (e.g. hyperref for links). */
  onNeedPackage?: (pkg: string) => void;

  /** Format the current Typst file with typstyle (Shift+Alt+F). */
  async formatTypst() {
    if (!this.isTypst) return;
    const path = this.path;
    const before = this.view.state.doc.toString();
    try {
      const { formatTypst } = await import('./typst-format');
      const after = await formatTypst(before);
      if (this.path === path && this.view.state.doc.toString() === before && after !== before) { this.replaceContent(after); if (path) this.onChange(path, after); } // saved and compiled like typing
      this.onNotice?.(after === before ? 'Already formatted' : 'Formatted with typstyle');
    } catch (e) {
      this.onNotice?.(`Could not format: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  selectionText() { const r = this.view.state.selection.main; return this.view.state.sliceDoc(r.from, r.to); }

  setDiagnostics(diags: Diagnostic[]) {
    const doc = this.view.state.doc;
    const list: CMDiagnostic[] = diags.filter((d) => d.line).map((d) => {
      const l = doc.line(Math.min(Math.max(1, d.line!), doc.lines));
      return { from: l.from, to: l.to, severity: d.severity, message: d.message };
    });
    this.view.dispatch(setDiagnostics(this.view.state, list));
  }

  setCommentLines(lines: number[]) { this.view.dispatch({ effects: setCommentLines.of(lines) }); }

  wrap(before: string, after: string) { wrapSelection(this.view, before, after); this.view.focus(); }

  insert(text: string) {
    const r = this.view.state.selection.main;
    this.view.dispatch({ changes: { from: r.from, to: r.to, insert: text }, selection: { anchor: r.from + text.length } });
    this.view.focus();
  }

  /** Open the "/" insert menu at the cursor (on a new line if this one has text). */
  slashMenu() {
    const v = this.view, sel = v.state.selection.main, line = v.state.doc.lineAt(sel.head);
    const at = line.text.trim() ? line.to : line.from + line.text.length;
    v.dispatch({ changes: { from: at, insert: (line.text.trim() ? '\n' : '') + '/' }, selection: { anchor: at + (line.text.trim() ? 2 : 1) }, scrollIntoView: true });
    v.focus();
    startCompletion(v);
  }

  search() { openSearchPanel(this.view); }
  focus() { this.view.focus(); }
}

function fontTheme(s: Settings) {
  return EditorView.theme({ '&': { fontSize: `${s.fontSize}px` }, '.cm-scroller': { fontFamily: s.fontFamily, lineHeight: '1.55' } });
}

function wrapSelection(view: EditorView, before: string, after: string) {
  view.dispatch(view.state.changeByRange((r) => ({
    changes: [{ from: r.from, insert: before }, { from: r.to, insert: after }],
    range: EditorSelection.range(r.from + before.length, r.to + before.length),
  })));
  return true;
}

function toggleComment(view: EditorView) {
  const { state } = view;
  const lines = new Set<number>();
  for (const r of state.selection.ranges) {
    for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) lines.add(n);
  }
  const ls = [...lines].map((n) => state.doc.line(n));
  const allCommented = ls.every((l) => /^\s*%/.test(l.text) || !l.text.trim());
  view.dispatch({
    changes: ls.filter((l) => l.text.trim()).map((l) => {
      if (allCommented) {
        const i = l.text.indexOf('%');
        return { from: l.from + i, to: l.from + i + (l.text[i + 1] === ' ' ? 2 : 1) };
      }
      return { from: l.from, insert: '% ' };
    }),
  });
  return true;
}
