/**
 * Shuttle physics. Metres, seconds. x across the court (player's right is +x),
 * y up, z along the court: the player's half is z > 0, the opponent's z < 0, net at z = 0.
 * The shuttle feels gravity plus quadratic air drag, which gives its steep, late drop.
 */
export interface V3 { x: number; y: number; z: number }

export const G = 9.81;
/** Terminal speed of a feather shuttle, about 6.8 m/s. */
export const TERMINAL = 6.8;
export const DRAG = G / (TERMINAL * TERMINAL);
/** Fixed simulation step, 120 Hz. */
export const DT = 1 / 120;

/** Singles court (BWF dimensions). */
export const COURT = {
  halfW: 2.59, // singles sideline
  doublesHalfW: 3.05,
  halfL: 6.7, // back line
  netH: 1.55, // net height at the posts; 1.524 in the middle, rounded up for clearance checks
  shortLine: 1.98, // short service line
} as const;

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const copy = (a: V3): V3 => ({ x: a.x, y: a.y, z: a.z });
export const hdist = (a: V3, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
export const speed = (v: V3) => Math.hypot(v.x, v.y, v.z);

/** One integration step, in place. Returns true if the shuttle hit the net during the step. */
export function step(p: V3, v: V3, dt = DT, net = false): boolean {
  const k = DRAG * speed(v);
  v.x -= k * v.x * dt;
  v.y -= (G + k * v.y) * dt;
  v.z -= k * v.z * dt;
  const pz = p.z;
  p.x += v.x * dt;
  p.y += v.y * dt;
  p.z += v.z * dt;
  if (net && pz * p.z < 0) {
    // Crossed the net plane: find the height at the crossing.
    const f = pz / (pz - p.z);
    const y = p.y - v.y * dt * (1 - f);
    if (y < COURT.netH && Math.abs(p.x) < COURT.doublesHalfW + 0.05) {
      // Caught by the net: drops straight down on the hitter's side.
      p.z = Math.sign(pz) * 0.06;
      v.x *= 0.1;
      v.z = 0;
      v.y = Math.min(v.y, 0) * 0.3;
      return true;
    }
  }
  return false;
}

export interface Flight { land: V3; time: number; netY: number | null; apex: number }

/** Flies a shuttle (without the net) until it lands; reports where, when, and its height over the net. */
export function fly(p0: V3, v0: V3, maxT = 6): Flight {
  const p = copy(p0), v = copy(v0);
  let t = 0, netY: number | null = null, apex = p.y;
  while (t < maxT) {
    const pz = p.z;
    step(p, v);
    t += DT;
    if (netY === null && pz * p.z < 0) netY = p.y;
    if (p.y > apex) apex = p.y;
    if (p.y <= 0) break;
  }
  return { land: p, time: t, netY, apex };
}

/**
 * Finds the launch velocity that lands the shuttle at `target` (on the ground), leaving at `angle`
 * degrees above horizontal (negative is downwards). If the shot would not clear the net by `clear`
 * metres, the angle is raised until it does.
 */
export function solveLaunch(from: V3, target: { x: number; z: number }, angle: number, clear = 0.12): V3 {
  const dx = target.x - from.x, dz = target.z - from.z;
  const D = Math.max(0.05, Math.hypot(dx, dz));
  const ux = dx / D, uz = dz / D;
  const crosses = from.z * target.z < 0;
  let a = angle;
  let best: V3 = v3();
  for (let tries = 0; tries < 20; tries++) {
    const r = (a * Math.PI) / 180, ca = Math.cos(r), sa = Math.sin(r);
    const make = (s: number): V3 => ({ x: ux * ca * s, y: sa * s, z: uz * ca * s });
    const reach = (s: number) => {
      const f = fly(from, make(s));
      return { d: (f.land.x - from.x) * ux + (f.land.z - from.z) * uz, netY: f.netY };
    };
    let lo = 0.3, hi = 120;
    if (reach(hi).d < D) lo = hi;
    else for (let i = 0; i < 26; i++) {
      const m = (lo + hi) / 2;
      if (reach(m).d < D) lo = m; else hi = m;
    }
    best = make(hi);
    const r2 = reach(hi);
    if (!crosses || (r2.netY !== null && r2.netY > COURT.netH + clear)) return best;
    a += 3;
  }
  return best;
}

/**
 * A smash harder or softer than usual: `v` is the usual launch at `target`, `pace` the multiplier.
 * A harder one flies flatter and lands deeper, but is kept off the back line it was not aimed at.
 * A softer one is hit a little higher to the same spot, so it still clears the net.
 */
export function repace(from: V3, target: { x: number; z: number }, angle: number, v: V3, pace: number): V3 {
  const scaled = (q: V3): V3 => ({ x: q.x * pace, y: q.y * pace, z: q.z * pace });
  const side = Math.sign(target.z), deep = Math.abs(target.z);
  if (pace > 1) {
    const cap = Math.max(deep, COURT.halfL - 0.4);
    let out = scaled(v);
    for (let i = 0, z = deep; i < 3; i++) {
      const over = fly(from, out).land.z * side - cap;
      if (over <= 0) break;
      z = Math.max(1, z - over * 1.2);
      out = scaled(solveLaunch(from, { x: target.x, z: z * side }, angle));
    }
    return out;
  }
  const want = speed(v) * pace;
  let out = v;
  for (let a = angle + 2; a <= angle + 40 && speed(out) > want; a += 2) out = solveLaunch(from, target, a);
  return out;
}

/** Predicts the path from a state: one point per step, until the shuttle lands. Net included. */
export function predict(p0: V3, v0: V3, maxT = 3): { pts: V3[]; netHit: boolean } {
  const p = copy(p0), v = copy(v0), pts: V3[] = [];
  let netHit = false;
  for (let t = 0; t < maxT; t += DT) {
    if (step(p, v, DT, true)) netHit = true;
    pts.push(copy(p));
    if (p.y <= 0) break;
  }
  return { pts, netHit };
}
