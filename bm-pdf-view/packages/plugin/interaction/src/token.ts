/** The package token, created once here; `contract.ts` re-exports it and
 *  `host-contract.ts` widens it. */
import { createCapabilityToken } from '@bm-pdf-view/core';

import type { InteractionCapability } from './contract';

export const InteractionToken = createCapabilityToken<InteractionCapability>('interaction', {
  hint: `add interactionPlugin() from '@bm-pdf-view/plugin-interaction' to your plugins list`,
});
