import { useState } from 'react';

import { saveFile, useActiveDocumentId, useDocument, useDocuments } from '@/components/bm-pdf-view/react/runtime';

/** Download and print the open document. */
export function usePdfDocumentActions() {
  const documents = useDocuments();
  const documentId = useActiveDocumentId();
  const name = useDocument((document) => document?.name ?? null);
  const [busy, setBusy] = useState<null | 'download' | 'print'>(null);

  const download = async (fileName?: string) => {
    if (!documentId) return;
    setBusy('download');
    try {
      const bytes = await documents.download(documentId);
      const base = fileName ?? name ?? 'document';
      saveFile(bytes, /\.pdf$/i.test(base) ? base : `${base}.pdf`, 'application/pdf');
    } finally {
      setBusy(null);
    }
  };

  const print = async () => {
    if (!documentId) return;
    setBusy('print');
    try {
      const prepared = await documents.preparePrint(documentId);
      await prepared.print();
    } finally {
      setBusy(null);
    }
  };

  return {
    canDownload: documentId !== null && documents.canDownload(documentId),
    download,
    print,
    busy,
  };
}
