<!-- Generated from docs/content/headless/quick-start.mdx and docs/content/headless/index.mdx by docs/content/scripts/readmes.mjs. Edit there, then run `pnpm readme:sync`. -->

# @bm-pdf-view/react

React components and hooks for building your own PDF viewer with EmbedPDF.

## Quick start

This guide builds a small PDF viewer: the pages, text people can select, zoom buttons, a
highlighter and a save button. Each step adds one plugin or one control, so you can stop at any
step and have a working viewer.

### 1. Install

You need two packages: the one for your framework, and an engine.

```sh
npm install @bm-pdf-view/react @bm-pdf-view/engine
```

Every feature is a separate import from the framework package, such as `@bm-pdf-view/react/stage`,
so what you don't use never reaches your bundle.

### 2. Show a PDF

Create the engine once, then give it to `<Viewer>` with the plugins you want and the document to
open. `<Stage>` shows the pages, and `<RenderLayer>` draws each one:

**`basic.tsx`**

```tsx
import { Viewer, DocumentGate } from '@bm-pdf-view/react/runtime';
import type { OpenInput } from '@bm-pdf-view/react/runtime';
import { Stage, stagePlugin } from '@bm-pdf-view/react/stage';
import { RenderLayer, renderPlugin } from '@bm-pdf-view/react/render';
import { localEngine } from '@bm-pdf-view/engine';

// The engine is created synchronously and costs nothing until first use, so
// a module-scope `const engine = …` is safe, even under SSR. Only opening a
// document does real work: the UI renders at t≈0.
const engine = localEngine();
const plugins = [stagePlugin(), renderPlugin()];

// The local engine opens bytes: fetch lazily, under the loading tab.
const welcome = async (): Promise<OpenInput> => {
  const response = await fetch('https://www.embedpdf.com/pdfs/welcome.pdf');
  return { kind: 'bytes', id: 'welcome', bytes: new Uint8Array(await response.arrayBuffer()) };
};

export default function App() {
  return (
    <Viewer engine={engine} plugins={plugins} initialDocuments={[{ source: welcome }]}>
      <div style={{ height: 500 }}>
        {/* Document UI is defined over a document: gate it on having one. */}
        <DocumentGate fallback={<p>Loading…</p>}>
          <Stage style={{ height: '100%' }}>{() => <RenderLayer />}</Stage>
        </DocumentGate>
      </div>
    </Viewer>
  );
}
```

