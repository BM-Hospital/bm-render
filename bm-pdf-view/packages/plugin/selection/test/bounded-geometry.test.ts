import { describe, expect, it, vi } from 'vitest';
import {
  createKernel,
  isPluginError,
  toPageRef,
  type DocumentHandle,
  type Engine,
  type PageLayout,
} from '@bm-pdf-view/core';
import { createTextLayout, pageGeometryOf } from '@bm-pdf-view/engine-core/runtime';
import type {
  PageGeometrySnapshot,
  PageTextSnapshot,
  PdfCoordinates,
} from '@bm-pdf-view/engine-core/runtime';
import { interactionPlugin } from '@bm-pdf-view/plugin-interaction';
import { InteractionToken } from '@bm-pdf-view/plugin-interaction/contract/host';
import type { PointerSample } from '@bm-pdf-view/plugin-interaction/contract/host';
import { selectionPlugin } from '../src/selection.plugin';
import { SELECTION_DEFAULTS, SelectionToken, type SelectionConfig } from '../src/host-contract';
import { selectionState } from '../src/state';
import { pageSpaceBoxesOf } from '@bm-pdf-view/engine-core/runtime';

/** The selection's text layouts are bounded: a long scroll keeps the recent
 *  pages' layouts, not every page's, and a selection's pages always stay. */

const crop = { left: 0, bottom: 0, right: 200, top: 100 };

const glyph = (left: number, bottom: number, space = false, width = 8, height = 10) => ({
  loose: { left, bottom, right: left + width, top: bottom + height },
  ...(space ? { space: true as const } : {}),
});

/** One upright run of `count` glyphs starting at x=10, y-up row 90..100
 *  (page space: y 0..10). A space at `spaceAt` splits words. */
const simpleGeometry = (count: number, spaceAt?: number): PageGeometrySnapshot<PdfCoordinates> => ({
  runs: [
    {
      rect: { left: 10, bottom: 90, right: 10 + count * 8, top: 100 },
      start: 0,
      glyphs: Array.from({ length: count }, (_, i) => glyph(10 + i * 8, 90, i === spaceAt)),
    },
  ],
});

interface PageFixture {
  pageObjectNumber: number;
  /** In the file's coordinates; the fake engine measures it on the page, as the engine does. */
  geometry: PageGeometrySnapshot<PdfCoordinates>;
  text: PageTextSnapshot;
}

const pageA: PageFixture = {
  pageObjectNumber: 101,
  geometry: simpleGeometry(6),
  text: { text: 'Hello!', charCount: 6 },
};
// Leading non-printing char: 3 character slots, 2 text units.
const pageB: PageFixture = {
  pageObjectNumber: 102,
  geometry: simpleGeometry(3),
  text: { text: 'AB', charCount: 3, charMap: [[1, 0]] },
};
// "Hi wo": a space at slot 2 splits two words.
const pageW: PageFixture = {
  pageObjectNumber: 103,
  geometry: simpleGeometry(5, 2),
  text: { text: 'Hi wo', charCount: 5 },
};

