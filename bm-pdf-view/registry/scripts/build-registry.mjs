#!/usr/bin/env node
/**
 * Generates the bm-pdf-view shadcn registry from the React sources that stay where they are
 * (packages/framework/react/src, packages/viewer/{chrome,main,react}/src) plus the styled
 * components written for the registry (registry/ui).
 *
 *   node registry/scripts/build-registry.mjs        → registry/registry.json + registry/build/**
 *   pnpm registry:build                             → the above, then `shadcn build` → registry/public/r
 *
 * What it does to each file:
 *   - an import of a workspace package that is NOT published (`@bm-pdf-view/react/<x>`,
 *     `@bm-pdf-view/viewer-chrome`, `@bm-pdf-view/viewer`, `@bm-pdf-view/viewer-react`) becomes the
 *     shadcn alias of the file it names (`@/components/bm-pdf-view/react/<x>`), and the item gets a
 *     `registryDependencies` entry on the item that holds that file;
 *   - a relative import that leaves the item becomes the alias form too (one inside it stays);
 *   - an import of a published package (`@bm-pdf-view/core`, `@bm-pdf-view/plugin-*`, ...) stays,
 *     and the package lands in the item's npm `dependencies`;
 *   - `process.env.NODE_ENV` keeps its text (every bundler replaces it) and gets a module-local type,
 *     so an app without @types/node typechecks.
 *
 * Env:
 *   REGISTRY_URL   where `r/` is served, for registryDependencies (default http://localhost:4545/r)
 *   NPM_VERSION    the version range the npm dependencies get (default: ^<package version>)
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const registryDir = path.resolve(here, '..');
const repo = path.resolve(registryDir, '..');
const require = createRequire(path.join(repo, 'package.json'));
const { parseSync } = await import(require.resolve('rolldown/utils'));

const REGISTRY_URL = (process.env.REGISTRY_URL ?? 'http://localhost:4545/r').replace(/\/$/, '');
const outDir = path.join(registryDir, 'build');
const uiDir = path.join(registryDir, 'ui');

// ── the workspace: which packages are published ─────────────────────────────────────────────
const workspacePackages = new Map(); // name → { dir, json }
(function scan(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || ['node_modules', 'dist', 'test', 'src', 'licenses', 'modules'].includes(entry.name))
      continue;
    const sub = path.join(dir, entry.name);
    const file = path.join(sub, 'package.json');
    if (fs.existsSync(file)) {
      const json = JSON.parse(fs.readFileSync(file, 'utf8'));
      workspacePackages.set(json.name, { dir: sub, json });
    }
    scan(sub);
  }
})(path.join(repo, 'packages'));
const isPublished = (name) => workspacePackages.has(name) && workspacePackages.get(name).json.private !== true;
const npmRange = (name) =>
  `${name}@${process.env.NPM_VERSION ?? `^${workspacePackages.get(name).json.version}`}`;

// ── the sources the registry copies ──────────────────────────────────────────────────────────
/**
 * Each private package: where its files go in the app, and which of its files belong to which
 * item. `entries` maps the package's subpaths to files, for imports by package name.
 */
const SOURCES = [
  {
    pkg: '@bm-pdf-view/react',
    src: 'packages/framework/react/src',
    target: 'components/bm-pdf-view/react',
    exclude: [],
  },
  {
    pkg: '@bm-pdf-view/viewer-chrome',
    src: 'packages/viewer/chrome/src',
    target: 'components/bm-pdf-view/viewer-chrome',
    exclude: [],
  },
  {
    pkg: '@bm-pdf-view/viewer',
    src: 'packages/viewer/main/src',
    target: 'components/bm-pdf-view/viewer',
    // The dev harness, the CDN snippet's door and the portable door are not part of an app.
    exclude: ['dev.ts', 'vite-env.d.ts', 'doors/snippet.ts', 'doors/portable.ts'],
  },
  {
    pkg: '@bm-pdf-view/viewer-react',
    src: 'packages/viewer/react/src',
    target: 'components/bm-pdf-view/pdf-viewer',
    exclude: [],
  },
];
// Subpaths of the packages above whose package.json `exports` don't say it in source form.
const EXTRA_ENTRIES = {
  '@bm-pdf-view/viewer-chrome': {
    '.': 'index.ts',
    './chrome': 'config/chrome.ts',
    './commands': 'config/commands.ts',
    './styles.css': 'styles.css',
  },
  '@bm-pdf-view/viewer': { '.': 'doors/local.ts', './core': 'doors/core.ts' },
  '@bm-pdf-view/viewer-react': { '.': 'index.ts', './core': 'core.ts', './component': 'parts.ts' },
};

