import { useEffect, useRef } from 'react';
import { isNativeApp, setNativeKeepScreenOn } from '../utils/nativeBridge';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
}

/**
 * Keeps the device screen awake while accompaniment, metronome, or recording is active:
 * - Native App: iOS UIApplication.isIdleTimerDisabled / Android FLAG_KEEP_SCREEN_ON
 * - Web Browser: Screen Wake Lock API with automatic visibilitychange re-acquisition
 */
export function useWakeLock(active: boolean) {
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    if (isNativeApp()) {
      void setNativeKeepScreenOn(active);
      return () => {
        if (active) {
          void setNativeKeepScreenOn(false);
        }
      };
    }

    const wakeLockApi =
      typeof navigator !== 'undefined' && 'wakeLock' in navigator
        ? (navigator.wakeLock as { request?: (type: 'screen') => Promise<WakeLockSentinelLike> } | undefined)
        : undefined;
    if (!wakeLockApi || typeof wakeLockApi.request !== 'function') return;

    let cancelled = false;

    const releaseLock = async () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) {
        try {
          await current.release();
        } catch {
          // Ignore release errors when browser already dropped lock
        }
      }
    };

    const requestLock = async () => {
      if (cancelled || !activeRef.current) return;
      if (document.visibilityState !== 'visible') return;
      if (sentinelRef.current && !sentinelRef.current.released) return;

      try {
        const sentinel = await wakeLockApi.request!('screen');
        if (cancelled || !activeRef.current) {
          await sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
          }
        });
      } catch {
        // Low-battery mode or browser policy rejected wake lock; non-fatal
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && activeRef.current) {
        requestLock();
      }
    };

    if (active) {
      requestLock();
      document.addEventListener('visibilitychange', handleVisibilityChange);
    } else {
      releaseLock();
    }

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      releaseLock();
    };
  }, [active]);
}
