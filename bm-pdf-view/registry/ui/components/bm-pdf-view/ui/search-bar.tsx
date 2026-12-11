import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';

import { ToolbarButton } from '@/components/bm-pdf-view/ui/toolbar';
import { usePdfSearch, type UsePdfSearchOptions } from '@/hooks/bm-pdf-view/use-pdf-search';
import { cn } from '@/lib/bm-pdf-view/utils';

export interface PdfSearchBarProps extends UsePdfSearchOptions {
  className?: string;
  placeholder?: string;
  autoFocus?: boolean;
}

/**
 * Find in the document: type, then Enter / Shift+Enter (or the arrows) for the next and previous
 * match. Needs `searchPlugin()`; put `<SearchLayer />` (from `pdf-search`) in the pages' layers to
 * highlight the matches.
 */
export function PdfSearchBar({ className, placeholder = 'Search', autoFocus, ...options }: PdfSearchBarProps) {
  const search = usePdfSearch(options);
  return (
    <div
      role="search"
      className={cn(
        'border-input bg-background focus-within:ring-ring/50 flex h-8 items-center gap-1 rounded-md border pl-2 focus-within:ring-[3px]',
        className,
      )}
    >
      <Search className="text-muted-foreground size-4 shrink-0" aria-hidden />
      <input
        type="search"
        aria-label="Search the document"
        placeholder={placeholder}
        autoFocus={autoFocus}
        value={search.query}
        onChange={(event) => search.setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            if (search.hitCount === 0) search.submit();
            else if (event.shiftKey) search.previous();
            else search.next();
          } else if (event.key === 'Escape') search.clear();
        }}
        className="placeholder:text-muted-foreground h-full min-w-0 flex-1 bg-transparent text-sm outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {search.query && (
        <span className="text-muted-foreground text-xs whitespace-nowrap tabular-nums" aria-live="polite">
          {search.searching && search.hitCount === 0 ? '…' : `${search.activeHit}/${search.hitCount}`}
        </span>
      )}
      <ToolbarButton className="h-7 min-w-7" aria-label="Previous match" onClick={search.previous} disabled={search.hitCount === 0}>
        <ChevronUp />
      </ToolbarButton>
      <ToolbarButton className="h-7 min-w-7" aria-label="Next match" onClick={search.next} disabled={search.hitCount === 0}>
        <ChevronDown />
      </ToolbarButton>
      {search.query && (
        <ToolbarButton className="h-7 min-w-7" aria-label="Clear search" onClick={search.clear}>
          <X />
        </ToolbarButton>
      )}
    </div>
  );
}
