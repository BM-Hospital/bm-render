import { useStage, useStageState } from '@/components/bm-pdf-view/react/stage';

/** The view's rotation (never written to the file) and the buttons' actions. */
export function usePdfRotation() {
  const stage = useStage();
  const rotation = useStageState((state) => state.viewRotation);
  return {
    /** 0, 90, 180 or 270, clockwise. */
    rotation,
    rotateClockwise: () => stage.rotateViewBy(90),
    rotateCounterClockwise: () => stage.rotateViewBy(-90),
    reset: () => stage.setViewRotation(0),
  };
}
