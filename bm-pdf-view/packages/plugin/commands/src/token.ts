/** The package token, created once here; `contract.ts` re-exports it and
 *  `host-contract.ts` widens it to the host capability. */
import { createCapabilityToken } from '@bm-pdf-view/core';

import type { CommandsCapability } from './contract';

export const CommandsToken = createCapabilityToken<CommandsCapability>('commands', {
  hint: `add commandsPlugin() from '@bm-pdf-view/plugin-commands' to your plugins list`,
});
