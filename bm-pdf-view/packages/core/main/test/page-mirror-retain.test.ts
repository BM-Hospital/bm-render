import { describe, expect, it, vi } from 'vitest';
import type { PageRef } from '@bm-pdf-view/engine-core/runtime';
import { createTestContext } from '../src/testing';

/**
 * `retain`: a page mirror keeps at most `max` ready pages, unloading the least
 * recently used, so a scroll through thousands of pages doesn't keep every
 * page's data. Pinned pages, pages still loading and the page just read stay.
 */

const pageRef = (n: number): PageRef => ({ kind: 'objectNumber', objectNumber: n });

function setup(max: number, pinned?: (page: PageRef) => boolean) {
  const ctx = createTestContext({ id: 'probe' });
  const load = vi.fn(async (_doc: unknown, page: PageRef) => `page ${page.objectNumber}`);
  const mirror = ctx.pageMirror<string>({
    name: 'retained',
    load,
    affected: () => null,
    retain: { max, ...(pinned ? { pinned } : {}) },
  });
  const loaded = () =>
    [1, 2, 3, 4, 5, 6].filter((n) => mirror.getStatus(pageRef(n)) === 'ready');
  return { mirror, load, loaded };
}

describe('ctx.pageMirror retain', () => {
  it('unloads the least recently used pages past max', async () => {
    const { mirror, load, loaded } = setup(2);
    await mirror.ensureLoaded(pageRef(1));
    await mirror.ensureLoaded(pageRef(2));
    expect(loaded()).toEqual([1, 2]);
    await mirror.ensureLoaded(pageRef(3));
    expect(loaded()).toEqual([2, 3]);
    expect(mirror.get(pageRef(1))).toBeUndefined();
    expect(mirror.getStatus(pageRef(1))).toBe('idle');
    // An unloaded page reads again on demand.
    await mirror.ensureLoaded(pageRef(1));
    expect(load).toHaveBeenCalledTimes(4);
    expect(mirror.get(pageRef(1))).toBe('page 1');
    expect(loaded()).toEqual([1, 3]);
  });

  it('a read of a page counts as a use', async () => {
    const { mirror, loaded } = setup(2);
    await mirror.ensureLoaded(pageRef(1));
    await mirror.ensureLoaded(pageRef(2));
    mirror.get(pageRef(1));
    await mirror.ensureLoaded(pageRef(3));
    expect(loaded()).toEqual([1, 3]);
  });

  it('keeps pinned pages, even past max', async () => {
    const pins = new Set([1, 2]);
    const { mirror, loaded } = setup(1, (page) => pins.has(page.objectNumber));
    await mirror.ensureLoaded(pageRef(1));
    await mirror.ensureLoaded(pageRef(2));
    await mirror.ensureLoaded(pageRef(3));
    // 1 and 2 pinned, 3 just read: nothing can go.
    expect(loaded()).toEqual([1, 2, 3]);
    pins.clear();
    await mirror.ensureLoaded(pageRef(4));
    expect(loaded()).toEqual([4]);
  });

  it('without retain, every loaded page stays', async () => {
    const ctx = createTestContext({ id: 'probe' });
    const mirror = ctx.pageMirror<string>({
      name: 'unbounded',
      load: async () => 'x',
      affected: () => null,
    });
    for (let n = 1; n <= 50; n++) await mirror.ensureLoaded(pageRef(n));
    expect(mirror.getStatus(pageRef(1))).toBe('ready');
  });
});
