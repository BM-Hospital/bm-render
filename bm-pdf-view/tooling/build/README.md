# @bm-pdf-view/tooling-build — the one build preset

`epdf-build` turns a publishable TS package into ESM (es2022) with
TypeScript 7 (`tsgo`) declarations. This file is the law for how packages BUILD.

## The laws

1. **The `exports` map is the source of truth.** It lists the curated public
   entries as `./src/*.ts(x)` paths. epdf-build derives its entry list from
   that map — there is no second entry list anywhere. Everything not listed is
   internal, wherever it lives under `src/`.
2. **package.json exports are OUTPUT.** tsdown regenerates both sides on every
   build: dev exports (source-first) in place, publish exports (dist)
   into `publishConfig`. Never hand-edit either; add an
   entry by adding the file and one `"./name": "./src/name.ts"` line, then
   build.
3. **Package audits are opt-in.** publint and attw (`esm-only` profile,
   error level) run in-build when `BM_CHECK=1`, so everyday builds stay fast.
4. **Declarations come from `tsconfig.build.json`.** Each package's
   `tsconfig.json` (extending the root `tsconfig.base.json`) covers `src` and
   `test` for `pnpm typecheck`; `tsconfig.build.json` narrows it to `src`, and
   the preset hands it to tsdown so tests are never checked or emitted by a
   build.
5. **Two dev-exports modes** (see `epdf` field below):
   - Default (client stack): pure source-first. Workspace consumers resolve TS
     source everywhere — no watch builds, and consumer tsconfigs typecheck your
     source, which is safe because the client stack shares one lib discipline
     (narrow libs ARE the DOM-free purity guard — do not widen a consumer's
     libs to accommodate a dependency; that package belongs in the other mode).
   - `"devExports": "development"` (engine family): condition-split for
     boundary packages whose source needs wider libs (DOM, ES2022) than their
     consumers allow. TS resolves dist `.d.ts` (shielded by `skipLibCheck`),
     Vite's dev server still reads source for HMR via the `development`
     condition. Requires dist to exist — run `pnpm build` before `pnpm typecheck`.
6. **Plugin contracts are real entries, not naming conventions.** Every plugin
   publishes `./contract`; plugins with a wider sibling protocol may also
   publish `./contract/host`. The root remains the implementation opt-in and
   re-exports `./contract`. `/internal` is only an API-visibility boundary and
   may contain implementation code. Named pure/helper entries such as
   `/destination` are allowed when the contract is the wrong abstraction.
   `pnpm check:plugin-boundaries` (oxc parser via rolldown; no TS compiler API) verifies imports and follows each contract's
   runtime graph so reducers, capabilities, effects, and plugin wiring cannot
   leak into it.
7. **dist holds the package's own files and nothing from another package.**
   The bundler copies in what it can't leave as an import: code from a
   package that isn't a dependency, and in declarations any type whose name
   points at one. An inferred type does that whenever TypeScript happens to
   reach the type through that package, which depends on the order it writes
   the files in, so the copy comes and goes between builds. The build fails on
   any copy (`src/own-source-only.mjs`); files the package's own build script
   writes, like the engine's `workers/`, are its own. The fix is a named type
   exported by a dependency (a plugin's state is its `XState` interface, never
   an inferred object), or an import from a dependency. A package meant to
   ship inside the build is listed in `epdf.bundle`.
## Package setup

```jsonc
{
  "scripts": { "build": "epdf-build" },
  "devDependencies": { "@bm-pdf-view/tooling-build": "workspace:*" },
  "sideEffects": false,
  "exports": {
    ".": "./src/index.ts",
    "./contract": "./src/contract.ts"
  }
}
```

## The `epdf` field (escape hatches — keep rare)

```jsonc
{
  "epdf": {
    // Subpaths shipped VERBATIM in both dev and publish maps, excluded from
    // build and attw — e.g. a worker entry published as TS source for the
    // consumer's bundler to compile (engine's ./worker-entry).
    "rawExports": ["./worker-entry"],
    // Condition-split dev exports (law 5).
    "devExports": "development",
    // Specifiers dist keeps as written, for the consumer's resolver: a
    // `package.json` `imports` entry whose target depends on where the code
    // runs (engine's `#inline-transport`, js-sandbox's `#quickjs-variant`).
    "neverBundle": ["#inline-transport"],
    // Packages from node_modules shipped inside dist (law 7). None today.
    "bundle": []
  }
}
```

## Outside this preset, on purpose

- `engine/runtime` (pdf-runtime) — bespoke wasm build.
- `viewer/main` — two Vite library passes (npm + CDN snippet) with React
  aliased to Preact, then `tsc -p tsconfig.decl.json` for declarations.
- `default-*` data packages — their own `scripts/build.mjs`.
- Apps, examples — Vite app builds; they are consumers, not libraries.
