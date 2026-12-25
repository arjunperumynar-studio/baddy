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

/**
 * Where the match is played. 'hall' is the warehouse tournament hall; the others are the venues
 * from the background mocks. Read once at start-up like the Look: ?venue=… in the URL, else the
 * Venue setting. Changing it reloads the page.
 */
export const VENUES = ['hall', 'glasshouse', 'lantern', 'rooftop', 'seaside'] as const;
export type Venue = typeof VENUES[number];
export const VENUE_KEY = 'shuttl.venue';
function readVenue(): Venue {
  try {
    const q = new URLSearchParams(location.search).get('venue');
    if ((VENUES as readonly string[]).includes(q ?? '')) return q as Venue;
    const v = localStorage.getItem(VENUE_KEY);
    if ((VENUES as readonly string[]).includes(v ?? '')) return v as Venue;
  } catch { /* no window or storage, as in tests */ }
  return 'hall';
}
export const VENUE: Venue = readVenue();

/**
 * Who you play as. 'cartoon' is the chibi in the peach kit. The others are realistic models: picking
 * one makes the whole match realistic, with the rest of the cast as partner and opponents and a
 * matching crowd. Their files are fetched only then. From ?player=… in the URL, else the one picked on the Player page.
 */
export const ATHLETES = ['tourpro', 'smasher', 'operator', 'sprinter'] as const;
export type AthleteId = typeof ATHLETES[number];
export type PlayerLook = 'cartoon' | AthleteId;
const isPlayer = (v: string | null): v is PlayerLook => v === 'cartoon' || (ATHLETES as readonly string[]).includes(v ?? '');

/** The realistic cast for the four figures (you, partner, opponent, second opponent): you, then the others in turn. */
export function castFor(you: AthleteId): [AthleteId, AthleteId, AthleteId, AthleteId] {
  const i = ATHLETES.indexOf(you), at = (n: number) => ATHLETES[(i + n) % ATHLETES.length]!;
  return [you, at(2), at(1), at(3)];
}

export const PLAYER_KEY = 'shuttl.player';
export function readPlayer(): PlayerLook {
  try {
    const q = new URLSearchParams(location.search).get('player');
    if (isPlayer(q)) return q;
    const v = localStorage.getItem(PLAYER_KEY);
    if (isPlayer(v)) return v;
  } catch { /* no window or storage, as in tests */ }
  return 'cartoon';
}
