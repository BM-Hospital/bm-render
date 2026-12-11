import { useCallback, useEffect, useState, type RefObject } from 'react';

/** Fullscreen for one element (the viewer's box): whether it is, and the toggle. */
export function useFullscreen<T extends HTMLElement>(ref: RefObject<T | null>) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === ref.current && ref.current !== null);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [ref]);

  const toggle = useCallback(async () => {
    const element = ref.current;
    if (!element) return;
    if (document.fullscreenElement === element) await document.exitFullscreen();
    else await element.requestFullscreen();
  }, [ref]);

  return {
    isFullscreen,
    supported: typeof document !== 'undefined' && document.fullscreenEnabled,
    toggle,
  };
}
