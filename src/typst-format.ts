// Typst code formatter: typstyle (Apache-2.0) compiled to WebAssembly, loaded on first use.
import * as bg from 'typstyle-core/typstyle_core_bg.js';
import wasmUrl from 'typstyle-core/typstyle_core_bg.wasm?url';

let ready: Promise<void> | null = null;
function init() {
  return (ready ??= (async () => {
    const bytes = await fetch(wasmUrl).then((r) => r.arrayBuffer());
    const { instance } = await WebAssembly.instantiate(bytes, { './typstyle_core_bg.js': bg as unknown as WebAssembly.ModuleImports });
    bg.__wbg_set_wasm(instance.exports);
    (instance.exports.__wbindgen_start as () => void)();
  })());
}

/** Pretty-print Typst source; throws with typstyle's message if the source does not parse. */
export async function formatTypst(src: string, width = 100): Promise<string> {
  await init();
  return bg.pretty_print_wasm(src, width);
}
