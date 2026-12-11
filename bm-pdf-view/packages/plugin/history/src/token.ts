/** The package token: created once here, and re-exported by `contract.ts`. */
import { createCapabilityToken } from '@bm-pdf-view/core';

import type { HistoryCapability } from './contract';

export const HistoryToken = createCapabilityToken<HistoryCapability>('history', {
  hint: "add historyPlugin() from '@bm-pdf-view/plugin-history' to your plugins list",
});