/** The headless React items: one per subpath of @bm-pdf-view/react, named after it. */
const REACT_ITEM_NAMES = {
  runtime: 'pdf-provider',
  stage: 'pdf-stage',
  render: 'pdf-render',
  'page-view': 'pdf-page-view',
  selection: 'pdf-selection',
  search: 'pdf-search',
  annotation: 'pdf-annotation',
  form: 'pdf-form',
  signature: 'pdf-signature',
  stamp: 'pdf-stamp',
  redaction: 'pdf-redaction',
  measurement: 'pdf-measurement',
  'page-edit': 'pdf-page-edit',
  metadata: 'pdf-metadata',
  outline: 'pdf-outline',
  attachment: 'pdf-attachment',
  link: 'pdf-link',
  actions: 'pdf-actions',
  history: 'pdf-history',
  fonts: 'pdf-fonts',
  interaction: 'pdf-interaction',
  commands: 'pdf-commands',
  shell: 'pdf-shell',
  toolbar: 'pdf-toolbar-strip',
  i18n: 'pdf-i18n',
  'view-manager': 'pdf-view-manager',
  anchored: 'pdf-anchored',
};
/** @bm-pdf-view/react's internal modules (no subpath of their own): the item each one goes in. */
const REACT_HELPERS = {
  'state.ts': 'pdf-provider',
  'command-lists.ts': 'pdf-provider',
  'dev.ts': 'pdf-provider',
  'theme.ts': 'pdf-provider',
  'stage-scope.tsx': 'pdf-stage-scope',
  'scrollbar.tsx': 'pdf-stage',
  'page-layers.ts': 'pdf-layer-utils',
  'inert.ts': 'pdf-layer-utils',
  'font-mounts.ts': 'pdf-layer-utils',
  'svg-shapes.tsx': 'pdf-layer-utils',
  'annotation-hooks.ts': 'pdf-annotation',
  'annotation-menu.tsx': 'pdf-annotation',
  'form-focus-ring.tsx': 'pdf-form',
  'form-listbox.tsx': 'pdf-form',
  'prefetch.ts': 'pdf-layer-utils',
  'index.ts': 'pdf-react',
};

const REACT_DESCRIPTIONS = {
  'pdf-provider': '<Viewer> (the provider), <DocumentGate>, <DocumentScope> and the kernel/document hooks: useDocuments, useCapability, usePageList, ...',
  'pdf-stage': '<Stage>: the virtualized, scrolling page view (the scroller), with zoom, page navigation and rotation in useStage()/useStageState(), and <Scrollbar>.',
  'pdf-render': '<RenderLayer> (page pictures and the tile layer), <SnapshotLayer>, useRender().',
  'pdf-page-view': '<PageView>: one page on its own, without a Stage.',
  'pdf-selection': '<SelectionLayer>, <SelectionMenu>, <SelectionHandles>, useSelection().',
  'pdf-search': '<SearchLayer> (hit highlights), useSearch(), useSearchState(), useSearchHits().',
  'pdf-annotation': '<AnnotationLayer> and the annotation and comment hooks.',
  'pdf-form': '<FormLayer> (form fields) and useForm(), useFormValue().',
  'pdf-signature': 'useSignature() and the signer ports (personalSigner, webCryptoSigner, ...).',
  'pdf-stamp': 'Stamps: useStamp(), useStampLibraries(), useStampAssets().',
  'pdf-redaction': 'useRedaction(), usePendingRedactions().',
  'pdf-measurement': 'Measurements (distance, perimeter, area): useMeasurement(), usePageScale(), useMeasurementReadout().',
  'pdf-page-edit': 'usePageEdit(): rotate, move, insert and delete pages.',
  'pdf-metadata': 'useMetadata(), useMetadataState(): title, author and custom fields.',
  'pdf-outline': 'useOutline(), useOutlineState(): bookmarks.',
  'pdf-attachment': 'useAttachment(), useAttachmentState(): files inside the PDF.',
  'pdf-link': '<LinkLayer> (clickable links) and useLink().',
  'pdf-actions': 'PDF actions (named actions, JavaScript): useActions(), useActionsUiAdapter().',
  'pdf-history': 'Undo and redo: useHistory(), useHistoryState().',
  'pdf-fonts': 'Fonts the viewer draws and edits text with: useFonts(), useFontCss().',
  'pdf-interaction': 'Tools and pointer input: useInteraction(), useToolCursor(), <PagePointerSource>.',
  'pdf-commands': 'Commands and keyboard shortcuts: useCommand(), useCommands().',
  'pdf-shell': 'Panels, surfaces and focus: useShell(), useSurface().',
  'pdf-toolbar-strip': 'The headless, collapsing toolbar strip from a layout (useStripView, <Toolbar>).',
  'pdf-i18n': 'Translations: useT(), i18nPlugin.',
  'pdf-view-manager': 'Several views of documents (tabs, split panes): useViewManager().',
  'pdf-anchored': 'Anchor viewport UI (menus, popovers) to page geometry.',
  'pdf-stage-scope': 'Internal: binds a subtree to a Stage lens (used by stage, selection, link).',
  'pdf-layer-utils': 'Internal: helpers several page layers share (z-order, inert, font mounts, SVG shapes, prefetch).',
  'pdf-react': 'Every headless component and hook at once (the index of @bm-pdf-view/react).',
};

