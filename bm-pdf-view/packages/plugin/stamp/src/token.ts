/** The package token, created once here and re-exported by `contract.ts`. */
import { createCapabilityToken } from '@bm-pdf-view/core';

import type { StampCapability } from './contract';

export const StampToken = createCapabilityToken<StampCapability>('stamp', {
  hint: `add stampPlugin() from '@bm-pdf-view/plugin-stamp' to your plugins list`,
});
