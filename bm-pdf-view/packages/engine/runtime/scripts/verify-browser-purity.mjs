#!/usr/bin/env node
/**
 * THE CONTRACT: framework apps add zero bundler config for EmbedPDF.
 *
 * Bundles the browser artifacts with vanilla rolldown (`platform: 'browser'`,
 * no externals, no stubs) — the strictest consumer we support. If any Node
 * builtin is reachable from the browser graph, rolldown either fails to
 * resolve it or leaves it as an import, and this script fails.
 *
 * Do not "fix" a failure here with stubs or externals — fix the graph: the
 * runtime (`src/index.ts`) and the browser glue (`embedpdf.browser.js`) must
 * never import Node-anything.
 */
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'rolldown';

const root = fileURLToPath(new URL('..', import.meta.url));
const nodeBuiltins = new Set([...builtinModules, ...builtinModules.map((m) => `node:${m}`)]);

const ENTRIES = [
  'dist/index.js', // the package (pulls the wasm32 browser glue)
  'npm/wasm32/lib/embedpdf.browser.js', // the glue on its own, for clear attribution
];

let failed = false;
for (const entry of ENTRIES) {
  const problems = [];
  try {
    const { output } = await build({
      input: root + entry,
      platform: 'browser',
      write: false,
      logLevel: 'silent',
      onLog(level, log) {
        if (log.code === 'UNRESOLVED_IMPORT') problems.push(log.message);
      },
      output: { format: 'esm', codeSplitting: false },
    });
    for (const chunk of output) {
      if (chunk.type !== 'chunk') continue;
      for (const id of [...chunk.imports, ...chunk.dynamicImports]) {
        if (nodeBuiltins.has(id) || id.startsWith('node:')) problems.push(`imports ${id}`);
      }
    }
  } catch (err) {
    problems.push(String(err?.message ?? err));
  }
  if (problems.length === 0) {
    console.log(`[browser-purity] ok — ${entry}`);
  } else {
    failed = true;
    console.error(`[browser-purity] FAIL — ${entry} reaches non-browser imports:`);
    for (const p of problems) console.error(`  ${p}`);
  }
}
process.exit(failed ? 1 : 0);
