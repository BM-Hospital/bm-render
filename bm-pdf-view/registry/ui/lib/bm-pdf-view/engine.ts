import { localEngine, type LocalEngine } from '@bm-pdf-view/engine';

let shared: LocalEngine | null = null;

/**
 * The app's one local engine (PDFium WebAssembly in a Web Worker), made on first use and shared
 * by every viewer. Creating it is free: PDFium boots when the first document opens.
 */
export function sharedEngine(): LocalEngine {
  shared ??= localEngine();
  return shared;
}
