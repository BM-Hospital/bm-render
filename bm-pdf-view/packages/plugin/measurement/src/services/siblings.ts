/** The sibling plugins: annotation (host lens) and the interaction hub. */
import { AnnotationToken } from '@bm-pdf-view/plugin-annotation/contract/host';
import { InteractionToken } from '@bm-pdf-view/plugin-interaction/contract';

import type { MeasurementContext } from './context';

export function resolveSiblings(ctx: MeasurementContext) {
  return { annotation: ctx.get(AnnotationToken), interaction: ctx.get(InteractionToken) };
}
export type MeasurementSiblings = ReturnType<typeof resolveSiblings>;
