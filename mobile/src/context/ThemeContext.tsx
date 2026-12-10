import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  StyleSheet,
  useColorScheme,
  type ImageStyle,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { themes, type Theme, type ThemeName } from '../lib/theme';

/** What the user picked. `system` follows the OS. */
export type ThemeMode = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'my-money.theme-mode';

type ThemeState = {
  theme: Theme;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
};

const ThemeContext = createContext<ThemeState | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');

  // Restore the saved preference. Until it lands we render with `system`,
  // which is the right guess often enough that no flash is worth blocking on.
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (!active) return;
        if (saved === 'light' || saved === 'dark' || saved === 'system') {
          setModeState(saved);
        }
      })
      .catch(() => {
        // A missing or unreadable preference just means the default.
      });
    return () => {
      active = false;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {
      // Not worth surfacing — the choice still applies for this session.
    });
  }, []);

  const name: ThemeName = mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : mode;

  const value = useMemo<ThemeState>(
    () => ({ theme: themes[name], mode, setMode }),
    [name, mode, setMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx.theme;
}

export function useThemeMode(): Pick<ThemeState, 'mode' | 'setMode'> {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useThemeMode must be used inside <ThemeProvider>');
  return { mode: ctx.mode, setMode: ctx.setMode };
}

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/**
 * Turns a theme-aware style factory into a hook:
 *
 *     const useStyles = makeStyles((t) => ({ box: { backgroundColor: t.colors.bg } }));
 *     const s = useStyles();
 *
 * Each palette is built once and cached, so switching themes doesn't rebuild
 * every stylesheet in the app and re-renders stay cheap.
 */
export function makeStyles<T extends NamedStyles<T> | NamedStyles<any>>(
  // Mirrors StyleSheet.create's own signature so literals like `flexDirection:
  // 'row'` keep their narrow type instead of widening to `string`.
  factory: (theme: Theme) => T & NamedStyles<any>
) {
  const cache = new Map<ThemeName, T>();
  return function useStyles(): T {
    const theme = useTheme();
    let sheet = cache.get(theme.name);
    if (!sheet) {
      sheet = StyleSheet.create(factory(theme));
      cache.set(theme.name, sheet);
    }
    return sheet;
  };
}
