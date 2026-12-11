import { describe, expect, it } from 'vitest';
import {
  PREFETCH_AHEAD,
  PREFETCH_BEHIND,
  prefetchIndexes,
  prefetcherOf,
  providePrefetcher,
} from '../src/prefetch';

describe('prefetchIndexes', () => {
  it('leads in the direction of travel, nearest first', () => {
    expect(PREFETCH_AHEAD).toBe(4);
    expect(PREFETCH_BEHIND).toBe(1);
    expect(prefetchIndexes(10, 11, 100, 1)).toEqual([12, 9, 13, 14, 15]);
    expect(prefetchIndexes(10, 11, 100, -1)).toEqual([12, 9, 8, 7, 6]);
  });

  it('splits the lead both ways at rest', () => {
    expect(prefetchIndexes(10, 10, 100, 0)).toEqual([11, 9, 12, 8]);
  });

  it('stays inside the document', () => {
    expect(prefetchIndexes(0, 1, 4, 1)).toEqual([2, 3]);
    expect(prefetchIndexes(0, 3, 4, -1)).toEqual([]);
    expect(prefetchIndexes(98, 99, 100, 1)).toEqual([97]);
  });
});

describe('providePrefetcher', () => {
  it('keeps the latest prefetcher of a view until its last provider leaves', () => {
    const a = () => {};
    const b = () => {};
    const releaseA = providePrefetcher('doc', 'main', a);
    const releaseB = providePrefetcher('doc', 'main', b);
    expect(prefetcherOf('doc', 'main')).toBe(b);
    expect(prefetcherOf('doc', 'other')).toBeUndefined();
    releaseB();
    releaseB(); // a second release is a no-op
    expect(prefetcherOf('doc', 'main')).toBe(b);
    releaseA();
    expect(prefetcherOf('doc', 'main')).toBeUndefined();
  });
});
