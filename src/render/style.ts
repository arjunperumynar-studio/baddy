/**
 * Feature flag for the art style. 'polished' is the detailed look (worn court
 * lines, maple floor); 'classic' is the earlier flat look, kept so it can be switched
 * back on. Read once at start-up: from ?look=classic|polished in the URL, else the Look setting.
 * Changing the setting reloads the page, since the venue is built once.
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
 * Who you play as. Picking one casts the rest as partner and opponents. Each is a model in
 * public/models, downloaded when first needed.
 */
export const ATHLETES = ['tourpro', 'smasher', 'operator', 'sprinter', 'wall', 'ace'] as const;
export type AthleteId = typeof ATHLETES[number];

/** The cast for the four figures (you, partner, opponent, second opponent): you, then the others in turn. */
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

/** Feature flag for the shop: on, or off, which hides it and leaves its gear out of matches. ?shop=… wins, then the setting. */
export const SHOP_KEY = 'shuttl.shop';
function readShop(): boolean {
  try {
    for (const v of [new URLSearchParams(location.search).get('shop'), localStorage.getItem(SHOP_KEY)]) if (v === 'on' || v === 'off') return v === 'on';
  } catch { /* no window or storage, as in tests */ }
  return true;
}
export const SHOP = readShop();

export const PLAYER_KEY = 'shuttl.player';
/** The player from ?player=…, else the one picked on the Character page. */
export function readAthlete(): AthleteId {
  try {
    for (const v of [new URLSearchParams(location.search).get('player'), localStorage.getItem(PLAYER_KEY)]) {
      if ((ATHLETES as readonly string[]).includes(v ?? '')) return v as AthleteId;
    }
  } catch { /* no window or storage, as in tests */ }
  return ATHLETES[0];
}
