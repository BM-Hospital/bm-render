/**
 * The ONE place an engine is chosen. Everything else in the app is engine-agnostic
 * — it only speaks the @bm-pdf-view/engine-core `Engine` contract, so swapping the
 * implementation here changes nothing above it.
 *
 * This example uses the local engine only: @bm-pdf-view/engine runs PDFium wasm
 * in a Worker thread (real rendering, no server).
 */
import type { Engine, OpenInput } from 'bm-pdf-view/core';
import type { InitialDocument } from '@bm-pdf-view/react';
import { localEngine } from 'bm-pdf-view/engine';

export type EngineMode = 'local';

export const engineMode: EngineMode = 'local';

const DROID_FALLBACK_FONT = {
  key: 'droid-sans-fallback-full',
  familyName: 'Droid Sans Fallback',
  url: `${import.meta.env.BASE_URL}DroidSansFallbackFull.ttf`,
} as const;

/**
 * Construct the engine. Everything above it is engine-agnostic.
 *
 * Construction is synchronous and inert — no worker, no WASM until first use —
 * so calling this is free. Ownership follows how you hand it to the Viewer:
 * pass the THUNK (`engine={selectedEngine}`) and the Viewer owns the engine it
 * creates (destroyed on unmount); call it yourself and pass the INSTANCE to
 * share one caller-owned engine.
 */
export function selectedEngine(): Engine {
  // Local wasm engine in the default worker, CJK fallback font registered at boot.
  return localEngine({ fallbackFonts: [DROID_FALLBACK_FONT] });
}

/** A live caller-owned instance (LayerLab / bootstrap use this). */
export function createEngine(): Engine {
  return selectedEngine();
}

// Sample documents shipped in /public.
export const SAMPLES: ReadonlyArray<{ id: string; name: string; url: string }> = [
  { id: 'ebook', name: 'Ebook', url: '/ebook.pdf' },
  { id: 'ebook1', name: 'Ebook Annotated', url: '/ebook-annotated.pdf' },
  { id: 'ebook2', name: 'Ebook Rotated', url: '/ebook-rotated.pdf' },
  { id: 'mixed sizes', name: 'Mixed Sizes', url: '/mixed_page_sizes_test.pdf' },
  { id: 'report', name: 'Whitepaper', url: '/report.pdf' },
  { id: 'manual', name: 'Manual', url: '/manual.pdf' },
  { id: 'form-sample', name: 'Form (fields)', url: '/form-sample.pdf' },
  { id: 'form-listbox', name: 'Form (listbox)', url: '/form-listbox.pdf' },
];

export const fetchBytes = async (url: string): Promise<Uint8Array> =>
  fetch(url).then(async (response) => {
    if (!response.ok) {
      throw new Error(`failed to fetch ${url}: ${response.status} ${response.statusText}`);
    }
    return new Uint8Array(await response.arrayBuffer());
  });

export async function loadInitialDocuments(): Promise<InitialDocument[]> {
  return Promise.all(
    SAMPLES.map(async ({ id, name, url }) => ({
      source: { kind: 'bytes', id, bytes: await fetchBytes(url) } as OpenInput,
      name,
    })),
  );
}

export interface Boot {
  engine: Engine;
  documents: InitialDocument[];
}

export async function bootstrap(): Promise<Boot> {
  const engine = createEngine();
  const documents = await loadInitialDocuments();
  return { engine, documents };
}

let untitledSeq = 0;
export async function newDocument(): Promise<InitialDocument> {
  untitledSeq += 1;
  const id = `untitled-${untitledSeq}-${Math.round(performance.now())}`;
  const source: OpenInput = { kind: 'bytes', id, bytes: await fetchBytes('/manual.pdf') };
  return { source, name: `Untitled ${untitledSeq}` };
}
