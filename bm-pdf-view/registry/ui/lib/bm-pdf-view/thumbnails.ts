import { createCapabilityToken } from '@/components/bm-pdf-view/react/runtime';
import { stagePlugin, type StageCapability } from '@/components/bm-pdf-view/react/stage';

/** The thumbnails' Stage: a second lens over the same document, with its own camera. */
export const ThumbnailsToken = createCapabilityToken<StageCapability>('stage-thumbnails');

export interface ThumbnailsPluginOptions {
  /** How wide each thumbnail is, in screen px. Default 120. */
  width?: number;
}

/** Add to the viewer's `plugins` next to `stagePlugin()` to use `<PdfThumbnails>`. */
export function thumbnailsPlugin({ width = 120 }: ThumbnailsPluginOptions = {}) {
  return stagePlugin({
    id: 'stage-thumbnails',
    token: ThumbnailsToken,
    layout: 'grid',
    columns: 1,
    sizing: 'uniform',
    zoom: { pageWidth: width },
    padding: 12,
    gap: { px: 12 },
    pageFrame: { top: 0, right: 0, bottom: 18, left: 0 },
    fitAlign: { x: 'center', y: 'start' },
    responsive: [],
    scrollBehavior: 'instant',
    interaction: false,
    zoomGestures: false,
  });
}
