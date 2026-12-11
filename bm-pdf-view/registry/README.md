# bm-pdf-view shadcn registry

The React part of bm-pdf-view is not on npm. It is a [shadcn registry](https://ui.shadcn.com/docs/registry):
the shadcn CLI copies the source into your app, where it is yours to edit and restyle. Only the
headless core (engine, kernel, plugins, DOM helpers) is installed from npm, and the CLI does that for
you: each item lists the `@bm-pdf-view/*` packages it needs.

```sh
# the full viewer
npx shadcn@latest add https://<registry-host>/r/pdf-viewer.json

# or just the pieces you want, and your own UI around them
npx shadcn@latest add https://<registry-host>/r/pdf-document.json https://<registry-host>/r/pdf-pages.json \
  https://<registry-host>/r/pdf-zoom-controls.json
```

## Your app

- React 18 or 19, TypeScript, a bundler that handles ESM, Web Workers and `new URL(..., import.meta.url)`
  assets (Vite, Next.js, ...). The PDFium WebAssembly and its worker come from `@bm-pdf-view/engine`
  and your bundler emits them.
- shadcn set up (`npx shadcn@latest init`): a `components.json` with the `@/components`, `@/hooks` and
  `@/lib` aliases. Files land under `components/bm-pdf-view/`, `hooks/bm-pdf-view/` and
  `lib/bm-pdf-view/` (inside `src/` if your app has one).
- Tailwind CSS v4. The styled components use the shadcn tokens (`bg-background`, `text-muted-foreground`,
  `border`, `bg-accent`, `ring-ring`, ...) plus `bg-pdf-canvas` from `pdf-theme`, and take a `className`
  that wins over their own classes (`cn()` with tailwind-merge). The full viewer (`pdf-viewer`) draws its
  chrome inside a shadow root from a Tailwind stylesheet your build compiles: add `@tailwindcss/vite` (or
  `@tailwindcss/postcss`) to your bundler; its theme is the `--epdf-*` variables (accent, surfaces, text,
  radius, font) set on the viewer or around it.

## How the pieces fit

Every viewer you compose is a `<PdfDocument src plugins>` (it opens the PDF and renders its children once
the document is ready) with plugins for the features you use, and components inside it:

```tsx
import { renderPlugin } from '@/components/bm-pdf-view/react/render';
import { stagePlugin } from '@/components/bm-pdf-view/react/stage';
import { PdfDocument } from '@/components/bm-pdf-view/ui/pdf-document';
import { PdfPages } from '@/components/bm-pdf-view/ui/pdf-pages';
import { PdfZoomControls } from '@/components/bm-pdf-view/ui/zoom-controls';

const plugins = [stagePlugin(), renderPlugin()]; // read once: module scope

export function Report() {
  return (
    <PdfDocument src="/report.pdf" plugins={plugins} className="h-[80vh] rounded-lg border">
      <PdfZoomControls className="border-b p-1" />
      <PdfPages />
    </PdfDocument>
  );
}
```

| Feature | Plugin(s) in `plugins` | Page layer in `<PdfPages layers>` | UI items |
| :-- | :-- | :-- | :-- |
| Pages, zoom, navigation, rotation | `stagePlugin()`, `renderPlugin()` | (built in) | `pdf-zoom-controls`, `pdf-page-navigation`, `pdf-rotate` |
| Thumbnails | `thumbnailsPlugin()` | — | `pdf-thumbnails`, `pdf-sidebar` |
| Search | `searchPlugin()` | `<SearchLayer />` | `pdf-search-bar` |
| Text selection | `interactionPlugin()`, `selectionPlugin()` | `<SelectionLayer />` | — |
| Bookmarks | `outlinePlugin()` | — | `pdf-outline-panel` |
| Annotations | `interactionPlugin()`, `annotationPlugin()` (+ `selectionPlugin()` for text markup) | `<AnnotationLayer />` | `pdf-annotation-toolbar` |
| Forms | `interactionPlugin()`, `formPlugin()` | `<FormLayer />` | — |
| Print, download | (built in) | — | `pdf-print`, `pdf-download` |
| Fullscreen | — | — | `pdf-fullscreen` |

The plugins and layers come from the headless items (`pdf-stage`, `pdf-render`, `pdf-search`, ...): the
React source of `@bm-pdf-view/react`, one item per feature. The behavior lives in hooks
(`use-pdf-zoom`, `use-pdf-search`, ...), so the UI files are small and you can replace them with your
own buttons and keep the hooks.

Blocks put it together: `pdf-viewer-minimal` (pages, zoom, page navigation), `pdf-thumbnails-viewer`
(plus thumbnails, search, selection, rotation, print, download, fullscreen) and `pdf-viewer`, the
complete viewer (`<PDFViewer src="/report.pdf" />` with every feature, toolbars, panels, annotations,
forms and signatures).

## Items

Generated from `registry.json` by `pnpm registry:build`. npm dependencies are installed by the CLI;
registry dependencies are added with the item.

<!-- items:start -->
| Item | Type | What it adds | npm dependencies | Registry dependencies |
| :-- | :-- | :-- | :-- | :-- |
| `pdf-actions` | component | PDF actions (named actions, JavaScript): useActions(), useActionsUiAdapter(). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-actions` `@bm-pdf-view/plugin-stage` `@bm-pdf-view/web` | `pdf-provider` |
| `pdf-anchored` | component | Anchor viewport UI (menus, popovers) to page geometry. | `@bm-pdf-view/web` | — |
| `pdf-annotation` | component | &lt;AnnotationLayer&gt; and the annotation and comment hooks. | `@bm-pdf-view/core` `@bm-pdf-view/core-annotation` `@bm-pdf-view/plugin-annotation` `@bm-pdf-view/plugin-interaction` `@bm-pdf-view/plugin-render` `@bm-pdf-view/web` | `pdf-anchored` `pdf-layer-utils` `pdf-provider` |
| `pdf-annotation-toolbar` | component | &lt;PdfAnnotationToolbar&gt;: pick highlight, underline, strike-out, draw, rectangle, text box, note (any tool ids you pass; a tool shows when its plugin registered it). Needs interactionPlugin() and annotationPlugin(); the text-markup tools also need selectionPlugin(). Pair with &lt;AnnotationLayer&gt; (pdf-annotation). | `lucide-react` | `pdf-annotation` `pdf-interaction` `pdf-toolbar` |
| `pdf-attachment` | component | useAttachment(), useAttachmentState(): files inside the PDF. | `@bm-pdf-view/core` `@bm-pdf-view/plugin-attachment` | `pdf-provider` |
| `pdf-commands` | component | Commands and keyboard shortcuts: useCommand(), useCommands(). | `@bm-pdf-view/core` `@bm-pdf-view/core-ui` `@bm-pdf-view/plugin-commands` `@bm-pdf-view/web` | `pdf-provider` |
| `pdf-document` | component | &lt;PdfDocument src plugins&gt;: opens one PDF (URL, bytes or File) and renders its children once it is ready. The root of a viewer you compose. | — | `pdf-engine` `pdf-provider` `pdf-utils` |
| `pdf-download` | component | &lt;PdfDownloadButton&gt;: save the document with the changes made in the viewer. | `lucide-react` | `pdf-toolbar` `use-pdf-document-actions` |
| `pdf-engine` | lib | sharedEngine(): one local PDFium WebAssembly engine (in a Web Worker) shared by every viewer in the app. | `@bm-pdf-view/engine` | — |
| `pdf-fonts` | component | Fonts the viewer draws and edits text with: useFonts(), useFontCss(). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-fonts` | `pdf-layer-utils` `pdf-provider` |
| `pdf-form` | component | &lt;FormLayer&gt; (form fields) and useForm(), useFormValue(). | `@bm-pdf-view/core` `@bm-pdf-view/core-annotation` `@bm-pdf-view/plugin-actions` `@bm-pdf-view/plugin-annotation` `@bm-pdf-view/plugin-fonts` `@bm-pdf-view/plugin-form` `@bm-pdf-view/plugin-render` `@bm-pdf-view/plugin-signature` `@bm-pdf-view/web` | `pdf-layer-utils` `pdf-provider` |
| `pdf-fullscreen` | component | &lt;PdfFullscreenButton target={ref}&gt;. | `lucide-react` | `pdf-toolbar` `use-fullscreen` |
| `pdf-history` | component | Undo and redo: useHistory(), useHistoryState(). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-history` | `pdf-provider` |
| `pdf-i18n` | component | Translations: useT(), i18nPlugin. | `@bm-pdf-view/core` `@bm-pdf-view/plugin-i18n` | `pdf-provider` |
| `pdf-interaction` | component | Tools and pointer input: useInteraction(), useToolCursor(), &lt;PagePointerSource&gt;. | `@bm-pdf-view/core` `@bm-pdf-view/plugin-interaction` `@bm-pdf-view/web` | `pdf-provider` |
| `pdf-layer-utils` | component | Internal: helpers several page layers share (z-order, inert, font mounts, SVG shapes, prefetch). | `@bm-pdf-view/core` `@bm-pdf-view/web` | — |
| `pdf-link` | component | &lt;LinkLayer&gt; (clickable links) and useLink(). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-actions` `@bm-pdf-view/plugin-interaction` `@bm-pdf-view/plugin-link` `@bm-pdf-view/web` | `pdf-provider` `pdf-stage-scope` |
| `pdf-measurement` | component | Measurements (distance, perimeter, area): useMeasurement(), usePageScale(), useMeasurementReadout(). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-measurement` | `pdf-provider` |
| `pdf-metadata` | component | useMetadata(), useMetadataState(): title, author and custom fields. | `@bm-pdf-view/core` `@bm-pdf-view/plugin-metadata` | `pdf-provider` |
| `pdf-outline` | component | useOutline(), useOutlineState(): bookmarks. | `@bm-pdf-view/core` `@bm-pdf-view/plugin-outline` | `pdf-provider` |
| `pdf-outline-panel` | component | &lt;PdfOutlinePanel&gt;: the bookmarks tree. | `lucide-react` | `pdf-utils` `use-pdf-outline` |
| `pdf-page-edit` | component | usePageEdit(): rotate, move, insert and delete pages. | `@bm-pdf-view/plugin-page-edit` | `pdf-provider` |
| `pdf-page-navigation` | component | &lt;PdfPageNavigation&gt;: previous, page number input, page count, next. | `lucide-react` | `pdf-toolbar` `pdf-utils` `use-pdf-page-navigation` |
| `pdf-page-view` | component | &lt;PageView&gt;: one page on its own, without a Stage. | `@bm-pdf-view/core` `@bm-pdf-view/core-geometry` `@bm-pdf-view/plugin-interaction` `@bm-pdf-view/web` | `pdf-anchored` `pdf-interaction` `pdf-provider` |
| `pdf-pages` | component | &lt;PdfPages&gt;: the virtualized, scrolling, zoomable pages with their pictures (render + tile layer), a scrollbar and a slot for more page layers. | — | `pdf-provider` `pdf-render` `pdf-stage` `pdf-theme` `pdf-utils` |
| `pdf-print` | component | &lt;PdfPrintButton&gt;: the browser's print dialog for the document. | `lucide-react` | `pdf-toolbar` `use-pdf-document-actions` |
| `pdf-provider` | component | &lt;Viewer&gt; (the provider), &lt;DocumentGate&gt;, &lt;DocumentScope&gt; and the kernel/document hooks: useDocuments, useCapability, usePageList, ... | `@bm-pdf-view/core` `@bm-pdf-view/core-geometry` `@bm-pdf-view/plugin-annotation` `@bm-pdf-view/plugin-history` `@bm-pdf-view/plugin-interaction` `@bm-pdf-view/plugin-render` `@bm-pdf-view/plugin-selection` `@bm-pdf-view/plugin-stage` `@bm-pdf-view/web` | — |
| `pdf-react` | component | Every headless component and hook at once (the index of @bm-pdf-view/react). | — | `pdf-actions` `pdf-anchored` `pdf-annotation` `pdf-attachment` `pdf-commands` `pdf-fonts` `pdf-form` `pdf-history` `pdf-i18n` `pdf-interaction` `pdf-link` `pdf-measurement` `pdf-metadata` `pdf-outline` `pdf-page-edit` `pdf-page-view` `pdf-provider` `pdf-redaction` `pdf-render` `pdf-search` `pdf-selection` `pdf-shell` `pdf-signature` `pdf-stage` `pdf-stamp` `pdf-toolbar-strip` `pdf-view-manager` |
| `pdf-redaction` | component | useRedaction(), usePendingRedactions(). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-redaction` | `pdf-provider` |
| `pdf-render` | component | &lt;RenderLayer&gt; (page pictures and the tile layer), &lt;SnapshotLayer&gt;, useRender(). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-render` `@bm-pdf-view/web` | `pdf-anchored` `pdf-layer-utils` `pdf-provider` |
| `pdf-rotate` | component | &lt;PdfRotateButtons&gt;: rotate the view a quarter turn either way. | `lucide-react` | `pdf-toolbar` `use-pdf-rotation` |
| `pdf-search` | component | &lt;SearchLayer&gt; (hit highlights), useSearch(), useSearchState(), useSearchHits(). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-search` `@bm-pdf-view/web` | `pdf-provider` |
| `pdf-search-bar` | component | &lt;PdfSearchBar&gt;: search input with match count and previous/next. Highlights come from &lt;SearchLayer&gt; (pdf-search). | `lucide-react` | `pdf-search` `pdf-toolbar` `pdf-utils` `use-pdf-search` |
| `pdf-selection` | component | &lt;SelectionLayer&gt;, &lt;SelectionMenu&gt;, &lt;SelectionHandles&gt;, useSelection(). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-selection` `@bm-pdf-view/plugin-stage` `@bm-pdf-view/web` | `pdf-anchored` `pdf-provider` `pdf-stage-scope` |
| `pdf-shell` | component | Panels, surfaces and focus: useShell(), useSurface(). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-shell` `@bm-pdf-view/web` | `pdf-provider` |
| `pdf-sidebar` | component | &lt;PdfSidebar&gt;: a side panel (left or right) with an optional header, for thumbnails, bookmarks or results. | — | `pdf-utils` |
| `pdf-signature` | component | useSignature() and the signer ports (personalSigner, webCryptoSigner, ...). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-signature` | `pdf-provider` `pdf-stamp` |
| `pdf-stage` | component | &lt;Stage&gt;: the virtualized, scrolling page view (the scroller), with zoom, page navigation and rotation in useStage()/useStageState(), and &lt;Scrollbar&gt;. | `@bm-pdf-view/core` `@bm-pdf-view/core-geometry` `@bm-pdf-view/plugin-interaction` `@bm-pdf-view/plugin-stage` `@bm-pdf-view/web` | `pdf-anchored` `pdf-layer-utils` `pdf-provider` `pdf-stage-scope` |
| `pdf-stage-scope` | component | Internal: binds a subtree to a Stage lens (used by stage, selection, link). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-stage` | — |
| `pdf-stamp` | component | Stamps: useStamp(), useStampLibraries(), useStampAssets(). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-stamp` `@bm-pdf-view/web` | `pdf-provider` |
| `pdf-theme` | theme | The viewer's CSS variables on top of the shadcn tokens: --pdf-canvas (behind the pages) as the bg-pdf-canvas utility, in light and dark. | — | — |
| `pdf-thumbnails` | component | &lt;PdfThumbnails&gt; and thumbnailsPlugin(): a second Stage lens as a scrolling column of page thumbnails that follows the main view. | — | `pdf-provider` `pdf-render` `pdf-stage` `pdf-utils` |
| `pdf-thumbnails-viewer` | block | Block: thumbnail sidebar, search with highlights, text selection, zoom, rotation, print, download and fullscreen. | `lucide-react` | `pdf-document` `pdf-download` `pdf-fullscreen` `pdf-interaction` `pdf-page-navigation` `pdf-pages` `pdf-print` `pdf-render` `pdf-rotate` `pdf-search` `pdf-search-bar` `pdf-selection` `pdf-sidebar` `pdf-stage` `pdf-thumbnails` `pdf-toolbar` `pdf-utils` `pdf-zoom-controls` |
| `pdf-toolbar` | component | &lt;Toolbar&gt;, &lt;ToolbarGroup&gt;, &lt;ToolbarButton&gt;, &lt;ToolbarSeparator&gt;, &lt;ToolbarSpacer&gt;: styled with the shadcn tokens, className passthrough. | — | `pdf-utils` |
| `pdf-toolbar-strip` | component | The headless, collapsing toolbar strip from a layout (useStripView, &lt;Toolbar&gt;). | `@bm-pdf-view/core-ui` `@bm-pdf-view/plugin-commands` `@bm-pdf-view/web` | `pdf-layer-utils` `pdf-provider` |
| `pdf-utils` | lib | cn(): class names joined, later Tailwind classes winning (clsx + tailwind-merge). | `clsx` `tailwind-merge` | — |
| `pdf-view-manager` | component | Several views of documents (tabs, split panes): useViewManager(). | `@bm-pdf-view/core` `@bm-pdf-view/plugin-view-manager` | `pdf-provider` |
| `pdf-viewer` | block | The complete drop-in viewer: &lt;PDFViewer src="..." /&gt; with every feature, &lt;ToolbarItem&gt;, &lt;Region&gt;, &lt;Panel&gt; and usePDFViewer(). Needs Tailwind CSS v4 (@tailwindcss/vite) in the app. | `@bm-pdf-view/core` `@bm-pdf-view/engine` `@bm-pdf-view/engine-core` | `pdf-commands` `pdf-provider` `pdf-viewer-chrome` |
| `pdf-viewer-chrome` | component | The full viewer's interface as one React component (&lt;FullViewer&gt;): toolbars, panels, thumbnails, search, annotations, forms, signatures, document tabs and theme. Styled with Tailwind v4, drawn inside the viewer's shadow root. | `@bm-pdf-view/core-fonts` `@bm-pdf-view/core-ui` `@bm-pdf-view/default-signature-fonts` `@bm-pdf-view/default-stamps` `@bm-pdf-view/web` | `pdf-actions` `pdf-anchored` `pdf-annotation` `pdf-attachment` `pdf-commands` `pdf-fonts` `pdf-form` `pdf-history` `pdf-i18n` `pdf-interaction` `pdf-link` `pdf-measurement` `pdf-metadata` `pdf-outline` `pdf-page-edit` `pdf-provider` `pdf-redaction` `pdf-render` `pdf-search` `pdf-selection` `pdf-shell` `pdf-signature` `pdf-stage` `pdf-stamp` `pdf-toolbar-strip` |
| `pdf-viewer-minimal` | block | Block: pages + zoom + page navigation, composed from the granular items. | — | `pdf-document` `pdf-page-navigation` `pdf-pages` `pdf-render` `pdf-stage` `pdf-toolbar` `pdf-utils` `pdf-zoom-controls` |
| `pdf-zoom-controls` | component | &lt;PdfZoomControls&gt;: − 100 % +, fit width, fit page. | `lucide-react` | `pdf-toolbar` `pdf-utils` `use-pdf-zoom` |
| `use-fullscreen` | hook | Fullscreen for one element: isFullscreen and toggle(). | — | — |
| `use-pdf-document-actions` | hook | download() and print() of the open document, with a busy state. | — | `pdf-provider` |
| `use-pdf-outline` | hook | Bookmarks as tree rows, toggle and open. | — | `pdf-outline` |
| `use-pdf-page-navigation` | hook | The current page (from 1), the page count, previous/next/first/last and goTo(page). | — | `pdf-stage` |
| `use-pdf-rotation` | hook | The view rotation and rotateClockwise/rotateCounterClockwise/reset. | — | `pdf-stage` |
| `use-pdf-search` | hook | Debounced text search: query, hit count, active hit, next/previous/clear. | — | `pdf-search` |
| `use-pdf-zoom` | hook | Zoom level and actions (zoomIn, zoomOut, setZoom, fitWidth, fitPage) of the nearest Stage. | — | `pdf-stage` |
<!-- items:end -->

## Building and hosting the registry

```sh
REGISTRY_URL=https://<registry-host>/r pnpm registry:build   # → registry/registry.json, registry/public/r/*.json
pnpm registry:serve                                          # serves registry/public on :4545 to try it
```

`registry/scripts/build-registry.mjs` reads the React sources where they live
(`packages/framework/react/src`, `packages/viewer/chrome/src`, `packages/viewer/main/src`,
`packages/viewer/react/src`) and the registry's own components (`registry/ui`), and writes copies into
`registry/build/` with:

- imports of the private workspace packages (`@bm-pdf-view/react/<x>`, `@bm-pdf-view/viewer-chrome`,
  `@bm-pdf-view/viewer`, `@bm-pdf-view/viewer-react`) turned into the shadcn alias of the file
  (`@/components/bm-pdf-view/react/<x>`) and a registry dependency on the item holding it;
- relative imports that leave an item turned into the alias form too;
- imports of published packages kept, as the item's npm `dependencies`;
- unused imports dropped and `process.env.NODE_ENV` typed in place, so an app with a strict tsconfig
  (`noUnusedLocals`, no `@types/node`) typechecks;
- the full viewer's stylesheet fixed for its shadow root when it is made (what the viewer's own Vite
  build does with a PostCSS step).

Then `shadcn build` turns `registry.json` into `public/r/*.json`. `REGISTRY_URL` is baked into the
items' `registryDependencies`, so build with the URL you host `r/` at. A new module in
`@bm-pdf-view/react/src` goes with the item that imports it (or the shared internals); list it in
`REACT_HELPERS` to say where it goes.

## Tiếng Việt

Phần React của bm-pdf-view không phát hành lên npm mà phân phối theo kiểu shadcn/ui: CLI của shadcn
chép mã nguồn vào ứng dụng của bạn để bạn tự sửa và đổi giao diện. Chỉ phần lõi (engine PDFium, kernel,
plugin) cài từ npm, và CLI tự cài các gói `@bm-pdf-view/*` mà mỗi item cần.

```sh
npx shadcn@latest add https://<registry-host>/r/pdf-viewer.json          # trình xem đầy đủ
npx shadcn@latest add https://<registry-host>/r/pdf-viewer-minimal.json  # trang + zoom + chuyển trang
```

Có thể chỉ thêm từng phần nhỏ (`pdf-document`, `pdf-pages`, `pdf-zoom-controls`, `pdf-thumbnails`,
`pdf-search-bar`, ...) rồi tự dựng giao diện. Ứng dụng cần đã chạy `shadcn init` (có `components.json`)
và Tailwind CSS v4; các component nhận `className` để đổi kiểu và dùng các biến màu của shadcn. Logic
nằm trong các hook (`use-pdf-zoom`, `use-pdf-search`, ...), nên file giao diện nhỏ và dễ thay.
