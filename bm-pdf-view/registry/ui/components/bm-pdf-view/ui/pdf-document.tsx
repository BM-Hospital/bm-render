import { useState, type ReactNode } from 'react';

import { DocumentGate, Viewer, type AnyPlugin, type Engine, type EngineFactory } from '@/components/bm-pdf-view/react/runtime';
import { sharedEngine } from '@/lib/bm-pdf-view/engine';
import { toInitialDocument, type PdfSource } from '@/lib/bm-pdf-view/source';
import { cn } from '@/lib/bm-pdf-view/utils';

export interface PdfDocumentProps {
  /** The PDF: a URL, bytes or a File. Read once; give the component a new `key` to open another. */
  src: PdfSource;
  /** The document's name (downloads, tabs). */
  name?: string;
  /**
   * The plugins: `stagePlugin()` and `renderPlugin()` at least, and one per feature you add. Read
   * once, so make the array at module scope (or in `useState`).
   */
  plugins: AnyPlugin[];
  /** Default: one shared local engine, PDFium in a Web Worker. */
  engine?: Engine | EngineFactory;
  /** Shown while the document opens. */
  fallback?: ReactNode;
  /** Shown when it can't be opened. */
  error?: (message: string) => ReactNode;
  className?: string;
  children?: ReactNode;
}

/** Opens one PDF and renders `children` once it is ready: the root of a viewer you compose. */
export function PdfDocument({ src, name, plugins, engine, fallback, error, className, children }: PdfDocumentProps) {
  // Init-only, like <Viewer>: the first values win.
  const [initial] = useState(() => [toInitialDocument(src, name)]);
  const [resolvedEngine] = useState(() => engine ?? sharedEngine());
  const loading = fallback ?? (
    <div className="text-muted-foreground flex h-full items-center justify-center text-sm">Loading…</div>
  );
  return (
    <div className={cn('relative flex min-h-0 flex-col overflow-hidden', className)}>
      <Viewer engine={resolvedEngine} plugins={plugins} initialDocuments={initial} fallback={loading}>
        <DocumentGate
          fallback={loading}
          error={(document) =>
            error ? (
              error(document.error.message ?? 'The document could not be opened.')
            ) : (
              <div role="alert" className="text-destructive flex h-full items-center justify-center p-4 text-sm">
                {document.error.message ?? 'The document could not be opened.'}
              </div>
            )
          }
        >
          {children}
        </DocumentGate>
      </Viewer>
    </div>
  );
}
