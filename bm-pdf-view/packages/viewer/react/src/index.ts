'use client';
/**
 * @bm-pdf-view/viewer-react — the full viewer as a React component, with the
 * built-in local engine (PDFium wasm in a worker) as the default.
 *
 * ```tsx
 * import { PDFViewer } from '@bm-pdf-view/viewer-react';
 *
 * <PDFViewer src="/report.pdf" style={{ height: '100vh' }} />
 * ```
 *
 * Zero config: no `engine` prop, no bundler setup. This is the door app code
 * should use. Builds that always inject their own engine — a cloud deployment,
 * a self-hosted `@cloudpdf/server` — import `@bm-pdf-view/viewer-react/core`
 * instead, which is the same component with PDFium structurally absent.
 *
 * The component itself lives in `./component` and is engine-blind; the one
 * import below is what makes this entry the local-engine door.
 */
import '@bm-pdf-view/viewer';

import type { ViewerConfig } from '@bm-pdf-view/viewer';

import { PDFViewer as PDFViewerImpl, type PDFViewerExtras } from './parts';

export * from '@bm-pdf-view/viewer';
export * from './parts';

export type PDFViewerProps = ViewerConfig & PDFViewerExtras;

export const PDFViewer: (props: PDFViewerProps) => ReturnType<typeof PDFViewerImpl> = PDFViewerImpl;
