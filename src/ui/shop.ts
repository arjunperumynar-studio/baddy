/**
 * What the shop sells, and what you own. Each kind's first item is what the character came with: free, always
 * yours, and nothing changes while you wear it. Coins, buys and what you wear are kept on this device.
 */
import { BASE_STATS, type Gear, type PlayerStats } from '../sim/profile';
import type { Dye, KitLook, Outfit, RacketLook } from '../render/outfit';

export type Kind = 'racket' | 'kit' | 'shoes' | 'shuttle';
export const KINDS: [Kind, string][] = [['racket', 'Rackets'], ['kit', 'Kits'], ['shoes', 'Shoes'], ['shuttle', 'Shuttles']];

/** Points on the 0 to 100 stat bars, as the shop shows them. */
export type Points = Partial<Record<keyof PlayerStats, number>>;
export interface Item {
  id: string;
  name: string;
  about: string;
  price: number;
  /** The shop's colour while you look at it. */
  tint: string;
  /** Every boost costs something elsewhere. */
  points?: Points;
  racket?: RacketLook;
  kit?: KitLook;
  shoes?: Dye;
  /** The shuttle's feathers and cork, in a match. */
  shuttle?: [feathers: string, cork: string];
}

export const SHOP_ITEMS: Record<Kind, Item[]> = {
  racket: [
    { id: 'own', name: 'Even', price: 0, tint: '#f7b3a2', about: 'Does everything, favours nothing.' },
    { id: 'hammer', name: 'Hammer', price: 260, tint: '#f5c766', about: 'Lands like a door slamming.', points: { power: 15, timing: -12 },
      racket: { frame: '#3b2f5e', accent: '#ffcf6e', string: '#ffcf6e', shaft: '#2b2338', grip: '#3b2f4a', thick: 1.4, iso: true, marks: [[0.1, 0.16], [0.34, 0.4]], bands: true } },
    { id: 'whip', name: 'Whip', price: 240, tint: '#93d3b8', about: 'So light it forgives a late swing.', points: { timing: 20, power: -12 },
      racket: { frame: '#4fc094', accent: '#fffaf5', string: '#ffffff', shaft: '#f3eef8', grip: '#ffb3a7', thick: 0.85, marks: [[0.2, 0.3]], bands: true } },
    { id: 'sundown', name: 'Sundown', price: 380, tint: '#dfa0c6', about: 'Strung for the corners.', points: { aim: 22, power: -10 },
      racket: { frame: '#ff7a66', fade: '#8a63d6', accent: '#ffcf6e', string: '#fff0d8', shaft: '#8a63d6', grip: '#fffaf5', iso: true, bands: true } },
    { id: 'glacier', name: 'Glacier', price: 420, tint: '#9cc5e6', about: 'Stiff, cold and very fast.', points: { power: 18, aim: -14 },
      racket: { frame: '#8fd0ee', fade: '#fdfdff', accent: '#5b7fd6', string: '#5b7fd6', shaft: '#fdfdff', grip: '#5b7fd6', iso: true, marks: [[0.22, 0.28]] } },
    { id: 'lacquer', name: 'Lacquer', price: 600, tint: '#ee9a96', about: 'Heavy, glossy, not at all shy.', points: { power: 25, stamina: -18 },
      racket: { frame: '#1f1a2a', accent: '#e8465a', string: '#e8465a', shaft: '#e8465a', grip: '#1f1a2a', iso: true, marks: [[-0.04, 0.03], [0.47, 0.54]], bands: true } },
  ],
  kit: [
    { id: 'own', name: 'Club', price: 0, tint: '#b9a8ee', about: 'The one you walked in wearing.' },
    { id: 'sash', name: 'Sash', price: 180, tint: '#f7b3a2', about: 'Cream, coral and a little gold.', kit: { dye: ['#fff3ea', '#f0775f', '#ffb52e'], pattern: 'sash' } },
    { id: 'hoops', name: 'Hoops', price: 180, tint: '#93d3b8', about: 'Old club hoops, freshly washed.', kit: { dye: ['#57c39a', '#fff8ef', '#1f5c49'], pattern: 'hoops' } },
    { id: 'dusk', name: 'Dusk', price: 240, tint: '#f5ad8f', about: 'Peach on top, night at the hem.', kit: { dye: ['#ff9c86', '#6a4cc4', '#3a2a6b'], pattern: 'fade' } },
    { id: 'halves', name: 'Halves', price: 240, tint: '#9cc5e6', about: 'Could not decide, wore both.', kit: { dye: ['#ffcf6e', '#5a9be0', '#2d3f7a'], pattern: 'halves' } },
    { id: 'plume', name: 'Plume', price: 320, tint: '#e89fb6', about: 'Feathers all the way down.', kit: { dye: ['#4a2f6e', '#ffb3a7', '#e86f8f'], pattern: 'feathers' } },
  ],
  shoes: [
    { id: 'own', name: 'Court', price: 0, tint: '#b9a8ee', about: 'Honest shoes, good grip.' },
    { id: 'sprint', name: 'Sprint', price: 220, tint: '#f7b3a2', about: 'First to the net.', points: { speed: 18, stamina: -12 }, shoes: ['#ff8a73', '#fff3ea', '#ffd98a'] },
    { id: 'cushion', name: 'Cushion', price: 220, tint: '#93d3b8', about: 'Legs for the long rallies.', points: { stamina: 22, speed: -8 }, shoes: ['#bfe6d6', '#2f8f68', '#fffaf5'] },
    { id: 'night', name: 'Night', price: 340, tint: '#f5c766', about: 'Everybody looks down.', points: { speed: 22, aim: -12 }, shoes: ['#2c2438', '#ffcf6e', '#ffcf6e'] },
    { id: 'sky', name: 'Sky', price: 300, tint: '#9cc5e6', about: 'Planted when you swing.', points: { aim: 16, speed: -8 }, shoes: ['#8cc4ee', '#ffffff', '#f4f8ff'] },
    { id: 'berry', name: 'Berry', price: 300, tint: '#e89fb6', about: 'Soft landings after a jump.', points: { stamina: 16, timing: -8 }, shoes: ['#d9568a', '#4a2f6e', '#ffd6e2'] },
  ],
  shuttle: [
    { id: 'own', name: 'Goose', price: 0, tint: '#b9a8ee', about: 'Plain white feathers.' },
    { id: 'peach', name: 'Peach', price: 90, tint: '#f7b3a2', about: 'Dipped in peach, twice.', shuttle: ['#ffa997', '#3b2f4a'] },
    { id: 'lavender', name: 'Lavender', price: 90, tint: '#b09ae8', about: 'Smells of nothing, looks lovely.', shuttle: ['#b8a0ff', '#3b2f4a'] },
    { id: 'honey', name: 'Honey', price: 120, tint: '#f5c766', about: 'Golden, and easy to follow.', shuttle: ['#ffd25e', '#3b2f4a'] },
    { id: 'mint', name: 'Mint', price: 120, tint: '#93d3b8', about: 'Fresh out of the tube.', shuttle: ['#8ff0cb', '#3b2f4a'] },
    { id: 'ember', name: 'Ember', price: 160, tint: '#ee9a96', about: 'Red and black, for match point.', shuttle: ['#ff5f6d', '#221a2c'] },
  ],
};
export const item = (kind: Kind, id: string) => SHOP_ITEMS[kind].find((i) => i.id === id) ?? SHOP_ITEMS[kind][0]!;

