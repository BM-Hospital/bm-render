/**
 * Render-ahead for the Stage: the pictures of the pages just past the edge of
 * the view, fetched before they scroll in.
 *
 * A Stage mounts a page only once it is in the viewport, so a page's picture
 * could not start rendering before it was already on screen: while scrolling
 * every page arrived blank and stayed so for a whole render. The page's base
 * layer (`<RenderLayer>`) knows how its pictures are asked for (the parts it
 * draws, its view); the Stage knows which pages come next. They meet here, by
 * document and view, without either importing the other's plugin: the layer
 * provides a {@link Prefetcher}, the Stage calls it for the pages ahead and
 * aborts what falls out of the window. A prefetched picture lands in the
 * render plugin's raster store under the key the page's layer asks for, so
 * the page paints from it the moment it mounts.
 */
import type { PageRef } from '@bm-pdf-view/core';

/** Fetch `page`'s base picture at `scale` (device px per point) into the cache; stop on `signal`. */
export type Prefetcher = (page: PageRef, scale: number, signal: AbortSignal) => void;

const prefetchers = new Map<string, { prefetch: Prefetcher; refs: number }>();
const keyOf = (documentId: string, view: string): string => `${documentId}\u0000${view}`;

/**
 * Provide the prefetcher of a document's view. Every page's layer provides
 * one (they are alike); the latest is used, and it stays until the last
 * provider leaves. Returns the release.
 */
export function providePrefetcher(
  documentId: string,
  view: string,
  prefetch: Prefetcher,
): () => void {
  const key = keyOf(documentId, view);
  const entry = prefetchers.get(key);
  if (entry) {
    entry.prefetch = prefetch;
    entry.refs += 1;
  } else {
    prefetchers.set(key, { prefetch, refs: 1 });
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = prefetchers.get(key);
    if (!current) return;
    current.refs -= 1;
    if (current.refs <= 0) prefetchers.delete(key);
  };
}

/** The prefetcher of a document's view, if a page layer there provides one. */
export function prefetcherOf(documentId: string, view: string): Prefetcher | undefined {
  return prefetchers.get(keyOf(documentId, view))?.prefetch;
}

/** How many pages past the view's leading edge are fetched ahead, and past the trailing edge. */
export const PREFETCH_AHEAD = 4;
export const PREFETCH_BEHIND = 1;

/**
 * The page indexes to fetch ahead of a view showing `first..last` (inclusive)
 * of `pageCount` pages, moving in `direction` (1 down/right, -1 up/left, 0 at rest):
 * {@link PREFETCH_AHEAD} pages in the direction of travel and
 * {@link PREFETCH_BEHIND} against it (at rest, half the lead each way). Nearest first.
 */
export function prefetchIndexes(
  first: number,
  last: number,
  pageCount: number,
  direction: -1 | 0 | 1,
): number[] {
  const after = direction === 0 ? Math.ceil(PREFETCH_AHEAD / 2) : direction > 0 ? PREFETCH_AHEAD : PREFETCH_BEHIND;
  const before = direction === 0 ? Math.ceil(PREFETCH_AHEAD / 2) : direction > 0 ? PREFETCH_BEHIND : PREFETCH_AHEAD;
  const out: number[] = [];
  for (let step = 1; step <= Math.max(after, before); step++) {
    if (step <= after && last + step < pageCount) out.push(last + step);
    if (step <= before && first - step >= 0) out.push(first - step);
  }
  return out;
}
