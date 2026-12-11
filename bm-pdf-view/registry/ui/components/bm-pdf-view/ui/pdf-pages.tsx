import type { CSSProperties, ReactNode } from 'react';

import type { PageContextValue } from '@/components/bm-pdf-view/react/runtime';
import { RenderLayer } from '@/components/bm-pdf-view/react/render';
import { Scrollbar, Stage } from '@/components/bm-pdf-view/react/stage';
import { cn } from '@/lib/bm-pdf-view/utils';

export interface PdfPagesProps {
  /** More layers on each page, above its picture: `(page) => <SearchLayer />`. */
  layers?: (page: PageContextValue) => ReactNode;
  /** UI over the pages (not on a page), e.g. floating controls. */
  overlay?: ReactNode;
  /** Show the overlay scrollbar. Default true. */
  scrollbar?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * The document's pages: a virtualized, scrolling, zoomable view (only the pages on screen are
 * rendered). Needs `stagePlugin()` and `renderPlugin()`. Fills its parent: give it a height.
 */
export function PdfPages({ layers, overlay, scrollbar = true, className, style }: PdfPagesProps) {
  return (
    <Stage
      className={cn('bg-pdf-canvas relative min-h-0 flex-1', className)}
      style={style}
      overlay={
        <>
          {scrollbar && <Scrollbar axis="y" />}
          {overlay}
        </>
      }
    >
      {(page) => (
        <>
          <RenderLayer />
          {layers?.(page)}
        </>
      )}
    </Stage>
  );
}
