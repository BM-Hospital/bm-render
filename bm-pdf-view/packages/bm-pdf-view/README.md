# bm-pdf-view

A PDF viewer for React, rendered by PDFium compiled to WebAssembly. This is the one package an app
installs: the main entry is a complete drop-in viewer, and subpaths expose the headless pieces to
build your own.

```sh
npm install bm-pdf-view react react-dom
```

Needs React 18 or 19 and a bundler that loads ESM (the examples use Vite 8). The PDFium WebAssembly
and its worker are part of the package; your bundler emits them and your own site serves them.

## Drop-in viewer

```tsx
import { PDFViewer } from 'bm-pdf-view';

export function App() {
  return <PDFViewer src="/report.pdf" style={{ height: '100vh' }} />;
}
```

The viewer fills the box you give it, so give it a height. It comes with the toolbar, thumbnails,
search, annotations, forms and signatures. Open several documents with
`documents={[{ src: '/a.pdf', name: 'A' }, { src: '/b.pdf', name: 'B' }]}`, turn features on or off
with `features={{ redaction: true, comments: false }}`, and put your own React components in it
with `<ToolbarItem>` and `<Region>`; `usePDFViewer()` gives them the viewer's API. See
[examples/viewer-react](../../examples/viewer-react).

## Headless: your own UI with hooks

```tsx
import { Viewer, DocumentGate } from 'bm-pdf-view/react/runtime';
import type { OpenInput } from 'bm-pdf-view/react/runtime';
import { Stage, stagePlugin, useStage, useStageState } from 'bm-pdf-view/react/stage';
import { RenderLayer, renderPlugin } from 'bm-pdf-view/react/render';
import { localEngine } from 'bm-pdf-view/engine';

// Created synchronously and free until first use: PDFium boots in a Web Worker.
const engine = localEngine();
const plugins = [stagePlugin(), renderPlugin()];

const report = async (): Promise<OpenInput> => {
  const response = await fetch('/report.pdf');
  return { kind: 'bytes', id: 'report', bytes: new Uint8Array(await response.arrayBuffer()) };
};

function ZoomControls() {
  const stage = useStage(); // the plugin's API
  const { zoomLevel } = useStageState(); // its state; rerenders on change
  return (
    <div>
      <button onClick={() => stage.zoomOut()}>−</button>
      <span>{Math.round(zoomLevel * 100)}%</span>
      <button onClick={() => stage.zoomIn()}>+</button>
    </div>
  );
}

export function App() {
  return (
    <Viewer engine={engine} plugins={plugins} initialDocuments={[{ source: report }]}>
      <DocumentGate fallback={<p>Loading…</p>}>
        <ZoomControls />
        <Stage style={{ height: 600 }}>{() => <RenderLayer />}</Stage>
      </DocumentGate>
    </Viewer>
  );
}
```

Each feature is a plugin plus its components and hooks, imported from one subpath, so what you
don't import stays out of your bundle: add text selection with `selectionPlugin` and
`<SelectionLayer>` from `bm-pdf-view/react/selection`, annotations from
`bm-pdf-view/react/annotation`, and so on. A runnable copy of this code is
[examples/react/src/Minimal.tsx](../../examples/react/src/Minimal.tsx) (`?demo=minimal`).

## Entry points

| Import                       | What it is                                                                 | Re-exports                          |
| :--------------------------- | :------------------------------------------------------------------------- | :---------------------------------- |
| `bm-pdf-view`                | `<PDFViewer>`, `<ToolbarItem>`, `<Region>`, `usePDFViewer()`, with the engine | `@bm-pdf-view/viewer-react`         |
| `bm-pdf-view/viewer-core`    | The same `<PDFViewer>` without the built-in engine (pass `engine`)          | `@bm-pdf-view/viewer-react/core`    |
| `bm-pdf-view/react`          | Every headless component and hook                                          | `@bm-pdf-view/react`                |
| `bm-pdf-view/react/<feature>`| One feature: `runtime`, `stage`, `render`, `selection`, `search`, `annotation`, `form`, `signature`, `stamp`, `redaction`, `measurement`, `page-edit`, `metadata`, `outline`, `attachment`, `link`, `actions`, `history`, `fonts`, `interaction`, `commands`, `shell`, `toolbar`, `i18n`, `view-manager`, `page-view`, `anchored` | `@bm-pdf-view/react/<feature>` |
| `bm-pdf-view/core`           | The framework-free kernel: types, documents, capability tokens             | `@bm-pdf-view/core`                 |
| `bm-pdf-view/engine`         | `localEngine()`: PDFium WebAssembly in a worker, for browsers and Node      | `@bm-pdf-view/engine`               |

## Tiếng Việt

`bm-pdf-view` là gói duy nhất ứng dụng React cần cài để xem PDF (PDFium chạy bằng WebAssembly).

```sh
npm install bm-pdf-view react react-dom
```

**Trình xem dựng sẵn** — có sẵn thanh công cụ, tìm kiếm, chú thích, biểu mẫu và chữ ký:

```tsx
import { PDFViewer } from 'bm-pdf-view';

<PDFViewer src="/report.pdf" style={{ height: '100vh' }} />;
```

Trình xem chiếm toàn bộ khung chứa nên cần đặt chiều cao.

**Headless (tự làm giao diện)** — dùng `Viewer`, các plugin và hook từ `bm-pdf-view/react/<tính-năng>`
cùng engine từ `bm-pdf-view/engine`, như ví dụ ở mục "Headless" phía trên. Mỗi tính năng là một
subpath riêng, nên phần không dùng sẽ không vào bundle.

## License

Apache-2.0. Derived from [EmbedPDF](https://github.com/embedpdf/embed-pdf-viewer) (Apache-2.0); the
engine ships a WebAssembly build of [PDFium](https://pdfium.googlesource.com/pdfium/) (BSD-3-Clause).
