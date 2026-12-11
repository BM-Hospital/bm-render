/**
 * @bm-pdf-view/engine-core - zod-free shared domain surface.
 *
 * Runtime implementations import engine handles, promises, and worker protocol
 * from `@bm-pdf-view/engine-core/runtime`.
 * Import schema-backed HTTP contracts from `@bm-pdf-view/engine-core/wire`, and
 * the engine's own write checks and import planners, built with zod, from
 * `@bm-pdf-view/engine-core/validation`.
 * Import test conformance helpers from `@bm-pdf-view/engine-core/conformance`.
 */

export * from './shared';
