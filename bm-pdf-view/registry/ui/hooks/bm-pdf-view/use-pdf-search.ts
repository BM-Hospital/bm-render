import { useCallback, useEffect, useRef, useState } from 'react';

import { useSearch, useSearchState } from '@/components/bm-pdf-view/react/search';

export interface UsePdfSearchOptions {
  /** Wait this long after the last keystroke before searching, in ms. Default 250. */
  debounceMs?: number;
  matchCase?: boolean;
  wholeWord?: boolean;
}

/** Text search over the document: the query, the hits, and moving between them. */
export function usePdfSearch({ debounceMs = 250, matchCase, wholeWord }: UsePdfSearchOptions = {}) {
  const search = useSearch();
  const state = useSearchState((s) => ({
    status: s.status,
    hitCount: s.hitCount,
    activeHitIndex: s.activeHitIndex,
  }));
  const [query, setQueryText] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const run = useCallback(
    (text: string) => {
      if (!text.trim()) {
        search.clear();
        return;
      }
      search
        .search({ text, matchCase, wholeWord })
        .then(() => search.revealActiveHit())
        .catch(() => {});
    },
    [search, matchCase, wholeWord],
  );

  const setQuery = useCallback(
    (text: string) => {
      setQueryText(text);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => run(text), debounceMs);
    },
    [run, debounceMs],
  );

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return {
    query,
    setQuery,
    /** Search now, without waiting for the debounce (on Enter). */
    submit: () => run(query),
    status: state.status,
    searching: state.status === 'searching',
    hitCount: state.hitCount,
    /** The active hit, from 1; 0 with none. */
    activeHit: state.activeHitIndex + 1,
    next: () => search.nextHit(),
    previous: () => search.previousHit(),
    clear: () => {
      setQueryText('');
      search.clear();
    },
  };
}