// ── read and index every source file ───────────────────────────────────────────────────────
/** @type {Map<string, {abs:string, pkg:string, rel:string, target:string, item:string, code:string}>} */
const files = new Map(); // abs path → file
const listFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(p) : [p];
  });

const entryMaps = {}; // pkg → { subpath → abs }
for (const source of SOURCES) {
  const srcDir = path.join(repo, source.src);
  const map = {};
  const extra = EXTRA_ENTRIES[source.pkg];
  if (extra) for (const [sub, rel] of Object.entries(extra)) map[sub] = path.join(srcDir, rel);
  else {
    const { json } = workspacePackages.get(source.pkg);
    for (const [sub, value] of Object.entries(json.exports)) {
      const file = typeof value === 'string' ? value : (value.development ?? value.default);
      if (typeof file === 'string' && file.startsWith('./src/')) map[sub] = path.join(srcDir, file.slice(6));
    }
  }
  entryMaps[source.pkg] = map;
  for (const abs of listFiles(srcDir)) {
    const rel = path.relative(srcDir, abs).split(path.sep).join('/');
    if (source.exclude.includes(rel)) continue;
    files.set(abs, {
      abs,
      pkg: source.pkg,
      rel,
      target: `${source.target}/${rel}`,
      item: itemOf(source.pkg, rel),
      code: fs.readFileSync(abs, 'utf8'),
    });
  }
}

function itemOf(pkg, rel) {
  if (pkg === '@bm-pdf-view/react') {
    if (REACT_HELPERS[rel]) return REACT_HELPERS[rel];
    const base = rel.replace(/\.tsx?$/, '');
    if (REACT_ITEM_NAMES[base]) return REACT_ITEM_NAMES[base];
    return null; // a helper not listed: placed by who imports it, below
  }
  if (pkg === '@bm-pdf-view/viewer-chrome') return 'pdf-viewer-chrome';
  return 'pdf-viewer'; // the viewer kernel and the React wrapper: the block itself
}

// A @bm-pdf-view/react helper REACT_HELPERS doesn't list (a module added since): it goes with
// the item that imports it, or with the shared internals when several items do.
for (let pass = 0; pass < 3; pass++) {
  for (const file of files.values()) {
    if (file.item !== null) continue;
    const importers = new Set();
    for (const other of files.values()) {
      if (other === file || other.pkg !== file.pkg) continue;
      for (const [, spec] of other.code.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
        const hit = resolveRelative(other.abs, spec);
        if (hit?.file === file) importers.add(other.item);
      }
    }
    if (importers.has(null) && pass < 2) continue;
    importers.delete(null);
    file.item = importers.size === 1 ? [...importers][0] : 'pdf-layer-utils';
    console.warn(`note: @bm-pdf-view/react/src/${file.rel} is not in REACT_HELPERS; put in ${file.item}`);
  }
}

