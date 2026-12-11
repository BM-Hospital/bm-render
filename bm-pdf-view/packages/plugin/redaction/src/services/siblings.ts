/** The sibling plugins: annotation (required, host lens), selection and search (optional). */
import { AnnotationToken } from '@bm-pdf-view/plugin-annotation/contract/host';
import { SearchToken } from '@bm-pdf-view/plugin-search/contract';
import { SelectionToken } from '@bm-pdf-view/plugin-selection/contract';

import type { RedactionContext } from './context';

export function resolveSiblings(ctx: RedactionContext) {
  return {
    annotation: ctx.get(AnnotationToken),
    selection: () => ctx.tryGet(SelectionToken),
    search: () => ctx.tryGet(SearchToken),
  };
}
export type RedactionSiblings = ReturnType<typeof resolveSiblings>;
