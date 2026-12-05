import { useEffect, useState } from 'react';
import { classifyRaceViewportLayout } from '../config/responsiveLayout';
import type { RaceViewportLayout } from '../config/responsiveLayout';

export type { RaceViewportLayout };

const readViewportLayout = (): RaceViewportLayout => {
  if (typeof window === 'undefined') {
    return 'desktop';
  }
  const coarse =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  return classifyRaceViewportLayout(
    window.innerWidth,
    window.innerHeight,
    coarse
  );
};

export const useViewportLayout = (): RaceViewportLayout => {
  const [layout, setLayout] = useState<RaceViewportLayout>(() =>
    readViewportLayout()
  );

  useEffect(() => {
    const syncLayout = () => {
      const next = readViewportLayout();
      setLayout((prev) => (prev === next ? prev : next));
    };

    window.addEventListener('resize', syncLayout);
    window.addEventListener('orientationchange', syncLayout);
    return () => {
      window.removeEventListener('resize', syncLayout);
      window.removeEventListener('orientationchange', syncLayout);
    };
  }, []);

  return layout;
};
