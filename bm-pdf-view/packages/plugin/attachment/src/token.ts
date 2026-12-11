/** The package token, created once here; `contract.ts` re-exports it. */
import { createCapabilityToken } from '@bm-pdf-view/core';

import type { AttachmentCapability } from './contract';

export const AttachmentToken = createCapabilityToken<AttachmentCapability>('attachment', {
  hint: "add attachmentPlugin() from '@bm-pdf-view/plugin-attachment' to your plugins list",
  // Without a document, an adapter's stand-in rejects these with `not-ready`, as the
  // capability would; the type asks for every member that returns a promise.
  promises: {
    ensureLoaded: true,
    refresh: true,
    create: true,
    delete: true,
    download: true,
  },
});
