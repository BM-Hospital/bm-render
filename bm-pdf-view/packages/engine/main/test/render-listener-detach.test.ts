/**
 * A finished render leaves no abort listener behind: a listener on a signal
 * that outlives the render (the caller's, or a cached picture's) would keep
 * the render's submission and raw raster alive, as long as the picture is
 * cached. In the viewer that was 4 MB of raw pixels pinned per cached page.
 */
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { CROP_OFFSET_PDF } from '@bm-pdf-view/engine-core/conformance';
import { createLocalEngine } from '../src/index';

type Listener = EventListenerOrEventListenerObject;
const live = new Map<AbortSignal, Set<Listener>>();
const fromRender = new WeakSet<Listener>();
const add = AbortSignal.prototype.addEventListener;
const remove = AbortSignal.prototype.removeEventListener;

beforeEach(() => {
  live.clear();
  AbortSignal.prototype.addEventListener = function (
    this: AbortSignal,
    type: string,
    listener: Listener | null,
    options?: AddEventListenerOptions | boolean,
  ) {
    if (type === 'abort' && listener) {
      let set = live.get(this);
      if (!set) live.set(this, (set = new Set()));
      set.add(listener);
      // The frame that called addEventListener (frame 0 is this patch).
      const caller = new Error().stack?.split('\n')[2] ?? '';
      if (caller.includes('LocalPageRenderService')) fromRender.add(listener);
    }
    return add.call(this, type, listener as Listener, options);
  } as typeof add;
  AbortSignal.prototype.removeEventListener = function (
    this: AbortSignal,
    type: string,
    listener: Listener | null,
    options?: EventListenerOptions | boolean,
  ) {
    if (type === 'abort' && listener) live.get(this)?.delete(listener);
    return remove.call(this, type, listener as Listener, options);
  } as typeof remove;
});

afterEach(() => {
  AbortSignal.prototype.addEventListener = add;
  AbortSignal.prototype.removeEventListener = remove;
});

/** Live abort listeners added by the render service (raw()'s and image()'s own). */
const renderListeners = () =>
  [...live.values()]
    .flatMap((set) => [...set])
    .filter((listener) => fromRender.has(listener)).length;

describe('render abort listeners', () => {
  test.each(['raw', 'image'] as const)('render.%s leaves no abort listener once settled', async (kind) => {
    const engine = await createLocalEngine({ runtime: { prefer: 'wasm' } });
    try {
      const doc = await engine.open({ kind: 'bytes', id: `detach-${kind}`, bytes: CROP_OFFSET_PDF.slice() });
      const { pages } = await doc.pages.list();
      const page = doc.page(pages[0]!.ref);
      const options = { viewport: { kind: 'width', width: 64 } } as const;
      const render = () =>
        kind === 'raw' ? page.render.raw(options) : page.render.image({ format: 'bmp', ...options });
      live.clear();
      for (let i = 0; i < 3; i++) await render();
      expect(renderListeners()).toBe(0);
      // While a render is in flight its listener is there; it goes when the render ends.
      const pending = render();
      await Promise.resolve();
      await Promise.resolve();
      expect(renderListeners()).toBeGreaterThan(0);
      await pending;
      expect(renderListeners()).toBe(0);
    } finally {
      await engine.destroy();
    }
  });
});
