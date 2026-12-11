# bm-pdf-view

A PDF viewer for React, rendered by PDFium compiled to WebAssembly and run in a Web Worker. It is a
React-only fork of [EmbedPDF](https://github.com/embedpdf/embed-pdf-viewer), built with TypeScript 7,
tsdown, Rolldown and Vite 8.

Apps install one package, [`bm-pdf-view`](packages/bm-pdf-view): a drop-in `<PDFViewer>` from the
main entry, and the headless hooks, core and engine under subpaths.

```tsx
import { PDFViewer } from 'bm-pdf-view';

<PDFViewer src="/report.pdf" style={{ height: '100vh' }} />;
```

## Packages

| Package                                     | Path                       | What it is                                                         |
| :------------------------------------------ | :------------------------- | :----------------------------------------------------------------- |
| `bm-pdf-view`                               | `packages/bm-pdf-view`     | The umbrella package apps install (re-exports only)                |
| `@bm-pdf-view/viewer-react`                 | `packages/viewer/react`    | The complete viewer as a React component                           |
| `@bm-pdf-view/viewer`, `viewer-chrome`      | `packages/viewer/*`        | The viewer's web component, toolbar and panels                     |
| `@bm-pdf-view/react`                        | `packages/framework/react` | Headless React components and hooks, one subpath per feature       |
| `@bm-pdf-view/web`                          | `packages/framework/web`   | Browser helpers the UI shares: gestures, clipboard, printing      |
| `@bm-pdf-view/core`, `core-*`               | `packages/core/*`          | Framework-free kernel and domain models (annotations, forms, text) |
| `@bm-pdf-view/plugin-*`                     | `packages/plugin/*`        | Plugins: stage, render, selection, search, annotation, form, ...   |
| `@bm-pdf-view/engine`                       | `packages/engine/main`     | `localEngine()`: PDFium WebAssembly in a worker                    |
| `@bm-pdf-view/engine-core`, `engine-runtime` | `packages/engine/*`       | The engine contract and the prebuilt PDFium runtime                |
| `@bm-pdf-view/default-*`                    | `packages/default-*`       | Data: fallback fonts, signature fonts, stamps                      |
| `@bm-pdf-view/tooling-build`                | `tooling/build`            | `epdf-build`, the shared tsdown preset                             |

`pdfium/` holds the PDFium source the runtime is built from. Examples live in `examples/`:
`viewer-react` (the drop-in viewer with app components inside it) and `react` (a headless viewer
with tabs, panes, annotations and forms; `?demo=minimal` is the smallest one).

## Development

Node 22+ and pnpm 10.

```sh
pnpm install
pnpm fixtures      # download the large test PDFs and fonts (checksummed)
pnpm build         # build every package and example
pnpm test          # unit and integration tests (vitest)
pnpm smoke         # build examples/viewer-react, open it in headless Chromium, check page 1 renders
pnpm --filter @bm-pdf-view/example-viewer-react dev   # http://localhost:5240
pnpm --filter @bm-pdf-view/example-react dev          # http://localhost:5199
```

`pnpm smoke` needs `pnpm build` first and a preinstalled Playwright with Chromium. It fails on any
browser console error; `SMOKE_SCREENSHOT=path.png` saves where the screenshot goes.

## License and attribution

Apache-2.0 (see [LICENSE](LICENSE) and [NOTICE](NOTICE)). Derived from EmbedPDF, Copyright CloudPDF
LTD, Apache-2.0. The engine ships a WebAssembly build of [PDFium](https://pdfium.googlesource.com/pdfium/),
Copyright The PDFium Authors, BSD-3-Clause (see `pdfium/LICENSE` and
`packages/engine/runtime/npm/wasm32/NOTICE.md`).
