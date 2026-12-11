# bm-pdf-view

A PDF viewer for React, rendered by PDFium compiled to WebAssembly and run in a Web Worker. It is a
React-only fork of [EmbedPDF](https://github.com/embedpdf/embed-pdf-viewer), built with TypeScript 7,
tsdown, Rolldown and Vite 8.

Distribution is split like shadcn/ui:

- **The headless core is on npm**: the PDFium engine, the kernel, every plugin and the framework-free
  DOM layer. [`bm-pdf-view`](packages/bm-pdf-view) is the umbrella (one subpath per package), or install
  the `@bm-pdf-view/*` packages one by one.
- **The React UI is a [shadcn registry](registry)**: `npx shadcn add` copies the components and hooks
  into your app as source you own, and installs the core packages they need.

```sh
# the complete viewer, into your app's components/bm-pdf-view/
npx shadcn@latest add https://<registry-host>/r/pdf-viewer.json
```

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

<PDFViewer src="/report.pdf" style={{ height: '100vh' }} />;
```

Or add only the pieces you want (`pdf-document`, `pdf-pages`, `pdf-zoom-controls`, `pdf-thumbnails`,
`pdf-search-bar`, ... and the headless `pdf-stage`, `pdf-render`, `pdf-search`, ...) and build your own
UI: see [registry/README.md](registry/README.md) for every item. Without React, use the core directly:

```sh
npm install bm-pdf-view
```

## Packages

| Package                                      | Path                       | What it is                                                         | On npm |
| :------------------------------------------- | :------------------------- | :----------------------------------------------------------------- | :----- |
| `bm-pdf-view`                                | `packages/bm-pdf-view`     | The headless umbrella: re-exports every core package by subpath    | yes    |
| `@bm-pdf-view/core`, `core-*`                | `packages/core/*`          | Framework-free kernel and domain models (annotations, forms, text) | yes    |
| `@bm-pdf-view/plugin-*`                      | `packages/plugin/*`        | Plugins: stage, render, selection, search, annotation, form, ...   | yes    |
| `@bm-pdf-view/engine`                        | `packages/engine/main`     | `localEngine()`: PDFium WebAssembly in a worker                    | yes    |
| `@bm-pdf-view/engine-core`, `engine-*`       | `packages/engine/*`        | The engine contract, services and the prebuilt PDFium runtime      | yes    |
| `@bm-pdf-view/web`                           | `packages/framework/web`   | Browser helpers the UI shares: gestures, clipboard, printing      | yes    |
| `@bm-pdf-view/default-*`                     | `packages/default-*`       | Data: fallback fonts, signature fonts, stamps                      | yes    |
| `@bm-pdf-view/react`                         | `packages/framework/react` | Headless React components and hooks: registry items `pdf-*`       | no (registry) |
| `@bm-pdf-view/viewer-chrome`                 | `packages/viewer/chrome`   | The viewer's toolbar and panels: registry item `pdf-viewer-chrome` | no (registry) |
| `@bm-pdf-view/viewer`, `viewer-react`        | `packages/viewer/*`        | The viewer element and its React component: registry block `pdf-viewer` | no (registry) |
| `@bm-pdf-view/tooling-build`                 | `tooling/build`            | `epdf-build`, the shared tsdown preset                             | no     |

The registry's sources stay in those packages (their tests run there); `registry/` holds the
generator, the registry's own styled components (`registry/ui`) and its README. `pdfium/` holds the
PDFium source the runtime is built from. Examples live in `examples/`: `viewer-react` (the drop-in
viewer with app components inside it) and `react` (a headless viewer with tabs, panes, annotations and
forms; `?demo=minimal` is the smallest one); they use the workspace packages directly.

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
pnpm registry:build   # the shadcn registry → registry/public/r (REGISTRY_URL=https://host/r for its links)
pnpm registry:serve   # serve it on http://localhost:4545/r
pnpm -r publish --dry-run --no-git-checks   # what npm would get: the core packages only
```

`pnpm smoke` needs `pnpm build` first and a preinstalled Playwright with Chromium. It fails on any
browser console error; `SMOKE_SCREENSHOT=path.png` saves where the screenshot goes.

## Tiếng Việt

bm-pdf-view là trình xem PDF cho React, dùng PDFium biên dịch sang WebAssembly chạy trong Web Worker.
Cách phân phối giống shadcn/ui:

- **Phần lõi (headless) phát hành trên npm**: engine PDFium, kernel, các plugin và lớp DOM không phụ
  thuộc framework. Cài `npm install bm-pdf-view` (gói tổng, mỗi gói con là một subpath như
  `bm-pdf-view/engine`, `bm-pdf-view/plugin-render`) hoặc từng gói `@bm-pdf-view/*`.
- **Phần React là một registry của shadcn**: `npx shadcn@latest add https://<registry-host>/r/pdf-viewer.json`
  chép mã nguồn component và hook vào ứng dụng (bạn sở hữu và tự sửa) và tự cài các gói lõi cần thiết.
  Có thể chỉ thêm từng phần nhỏ (`pdf-pages`, `pdf-zoom-controls`, `pdf-thumbnails`, ...); danh sách đầy
  đủ ở [registry/README.md](registry/README.md).

## License and attribution

Apache-2.0 (see [LICENSE](LICENSE) and [NOTICE](NOTICE)). Derived from EmbedPDF, Copyright CloudPDF
LTD, Apache-2.0. The engine ships a WebAssembly build of [PDFium](https://pdfium.googlesource.com/pdfium/),
Copyright The PDFium Authors, BSD-3-Clause (see `pdfium/LICENSE` and
`packages/engine/runtime/npm/wasm32/NOTICE.md`).
