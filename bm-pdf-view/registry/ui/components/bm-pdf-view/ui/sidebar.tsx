import type { HTMLAttributes, ReactNode } from 'react';

import { cn } from '@/lib/bm-pdf-view/utils';

export interface PdfSidebarProps extends HTMLAttributes<HTMLElement> {
  /** Shown or not; hidden keeps its content mounted (thumbnails keep their scroll). */
  open?: boolean;
  /** Which edge it sits on. Default `left`. */
  side?: 'left' | 'right';
  /** A title bar over the content. */
  header?: ReactNode;
}

/** A side panel for thumbnails, bookmarks or search results. Width with `className` (`w-64`). */
export function PdfSidebar({ open = true, side = 'left', header, className, children, ...props }: PdfSidebarProps) {
  return (
    <aside
      hidden={!open}
      data-side={side}
      className={cn(
        'bg-background flex w-56 shrink-0 flex-col overflow-hidden',
        side === 'left' ? 'border-r' : 'order-last border-l',
        className,
      )}
      {...props}
    >
      {header && <div className="text-muted-foreground flex h-9 shrink-0 items-center border-b px-3 text-xs font-medium tracking-wide uppercase">{header}</div>}
      {children}
    </aside>
  );
}
