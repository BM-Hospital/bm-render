import { useOutline, useOutlineState } from '@/components/bm-pdf-view/react/outline';

/** The document's bookmarks as tree rows, and what a click on one does. */
export function usePdfOutline() {
  const outline = useOutline();
  const { rows, current, status } = useOutlineState((state) => ({
    rows: state.rows,
    current: state.current,
    status: state.status,
  }));
  return {
    /** Every row whose parents are expanded, depth first: `{ item, depth, hasChildren, expanded }`. */
    rows,
    status,
    loading: status === 'idle' || status === 'loading',
    isCurrent: (row: (typeof rows)[number]) => current !== null && row.item.ref === current,
    toggle: (row: (typeof rows)[number]) => outline.toggle(row.item.ref),
    /** Go where the bookmark points. */
    open: (row: (typeof rows)[number]) => outline.activate(row.item.ref),
    expandAll: () => outline.expandAll(),
    collapseAll: () => outline.collapseAll(),
  };
}