// The registry's own styled components (registry/ui/<target>), already written in alias form.
const UI_ITEMS = JSON.parse(fs.readFileSync(path.join(registryDir, 'ui', 'items.json'), 'utf8'));
for (const item of UI_ITEMS) {
  for (const rel of item.files) {
    const abs = path.join(uiDir, rel);
    files.set(abs, { abs, pkg: null, rel, target: rel, item: item.name, code: fs.readFileSync(abs, 'utf8') });
  }
}

// Alias specifier → file, for the registry files' own `@/...` imports.
const byAlias = new Map();
for (const file of files.values()) byAlias.set(`@/${file.target.replace(/\.(tsx?|d\.ts)$/, '')}`, file);
/** The alias an import names a registry file by: its target, without a TS extension. */
const aliasOf = (file) => `@/${file.target.replace(/\.tsx?$/, '')}`;

function resolveRelative(fromAbs, spec) {
  const [bare, query = ''] = spec.split('?');
  const base = path.resolve(path.dirname(fromAbs), bare);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (files.has(candidate)) return { file: files.get(candidate), query };
  }
  return null;
}

function resolvePrivate(spec) {
  const [bare, query = ''] = spec.split('?');
  for (const pkg of Object.keys(entryMaps)) {
    if (bare !== pkg && !bare.startsWith(`${pkg}/`)) continue;
    const sub = bare === pkg ? '.' : `.${bare.slice(pkg.length)}`;
    const abs = entryMaps[pkg][sub];
    if (abs && files.has(abs)) return { file: files.get(abs), query };
  }
  return null;
}

const packageOf = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);
const PEERS = new Set(['react', 'react-dom']);

// ── rewrite each file and collect each item's dependencies ───────────────────────────────────
/** item name → { files:[], deps:Set, registryDeps:Set } */
const items = new Map();
const itemFor = (name) => {
  if (!items.has(name)) items.set(name, { files: [], deps: new Set(), registryDeps: new Set() });
  return items.get(name);
};

const PROCESS_TYPE = 'declare const process: { env: { NODE_ENV?: string } };';

