import type { PluginContext } from '@bm-pdf-view/core';

import type { MeasurementSettings } from '../contract';
import type { MeasurementModel } from '../model';

/** The plugin context every area receives: the kernel's, typed to this plugin's state and settings. */
export type MeasurementContext = PluginContext<MeasurementModel, MeasurementSettings>;
