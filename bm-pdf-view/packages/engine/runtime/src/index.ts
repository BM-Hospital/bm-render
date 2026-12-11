/**
 * The PDF runtime of the engine: PDFium compiled to WebAssembly, the same in
 * browsers, workers and Node. The Emscripten glue comes from
 * `@bm-pdf-view/engine-runtime-wasm32`, whose own export conditions pick the
 * browser or the Node build of it; this graph imports nothing from Node.
 */
export type {
  Callback,
  CallbackFn,
  CallbackKind,
  CreatePdfRuntimeOptions,
  MemoryValueKind,
  PdfFileAccessHandle,
  PdfRuntimeFileAccess,
  PdfRuntimeCallbacks,
  PdfRuntimeMemory,
  PdfRuntimeModule,
  Ptr,
} from './core/pdf-runtime-module';
export { NULL_PTR } from './core/pdf-runtime-module';
export type { PdfFunctions } from './core/pdf-functions.generated';
export { packageNameForTarget, type RuntimeTarget } from './core/platform';
export {
  toLegacyWrappedModule,
  toWrappedPdfiumModule,
  type LegacyWrappedPdfiumModule,
} from './legacy/to-wrapped-pdfium-module';

import type { CreatePdfRuntimeOptions, PdfRuntimeModule } from './core/pdf-runtime-module';
import type { RuntimeTarget } from './core/platform';
import { createWasmRuntime } from './wasm/wasm-runtime';

/** The runtime this package loads: always `wasm32` (there are no native builds). */
export function resolveRuntimeTarget(): RuntimeTarget | null {
  return 'wasm32';
}

export async function createPdfRuntime(
  opts: CreatePdfRuntimeOptions = {},
): Promise<PdfRuntimeModule> {
  if (opts.prefer === 'native') {
    throw new Error(
      '@bm-pdf-view/engine-runtime: the native runtime is not available in this build; ' +
        "only WebAssembly is (use prefer: 'auto' or 'wasm').",
    );
  }
  return createWasmRuntime(opts);
}

export const init = createPdfRuntime;
