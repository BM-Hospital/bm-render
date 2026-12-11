import type { InitialDocument, OpenInput } from '@/components/bm-pdf-view/react/runtime';

/** What a viewer can open: a URL, bytes, or a file the user picked. */
export type PdfSource = string | URL | Uint8Array | ArrayBuffer | Blob;

let nextId = 0;

/** The viewer's `initialDocuments` entry for `src`. */
export function toInitialDocument(src: PdfSource, name?: string): InitialDocument {
  const id = `pdf-${++nextId}`;
  if (typeof src === 'string' || src instanceof URL) {
    return { source: { kind: 'url', url: String(src), id }, name };
  }
  if (src instanceof Blob) {
    const source = async (): Promise<OpenInput> => ({
      kind: 'bytes',
      id,
      bytes: new Uint8Array(await src.arrayBuffer()),
    });
    return { source, name: name ?? (src instanceof File ? src.name : undefined) };
  }
  const bytes = src instanceof Uint8Array ? src : new Uint8Array(src);
  return { source: { kind: 'bytes', id, bytes }, name };
}