for (const file of files.values()) {
  const item = itemFor(file.item);
  let code = file.code;
  if (/\.(tsx?)$/.test(file.rel) && !file.rel.endsWith('.d.ts')) {
    const lang = file.rel.endsWith('.tsx') ? 'tsx' : 'ts';
    const { module, errors } = parseSync(file.rel, code, { lang });
    if (errors?.length) throw new Error(`${file.abs}: ${errors[0].message}`);
    const specs = [];
    for (const i of module.staticImports) specs.push(i.moduleRequest);
    for (const e of module.staticExports)
      for (const entry of e.entries) if (entry.moduleRequest) specs.push(entry.moduleRequest);
    for (const d of module.dynamicImports) {
      const raw = code.slice(d.moduleRequest.start, d.moduleRequest.end);
      if (/^(['"]).*\1$/.test(raw)) specs.push({ value: raw.slice(1, -1), start: d.moduleRequest.start, end: d.moduleRequest.end });
    }
    // Dedupe (an export entry per name shares its request) and rewrite back to front.
    const unique = [...new Map(specs.map((s) => [s.start, s])).values()].sort((a, b) => b.start - a.start);
    for (const spec of unique) {
      const value = spec.value;
      const quoted = code.slice(spec.start, spec.end);
      if (quoted.slice(1, -1) !== value) throw new Error(`${file.abs}: span mismatch for ${value}`);
      let replacement = null;
      let target = null;
      if (value.startsWith('.')) {
        target = resolveRelative(file.abs, value);
        if (!target) throw new Error(`${file.abs}: cannot resolve ${value}`);
        if (target.file.item !== file.item) replacement = aliasOf(target.file);
      } else if (value.startsWith('@/')) {
        const [bare, query = ''] = value.split('?');
        const hit = byAlias.get(bare) ?? byAlias.get(`${bare}/index`);
        if (hit) target = { file: hit, query };
        else if (!/^@\/lib\/utils$/.test(bare)) throw new Error(`${file.abs}: no registry file for ${value}`);
      } else if (value.startsWith('@bm-pdf-view/') || value === 'bm-pdf-view') {
        const priv = resolvePrivate(value);
        if (priv) {
          target = priv;
          replacement = aliasOf(priv.file);
        } else if (isPublished(packageOf(value))) item.deps.add(packageOf(value));
        else throw new Error(`${file.abs}: ${value} is neither published nor a registry file`);
      } else if (!PEERS.has(packageOf(value)) && !value.startsWith('node:')) {
        item.deps.add(packageOf(value)); // a third-party package
      }
      if (target && target.file.item !== file.item) item.registryDeps.add(target.file.item);
      if (replacement !== null) {
        const finalSpec = `${replacement}${target.query ? `?${target.query}` : ''}`;
        code = `${code.slice(0, spec.start)}${quoted[0]}${finalSpec}${quoted[0]}${code.slice(spec.end)}`;
      }
    }
    if (/\bprocess\.env\b/.test(code) && !code.includes(PROCESS_TYPE)) {
      code = injectAfterDirectives(code, `// Every bundler replaces \`process.env.NODE_ENV\`; this types it without @types/node.\n${PROCESS_TYPE}\n`);
    }
  }
  if (/\.tsx?$/.test(file.rel) && !file.rel.endsWith('.d.ts')) code = dropUnused(file.rel, code);
  file.out = code;
  item.files.push(file);
}

/**
 * The app's tsconfig is usually stricter than the workspace's: a fresh Vite app has
 * `noUnusedLocals`. Drop the imports nothing uses (the workspace's own tsconfig doesn't flag
 * them), and a hook's result nobody reads keeps its call (hooks keep their order) without the name.
 */
function dropUnused(rel, code) {
  const lang = rel.endsWith('.tsx') ? 'tsx' : 'ts';
  const { module, comments } = parseSync(rel, code, { lang });
  // The text names are looked up in: no comments, no import statements.
  const blank = (text, start, end) => text.slice(0, start) + ' '.repeat(end - start) + text.slice(end);
  let haystack = code;
  for (const c of comments) haystack = blank(haystack, c.start, c.end);
  for (const i of module.staticImports) haystack = blank(haystack, i.start, i.end);
  // `export { x } from '…'` re-exports another module's x, not this one's.
  for (const e of module.staticExports)
    if (e.entries.some((entry) => entry.moduleRequest)) haystack = blank(haystack, e.start, e.end);
  const used = (name) => new RegExp(`(?<![\\w$])(?<![^.]\\.)${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(haystack);
  const edits = []; // [start, end, replacement]
  for (const statement of module.staticImports) {
    if (statement.entries.length === 0) continue;
    const unused = statement.entries.filter((e) => !used(e.localName.value));
    if (unused.length === 0) continue;
    if (unused.length === statement.entries.length) {
      const end = code[statement.end] === '\n' ? statement.end + 1 : statement.end;
      edits.push([statement.start, end, '']);
      continue;
    }
    for (const entry of unused) {
      if (entry.importName.kind !== 'Name') continue; // a default next to used names: rare, left alone
      let start = entry.importName.start;
      const before = code.slice(statement.start, start);
      const typeKeyword = /type\s+$/.exec(before);
      if (typeKeyword) start -= typeKeyword[0].length;
      let end = entry.localName.end;
      const after = /^\s*,\s*/.exec(code.slice(end));
      if (after) end += after[0].length;
      edits.push([start, end, '']);
    }
  }
  for (const [start, end, text] of edits.sort((a, b) => b[0] - a[0])) code = code.slice(0, start) + text + code.slice(end);
  // `const kernel = useKernel();` with `kernel` read nowhere else (comments don't count).
  let bare = code;
  for (const c of parseSync(rel, code, { lang }).comments) bare = blank(bare, c.start, c.end);
  code = code.replace(/(\n\s*)const (\w+) = (use\w+\([^;\n]*\));/g, (match, lead, name, call) =>
    (bare.match(new RegExp(`(?<![\\w$])(?<![^.]\\.)${name}(?![\\w$])`, 'g')) ?? []).length === 1 ? `${lead}${call};` : match,
  );
  return code;
}

/** Insert `text` after a leading 'use client' directive (and the comments before it), else at the top. */
function injectAfterDirectives(code, text) {
  const match = /^(?:\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/))*\s*(['"])use client\1;?[^\n]*\n/.exec(code);
  if (match) return code.slice(0, match[0].length) + text + code.slice(match[0].length);
  return text + code;
}

// ── patches the copied viewer needs outside its own Vite build ───────────────────────────────
{
  // The viewer's build turns its stylesheet into one a shadow root can use with a PostCSS step
  // (packages/viewer/main/build/shadow-stylesheet.ts); an app's build has no such step, so the
  // registry's copy does the same when it makes the sheet (kernel/shadow-css.ts, from registry/ui).
  const sheets = [...files.values()].find((f) => f.pkg === '@bm-pdf-view/viewer' && f.rel === 'kernel/sheets.ts');
  if (!sheets.out.includes('sheetOf(chromeCss)')) throw new Error('kernel/sheets.ts changed: update the shadow-css patch');
  sheets.out = sheets.out
    .replace('sheetOf(chromeCss)', 'sheetOf(chromeCss, true)')
    .replace(
      /export function sheetOf\(css: string\): CSSStyleSheet \{\n  const sheet = new CSSStyleSheet\(\);\n  sheet\.replaceSync\(css\);\n  return sheet;\n\}/,
      'export function sheetOf(css: string, tailwind = false): CSSStyleSheet {\n' +
        '  const sheet = new CSSStyleSheet();\n' +
        '  sheet.replaceSync(tailwind ? remToPx(css) : css);\n' +
        '  // Tailwind\'s `@property` defaults, which a shadow root ignores, as plain declarations.\n' +
        '  if (tailwind) unwrapPropertyDefaults(sheet);\n' +
        '  return sheet;\n' +
        '}',
    );
  if (!sheets.out.includes('unwrapPropertyDefaults(sheet)')) throw new Error('kernel/sheets.ts changed: update the shadow-css patch');
  sheets.out = sheets.out.replace(
    /(import chromeCss from [^\n]+\n)/,
    "$1import { remToPx, unwrapPropertyDefaults } from './shadow-css';\n",
  );
  const shadow = path.join(uiDir, 'components/bm-pdf-view/viewer/kernel/shadow-css.ts');
  files.set(shadow, {
    abs: shadow,
    pkg: '@bm-pdf-view/viewer',
    rel: 'kernel/shadow-css.ts',
    target: 'components/bm-pdf-view/viewer/kernel/shadow-css.ts',
    item: 'pdf-viewer',
    out: fs.readFileSync(shadow, 'utf8'),
  });
  itemFor('pdf-viewer').files.push(files.get(shadow));
  // The `?inline` CSS import's type, for apps whose types don't include vite/client.
  const dts = path.join(uiDir, 'components/bm-pdf-view/viewer/css-inline.d.ts');
  const dtsFile = {
    abs: dts,
    pkg: '@bm-pdf-view/viewer',
    rel: 'css-inline.d.ts',
    target: 'components/bm-pdf-view/viewer/css-inline.d.ts',
    item: 'pdf-viewer',
    out: fs.readFileSync(dts, 'utf8'),
  };
  files.set(dts, dtsFile);
  itemFor('pdf-viewer').files.push(dtsFile);
}

// ── write registry/build/** and registry.json ────────────────────────────────────────────────
fs.rmSync(outDir, { recursive: true, force: true });
for (const file of files.values()) {
  if (file.out === undefined) continue;
  const dest = path.join(outDir, file.target);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, file.out);
}

const fileType = (target) => {
  if (target.startsWith('hooks/')) return 'registry:hook';
  if (/\.(css|d\.ts)$/.test(target)) return 'registry:file';
  if (target.startsWith('lib/')) return 'registry:lib';
  if (target.endsWith('.tsx')) return 'registry:component';
  return 'registry:lib';
};

const uiByName = new Map(UI_ITEMS.map((i) => [i.name, i]));
const ITEM_META = {
  'pdf-viewer-chrome': {
    title: 'PDF viewer chrome',
    description: "The full viewer's interface as one React component (<FullViewer>): toolbars, panels, thumbnails, search, annotations, forms, signatures, document tabs and theme. Styled with Tailwind v4, drawn inside the viewer's shadow root.",
    type: 'registry:component',
    // Its stylesheet is Tailwind v4 source the app's build compiles (`@tailwindcss/vite`).
    devDependencies: ['tailwindcss@^4', '@tailwindcss/vite@^4'],
  },
  'pdf-viewer': {
    title: 'PDF viewer (full)',
    description: 'The complete drop-in viewer: <PDFViewer src="..." /> with every feature, <ToolbarItem>, <Region>, <Panel> and usePDFViewer(). Needs Tailwind CSS v4 (@tailwindcss/vite) in the app.',
    type: 'registry:block',
  },
};

for (const ui of UI_ITEMS) itemFor(ui.name); // an item may be all cssVars (pdf-theme)
const sortedItems = [...items.entries()].sort(([a], [b]) => a.localeCompare(b));
const registry = {
  $schema: 'https://ui.shadcn.com/schema/registry.json',
  name: 'bm-pdf-view',
  homepage: 'https://github.com/BM-Hospital/bm-render/tree/main/bm-pdf-view/registry',
  items: sortedItems.map(([name, item]) => {
    const ui = uiByName.get(name);
    const meta = ui ?? ITEM_META[name] ?? {};
    const type = meta.type ?? (name === 'pdf-react' ? 'registry:component' : 'registry:component');
    const out = {
      name,
      type,
      title: meta.title ?? titleOf(name),
      description: meta.description ?? REACT_DESCRIPTIONS[name] ?? '',
    };
    const deps = [...item.deps].sort();
    const npm = deps.filter((d) => isPublished(d)).map(npmRange);
    const third = deps.filter((d) => !isPublished(d));
    for (const extra of ui?.dependencies ?? []) if (!third.includes(extra)) third.push(extra);
    if (npm.length || third.length) out.dependencies = [...npm, ...third];
    if (meta.devDependencies) out.devDependencies = meta.devDependencies;
    const registryDeps = new Set(item.registryDeps);
    for (const extra of ui?.registryDependencies ?? []) registryDeps.add(extra);
    registryDeps.delete(name);
    if (registryDeps.size) out.registryDependencies = [...registryDeps].sort().map((d) => `${REGISTRY_URL}/${d}.json`);
    out.files = item.files
      .sort((a, b) => a.target.localeCompare(b.target))
      .map((f) => ({ path: `build/${f.target}`, type: fileType(f.target), target: f.target }));
    if (ui?.cssVars) out.cssVars = ui.cssVars;
    if (ui?.css) out.css = ui.css;
    if (ui?.docs) out.docs = ui.docs;
    if (meta.categories) out.categories = meta.categories;
    return out;
  }),
};

function titleOf(name) {
  return name
    .replace(/^pdf-/, 'PDF ')
    .split('-')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

fs.writeFileSync(path.join(registryDir, 'registry.json'), JSON.stringify(registry, null, 2) + '\n');

// A check the CLI can't make: no item may name a private workspace package as an npm dependency.
for (const entry of registry.items) {
  for (const dep of entry.dependencies ?? []) {
    const name = dep.replace(/@[^@/]+$/, '').replace(/^(@[^/]+\/[^@]+)@.*$/, '$1');
    if (workspacePackages.has(name) && !isPublished(name)) throw new Error(`${entry.name} depends on private ${name}`);
  }
}
// The item table in registry/README.md, between its markers.
{
  const readme = path.join(registryDir, 'README.md');
  const text = fs.readFileSync(readme, 'utf8');
  const cell = (value) => String(value).replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const short = (dep) => dep.replace(/@\^?[\d.]+$/, '').replace(/@\^\d+$/, '');
  const rows = registry.items.map((item) =>
    [
      `\`${item.name}\``,
      item.type.replace('registry:', ''),
      cell(item.description),
      (item.dependencies ?? []).map((d) => `\`${short(d)}\``).join(' ') || '—',
      (item.registryDependencies ?? []).map((d) => `\`${path.basename(d, '.json')}\``).join(' ') || '—',
    ].join(' | '),
  );
  const table = ['| Item | Type | What it adds | npm dependencies | Registry dependencies |', '| :-- | :-- | :-- | :-- | :-- |', ...rows.map((r) => `| ${r} |`)].join('\n');
  const start = '<!-- items:start -->';
  const end = '<!-- items:end -->';
  if (text.includes(start) && text.includes(end)) {
    const next = `${text.slice(0, text.indexOf(start) + start.length)}\n${table}\n${text.slice(text.indexOf(end))}`;
    if (next !== text) fs.writeFileSync(readme, next);
  }
}

console.log(`registry.json: ${registry.items.length} items, ${[...files.values()].filter((f) => f.out !== undefined).length} files (registryDependencies → ${REGISTRY_URL})`);
