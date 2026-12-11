import { Minus, Plus } from 'lucide-react';

import { ToolbarButton, ToolbarGroup } from '@/components/bm-pdf-view/ui/toolbar';
import { usePdfZoom } from '@/hooks/bm-pdf-view/use-pdf-zoom';
import { cn } from '@/lib/bm-pdf-view/utils';

export interface PdfZoomControlsProps {
  className?: string;
  /** Show "Fit width" and "Fit page". Default true. */
  fit?: boolean;
}

/** − 100 % +, and the fit buttons. Clicking the percentage resets to 100 %. */
export function PdfZoomControls({ className, fit = true }: PdfZoomControlsProps) {
  const zoom = usePdfZoom();
  return (
    <ToolbarGroup className={cn(className)}>
      <ToolbarButton aria-label="Zoom out" onClick={zoom.zoomOut} disabled={!zoom.canZoomOut}>
        <Minus />
      </ToolbarButton>
      <ToolbarButton aria-label="Reset zoom" className="w-14 tabular-nums" onClick={() => zoom.setZoom(1)}>
        {zoom.percent}%
      </ToolbarButton>
      <ToolbarButton aria-label="Zoom in" onClick={zoom.zoomIn} disabled={!zoom.canZoomIn}>
        <Plus />
      </ToolbarButton>
      {fit && (
        <>
          <ToolbarButton active={zoom.zoomMode === 'fit-width'} onClick={zoom.fitWidth}>
            Fit width
          </ToolbarButton>
          <ToolbarButton active={zoom.zoomMode === 'fit-page'} onClick={zoom.fitPage}>
            Fit page
          </ToolbarButton>
        </>
      )}
    </ToolbarGroup>
  );
}
