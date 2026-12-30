import { useCallback, useEffect, useState } from 'react';
import { syncNativeThemeUi } from '../utils/nativeBridge';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'changputai_theme_mode';
export const DIM_SCORE_STORAGE_KEY = 'changputai_dim_score_in_dark';

export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#F5F2EB',
  dark: '#0E1116',
};

function readStoredThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') {
      return raw;
    }
  } catch {
    // Ignore storage restriction errors
  }
  return 'system';
}

function readStoredDimScore(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(DIM_SCORE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function readSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyDocumentTheme(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = resolved === 'dark';

  root.classList.toggle('dark', isDark);
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;

  const themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', THEME_COLORS[resolved]);
  }

  const appleStatusMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="apple-mobile-web-app-status-bar-style"]'
  );
  if (appleStatusMeta) {
    appleStatusMeta.setAttribute('content', isDark ? 'black-translucent' : 'default');
  }
}

export function useTheme() {
  const [themeMode, setThemeModeState] = useState<ThemeMode>(readStoredThemeMode);
  const [dimScoreInDark, setDimScoreInDarkState] = useState<boolean>(readStoredDimScore);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(readSystemPrefersDark);

  const resolvedTheme: ResolvedTheme =
    themeMode === 'system' ? (systemPrefersDark ? 'dark' : 'light') : themeMode;

  const setThemeMode = useCallback((nextMode: ThemeMode) => {
    setThemeModeState(nextMode);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage quota/privacy mode errors
    }
  }, []);

  const setDimScoreInDark = useCallback((enabled: boolean) => {
    setDimScoreInDarkState(enabled);
    try {
      window.localStorage.setItem(DIM_SCORE_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Listen to OS dark/light changes in real time + re-check when returning from Android/iOS system settings
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');

    const syncSystemPreference = () => {
      setSystemPrefersDark(mql.matches);
    };

    syncSystemPreference();

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', syncSystemPreference);
    } else if (typeof mql.addListener === 'function') {
      mql.addListener(syncSystemPreference);
    }

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncSystemPreference();
      }
    };

    window.addEventListener('focus', syncSystemPreference);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      if (typeof mql.removeEventListener === 'function') {
        mql.removeEventListener('change', syncSystemPreference);
      } else if (typeof mql.removeListener === 'function') {
        mql.removeListener(syncSystemPreference);
      }
      window.removeEventListener('focus', syncSystemPreference);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  // Sync DOM root classes, browser theme-color, and Capacitor Android/iOS native StatusBar
  useEffect(() => {
    applyDocumentTheme(resolvedTheme);
    void syncNativeThemeUi(resolvedTheme);
  }, [resolvedTheme]);

  // Also re-sync native StatusBar when app resumes foreground on Android/iOS
  useEffect(() => {
    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void syncNativeThemeUi(resolvedTheme);
      }
    };
    document.addEventListener('visibilitychange', handleResume);
    return () => document.removeEventListener('visibilitychange', handleResume);
  }, [resolvedTheme]);

  return {
    themeMode,
    resolvedTheme,
    systemPrefersDark,
    dimScoreInDark,
    setThemeMode,
    setDimScoreInDark,
  };
}
