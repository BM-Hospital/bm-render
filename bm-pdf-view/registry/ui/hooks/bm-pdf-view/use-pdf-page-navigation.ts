import { useStage, useStageState } from '@/components/bm-pdf-view/react/stage';

/** The current page of the nearest `<Stage>`, numbered from 1, and the ways to move. */
export function usePdfPageNavigation() {
  const stage = useStage();
  const { currentPageIndex, pageCount } = useStageState((state) => ({
    currentPageIndex: state.currentPageIndex,
    pageCount: state.pageCount,
  }));
  return {
    /** The page people read, from 1. */
    page: pageCount === 0 ? 0 : currentPageIndex + 1,
    pageCount,
    canGoPrevious: currentPageIndex > 0,
    canGoNext: currentPageIndex < pageCount - 1,
    previous: () => stage.previousPage(),
    next: () => stage.nextPage(),
    first: () => stage.goToFirstPage(),
    last: () => stage.goToLastPage(),
    /** Go to page `page`, from 1 (clamped to the document). */
    goTo: (page: number) => {
      if (pageCount === 0 || !Number.isFinite(page)) return;
      stage.goToPage(Math.min(Math.max(Math.round(page), 1), pageCount) - 1);
    },
  };
}
