import { Maximize, Minimize } from 'lucide-react';
import type { RefObject } from 'react';

import { ToolbarButton } from '@/components/bm-pdf-view/ui/toolbar';
import { useFullscreen } from '@/hooks/bm-pdf-view/use-fullscreen';

/** Show `target` (the viewer's box) fullscreen, and back. */
export function PdfFullscreenButton({ target, className }: { target: RefObject<HTMLElement | null>; className?: string }) {
  const fullscreen = useFullscreen(target);
  if (!fullscreen.supported) return null;
  return (
    <ToolbarButton
      className={className}
      aria-label={fullscreen.isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
      onClick={() => void fullscreen.toggle()}
    >
      {fullscreen.isFullscreen ? <Minimize /> : <Maximize />}
    </ToolbarButton>
  );
}
