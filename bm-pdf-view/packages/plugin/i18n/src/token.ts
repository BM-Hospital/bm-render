/** The package token, created once here and re-exported by `contract.ts`. */
import { createCapabilityToken } from '@bm-pdf-view/core';

import type { I18nCapability } from './contract';

export const I18nToken = createCapabilityToken<I18nCapability>('i18n', {
  hint: `add i18nPlugin() from '@bm-pdf-view/plugin-i18n' to your plugins list`,
});
