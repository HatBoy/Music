import { useEffect, useState } from 'react';

export type DeviceLayoutMode = 'phone' | 'tablet-portrait' | 'tablet-landscape';

export interface DeviceLayoutInfo {
  layout: DeviceLayoutMode;
  width: number;
  height: number;
  isLandscape: boolean;
}

function classifyViewport(width: number, height: number): DeviceLayoutInfo {
  const isLandscape = width > height;

  // Phone: narrow portrait (< 768px) OR short landscape phone (height < 500px & width < 960px)
  if (width < 768 || (isLandscape && height < 500 && width < 960)) {
    return { layout: 'phone', width, height, isLandscape };
  }

  // Tablet Portrait: 768px..1023px (e.g. iPad Mini 744, iPad Air 820, iPad Pro 834 portrait)
  if (width < 1024) {
    return { layout: 'tablet-portrait', width, height, isLandscape };
  }

  // Tablet Landscape & Desktop (>= 1024px, e.g. iPad 1024–1366 landscape, Laptop/Desktop 1440+)
  return { layout: 'tablet-landscape', width, height, isLandscape };
}

export function useDeviceLayout(): DeviceLayoutInfo {
  const [info, setInfo] = useState<DeviceLayoutInfo>(() =>
    typeof window !== 'undefined'
      ? classifyViewport(window.innerWidth, window.innerHeight)
      : { layout: 'tablet-landscape', width: 1440, height: 900, isLandscape: true }
  );

  useEffect(() => {
    const handleResize = () => {
      setInfo(classifyViewport(window.innerWidth, window.innerHeight));
    };

    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('orientationchange', handleResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  return info;
}
