import { definePlugin } from '@bm-pdf-view/core';

import { MetadataToken } from './contract';
import { createMetadataController } from './controller';

/** Document-scoped, reactive Info-dict metadata. Takes no configuration. */
export const metadataPlugin = () =>
  definePlugin({
    id: 'metadata',
    token: MetadataToken,
    scope: 'document',
    create: createMetadataController,
  });
