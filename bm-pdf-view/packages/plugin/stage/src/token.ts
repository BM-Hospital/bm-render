/** The package token, created once here; `contract.ts` re-exports it and
 *  `host-contract.ts` widens it to the host capability. Additional lenses
 *  create their own token (see `StagePluginOptions`). */
import { createCapabilityToken } from '@bm-pdf-view/core';

import type { StageCapability } from './contract';

export const StageToken = createCapabilityToken<StageCapability>('stage', {
  hint: `add stagePlugin() from '@bm-pdf-view/plugin-stage' to your plugins list`,
});
