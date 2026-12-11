import { PanelLeft } from 'lucide-react';
import { useRef, useState } from 'react';

import { interactionPlugin } from '@/components/bm-pdf-view/react/interaction';
import { renderPlugin } from '@/components/bm-pdf-view/react/render';
import { SearchLayer, searchPlugin } from '@/components/bm-pdf-view/react/search';
import { SelectionLayer, selectionPlugin } from '@/components/bm-pdf-view/react/selection';
import { stagePlugin } from '@/components/bm-pdf-view/react/stage';
import { PdfDownloadButton } from '@/components/bm-pdf-view/ui/download-button';
import { PdfFullscreenButton } from '@/components/bm-pdf-view/ui/fullscreen-button';
import { PdfPageNavigation } from '@/components/bm-pdf-view/ui/page-navigation';
import { PdfDocument } from '@/components/bm-pdf-view/ui/pdf-document';
import { PdfPages } from '@/components/bm-pdf-view/ui/pdf-pages';
import { PdfPrintButton } from '@/components/bm-pdf-view/ui/print-button';
import { PdfRotateButtons } from '@/components/bm-pdf-view/ui/rotate-buttons';
import { PdfSearchBar } from '@/components/bm-pdf-view/ui/search-bar';
import { PdfSidebar } from '@/components/bm-pdf-view/ui/sidebar';
import { PdfThumbnails } from '@/components/bm-pdf-view/ui/thumbnails';
import { Toolbar, ToolbarButton, ToolbarSeparator, ToolbarSpacer } from '@/components/bm-pdf-view/ui/toolbar';
import { PdfZoomControls } from '@/components/bm-pdf-view/ui/zoom-controls';
import type { PdfSource } from '@/lib/bm-pdf-view/source';
import { thumbnailsPlugin } from '@/lib/bm-pdf-view/thumbnails';
import { cn } from '@/lib/bm-pdf-view/utils';

const plugins = [
  stagePlugin({ layout: 'vertical' }),
  thumbnailsPlugin(),
  renderPlugin(),
  interactionPlugin(),
  selectionPlugin(),
  searchPlugin(),
];

export interface PdfThumbnailsViewerProps {
  src: PdfSource;
  className?: string;
}

/** A thumbnail sidebar, search, text selection, zoom, rotation, print and download. */
export function PdfThumbnailsViewer({ src, className }: PdfThumbnailsViewerProps) {
  const box = useRef<HTMLDivElement>(null);
  const [sidebar, setSidebar] = useState(true);
  return (
    <div ref={box} className={cn('bg-background flex h-full flex-col overflow-hidden rounded-lg border', className)}>
      <PdfDocument src={src} plugins={plugins} className="flex-1">
        <Toolbar>
          <ToolbarButton aria-label="Toggle thumbnails" active={sidebar} onClick={() => setSidebar(!sidebar)}>
            <PanelLeft />
          </ToolbarButton>
          <ToolbarSeparator />
          <PdfPageNavigation />
          <ToolbarSeparator />
          <PdfZoomControls fit={false} />
          <PdfRotateButtons />
          <ToolbarSpacer />
          <PdfSearchBar className="w-56" />
          <ToolbarSeparator />
          <PdfPrintButton />
          <PdfDownloadButton />
          <PdfFullscreenButton target={box} />
        </Toolbar>
        <div className="flex min-h-0 flex-1">
          <PdfSidebar open={sidebar} header="Pages" className="w-40">
            <PdfThumbnails />
          </PdfSidebar>
          <PdfPages
            layers={() => (
              <>
                <SearchLayer />
                <SelectionLayer />
              </>
            )}
          />
        </div>
      </PdfDocument>
    </div>
  );
}
