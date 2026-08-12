import { useEffect } from 'react';
import { useSettings } from '@/hooks/useData';

/**
 * Applies the theme to the document root.
 *
 * Three states, matching the way people actually expect this to work:
 * `light` and `dark` are explicit stamps that win over everything, and
 * `system` follows `prefers-color-scheme` live — including when the OS flips
 * it while the app is open.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const settings = useSettings();

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      const dark = settings.themePref === 'dark' || (settings.themePref === 'system' && media.matches);
      root.setAttribute('data-theme', dark ? 'dark' : 'light');
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', dark ? '#0d1117' : '#f8f9fb');
    };

    apply();
    if (settings.themePref === 'system') {
      media.addEventListener('change', apply);
      return () => media.removeEventListener('change', apply);
    }
  }, [settings.themePref]);

  return <>{children}</>;
}

/** Reads the resolved theme — needed where a colour must be picked in JS. */
export function useIsDark(): boolean {
  const settings = useSettings();
  if (typeof document === 'undefined') return false;
  if (settings.themePref === 'dark') return true;
  if (settings.themePref === 'light') return false;
  return document.documentElement.getAttribute('data-theme') === 'dark';
}
