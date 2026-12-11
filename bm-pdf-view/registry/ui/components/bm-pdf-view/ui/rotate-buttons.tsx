import { RotateCcw, RotateCw } from 'lucide-react';

import { ToolbarButton, ToolbarGroup } from '@/components/bm-pdf-view/ui/toolbar';
import { usePdfRotation } from '@/hooks/bm-pdf-view/use-pdf-rotation';

/** Rotate the view a quarter turn either way (the file is not changed). */
export function PdfRotateButtons({ className }: { className?: string }) {
  const rotation = usePdfRotation();
  return (
    <ToolbarGroup className={className}>
      <ToolbarButton aria-label="Rotate counterclockwise" onClick={rotation.rotateCounterClockwise}>
        <RotateCcw />
      </ToolbarButton>
      <ToolbarButton aria-label="Rotate clockwise" onClick={rotation.rotateClockwise}>
        <RotateCw />
      </ToolbarButton>
    </ToolbarGroup>
  );
}
