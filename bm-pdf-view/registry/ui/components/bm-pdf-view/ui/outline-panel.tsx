import { ChevronRight } from 'lucide-react';

import { usePdfOutline } from '@/hooks/bm-pdf-view/use-pdf-outline';
import { cn } from '@/lib/bm-pdf-view/utils';

/** The document's bookmarks as a tree; a click goes there. Needs `outlinePlugin()`. */
export function PdfOutlinePanel({ className }: { className?: string }) {
  const outline = usePdfOutline();
  if (outline.loading) return <p className={cn('text-muted-foreground p-3 text-sm', className)}>Loading…</p>;
  if (outline.rows.length === 0)
    return <p className={cn('text-muted-foreground p-3 text-sm', className)}>This document has no bookmarks.</p>;
  return (
    <ul role="tree" aria-label="Bookmarks" className={cn('overflow-auto p-1 text-sm', className)}>
      {outline.rows.map((row) => (
        <li
          key={String(row.item.ref)}
          role="treeitem"
          aria-level={row.depth + 1}
          aria-expanded={row.hasChildren ? row.expanded : undefined}
          aria-current={outline.isCurrent(row) ? 'location' : undefined}
          className={cn(
            'hover:bg-accent hover:text-accent-foreground flex items-center rounded-md',
            outline.isCurrent(row) && 'bg-accent text-accent-foreground font-medium',
          )}
          style={{ paddingLeft: row.depth * 12 }}
        >
          <button
            type="button"
            aria-label={row.expanded ? 'Collapse' : 'Expand'}
            onClick={() => outline.toggle(row)}
            className={cn('text-muted-foreground flex size-6 shrink-0 items-center justify-center', !row.hasChildren && 'invisible')}
          >
            <ChevronRight className={cn('size-3.5 transition-transform', row.expanded && 'rotate-90')} />
          </button>
          <button type="button" onClick={() => outline.open(row)} className="min-w-0 flex-1 truncate py-1 pr-2 text-left">
            {row.item.title || 'Untitled'}
          </button>
        </li>
      ))}
    </ul>
  );
}
