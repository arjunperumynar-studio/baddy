/** The shot table and the swipe reader: what a swipe means at a given contact height. */
export type ShotKey =
  | 'clear' | 'lift' | 'drop' | 'smash' | 'jumpSmash' | 'netKill' | 'drive' | 'net' | 'block'
  | 'serveLong' | 'serveShort' | 'dive';

export interface Shot {
  name: string;
  /** Launch angle, degrees above horizontal. */
  angle: number;
  /** Landing distance from the net, metres: [soft, full power]. */
  depth: [number, number];
  stamina: number;
  overhead: boolean;
  /** Trail colour class: soft, drive or smash pace. */
  pace: 'soft' | 'drive' | 'smash';
}

export const SHOTS: Record<ShotKey, Shot> = {
  clear: { name: 'Clear', angle: 44, depth: [5.3, 6.4], stamina: 3, overhead: true, pace: 'soft' },
  lift: { name: 'Lift', angle: 55, depth: [5.0, 6.3], stamina: 2, overhead: false, pace: 'soft' },
  drop: { name: 'Drop', angle: 6, depth: [0.7, 1.9], stamina: 2, overhead: true, pace: 'soft' },
  smash: { name: 'Smash', angle: -10, depth: [3.4, 5.6], stamina: 12, overhead: true, pace: 'smash' },
  jumpSmash: { name: 'Jump smash', angle: -16, depth: [3.0, 5.0], stamina: 22, overhead: true, pace: 'smash' },
  netKill: { name: 'Net kill', angle: -28, depth: [1.6, 3.4], stamina: 4, overhead: false, pace: 'smash' },
  drive: { name: 'Drive', angle: 3, depth: [4.0, 6.0], stamina: 3, overhead: false, pace: 'drive' },
  net: { name: 'Net shot', angle: 48, depth: [0.4, 1.2], stamina: 1, overhead: false, pace: 'soft' },
  block: { name: 'Block', angle: 28, depth: [0.6, 1.5], stamina: 1, overhead: false, pace: 'soft' },
  serveLong: { name: 'Long serve', angle: 52, depth: [5.7, 6.5], stamina: 1, overhead: false, pace: 'soft' },
  dive: { name: 'Dive return', angle: 58, depth: [0.7, 6.2], stamina: 0, overhead: false, pace: 'soft' },
  serveShort: { name: 'Short serve', angle: 26, depth: [2.05, 2.5], stamina: 1, overhead: false, pace: 'soft' },
};

/** Contact height bands. */
export const HEIGHT = { overhead: 1.9, waist: 1.1 };

export interface Swipe {
  dir: 'up' | 'down' | 'side';
  /** Long swipe (clear/lift) versus short (drop/net). */
  long: boolean;
  /** -1 (left) to 1 (right). */
  aim: number;
  /** 0 to ~1.3; above 1 is overhit. */
  power: number;
}

export interface Stroke { t: number; x: number; y: number }

/**
 * Reads a finished stroke. Lengths are in units of the screen's short side, so the same swipe
 * reads the same on any phone. Returns null for a tap.
 */
export function readSwipe(samples: Stroke[], unit: number): Swipe | null {
  const a = samples[0], b = samples[samples.length - 1];
  if (!a || !b) return null;
  const dx = (b.x - a.x) / unit, dy = (b.y - a.y) / unit;
  const len = Math.hypot(dx, dy);
  if (len < 0.05) return null;
  // Speed from the last 120 ms of the stroke.
  const r = samples.find((s) => b.t - s.t <= 120) ?? a;
  const rt = Math.max(16, b.t - r.t) / 1000;
  let sp = Math.hypot((b.x - r.x) / unit, (b.y - r.y) / unit) / rt;
  if (r === b) sp = len / (Math.max(16, b.t - a.t) / 1000);
  const ang = (Math.atan2(dx, -dy) * 180) / Math.PI; // 0 = up, 90 = right, ±180 = down
  const abs = Math.abs(ang);
  const dir: Swipe['dir'] = abs <= 50 ? 'up' : abs >= 125 ? 'down' : 'side';
  let aim: number;
  if (dir === 'up') aim = ang / 32;
  else if (dir === 'down') aim = (Math.sign(dx) * (180 - abs)) / 32;
  else aim = Math.sign(dx) * 0.85;
  return {
    dir,
    long: len > 0.22,
    aim: Math.max(-1, Math.min(1, aim)),
    power: Math.max(0, Math.min(1.3, (sp - 0.5) / 3.2)),
  };
}

export interface ContactInfo {
  /** Contact height, metres. */
  h: number;
  /** Distance from the net, metres. */
  fromNet: number;
  /** Is the player running at the net? */
  forward: boolean;
  /** Was the incoming shot a smash? */
  facingSmash: boolean;
  stamina: number;
}

/** What shot a swipe plays at this contact. Late (low) contact only allows defensive shots. */
export function shotFor(s: Swipe, c: ContactInfo): ShotKey {
  const high = c.h >= HEIGHT.overhead, low = c.h < HEIGHT.waist;
  if (s.dir === 'down') {
    if (low) return 'block';
    if (c.h >= SHOTS_NET_KILL_H && c.fromNet < 2.3) return 'netKill';
    if (high) return c.forward && c.stamina >= SHOTS.jumpSmash.stamina ? 'jumpSmash' : 'smash';
    return 'drive';
  }
  if (s.dir === 'side') return low && c.h < 0.6 ? 'lift' : 'drive';
  if (s.long) return high ? 'clear' : c.h >= HEIGHT.waist ? 'clear' : 'lift';
  if (high) return 'drop';
  if (low) return c.facingSmash ? 'block' : 'net';
  return c.fromNet < 2.5 ? 'net' : 'drop';
}
const SHOTS_NET_KILL_H = 1.6;

export type Assist = 'snap' | 'free';

/** Where a shot is aimed before timing spread: x across, depth from the net. */
export function aimPoint(key: ShotKey, s: { aim: number; power: number }, assist: Assist, allowOverhit: boolean) {
  const shot = SHOTS[key];
  let aim = s.aim;
  if (assist === 'snap') aim = aim > 0.3 ? 1 : aim < -0.3 ? -1 : 0;
  const p = Math.min(1, s.power);
  let depth = shot.depth[0] + (shot.depth[1] - shot.depth[0]) * p;
  if (allowOverhit && s.power > 1) depth += (s.power - 1) * 1.6;
  const reach = key === 'net' || key === 'block' || key === 'drop' ? 1.9 : 2.15;
  return { x: aim * reach, depth };
}
