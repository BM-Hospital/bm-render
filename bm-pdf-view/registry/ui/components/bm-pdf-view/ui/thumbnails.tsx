import { useEffect } from 'react';

import { RenderLayer } from '@/components/bm-pdf-view/react/render';
import { Scrollbar, Stage, useStage, useStageState } from '@/components/bm-pdf-view/react/stage';
import { ThumbnailsToken } from '@/lib/bm-pdf-view/thumbnails';
import { cn } from '@/lib/bm-pdf-view/utils';

export interface PdfThumbnailsProps {
  className?: string;
}

/**
 * A scrolling column of page thumbnails; a click goes to the page, and the column follows the
 * main view. Needs `thumbnailsPlugin()` (from `@/lib/bm-pdf-view/thumbnails`) in the plugins.
 */
export function PdfThumbnails({ className }: PdfThumbnailsProps) {
  const main = useStage();
  const thumbs = useStage(ThumbnailsToken);
  const current = useStageState((state) => state.currentPageIndex);
  useEffect(() => thumbs.reveal(current), [current, thumbs]);
  return (
    <Stage
      token={ThumbnailsToken}
      className={cn('bg-muted/40 relative min-h-0 flex-1', className)}
      overlay={<Scrollbar axis="y" />}
      pageChrome={(page) => {
        const isCurrent = page.pageIndex === current;
        return (
          <div className="absolute inset-0">
            <button
              type="button"
              aria-label={`Page ${page.pageIndex + 1}`}
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => main.goToPage(page.pageIndex)}
              className={cn(
                'absolute cursor-pointer rounded-sm border outline-none transition-shadow',
                'focus-visible:ring-ring/50 focus-visible:ring-[3px]',
                isCurrent ? 'border-primary ring-primary/30 ring-2' : 'border-border hover:border-foreground/30',
              )}
              style={{ top: page.frame.top, left: page.frame.left, right: page.frame.right, bottom: page.frame.bottom }}
            />
            <span
              className={cn(
                'absolute inset-x-0 bottom-0 text-center text-xs tabular-nums',
                isCurrent ? 'text-foreground font-medium' : 'text-muted-foreground',
              )}
              style={{ height: page.frame.bottom, lineHeight: `${page.frame.bottom}px` }}
            >
              {page.pageIndex + 1}
            </span>
          </div>
        );
      }}
    >
      {() => <RenderLayer annotations />}
    </Stage>
  );
}
