import { renderPlugin } from '@/components/bm-pdf-view/react/render';
import { stagePlugin } from '@/components/bm-pdf-view/react/stage';
import { PdfDocument } from '@/components/bm-pdf-view/ui/pdf-document';
import { PdfPages } from '@/components/bm-pdf-view/ui/pdf-pages';
import { PdfPageNavigation } from '@/components/bm-pdf-view/ui/page-navigation';
import { Toolbar, ToolbarSpacer } from '@/components/bm-pdf-view/ui/toolbar';
import { PdfZoomControls } from '@/components/bm-pdf-view/ui/zoom-controls';
import type { PdfSource } from '@/lib/bm-pdf-view/source';
import { cn } from '@/lib/bm-pdf-view/utils';

// Read once by the viewer: made at module scope.
const plugins = [stagePlugin({ layout: 'vertical' }), renderPlugin()];

export interface PdfViewerMinimalProps {
  src: PdfSource;
  className?: string;
}

/** Pages, zoom and page navigation: the smallest useful viewer. Edit freely, it is your code. */
export function PdfViewerMinimal({ src, className }: PdfViewerMinimalProps) {
  return (
    <PdfDocument src={src} plugins={plugins} className={cn('bg-background h-full rounded-lg border', className)}>
      <Toolbar>
        <PdfPageNavigation />
        <ToolbarSpacer />
        <PdfZoomControls />
      </Toolbar>
      <PdfPages />
    </PdfDocument>
  );
}
