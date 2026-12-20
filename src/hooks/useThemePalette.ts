import { useColorScheme } from 'react-native';
import { AppPalette, buildMobilePalette } from '@/constants/theme';
import { useSessionStore } from '@/state/sessionStore';

export function useThemePalette(): AppPalette {
  const systemScheme = useColorScheme();
  const themePrefs = useSessionStore((s) => s.themePrefs);
  const resolvedMode: 'light' | 'dark' =
    themePrefs.mode === 'system'
      ? systemScheme === 'dark'
        ? 'dark'
        : 'light'
      : themePrefs.mode;
  return buildMobilePalette(
    resolvedMode,
    themePrefs.palette,
    themePrefs.radius,
    themePrefs.density
  );
}
