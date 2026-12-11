/**
 * The Measure bar's scale button: the current page's drawing scale, which opens and closes the
 * measurement panel. Drawn as every bar button is (the toolbar's recipe), so the Measure bar
 * stands as tall as the others. Apart from the panel and the calibration dialog
 * (measurement.tsx), so the bar draws it without loading them.
 */
import { useT } from '@bm-pdf-view/react/i18n';
import { usePageScale } from '@bm-pdf-view/react/measurement';
import { useSelector } from '@bm-pdf-view/react/runtime';
import { useSurface } from '@bm-pdf-view/react/shell';
import { StageToken } from '@bm-pdf-view/react/stage';

import { Icon } from './icons';
import { buttonClass, buttonPart } from './toolbar';
import { useTooltip } from './tooltip';

export function MeasurementScaleButton() {
  const t = useT();

  const page = useSelector(StageToken, (stage) => stage.getCurrentPage());
  const scale = usePageScale(page);

  const surface = useSurface('measurement');
  const tooltip = useTooltip({ label: t('measurement.title') });
  return (
    <>
      <button
        {...tooltip.trigger}
        type="button"
        part={buttonPart(surface.isOpen)}
        className={buttonClass(surface.isOpen)}
        aria-pressed={surface.isOpen}
        onClick={() => surface.toggle()}
      >
        <span className="flex items-center whitespace-nowrap text-sm">
          <Icon name="updateScale" size={20} className="me-1.5 shrink-0" />
          <span>
            {t('measurement.scale')}:{' '}
            {scale?.measure?.subtype === 'rectilinear'
              ? (scale.measure.ratio ?? t('measurement.custom'))
              : t('measurement.unavailable')}
          </span>
        </span>
      </button>
      {tooltip.element}
    </>
  );
}
