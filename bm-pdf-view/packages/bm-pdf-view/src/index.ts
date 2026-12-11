/**
 * bm-pdf-view: the headless core of the PDF viewer, no framework.
 *
 * The main entry is the kernel (`@bm-pdf-view/core`) plus the local PDFium engine's factory.
 * Every published package is also a subpath: `bm-pdf-view/engine`, `bm-pdf-view/plugin-render`,
 * `bm-pdf-view/core-annotation`, `bm-pdf-view/web`, ...
 *
 * The React components are not on npm: add them to your app with the shadcn CLI
 * (`npx shadcn@latest add <registry>/r/pdf-viewer.json`).
 */
export * from '@bm-pdf-view/core';
export { LocalEngine, createLocalEngine, localEngine } from '@bm-pdf-view/engine';
export type { CreateLocalEngineOptions, LocalEngineRecipeOptions } from '@bm-pdf-view/engine';