export type Worn = Record<Kind, string>;
export interface Locker { coins: number; owned: Record<Kind, string[]>; worn: Worn }

/** Enough for a first pair of shoes or a racket. */
export const WELCOME = 300;
export const newLocker = (): Locker => ({
  coins: WELCOME,
  owned: { racket: ['own'], kit: ['own'], shoes: ['own'], shuttle: ['own'] },
  worn: { racket: 'own', kit: 'own', shoes: 'own', shuttle: 'own' },
});

/** What a finished match pays: something for every point, more for winning, most against a harder opponent. */
export const POINT_COINS = 5, WIN_COINS = { casual: 30, standard: 50, pro: 80 } as const;
export const earnings = (points: number, won: boolean, against: keyof typeof WIN_COINS) => points * POINT_COINS + (won ? WIN_COINS[against] : 0);

export const has = (l: Locker, kind: Kind, id: string) => l.owned[kind].includes(id);
/** Buys an item and puts it on, or just puts on one you own. Nothing happens if you can't afford it. */
export function take(l: Locker, kind: Kind, id: string): Locker {
  const { price } = item(kind, id), mine = has(l, kind, id);
  if (!mine && price > l.coins) return l;
  return {
    coins: mine ? l.coins : l.coins - price,
    owned: mine ? l.owned : { ...l.owned, [kind]: [...l.owned[kind], id] },
    worn: { ...l.worn, [kind]: id },
  };
}

/** The stats' bars run 210 points to a whole multiplier (see roster.ts). */
const POINT = 1 / 210;
/** Everything worn, as the match takes it. */
export function gearFor(worn: Worn): Partial<Record<'racket' | 'shoes', Gear>> {
  const out: Partial<Record<'racket' | 'shoes', Gear>> = {};
  for (const slot of ['racket', 'shoes'] as const) {
    const { id, name, points } = item(slot, worn[slot]);
    if (!points) continue;
    out[slot] = { id, name, slot, mods: Object.fromEntries(Object.entries(points).map(([k, v]) => [k, v * POINT])) };
  }
  return out;
}
/** What all of it adds to a stat's bar, or takes away. */
export const change = (worn: Worn, stat: keyof PlayerStats) =>
  KINDS.reduce((sum, [kind]) => sum + (item(kind, worn[kind]).points?.[stat] ?? 0), 0);
export function outfitFor(worn: Worn): Outfit {
  const { racket } = item('racket', worn.racket), { kit } = item('kit', worn.kit), { shoes } = item('shoes', worn.shoes);
  return { ...(racket && { racket }), ...(kit && { kit }), ...(shoes && { shoes }) };
}

const KEY = 'shuttl.locker';
/** Reads a saved locker, dropping anything the shop no longer knows. */
export function cleanLocker(saved: unknown): Locker {
  const l = newLocker(), s = (saved && typeof saved === 'object' ? saved : {}) as Partial<Locker>;
  if (Number.isFinite(s.coins) && s.coins! >= 0) l.coins = Math.floor(s.coins!);
  for (const [kind] of KINDS) {
    const known = SHOP_ITEMS[kind].map((i) => i.id), owned = s.owned?.[kind];
    if (Array.isArray(owned)) l.owned[kind] = known.filter((id) => id === 'own' || owned.includes(id));
    const on = s.worn?.[kind];
    if (on && l.owned[kind].includes(on)) l.worn[kind] = on;
  }
  return l;
}
export function loadLocker(): Locker {
  try { return cleanLocker(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return newLocker(); }
}
export function saveLocker(l: Locker) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* no storage */ } }

/** The bars, in the shop's order. */
export const SHOP_STATS: [keyof typeof BASE_STATS, string][] = [['power', 'Power'], ['speed', 'Speed'], ['stamina', 'Stamina'], ['timing', 'Timing'], ['aim', 'Aim']];
