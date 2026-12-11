import { definePlugin } from '@bm-pdf-view/core';
import { AnnotationToken } from '@bm-pdf-view/plugin-annotation/contract/host';
import { InteractionToken } from '@bm-pdf-view/plugin-interaction/contract';

import { MEASUREMENT_DEFAULTS, MeasurementToken, type MeasurementConfig } from './contract';
import { createMeasurementController } from './controller';
import { initialMeasurementModel } from './model';

/**
 * Page scale, calibration and measurement readouts, document-scoped. The
 * annotation plugin owns the measurement annotations; this plugin owns the
 * page's viewports (the scale), keeps the annotation plugin's measure in step,
 * and turns the calibrate tool's drafts into scale requests. `config` is the
 * settings the app registers, over {@link MEASUREMENT_DEFAULTS}.
 */
export const measurementPlugin = (config?: MeasurementConfig) =>
  definePlugin({
    id: 'measurement',
    scope: 'document',
    token: MeasurementToken,
    requires: [AnnotationToken, InteractionToken],
    state: initialMeasurementModel,
    // A scale is one value: a change replaces it, never merges into it.
    settings: { defaults: MEASUREMENT_DEFAULTS, registered: config, whole: ['defaultScale'] },
    create: createMeasurementController,
  });
