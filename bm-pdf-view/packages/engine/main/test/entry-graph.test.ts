/**
 * What the package's entry loads before anything runs. Where the engine runs in a worker, the
 * page's main thread holds only what talks to the worker: the engine's client and engine-core's
 * `runtime` and `public` entries. Those, and engine-core's root entry, reach no zod as
 * published, so an app's bundler never sees it on the page.
 *
 * The engine host (`@bm-pdf-view/engine-services`, with the schemas and zod behind it) and PDFium's
 * runtime load only when an engine boots in this thread (`#inline-transport`). In a browser
 * they are one self-contained module (`workers/inline-transport.js`) that imports no package,
 * so a bundler never resolves zod's own entry either; in Node they are imported as packages.
 *
 * The entry is bundled the way an app's bundler splits it (rolldown), from source and as
 * published, with every package left external, so each import of a package shows up in the
 * chunk that makes it.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build, type BuildOptions, type OutputChunk, type Plugin } from 'rolldown';
import { beforeAll, describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

interface Graph {
  readonly chunks: Map<string, OutputChunk>;
  readonly entry: string;
}

interface PackageImport {
  readonly path: string;
  readonly kind: 'import-statement' | 'dynamic-import';
}

const VIRTUAL_ENTRY = resolve(root, '__entry-graph__.js');

/** The module `VIRTUAL_ENTRY`, made of `contents`, as if it were a file in the package's root. */
function virtualEntry(contents: string): Plugin {
  return {
    name: 'entry-graph:virtual-entry',
    resolveId: (source) => (source === VIRTUAL_ENTRY ? VIRTUAL_ENTRY : null),
    load: (id) => (id === VIRTUAL_ENTRY ? contents : null),
  };
}

async function chunksOf(options: BuildOptions): Promise<OutputChunk[]> {
  const { output } = await build({ write: false, logLevel: 'silent', ...options });
  return output.filter((item): item is OutputChunk => item.type === 'chunk');
}

async function graphOf(entryPoint: string, platform: 'browser' | 'node'): Promise<Graph> {
  const chunks = await chunksOf({
    input: resolve(root, entryPoint),
    platform,
    external: /^@bm-pdf-view\//,
    output: { format: 'esm' },
  });
  return {
    chunks: new Map(chunks.map((chunk) => [chunk.fileName, chunk])),
    entry: chunks.find((chunk) => chunk.isEntry)!.fileName,
  };
}

/** The packages a chunk and the chunks it imports statically import, transitively. */
function staticPackages({ chunks }: Graph, chunk: string): Set<string> {
  const packages = new Set<string>();
  const seen = new Set<string>();
  const visit = (fileName: string) => {
    if (seen.has(fileName)) return;
    seen.add(fileName);
    for (const imported of chunks.get(fileName)!.imports) {
      if (chunks.has(imported)) visit(imported);
      else packages.add(imported);
    }
  };
  visit(chunk);
  return packages;
}

/** The chunks the entry's graph loads with `import()`. */
function lazyChunks({ chunks }: Graph): string[] {
  return [...chunks.values()].flatMap((chunk) =>
    chunk.dynamicImports.filter((imported) => chunks.has(imported)),
  );
}

/** The lazy chunks built from a module whose path ends with `module`. */
function lazyChunksHolding(graph: Graph, module: string): string[] {
  return lazyChunks(graph).filter((chunk) =>
    graph.chunks.get(chunk)!.moduleIds.some((id) => id.endsWith(module)),
  );
}

let source: Graph;
let published: Graph;

beforeAll(async () => {
  source = await graphOf('src/index.ts', 'browser');
  published = await graphOf('dist/index.js', 'browser');
});

describe("the engine entry's static graph", () => {
  it('imports engine-core through its runtime and public entries, and no other package', () => {
    for (const graph of [source, published]) {
      expect([...staticPackages(graph, graph.entry)].sort()).toEqual([
        '@bm-pdf-view/engine-core/public',
        '@bm-pdf-view/engine-core/runtime',
      ]);
    }
  });

  it('leaves the engine host and the runtime to one chunk that imports no package', () => {
    for (const graph of [source, published]) {
      const inline = lazyChunksHolding(graph, 'workers/inline-transport.js');
      expect(inline).toHaveLength(1);
      expect([...staticPackages(graph, inline[0]!)]).toEqual([]);
    }
  });

  it('carries one zod, inside that chunk, where a page never loads it unless it has no worker', () => {
    const fallback = readFileSync(resolve(root, 'workers/inline-transport.js'), 'utf8');
    expect(fallback.match(/name\s*=\s*"ZodError"/g)).toHaveLength(1);
  });

  it('in Node, imports the engine host and the runtime as packages when such an engine boots', async () => {
    const node = await graphOf('dist/index.js', 'node');
    const inline = lazyChunksHolding(node, 'workers/inline-transport.node.js');
    expect(inline).toHaveLength(1);
    expect([...staticPackages(node, inline[0]!)].sort()).toEqual([
      '@bm-pdf-view/engine-runtime',
      '@bm-pdf-view/engine-services',
    ]);
  });
});

