import type {
  AnnotationBase,
  UnsupportedAnnotation,
  PdfCoordinates,
} from '@bm-pdf-view/engine-core/runtime';
import type { PdfFunctions, PdfRuntimeMemory, Ptr } from '@bm-pdf-view/engine-runtime';

import { readAnnotString } from './annotationReadPrimitives';

/**
 * Forward-compat fallback. Captures the raw subtype code (and best-effort
 * subtype name from the dict) so debugging information survives across
 * the wire even when no per-subtype reader has been wired yet.
 */
export function readUnsupported(
  fn: PdfFunctions,
  mem: PdfRuntimeMemory,
  annotPtr: Ptr,
  base: AnnotationBase<PdfCoordinates>,
  rawSubtypeCode: number,
): UnsupportedAnnotation<PdfCoordinates> {
  const rawSubtypeName = readAnnotString(fn, mem, annotPtr, 'Subtype');
  return {
    ...base,
    subtype: 'unsupported',
    rawSubtypeCode,
    rawSubtypeName,
  };
}
