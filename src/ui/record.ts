/**
 * Your record: what every finished match adds to the profile page. Kept on this device as running
 * totals (never a list of every shot), so it stays small however much you play.
 */
import type { ShotKey } from '../sim/shots';
import type { GameEvent, Side } from '../sim/game';

/** The shots the profile counts, in the order the shuttle's feathers go round. Serves are left out. */
export type ShotId = 'drive' | 'netKill' | 'smash' | 'drop' | 'net' | 'block' | 'lift' | 'clear';
export type Group = 'attack' | 'touch' | 'length';
export const SHOT_LIST: { id: ShotId; name: string; group: Group }[] = [
  { id: 'drive', name: 'Drive', group: 'attack' },
  { id: 'netKill', name: 'Net kill', group: 'attack' },
  { id: 'smash', name: 'Smash', group: 'attack' },
  { id: 'drop', name: 'Drop', group: 'touch' },
  { id: 'net', name: 'Net shot', group: 'touch' },
  { id: 'block', name: 'Block', group: 'touch' },
  { id: 'lift', name: 'Lift', group: 'length' },
  { id: 'clear', name: 'Clear', group: 'length' },
];
const COUNTED: Partial<Record<ShotKey, ShotId>> = {
  drive: 'drive', netKill: 'netKill', smash: 'smash', jumpSmash: 'smash', drop: 'drop', net: 'net', block: 'block', lift: 'lift', clear: 'clear',
};

/** What became of a shot: it won the point, it came back, or it missed (out or into the net). */
export type Fate = 'won' | 'back' | 'missed';
/** Where a shot went: metres right of the middle and past the net, as you look at it. */
export interface Mark { x: number; y: number; fate: Fate }
export interface ShotRecord { played: number; won: number; marks: Mark[] }

export interface PlayerRecord {
  games: number;
  wins: number;
  /** Wins in a row: now, and the most ever. */
  streak: number;
  bestStreak: number;
  /** The last ten games, oldest first. */
  last: { you: number; them: number }[];
  shots: Record<ShotId, ShotRecord>;
  /** Counted from the start, for numbers the page may show later: they can't be worked out afterwards. */
  hits: number;
  perfects: number;
  rallies: number;
  rallyShots: number;
  longestRally: number;
}

export const LAST_GAMES = 10, MARKS = 40, STYLE_GAMES = 3;

const noShots = () => Object.fromEntries(SHOT_LIST.map((s) => [s.id, { played: 0, won: 0, marks: [] }])) as unknown as Record<ShotId, ShotRecord>;
export const emptyRecord = (): PlayerRecord => ({
  games: 0, wins: 0, streak: 0, bestStreak: 0, last: [], shots: noShots(), hits: 0, perfects: 0, rallies: 0, rallyShots: 0, longestRally: 0,
});

/** Follows one match through its events. Nothing counts until the match is finished. */
export class Tally {
  shots = noShots();
  hits = 0;
  perfects = 0;
  rallies = 0;
  rallyShots = 0;
  longestRally = 0;
  private rally = 0;
  /** Your latest counted shot, until the next hit or the point decides what became of it. */
  private open: { id: ShotId; x: number; y: number } | null = null;

  constructor(private you: number, private team: Side = 'p') {}

  see(e: GameEvent) {
    if (e.type === 'hit') {
      // Anyone touching it next means your last shot came back.
      this.close('back');
      this.rally++;
      if (e.slot !== this.you) return;
      this.hits++;
      if (e.perfect) this.perfects++;
      const id = COUNTED[e.shot], s = this.team === 'p' ? 1 : -1;
      if (id) this.open = { id, x: e.landing.x * s, y: -e.landing.z * s };
    } else if (e.type === 'point') {
      this.close(e.winner === this.team ? 'won' : 'missed');
      this.rallies++;
      this.rallyShots += this.rally;
      this.longestRally = Math.max(this.longestRally, this.rally);
      this.rally = 0;
    }
  }

  private close(fate: Fate) {
    const o = this.open;
    if (!o) return;
    this.open = null;
    const shot = this.shots[o.id];
    shot.played++;
    if (fate === 'won') shot.won++;
    shot.marks.push({ x: round(o.x), y: round(o.y), fate });
  }
}
const round = (n: number) => Math.round(n * 100) / 100;

