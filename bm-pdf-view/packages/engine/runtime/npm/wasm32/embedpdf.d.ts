/**
 * The Emscripten module factory of the PDFium WebAssembly build
 * (`lib/embedpdf.browser.js`, `lib/embedpdf.node.js`, `lib/embedpdf.node.cjs`).
 * `@bm-pdf-view/engine-runtime` wraps the module it resolves to; its shape is
 * described there.
 */
declare const createModule: (opts?: Record<string, unknown>) => Promise<Record<string, any>>;
export default createModule;
