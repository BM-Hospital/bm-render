/** The package token, created once here; `contract.ts` re-exports it and
 *  `host-contract.ts` widens it to the host capability. */
import { createCapabilityToken } from '@bm-pdf-view/core';

import type { ActionsCapability } from './contract';

export const ActionsToken = createCapabilityToken<ActionsCapability>('actions', {
  hint: `add actionsPlugin() from '@bm-pdf-view/plugin-actions' to your plugins list`,
  // Without a document, an adapter's stand-in rejects these with `not-ready`, as the
  // capability would; the type asks for every member that returns a promise.
  promises: {
    execute: true,
    executeNamed: true,
    readActionTree: true,
    dispatch: true,
    runDocumentVerb: true,
    prepareClose: true,
  },
});