/** The record with a finished match added. */
export function addMatch(r: PlayerRecord, m: Tally, you: number, them: number): PlayerRecord {
  const won = you > them, streak = won ? r.streak + 1 : 0;
  const shots = noShots();
  for (const { id } of SHOT_LIST) {
    const a = r.shots[id], b = m.shots[id];
    shots[id] = { played: a.played + b.played, won: a.won + b.won, marks: [...a.marks, ...b.marks].slice(-MARKS) };
  }
  return {
    games: r.games + 1, wins: r.wins + (won ? 1 : 0), streak, bestStreak: Math.max(r.bestStreak, streak),
    last: [...r.last, { you, them }].slice(-LAST_GAMES), shots,
    hits: r.hits + m.hits, perfects: r.perfects + m.perfects, rallies: r.rallies + m.rallies, rallyShots: r.rallyShots + m.rallyShots,
    longestRally: Math.max(r.longestRally, m.longestRally),
  };
}

/** Whole percentages that always add up to 100 (or are all 0). */
export function percentages(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return counts.map(() => 0);
  const exact = counts.map((c) => (c / total) * 100), out = exact.map(Math.floor);
  const order = exact.map((v, i) => [v - out[i]!, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let left = 100 - out.reduce((a, b) => a + b, 0), i = 0; left > 0; left--, i++) out[order[i]![1]]!++;
  return out;
}

export interface Style { name: string; about: string }
export interface Summary {
  /** Share of your shots, percent, in SHOT_LIST order. */
  shares: number[];
  groups: Record<Group, number>;
  winRate: number;
  /** Null until there are enough games to say. */
  style: Style | null;
}

export function summary(r: PlayerRecord): Summary {
  const shares = percentages(SHOT_LIST.map((s) => r.shots[s.id].played));
  const groups: Record<Group, number> = { attack: 0, touch: 0, length: 0 };
  SHOT_LIST.forEach((s, i) => { groups[s.group] += shares[i]!; });
  const played = shares.some((s) => s > 0);
  return { shares, groups, winRate: r.games ? Math.round((r.wins / r.games) * 100) : 0, style: r.games >= STYLE_GAMES && played ? styleOf(groups) : null };
}

/** Your play style: the biggest of the three groups if it is at least 40% of your shots. */
export function styleOf(g: Record<Group, number>): Style {
  const top = (Object.keys(g) as Group[]).reduce((a, b) => (g[b] > g[a] ? b : a));
  if (g[top] < 40) return { name: 'All-rounder', about: 'You mix power, touch and length, and no one shot gives you away.' };
  return {
    attack: { name: 'Big hitter', about: `${g.attack}% of your shots are hit hard, to finish the point.` },
    touch: { name: 'Net artist', about: `${g.touch}% of your shots are played softly, close to the net.` },
    length: { name: 'Marathoner', about: `${g.length}% of your shots go high and deep, to the back of the court.` },
  }[top];
}

// ------------------------------------------------------------------ storage
const KEY = 'shuttl.record.v1';
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Anything missing or damaged in what was saved starts from zero rather than breaking the page. */
export function readRecord(json: string | null): PlayerRecord {
  const r = emptyRecord();
  let s: Partial<PlayerRecord> | null = null;
  try { s = JSON.parse(json ?? 'null') as Partial<PlayerRecord> | null; } catch { /* damaged */ }
  if (!s || typeof s !== 'object') return r;
  for (const k of ['games', 'wins', 'streak', 'bestStreak', 'hits', 'perfects', 'rallies', 'rallyShots', 'longestRally'] as const) r[k] = count(s[k]);
  if (Array.isArray(s.last)) r.last = s.last.filter((g) => isNumber(g?.you) && isNumber(g?.them)).slice(-LAST_GAMES);
  for (const { id } of SHOT_LIST) {
    const a = s.shots?.[id];
    if (!a) continue;
    const marks = Array.isArray(a.marks) ? a.marks.filter((m) => isNumber(m?.x) && isNumber(m?.y) && ['won', 'back', 'missed'].includes(m.fate)) : [];
    r.shots[id] = { played: count(a.played), won: count(a.won), marks: marks.slice(-MARKS) };
  }
  return r;
}
export function loadRecord(): PlayerRecord {
  try {
    const r = readRecord(localStorage.getItem(KEY));
    // The best rally was the one thing kept before the record existed.
    r.longestRally = Math.max(r.longestRally, count(Number(localStorage.getItem('shuttl.best'))));
    return r;
  } catch { return emptyRecord(); }
}
export function saveRecord(r: PlayerRecord) {
  try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* no storage */ }
}
