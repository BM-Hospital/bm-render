import {
  assertAnnotationResources,
  type AnnotationDraft,
  type WireAnnotationResources,
  type PdfCoordinates,
} from '@bm-pdf-view/engine-core/runtime';
import { pdfResolveAnnotationDraft } from '@bm-pdf-view/engine-core/validation';

import type { AnnotationWriteContext } from '../write/annotationWriteContext';
import { preflightDraft } from '../write/annotationWriterRegistry';

/**
 * Everything a create checks before its first write, and the draft as it
 * is written. `create` and `import` share it, so an item imports exactly
 * when the same create would succeed.
 */
export function prepareCreate(
  draft: AnnotationDraft<PdfCoordinates>,
  resources: WireAnnotationResources | undefined,
  ctx: AnnotationWriteContext,
): AnnotationDraft<PdfCoordinates> {
  // What the draft means, stated whole and checked against its kind: the
  // resolution a viewer's pending create shares (`annotationOfDraft`), which
  // runs it without schema validation. A change set carries `reply` and a
  // popup's `parent` beside the draft.
  const resolved = pdfResolveAnnotationDraft(draft, {
    linked: ['reply', 'parent'],
    describeFont: ctx.describeFont,
  });
  assertAnnotationResources(resolved.subtype, resources, 'create');
  preflightDraft(resolved, ctx);
  return resolved;
}
