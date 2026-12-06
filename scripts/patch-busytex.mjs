#!/usr/bin/env node
// Patches the downloaded busytex pipeline (public/core/busytex/busytex_pipeline.js, or a path
// given as argument) so LaTeX errors no longer cost you the PDF, as on Overleaf:
//  - TeX runs without --halt-on-error, so it carries on past errors and still writes a PDF;
//  - a run that hit errors but wrote its output counts as done: BibTeX, makeindex, reruns and
//    xdvipdfmx still happen, and the PDF is returned (the errors stay in the log);
//  - truly fatal runs (missing file in nonstop mode, emergency stop, no pages) still fail.
// A project file named `.otl-halt-on-error` restores the old stop-at-first-error behaviour
// (Settings → Compiler → "Stop at the first error").
// Idempotent: run it as often as you like (npm run assets runs it after downloading).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const file = process.argv[2] || new URL('../public/core/busytex/busytex_pipeline.js', import.meta.url).pathname;
if (!existsSync(file)) { console.log(`patch-busytex: ${file} not found (run npm run assets first)`); process.exit(0); }
let s = readFileSync(file, 'utf8');
const MARK = '/* otl-keep-going */';
if (s.includes(MARK)) { console.log('patch-busytex: already patched'); process.exit(0); }

const must = (from, to) => {
  if (!s.includes(from)) throw new Error(`patch-busytex: expected text not found (busytex changed?): ${from.slice(0, 80)}`);
  s = s.split(from).join(to);
};

// 1. --halt-on-error only when asked for.
must(`'--halt-on-error', `, `...(halt_on_error ? ['--halt-on-error'] : []), `);

// 2. Decide the mode from the project files, before the command lines are built.
must(`const shell_escape_args = shell_escape ? ['--shell-escape'] : ['--no-shell-escape'];`,
  `const shell_escape_args = shell_escape ? ['--shell-escape'] : ['--no-shell-escape'];
        ${MARK}
        const halt_on_error = files.some((f) => f.path === '.otl-halt-on-error');
        let had_tex_errors = false;`);

// 3. Soft errors: TeX exited non-zero but wrote its output and didn't abort.
must(`        const run = (cmd, error_messages) =>
            this._run_cmd(Module, FS, cmd, error_messages, verbose, log_path, blg_path, aux_path, bbl_path, mem_header, logs);`,
  `        const is_tex_cmd = (cmd) => /latex$/.test(cmd[0]);
        const run = (cmd, error_messages) => {
            if (!halt_on_error && is_tex_cmd(cmd)) { this.remove(FS, pdf_path); this.remove(FS, xdv_path); }
            const r = this._run_cmd(Module, FS, cmd, error_messages, verbose, log_path, blg_path, aux_path, bbl_path, mem_header, logs);
            if (!halt_on_error && r.exit_code != 0 && is_tex_cmd(cmd)
                && (FS.analyzePath(pdf_path).exists || FS.analyzePath(xdv_path).exists)
                && !/Emergency stop|Fatal error occurred|No pages of output|job aborted/.test(r.log)) {
                had_tex_errors = true;
                logs[logs.length - 1].exit_code = 0;
                return { ...r, exit_code: 0 };
            }
            return r;
        };`);

writeFileSync(file, s);
console.log(`patch-busytex: patched ${file}`);
