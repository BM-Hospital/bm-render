import { describe, expect, it } from 'vitest';
import type { PageImageHandle } from '@bm-pdf-view/core';

import { resolveRenderOptions } from '../src/paint-plan';
import { RasterStore } from '../src/raster-store';
import { TileManager } from '../src/tile-manager';

/**
 * `tiles.engageSettleMs`: a page crossing the tile threshold for the first
 * time waits that long (in view) before fetching tiles, so a fast scroll past
 * zoomed pages spends no worker time on tiles nobody will see.
 */

const PAGE = { width: 612, height: 792 };
const DEEP = { desiredDeviceWidth: 4896, visibleRect: { x: 0, y: 0, width: 128, height: 128 } };

function harness(engageSettleMs: number | undefined) {
  const timers: Array<{ ms: number; fn: () => void; cancelled: boolean }> = [];
  const fetches: string[] = [];
  const advances: number[] = [];
  const resolved = resolveRenderOptions({
    tiles: { settleMs: 0, bleedPx: 0, ...(engageSettleMs === undefined ? {} : { engageSettleMs }) },
  });
  const manager = new TileManager({
    store: new RasterStore(256),
    getOptions: () => resolved,
    getPolicy: () => ({ kind: 'continuous' }) as never,
    getPageSize: () => PAGE,
    getEpoch: () => 0,
    after: (ms, fn) => {
      const timer = { ms, fn, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
    fetchTile: (_view, page, rect, scale) => {
      fetches.push(`${page}:${rect.x},${rect.y}@${scale}`);
      return new Promise<PageImageHandle>(() => {});
    },
    onAdvance: (page) => {
      advances.push(page);
    },
  });
  const plan = (page: number) =>
    manager.plan('v', page, DEEP, { includeAnnotations: true, includeFormFields: true });
  const fire = () => {
    for (const timer of timers.splice(0)) if (!timer.cancelled) timer.fn();
  };
  return { manager, plan, fire, timers, fetches, advances };
}

describe('TileManager engageSettleMs', () => {
  it('defaults to 0: the first engagement fetches at once', () => {
    expect(resolveRenderOptions({}).tiles.engageSettleMs).toBe(0);
    const h = harness(undefined);
    h.plan(1);
    expect(h.fetches).toHaveLength(4);
  });

  it('holds the first tiles until the page stayed in view for the settle time', () => {
    const h = harness(200);
    const plan = h.plan(1);
    expect(plan.engaged).toBe(true);
    expect(h.fetches).toHaveLength(0);
    expect(h.timers.map((timer) => timer.ms)).toEqual([200]);

    // Re-plans while waiting change nothing and arm no second timer.
    h.plan(1);
    h.plan(1);
    expect(h.fetches).toHaveLength(0);
    expect(h.timers.filter((timer) => !timer.cancelled)).toHaveLength(1);

    h.fire();
    expect(h.advances).toEqual([1]);
    h.plan(1);
    expect(h.fetches).toHaveLength(4);
  });

  it('a page released before the settle ends never fetches', () => {
    const h = harness(200);
    h.plan(1);
    h.manager.releasePage('v', 1);
    h.fire();
    expect(h.advances).toEqual([]);
    expect(h.fetches).toHaveLength(0);
  });
});
