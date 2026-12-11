# bm-pdf-view

The headless core of bm-pdf-view, a PDF viewer rendered by PDFium compiled to WebAssembly: the
engine, the kernel, every plugin and the framework-free DOM helpers, in one package with a subpath
for each. No React, no UI.

```sh
npm install bm-pdf-view
```

The React components are not on npm. They are a [shadcn registry](../../registry): the shadcn CLI
copies them into your app as source you own, and installs the core packages they need:

```sh
npx shadcn@latest add https://<registry-host>/r/pdf-viewer.json          # the complete viewer
npx shadcn@latest add https://<registry-host>/r/pdf-viewer-minimal.json  # pages, zoom, page navigation
```

## Without a framework

```ts
import { localEngine } from 'bm-pdf-view/engine';

// Created synchronously and free until first use: PDFium boots in a Web Worker.
const engine = localEngine();
const bytes = new Uint8Array(await (await fetch('/report.pdf')).arrayBuffer());
const document = await engine.open({ kind: 'bytes', id: 'report', bytes }); // its pages, text, search, render, ...
```

`bm-pdf-view/core` is the kernel the viewers are built on (`createKernel`, documents, capability
tokens, commands), and each `bm-pdf-view/plugin-<name>` adds one feature to it. A bundler that loads
ESM, Web Workers and `new URL(..., import.meta.url)` assets (Vite, Next.js, webpack 5, ...) emits the
engine's WebAssembly and worker files from your own site.

## Entry points

Every entry re-exports one published package, so `bm-pdf-view/plugin-render` and
`@bm-pdf-view/plugin-render` are the same module; install either.

| Import                          | Re-exports                       | What it is                                                     |
| :------------------------------ | :------------------------------- | :------------------------------------------------------------- |
| `bm-pdf-view`                   | `@bm-pdf-view/core` + `localEngine` | The kernel, and the local engine's factory                  |
| `bm-pdf-view/core`              | `@bm-pdf-view/core`              | The framework-free kernel: types, documents, capability tokens |
| `bm-pdf-view/core-<name>`       | `@bm-pdf-view/core-<name>`       | Domain models: `acrojs`, `annotation`, `fonts`, `form`, `geometry`, `js-sandbox`, `signature`, `stage`, `text`, `ui` |
| `bm-pdf-view/engine`            | `@bm-pdf-view/engine`            | `localEngine()`: PDFium WebAssembly in a worker, browsers and Node |
| `bm-pdf-view/engine-core`       | `@bm-pdf-view/engine-core`       | The engine contract every engine implements                    |
| `bm-pdf-view/plugin-<name>`     | `@bm-pdf-view/plugin-<name>`     | One feature: `actions`, `annotation`, `attachment`, `commands`, `fonts`, `form`, `history`, `i18n`, `interaction`, `link`, `measurement`, `metadata`, `outline`, `page-edit`, `redaction`, `render`, `search`, `selection`, `shell`, `signature`, `stage`, `stamp`, `view-manager` |
| `bm-pdf-view/web`               | `@bm-pdf-view/web`               | The DOM layer the React UI is built on: gestures, clipboard, printing, theme |

A plugin's narrower entries (`@bm-pdf-view/plugin-stage/contract`, `.../commands`) are imported from
the plugin's own package.

## Tiếng Việt

`bm-pdf-view` là phần lõi (headless) của trình xem PDF: engine PDFium chạy bằng WebAssembly trong Web
Worker, kernel, toàn bộ plugin và lớp DOM không phụ thuộc framework. Gói này không chứa React.

```sh
npm install bm-pdf-view
```

Mỗi gói con là một subpath: `bm-pdf-view/engine` (`localEngine()`), `bm-pdf-view/core` (kernel),
`bm-pdf-view/plugin-<tên>` (một tính năng), `bm-pdf-view/web` (lớp DOM).

Giao diện React không phát hành trên npm mà cài bằng CLI của shadcn, mã nguồn được chép vào ứng dụng
để bạn tự sửa:

```sh
npx shadcn@latest add https://<registry-host>/r/pdf-viewer.json
```

Xem danh sách các item (trình xem đầy đủ, bản tối giản, từng component và hook) trong
[registry/README.md](../../registry/README.md).

## License

Apache-2.0. Derived from [EmbedPDF](https://github.com/embedpdf/embed-pdf-viewer) (Apache-2.0); the
engine ships a WebAssembly build of [PDFium](https://pdfium.googlesource.com/pdfium/) (BSD-3-Clause).
