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
 * Feature flag for the floors: 'textured' uses the court mat and maple boards baked in Blender
 * (public/court), 'plain' the ones drawn at start-up. ?floor=… wins, then the Court setting, else
 * textured, except in the Classic look, which keeps its own.
 */
export type Floor = 'textured' | 'plain';
export const FLOOR_KEY = 'shuttl.floor';
function readFloor(): Floor {
  try {
    for (const v of [new URLSearchParams(location.search).get('floor'), localStorage.getItem(FLOOR_KEY)]) if (v === 'textured' || v === 'plain') return v;
  } catch { /* no window or storage, as in tests */ }
  return polished ? 'textured' : 'plain';
}
export const FLOOR: Floor = readFloor();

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
 * Who you play as. 'cartoon' is the chibi in the peach kit, chosen for everyone by the Characters
 * setting (see `Cast`). The others are realistic models: picking one casts the rest as partner and
 * opponents, with a matching crowd. Their files are fetched only when the setting is '3d'.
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

/** Feature flag for the home screen: the scrolling 3D shuttle, or the live court with buttons. ?home=… wins, then the setting. */
export type HomeStyle = 'shuttle' | 'court';
export const HOME_KEY = 'shuttl.home';
export function readHome(): HomeStyle {
  try {
    for (const v of [new URLSearchParams(location.search).get('home'), localStorage.getItem(HOME_KEY)]) if (v === 'shuttle' || v === 'court') return v;
  } catch { /* no window or storage, as in tests */ }
  return 'shuttle';
}

/** Feature flag for the sounds: Courtside (each stroke its own, a crowd that follows the rally, the venue), or the first set. */
export type Sounds = 'court' | 'classic';
export const SOUNDS_KEY = 'shuttl.sounds';
export function readSounds(): Sounds {
  try {
    for (const v of [new URLSearchParams(location.search).get('sounds'), localStorage.getItem(SOUNDS_KEY)]) if (v === 'court' || v === 'classic') return v;
  } catch { /* no window or storage, as in tests */ }
  return 'court';
}

/** Feature flag for the characters: the newer 3D models, or the original cartoons. */
export type Cast = '3d' | 'cartoon';
export const CAST_KEY = 'shuttl.cast';
export const PLAYER_KEY = 'shuttl.player';
/** ?player=… wins, then the setting. */
export function readCast(): Cast {
  try {
    const q = new URLSearchParams(location.search).get('player');
    if (isPlayer(q)) return q === 'cartoon' ? 'cartoon' : '3d';
    if (localStorage.getItem(CAST_KEY) === 'cartoon') return 'cartoon';
  } catch { /* no window or storage, as in tests */ }
  return '3d';
}
/** The 3D player from ?player=…, else the one picked on the Character page. */
export function readAthlete(): AthleteId {
  try {
    for (const v of [new URLSearchParams(location.search).get('player'), localStorage.getItem(PLAYER_KEY)]) {
      if (isPlayer(v) && v !== 'cartoon') return v;
    }
  } catch { /* no window or storage, as in tests */ }
  return ATHLETES[0];
}