const ALL = new Set(['doc.text.select', 'doc.text.copy']);
const SELECT_ONLY = new Set(['doc.text.select']);
const NONE = new Set<string>();

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function boot(fixtures: PageFixture[], allow = ALL, config?: SelectionConfig) {
  const pages = [...fixtures];
  const listeners = new Set<(event: unknown) => void>();
  const failing = new Set<number>();
  const geometryReads = vi.fn((pageObjectNumber: number) => {
    if (failing.has(pageObjectNumber)) return Promise.reject(new Error('read failed'));
    const page = pages.find((fixture) => fixture.pageObjectNumber === pageObjectNumber);
    return page
      ? Promise.resolve(page.geometry)
      : Promise.reject(new Error(`no geometry for ${pageObjectNumber}`));
  });
  const textReads = vi.fn((pageObjectNumber: number) => {
    const page = pages.find((fixture) => fixture.pageObjectNumber === pageObjectNumber);
    return page
      ? Promise.resolve(page.text)
      : Promise.reject(new Error(`no text for ${pageObjectNumber}`));
  });
  const layout = (rotation = 0) =>
    pages.map(
      (fixture, index) =>
        ({
          index,
          ref: toPageRef(fixture.pageObjectNumber),
          label: null,
          size: { width: 200, height: 100 },
          rotation,
          userUnit: 1,
          boxes: pageSpaceBoxesOf({
            media: { ...crop },
            crop: { ...crop },
            bleed: { ...crop },
            trim: { ...crop },
            art: { ...crop },
          }),
          pdfCropBox: { ...crop },
        }) as PageLayout,
    );
  const handle = {
    id: 'd',
    events: {
      subscribe: (listener: (event: unknown) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      lastServerSequence: () => null,
    },
    pages: {
      list: () => Promise.resolve({ pageCount: pages.length, labels: [], pages: layout() }),
    },
    security: { allows: (scope: string) => allow.has(scope) },
    page: (ref: { objectNumber: number }) => ({
      text: {
        get: () => textReads(ref.objectNumber),
        layout: () =>
          geometryReads(ref.objectNumber).then((geometry) =>
            createTextLayout(pageGeometryOf(geometry, crop)),
          ),
      },
    }),
    close: () => Promise.resolve(),
  } as unknown as DocumentHandle;
  const engine = {
    open: () => Promise.resolve(handle),
    destroy: () => Promise.resolve(),
  } as unknown as Engine;
  const emit = (event: unknown) => listeners.forEach((listener) => listener(event));

  const kernel = createKernel({
    engine,
    plugins: [interactionPlugin(), selectionPlugin(config)],
  });
  await kernel.start();
  await kernel.documents.open({ kind: 'bytes', id: 'd', bytes: new Uint8Array() });
  return {
    kernel,
    selection: kernel.capability(SelectionToken, 'd'),
    geometryReads,
    textReads,
    /** Page object numbers whose geometry reads fail. */
    failing,
    emit,
    /** Replace a page's content, as a redaction or flatten would. */
    replacePage: (fixture: PageFixture) => {
      pages.splice(
        pages.findIndex((page) => page.pageObjectNumber === fixture.pageObjectNumber),
        1,
        fixture,
      );
    },
    /** A structural edit: the registry swaps and the revision bumps. */
    removePage: (pageObjectNumber: number) => {
      pages.splice(
        pages.findIndex((page) => page.pageObjectNumber === pageObjectNumber),
        1,
      );
      emit({
        type: 'pages.deleted',
        pages: [toPageRef(pageObjectNumber)],
        layout: { pageCount: pages.length, labels: [], pages: layout() },
      });
    },
    rotateAll: () =>
      emit({
        type: 'pages.rotated',
        layout: { pageCount: pages.length, labels: [], pages: layout(90) },
      }),
  };
}


const manyPages = (count: number): PageFixture[] =>
  Array.from({ length: count }, (_, i) => ({
    pageObjectNumber: 1000 + i,
    geometry: simpleGeometry(4),
    text: { text: 'abcd', charCount: 4 },
  }));

describe('selection — bounded text layouts', () => {
  it('unloads the least recently used layouts past the bound', async () => {
    const { kernel, selection, geometryReads } = await boot(manyPages(80));
    for (let i = 0; i < 80; i++) await selection.ensureLoaded(toPageRef(1000 + i));
    const loaded = Array.from({ length: 80 }, (_, i) => selection.isLoaded(toPageRef(1000 + i)));
    const count = loaded.filter(Boolean).length;
    expect(count).toBeLessThan(80);
    expect(count).toBeGreaterThanOrEqual(16);
    expect(loaded[79]).toBe(true); // the most recent stays
    expect(loaded[0]).toBe(false); // the oldest went
    // An unloaded page reads again on demand.
    await selection.ensureLoaded(toPageRef(1000));
    expect(selection.isLoaded(toPageRef(1000))).toBe(true);
    expect(geometryReads).toHaveBeenCalledTimes(81);
    await kernel.destroy();
  });

  it('selectAll over more pages than the bound settles, reading each page once', async () => {
    const { kernel, selection, geometryReads } = await boot(manyPages(80));
    selection.selectAll();
    for (let i = 0; i < 10; i++) await settle();
    expect(geometryReads).toHaveBeenCalledTimes(80);
    expect(selection.listSelectedPages()).toHaveLength(80);
    for (let i = 0; i < 80; i++) expect(selection.isLoaded(toPageRef(1000 + i))).toBe(true);
    expect(selection.getRange()!.end).toEqual({ page: toPageRef(1079), index: 4 });
    await kernel.destroy();
  });
});
