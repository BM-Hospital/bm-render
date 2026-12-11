import type { PageObjectNumber } from '@bm-pdf-view/engine-core/runtime';

/**
 * Record of one page within a `DocumentSession`. Built lazily by
 * `DocumentSession.ensurePageRegistry()`; the registry is only forced
 * to populate fully when a path that needs `pageIndex -> pageObjectNumber`
 * for the whole document is invoked (most notably a whole-document annotation list).
 *
 * Carries no `pagePtr`. Lifetime of the actual PDFium page handle is owned
 * by the `PagePtrPool`; the page record is metadata only.
 */
export interface PageRecord {
  pageObjectNumber: PageObjectNumber;
  pageIndex: number;
}
