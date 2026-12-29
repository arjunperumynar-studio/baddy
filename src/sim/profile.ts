/**
 * Who a player is: base stats plus equipped gear. Every number is a multiplier around 1, so the
 * default profile plays exactly like the game did before stats existed. The match only reads the
 * combined result (`effectiveStats`), so new stats, gear slots or a shop can be added here without
 * touching the simulation beyond the line that uses each stat.
 */

export interface PlayerStats {
  /** Pace on smashes and other attacking shots. 1 is the baseline. */
  power: number;
  /** Running and reaction speed. */
  speed: number;
  /** Stamina pool and recovery: a higher value tires more slowly. */
  stamina: number;
  /** How forgiving the timing is: a higher value widens a person's hit window and Perfect band. */
  timing: number;
  /** How true shots fly when the timing is off. */
  aim: number;
}

export type GearSlot = 'racket' | 'shoes' | 'shirt' | 'shorts' | 'strings' | 'grip';

export interface Gear {
  id: string;
  name: string;
  slot: GearSlot;
  /** Added to the base stats while equipped, e.g. { power: 0.05 } for +5% smash pace. */
  mods: Partial<PlayerStats>;
  /** Optional colour for the kit, for when gear changes the look. */
  color?: number;
}

export interface Profile {
  name: string;
  stats: PlayerStats;
  /** At most one item per slot. */
  gear: Partial<Record<GearSlot, Gear>>;
}

export const BASE_STATS: PlayerStats = { power: 1, speed: 1, stamina: 1, timing: 1, aim: 1 };

export function defaultProfile(name = 'Player'): Profile {
  return { name, stats: { ...BASE_STATS }, gear: {} };
}

/** Base stats plus every equipped item's mods, kept within sane bounds. */
export function effectiveStats(p: Profile): PlayerStats {
  const out = { ...p.stats };
  for (const g of Object.values(p.gear)) {
    if (!g) continue;
    for (const k of Object.keys(g.mods) as (keyof PlayerStats)[]) out[k] += g.mods[k] ?? 0;
  }
  for (const k of Object.keys(out) as (keyof PlayerStats)[]) out[k] = Math.max(0.5, Math.min(1.6, out[k]));
  return out;
}
