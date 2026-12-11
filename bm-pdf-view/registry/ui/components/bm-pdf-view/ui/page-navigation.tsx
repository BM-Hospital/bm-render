import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';

import { ToolbarButton, ToolbarGroup } from '@/components/bm-pdf-view/ui/toolbar';
import { usePdfPageNavigation } from '@/hooks/bm-pdf-view/use-pdf-page-navigation';
import { cn } from '@/lib/bm-pdf-view/utils';

/** ‹ [ 3 ] / 12 ›: previous, the page number (type one and press Enter), next. */
export function PdfPageNavigation({ className }: { className?: string }) {
  const nav = usePdfPageNavigation();
  const [draft, setDraft] = useState(String(nav.page));
  useEffect(() => setDraft(String(nav.page)), [nav.page]);
  return (
    <ToolbarGroup className={cn(className)}>
      <ToolbarButton aria-label="Previous page" onClick={nav.previous} disabled={!nav.canGoPrevious}>
        <ChevronLeft />
      </ToolbarButton>
      <input
        aria-label="Page number"
        inputMode="numeric"
        value={draft}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
        onKeyDown={(event) => {
          if (event.key === 'Enter') nav.goTo(Number(draft));
        }}
        onBlur={() => setDraft(String(nav.page))}
        className="border-input bg-background focus-visible:ring-ring/50 h-7 w-10 rounded-md border text-center text-sm tabular-nums outline-none focus-visible:ring-[3px]"
      />
      <span className="text-muted-foreground px-1 text-sm tabular-nums">/ {nav.pageCount}</span>
      <ToolbarButton aria-label="Next page" onClick={nav.next} disabled={!nav.canGoNext}>
        <ChevronRight />
      </ToolbarButton>
    </ToolbarGroup>
  );
}
