declare module '@bm-pdf-view/engine-runtime-wasm32' {
  const createModule: (opts?: Record<string, unknown>) => Promise<Record<string, any>>;
  export default createModule;
}

declare module '@bm-pdf-view/engine-runtime-darwin-arm64';
declare module '@bm-pdf-view/engine-runtime-darwin-x64';
declare module '@bm-pdf-view/engine-runtime-linux-x64';
declare module '@bm-pdf-view/engine-runtime-linux-arm64';
declare module '@bm-pdf-view/engine-runtime-linuxmusl-x64';
declare module '@bm-pdf-view/engine-runtime-linuxmusl-arm64';
declare module '@bm-pdf-view/engine-runtime-win32-x64';
declare module '@bm-pdf-view/engine-runtime-win32-arm64';
