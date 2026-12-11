/**
 * The runtime's public build identity — a side-effect-free
 * subpath (`@bm-pdf-view/engine-runtime/build-id`): importing it never boots
 * the runtime, so supervisors and diagnostics can name the engine without
 * running it.
 *
 * The identity is `version:target` (e.g. `0.1.0:wasm32`). The target is
 * always `wasm32` in this build; it stays in the identity so consumers keying
 * state on it (e.g. crash quarantine) keep the same format.
 *
 * The version comes from this package's own manifest, inlined by the build
 * (a JSON import), so there is no generation step and nothing to drift, and
 * the module imports nothing from Node.
 */
import { version } from '../package.json';
import type { RuntimeTarget } from './core/platform';

export const ENGINE_RUNTIME_VERSION: string = version;

/** The runtime target this process loads. */
export function engineRuntimeTarget(): RuntimeTarget | null {
  return 'wasm32';
}

/** `version:target` — the engine identity for supervisors and journals. */
export function engineRuntimeBuildId(): string {
  return `${ENGINE_RUNTIME_VERSION}:${engineRuntimeTarget() ?? 'unknown'}`;
}
