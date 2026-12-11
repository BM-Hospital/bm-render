/**
 * Platform vocabulary. This build ships one runtime, PDFium as WebAssembly,
 * so the only target is `wasm32`.
 */
export type RuntimeTarget = 'wasm32';

export function isNodeLike(): boolean {
  return (
    typeof process !== 'undefined' &&
    !!process.versions?.node &&
    typeof process.platform === 'string'
  );
}

export function packageNameForTarget(target: RuntimeTarget): string {
  return `@bm-pdf-view/engine-runtime-${target}`;
}
