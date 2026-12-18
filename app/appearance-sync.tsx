'use client';
import { useEffect } from 'react';
import config from '../lib/appearance.json';
import type { Content } from '../lib/content-schema';
export default function AppearanceSync({ defaults }: { defaults: Content['appearance'] }) {
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      let preference = { palette: defaults.defaultPalette, mode: defaults.defaultMode, font: defaults.defaultFont };
      try {
        const stored = JSON.parse(localStorage.getItem('dong-xuyen.appearance.v1') || 'null');
        if (stored && config.palettes.includes(stored.palette) && config.modes.includes(stored.mode) && Object.hasOwn(config.fonts, stored.font)) preference = stored;
      } catch { /* Use the published site defaults. */ }
      const root = document.documentElement;
      root.dataset.palette = preference.palette;
      root.dataset.font = preference.font;
      root.dataset.theme = preference.mode === 'system' ? (media.matches ? 'dark' : 'light') : preference.mode;
    };
    apply();
    media.addEventListener('change', apply);
    window.addEventListener('storage', apply);
    return () => { media.removeEventListener('change', apply); window.removeEventListener('storage', apply); };
  }, [defaults.defaultPalette, defaults.defaultFont, defaults.defaultMode]);
  return null;
}
