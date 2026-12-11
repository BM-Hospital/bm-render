import { useStage, useStageState } from '@/components/bm-pdf-view/react/stage';

/** Zoom of the nearest `<Stage>`: the level, and the actions a zoom control needs. */
export function usePdfZoom() {
  const stage = useStage();
  const { zoomLevel, zoomMode } = useStageState((state) => ({
    zoomLevel: state.zoomLevel,
    zoomMode: state.zoomMode,
  }));
  return {
    /** The zoom factor: 1 is 100 %. */
    zoomLevel,
    /** `'custom'` for a fixed level, else the fit mode. */
    zoomMode,
    percent: Math.round(zoomLevel * 100),
    canZoomIn: stage.canZoomIn(),
    canZoomOut: stage.canZoomOut(),
    zoomIn: () => stage.zoomIn(),
    zoomOut: () => stage.zoomOut(),
    /** A fixed level: `setZoom(1.5)` is 150 %. */
    setZoom: (level: number) => stage.zoomTo(level),
    fitWidth: () => stage.fitWidth(),
    fitPage: () => stage.fitPage(),
  };
}
