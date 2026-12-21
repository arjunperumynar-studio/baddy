/**
 * Feature flag for the art style. 'polished' is the detailed look (ink outlines, textured kit,
 * worn court lines, maple floor); 'classic' is the earlier flat look, kept so it can be switched
 * back on. Read once at start-up: from ?look=classic|polished in the URL, else the Look setting.
 * Changing the setting reloads the page, since the venue and players are built once.
 */
export type ArtStyle = 'polished' | 'classic';
export const STYLE_KEY = 'shuttl.look';

function read(): ArtStyle {
  try {
    const q = new URLSearchParams(location.search).get('look');
    if (q === 'classic' || q === 'polished') return q;
    const v = localStorage.getItem(STYLE_KEY);
    if (v === 'classic' || v === 'polished') return v;
  } catch { /* no window or storage, as in tests */ }
  return 'polished';
}

export const STYLE: ArtStyle = read();
export const polished = STYLE === 'polished';
