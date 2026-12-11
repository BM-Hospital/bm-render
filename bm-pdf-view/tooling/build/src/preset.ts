import fs from 'node:fs';
import path from 'node:path';
import type { UserConfig } from 'tsdown';
import { isOneOf, ownSourceOnly } from './own-source-only.mjs';

/**
 * The one library preset (see tooling/build/package.json for scope).
 *
 * The package.json `exports` map is the source of truth: it lists the curated
 * public entries as src/ paths (the repo's source-first pattern — workspace
 * consumers resolve TS source directly, no watch builds). epdf-build derives
 * the tsdown entries from that map, and tsdown regenerates both sides on every
 * build: dev `exports` (src) stay normalized in place, publish `exports`
 * (dist, import + require conditions) land in `publishConfig`. Internal
 * modules simply aren't listed, wherever they live in src/.
 */
export function presetConfig(overrides: UserConfig = {}): UserConfig {
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
  const raw: string[] = pkg.epdf?.rawExports ?? [];
  const rawEntries = Object.fromEntries(
    raw.map((subpath: string) => [subpath, pkg.exports?.[subpath]]),
  );
  // epdf.conditions (package.json): extra export CONDITIONS per subpath,
  // written first (conditions match in order) into BOTH maps, always as dist
  // paths. For resolvers that must land on a different build of an entry —
  // e.g. `es2020` (Angular's application builder) → the portable engine.
  const conditions: Record<string, Record<string, string>> = pkg.epdf?.conditions ?? {};
  // epdf.neverBundle (package.json): specifiers left as they are in dist, for
  // the consumer's resolver: a `package.json` `imports` entry whose target
  // depends on where the code runs (the engine's `#inline-transport`). Each
  // target is a file of the package: Turbopack doesn't follow one that names
  // another package.
  const neverBundle: string[] = pkg.epdf?.neverBundle ?? [];
  // epdf.bundleInCjs (package.json): dependencies the CommonJS output holds inside it, code and
  // declarations, while the ES module output goes on importing them (see bundle-in-cjs.mjs).
  // Every package that ends up inside is listed, the ones a listed package uses too: the build
  // fails on one that isn't.
  const bundleInCjs: string[] = pkg.epdf?.bundleInCjs ?? [];
  if (bundleInCjs.length > 0 && neverBundle.length > 0) {
    throw new Error(
      `${pkg.name}: "epdf.bundleInCjs" and "epdf.neverBundle" can't be used together`,
    );
  }
  const withConditions = (generated: Record<string, unknown>) => {
    const out: Record<string, unknown> = { ...generated };
    for (const [subpath, extra] of Object.entries(conditions)) {
      const entry = out[subpath];
      out[subpath] =
        entry && typeof entry === 'object'
          ? { ...extra, ...(entry as Record<string, unknown>) }
          : { ...extra, default: entry };
    }
    return out;
  };
  return {
    entry: entriesFromExports(pkg, raw),
    // ESM only: every supported bundler and Node >= 22 load ESM, and one format halves
    // the build. `bundleInCjs` is kept as configuration but only matters for CommonJS.
    format: ['esm'],
    platform: 'neutral',
    target: 'es2022',
    // TypeScript 7 (tsgo) writes the declarations.
    dts: { generator: 'tsgo' },
    sourcemap: process.env.BM_SOURCEMAP === '1',
    exports: {
      devExports: pkg.epdf?.devExports ?? true,
      customExports: (generated) => withConditions({ ...generated, ...rawEntries }),
    },
    ...(neverBundle.length > 0 ? { deps: { neverBundle } } : {}),
    plugins: [ownSourceOnly(pkg, fs.realpathSync(process.cwd()))],
    // publint/attw run in `pnpm check:package`, not on every build.
    publint: process.env.BM_CHECK === '1',
    attw: process.env.BM_CHECK === '1' ? { profile: 'esm-only', level: 'error', excludeEntrypoints: raw } : false,
    logLevel: 'warn',
    config: false,
    name: pkg.name,
    ...overrides,
  };
}

interface PackageJson {
  name?: string;
  exports?: Record<string, unknown>;
  epdf?: {
    rawExports?: string[];
    devExports?: true | string;
    conditions?: Record<string, Record<string, string>>;
    neverBundle?: string[];
    bundle?: string[];
    bundleInCjs?: string[];
  };
}

/**
 * './runtime' -> { runtime: './src/runtime.tsx' }, '.' -> { index: ... }.
 * Accepts both the normalized string form tsdown writes back and the
 * handwritten { types, import } object form found on first conversion.
 */
function entriesFromExports(pkg: PackageJson, skip: string[] = []): Record<string, string> {
  const entries: Record<string, string> = {};
  for (const [subpath, value] of Object.entries(pkg.exports ?? {})) {
    if (subpath === './package.json' || skip.includes(subpath)) continue;
    const target =
      typeof value === 'string'
        ? value
        : ((value as Record<string, string>)?.development ??
          (value as Record<string, string>)?.import ??
          (value as Record<string, string>)?.default ??
          (value as Record<string, string>)?.types);
    if (!target?.startsWith('./src/')) continue;
    entries[subpath === '.' ? 'index' : subpath.slice(2)] = target;
  }
  if (Object.keys(entries).length === 0) {
    throw new Error(
      `${pkg.name}: no src/ entries found in package.json "exports" — ` +
        `the preset derives its entry list from the exports map (see tooling/build).`,
    );
  }
  return entries;
}