`localEngine()` costs nothing until it's used, so creating it at the top of a module is safe, even
with server-side rendering. The viewer starts it when it mounts: PDFium boots in a Web Worker in
the background, and the first page shows as soon as the document is open. The engine's
WebAssembly is part of your build and loads from your own site; see [Setup](https://www.embedpdf.com/docs/headless/react/setup).

`<DocumentGate>` shows its `fallback` until the document is open, so the Stage never renders
without one.

## Every plugin

Each plugin is one import line. Registering a plugin and importing its components come from the
same place:

| Plugin                                                                                | What it gives you                                                       | Import from                    |
| :------------------------------------------------------------------------------------ | :---------------------------------------------------------------------- | :----------------------------- |
| [Stage](https://www.embedpdf.com/docs/headless/react/viewing/stage)                   | Scrolling, zoom, layouts, page navigation                               | `@bm-pdf-view/react/stage`        |
| [Render](https://www.embedpdf.com/docs/headless/react/viewing/render)                 | Sharp pages at every zoom, deep-zoom tiles                              | `@bm-pdf-view/react/render`       |
| [Links](https://www.embedpdf.com/docs/headless/react/viewing/links)                   | Clickable links to pages and websites                                   | `@bm-pdf-view/react/link`         |
| [Selection](https://www.embedpdf.com/docs/headless/react/text/selection)              | Selecting and copying text                                              | `@bm-pdf-view/react/selection`    |
| [Search](https://www.embedpdf.com/docs/headless/react/text/search)                    | Finding text, and showing every match                                   | `@bm-pdf-view/react/search`       |
| [Annotations](https://www.embedpdf.com/docs/headless/react/annotations)               | Highlights, notes, shapes, free text, and your own tools                | `@bm-pdf-view/react/annotation`   |
| [Stamps](https://www.embedpdf.com/docs/headless/react/annotations/stamps)             | Libraries of stamps, placed by click or by code                         | `@bm-pdf-view/react/stamp`        |
| [Measurements](https://www.embedpdf.com/docs/headless/react/annotations/measurements) | Distances, perimeters and areas at a real scale                         | `@bm-pdf-view/react/measurement`  |
| [Redaction](https://www.embedpdf.com/docs/headless/react/annotations/redaction)       | Removing content for good                                               | `@bm-pdf-view/react/redaction`    |
| [Forms](https://www.embedpdf.com/docs/headless/react/forms)                           | Filling and building PDF forms                                          | `@bm-pdf-view/react/form`         |
| [Signatures](https://www.embedpdf.com/docs/headless/react/forms/signatures)           | Signing documents and checking signatures                               | `@bm-pdf-view/react/signature`    |
| [Page edit](https://www.embedpdf.com/docs/headless/react/documents/pages)             | Rotating, reordering, inserting and deleting pages                      | `@bm-pdf-view/react/page-edit`    |
| [Metadata](https://www.embedpdf.com/docs/headless/react/documents/metadata)           | A document's title, author and your own fields                          | `@bm-pdf-view/react/metadata`     |
| [Fonts](https://www.embedpdf.com/docs/headless/react/documents/fonts)                 | The fonts a document can be written in, drawn as the engine writes them | `@bm-pdf-view/react/fonts`        |
| [Outline](https://www.embedpdf.com/docs/headless/react/documents/outline)             | A document's outline (its bookmarks), to show, follow and edit          | `@bm-pdf-view/react/outline`      |
| [Attachments](https://www.embedpdf.com/docs/headless/react/documents/attachments)     | The files a PDF carries: listing, saving, attaching and removing them   | `@bm-pdf-view/react/attachment`   |
| [Actions](https://www.embedpdf.com/docs/headless/react/documents/actions)             | What a PDF does by itself: buttons, scripts, printing                   | `@bm-pdf-view/react/actions`      |
| [View manager](https://www.embedpdf.com/docs/headless/react/documents/tabs)           | Several documents side by side                                          | `@bm-pdf-view/react/view-manager` |
| [Interaction](https://www.embedpdf.com/docs/headless/react/ui/tools)                  | The active tool, cursors and touch                                      | `@bm-pdf-view/react/interaction`  |
| [Commands](https://www.embedpdf.com/docs/headless/react/ui/commands)                  | Named actions with labels, icons and shortcuts                          | `@bm-pdf-view/react/commands`     |
| [Shell](https://www.embedpdf.com/docs/headless/react/ui/panels)                       | Which panels, dialogs and menus are open                                | `@bm-pdf-view/react/shell`        |
| [Translations](https://www.embedpdf.com/docs/headless/react/ui/translations)          | Your UI in the user's language                                          | `@bm-pdf-view/react/i18n`         |

## Documentation

- [Quick start](https://www.embedpdf.com/docs/headless/react/quick-start): Build a PDF viewer step by step, with text selection, zoom buttons, a highlighter and a save button.
- [Setup](https://www.embedpdf.com/docs/headless/react/setup): Server-side rendering, bundlers, fonts, and hosting the engine yourself.
- [How it works](https://www.embedpdf.com/docs/headless/react/concepts/how-it-works): Plugins, how your UI talks to them, layers, and which document a component talks to.
- [Scroll, zoom & layout](https://www.embedpdf.com/docs/headless/react/viewing/stage): Layouts, zoom modes, page navigation and touch.

## License

Apache-2.0
