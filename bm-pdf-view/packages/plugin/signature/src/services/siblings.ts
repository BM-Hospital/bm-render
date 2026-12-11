/**
 * The sibling planes: the form plugin (required; its host lens, for the day of signing that
 * `finish()` writes), the stamp and annotation plugins (optional).
 */
import { AnnotationToken } from '@bm-pdf-view/plugin-annotation/contract';
import { FormToken } from '@bm-pdf-view/plugin-form/contract/host';
import { StampToken } from '@bm-pdf-view/plugin-stamp/contract';

import type { SignatureContext } from './context';

export function resolveSiblings(ctx: SignatureContext) {
  return {
    form: ctx.get(FormToken),
    stamp: () => ctx.tryGet(StampToken),
    annotation: () => ctx.tryGet(AnnotationToken),
  };
}
export type SignatureSiblings = ReturnType<typeof resolveSiblings>;