/**
 * The inline wasm is a 4 MB chunk. The default entry reaches it only through
 * `@bm-pdf-view/engine/dev-wasm`, which the export map gives the binary where a build says
 * `development` (a dev server that prebundles the package without `embedpdf.wasm`) and a module
 * that holds nothing everywhere else, so a production build carries the binary once, as the file.
 */
describe('the inline wasm in the default entry', () => {
  const INLINE = '@bm-pdf-view/engine-runtime-wasm32/wasm-inline';

  /** Every package import in the graph, however it is made. */
  const packageImports = ({ chunks }: Graph): PackageImport[] =>
    [...chunks.values()].flatMap((chunk) => [
      ...chunk.imports
        .filter((imported) => !chunks.has(imported))
        .map((path) => ({ path, kind: 'import-statement' as const })),
      ...chunk.dynamicImports
        .filter((imported) => !chunks.has(imported))
        .map((path) => ({ path, kind: 'dynamic-import' as const })),
    ]);

  it('is imported by name nowhere, and asked for through dev-wasm with `import()`', () => {
    for (const graph of [source, published]) {
      const imports = packageImports(graph);
      expect(imports.filter((i) => i.path === INLINE)).toEqual([]);
      expect(imports.filter((i) => i.path === '@bm-pdf-view/engine/dev-wasm')).toEqual([
        expect.objectContaining({ kind: 'dynamic-import' }),
      ]);
    }
  });

  /** The package imports of `@bm-pdf-view/engine/dev-wasm` as a resolver with `conditions` sees it. */
  async function devWasmImports(conditions: string[]): Promise<string[]> {
    const chunks = await chunksOf({
      input: VIRTUAL_ENTRY,
      // Re-exported, so the import is used: the package's files have no side effects to keep.
      plugins: [virtualEntry(`export { default } from '@bm-pdf-view/engine/dev-wasm';`)],
      platform: 'browser',
      resolve: { conditionNames: conditions },
      external: /^@bm-pdf-view\/engine-runtime-wasm32(\/|$)/,
      output: { format: 'esm' },
    });
    return chunks.flatMap((chunk) => chunk.imports);
  }

  it('comes with the `development` condition, and with no other', async () => {
    expect(await devWasmImports(['development'])).toEqual([INLINE]);
    expect(await devWasmImports(['production'])).toEqual([]);
    expect(await devWasmImports([])).toEqual([]);
  });
});

/**
 * The modules of a published entry's static graph that import zod, as an app's bundler resolves
 * the entry. Only engine-core is followed; every other package stays external.
 */
async function zodImportersOf(specifier: string): Promise<string[]> {
  const importers: string[] = [];
  const record: Plugin = {
    name: 'entry-graph:zod-importers',
    generateBundle() {
      for (const id of this.getModuleIds()) {
        if (this.getModuleInfo(id)?.importedIds.includes('zod')) importers.push(id);
      }
    },
  };
  await chunksOf({
    input: VIRTUAL_ENTRY,
    plugins: [virtualEntry(`import '${specifier}';`), record],
    platform: 'browser',
    external: ['zod'],
    // Every module kept, so the graph is the one the entry imports, used or not.
    treeshake: false,
    output: { format: 'esm' },
  });
  return importers;
}

describe("engine-core's page entries, as published", () => {
  const entries = [
    '@bm-pdf-view/engine-core',
    '@bm-pdf-view/engine-core/runtime',
    '@bm-pdf-view/engine-core/public',
  ];

  it.each(entries)('%s reaches no zod', async (specifier) => {
    expect(await zodImportersOf(specifier)).toEqual([]);
  });

  it('leave zod to the validation entry the engine host imports', async () => {
    expect(await zodImportersOf('@bm-pdf-view/engine-core/validation')).not.toEqual([]);
  });
});
