/**
 * The match simulation: bodies, shuttle, rally rules, scoring, the opponent AI and the player's
 * timing window. No rendering here, so a whole match can run headless in tests.
 */
import { COURT, DT, copy, hdist, predict, solveLaunch, speed, step, v3, type V3 } from './physics';
import { SHOTS, aimPoint, shotFor, type ShotKey, type Swipe } from './shots';

export type Side = 'p' | 'a';
export type Difficulty = 'casual' | 'standard' | 'pro';

export interface Settings {
  points: 11 | 15 | 21;
  difficulty: Difficulty;
  lefty: boolean;
}

export interface Level {
  /** Hit window and Perfect band, seconds either side of the ideal moment. */
  window: number;
  perfect: number;
  aiSpeed: number;
  aiReact: number;
  /** Opponent placement error, metres. */
  aiError: number;
  /** Chance the opponent correctly leaves a shuttle that is going out. */
  aiLeave: number;
  /** Opponent errors: chance per shot to misjudge and play it into the net or long. */
  aiBlunder: number;
  assist: 'snap' | 'free';
  /** Player's horizontal reach, metres. Past REACH the hit is a stretch and comes off wobbly. */
  reach: number;
  preview: boolean;
  overhit: boolean;
}

export const LEVELS: Record<Difficulty, Level> = {
  casual: { window: 0.15, perfect: 0.05, aiSpeed: 3.5, aiReact: 0.34, aiError: 0.85, aiLeave: 0.4, aiBlunder: 0.07, assist: 'snap', reach: 2.1, preview: true, overhit: false },
  standard: { window: 0.09, perfect: 0.03, aiSpeed: 4.3, aiReact: 0.24, aiError: 0.55, aiLeave: 0.75, aiBlunder: 0.035, assist: 'free', reach: 1.75, preview: true, overhit: false },
  pro: { window: 0.05, perfect: 0.015, aiSpeed: 5.0, aiReact: 0.16, aiError: 0.3, aiLeave: 0.95, aiBlunder: 0.015, assist: 'free', reach: 1.4, preview: false, overhit: true },
};

/** Horizontal reach from the body to the contact point, metres. */
export const REACH = 1.4;
/** The early side of the hit window is this much longer than the late side. */
export const EARLY = 1.5;
/** How far a dive can take the player to a low shuttle, metres. */
export const DIVE_REACH = 3.3;
const DIVE_SPEED = 7.5;
const DIVE_COST = 20;
/** The feet stop this far short of the shuttle: the body lies out along the floor and the racket reaches it. */
const DIVE_LAY = 2.45;
/** A dive only goes for a shuttle in front: its forward share of the distance must be at least this. */
const DIVE_FRONT = 0.45;
/** A swipe this recent still counts as reaching for the shuttle when the dive launches, seconds. */
const DIVE_SWIPE_MEMORY = 0.6;
/** Only a low shuttle is worth diving for, metres. */
const DIVE_MAX_H = 1.0;

/** Which stroke the racket makes, from where the shuttle is met relative to the body. */
export type SwingKind = 'overhead' | 'forehand' | 'backhand' | 'under' | 'underBack' | 'dive';

/** Picks the stroke for a contact point given in the body's own frame (x to its right, z forward). */
export function swingKindFor(rel: V3, key: ShotKey | null): SwingKind {
  if (key === 'dive') return 'dive';
  const low = rel.y < 1.15 || key === 'serveLong' || key === 'serveShort' || key === 'lift' || key === 'net' || key === 'block';
  if (low && rel.y < 1.5) return rel.x < -0.2 ? 'underBack' : 'under';
  if (rel.y >= 1.75) return 'overhead';
  return rel.x < -0.1 ? 'backhand' : 'forehand';
}
const MAX_CONTACT_H = 2.9;
const BASE_Z = 3.3;
const RUN_SPEED = 5.2;

export interface Body {
  x: number; z: number; vx: number; vz: number;
  /** Sim time of the last swing, for the animation. */
  swingT: number;
  swingShot: ShotKey | null;
  jumpT: number;
  /** The stroke and where it met the shuttle, in the body's frame, for the swing animation. */
  kind: SwingKind;
  contact: V3;
  diveT: number;
  /** On the floor after a dive until this time. */
  downUntil: number;
  /** The next stroke being prepared for, so the racket can take its backswing before contact. */
  prepT: number;
  prepKind: SwingKind;
  prepContact: V3;
  /** When the other side last hit: the split-step hop. */
  splitT: number;
}

export interface Shuttle {
  p: V3; v: V3;
  held: boolean;
  live: boolean;
  lastHitter: Side;
  shot: ShotKey;
  serve: { fromX: number } | null;
  netHit: boolean;
  /** How badly the shot was struck, 0 clean to 1 a frame hit; the shuttle tumbles in flight. */
  wobble: number;
  /** Where the current flight will land, and whether that is in. */
  landing: V3 | null;
  landingIn: boolean;
}

/** How the player's last swing was read, for the power and timing readout. */
export interface SwingRead {
  shot: ShotKey;
  power: number;
  /** Signed seconds from the ideal moment; negative is early. */
  dt: number;
  timing: 'perfect' | 'good' | 'early' | 'late' | 'mishit' | 'miss';
}

export interface Ideal { t: number; pos: V3; locked: boolean }

export type GameEvent =
  | { type: 'hit'; who: Side; shot: ShotKey; perfect: boolean; rush: boolean; q: number; mishit: boolean }
  | { type: 'swing'; read: SwingRead }
  | { type: 'whiff'; reason: string }
  | { type: 'land'; at: V3; inside: boolean }
  | { type: 'point'; winner: Side; reason: string }
  | { type: 'rush' }
  | { type: 'over'; winner: Side };

interface Plan { t: number; pos: V3; leave: boolean; done: boolean }

export interface Stats { hits: number; perfects: number; longestRally: number; winners: number; smashes: number }

const sideSign = (s: Side) => (s === 'p' ? 1 : -1);
const other = (s: Side): Side => (s === 'p' ? 'a' : 'p');
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export class Game {
  t = 0;
  mode: 'serve' | 'rally' | 'point' | 'over' = 'serve';
  modeT = 0;
  score = { p: 0, a: 0 };
  server: Side = 'p';
  rally = 0;
  level: Level;
  P: Body = mkBody(0.7, BASE_Z);
  A: Body = mkBody(-0.7, -BASE_Z);
  sh: Shuttle = { p: v3(), v: v3(), held: true, live: false, lastHitter: 'a', shot: 'clear', serve: null, netHit: false, wobble: 0, landing: null, landingIn: true };
  stamina = 100;
  rushMeter = 0;
  rushUsed = false;
  /** Joystick input, each -1..1; z is towards the back of the court. */
  move = { x: 0, z: 0 };
  dashing = false;
  ideal: Ideal | null = null;
  /**
   * A low shuttle in front that is out of normal reach but a dive can still get to. Reaching for it
   * (running at it, or swiping) throws the player into a dive automatically at the last moment.
   */
  diveSpot: Ideal | null = null;
  private diving: Ideal | null = null;
  /** The swipe that asked for a dive, kept until the dive launches. */
  private reachSwipe: { sw: Swipe; t: number } | null = null;
  swingLock = 0;
  timeScale = 1;
  slowmo = 0;
  hitstop = 0;
  events: GameEvent[] = [];
  stats: Stats = { hits: 0, perfects: 0, longestRally: 0, winners: 0, smashes: 0 };
  /** Lets the AI play the player's side too (tests, attract mode). */
  autopilot = false;
  private plans: Record<Side, Plan | null> = { p: null, a: null };
  private reactAt: Record<Side, number> = { p: 0, a: 0 };
  private acc = 0;

  constructor(public settings: Settings, private rand: () => number = Math.random) {
    this.level = LEVELS[settings.difficulty];
    this.setupServe();
  }

  /** Advance by real seconds; runs fixed 120 Hz steps, slowed by slow motion and frozen by hit-stop. */
  update(realDt: number) {
    realDt = Math.min(realDt, 0.1);
    if (this.hitstop > 0) { this.hitstop -= realDt; return; }
    if (this.slowmo > 0) this.slowmo -= realDt;
    this.timeScale = this.slowmo > 0 ? 0.3 : 1;
    this.acc += realDt * this.timeScale;
    while (this.acc >= DT) { this.acc -= DT; this.tick(); }
  }

  /** A finished swipe from the player. `ageMs` is how long ago the swing began; timing is judged from then. */
  swing(sw: Swipe, ageMs = 0) {
    if (this.mode === 'over' || this.autopilot) return;
    const P = this.P, sh = this.sh;
    if (this.mode === 'serve') {
      if (this.server !== 'p' || !sh.held) return;
      const key: ShotKey = sw.long || sw.dir !== 'up' ? 'serveLong' : 'serveShort';
      const sx = Math.sign(P.x) || 1;
      const s = SHOTS[key];
      const depth = s.depth[0] + (s.depth[1] - s.depth[0]) * Math.min(1, sw.power);
      this.hit('p', key, -sx * 1.25 + sw.aim * 0.45, depth, 0, false);
      this.emit({ type: 'swing', read: { shot: key, power: sw.power, dt: 0, timing: 'good' } });
      return;
    }
    if (this.t < this.swingLock || this.t < P.downUntil || this.diving) return;
    // Out of reach but a dive can get there: the swipe becomes the reach for it.
    if (this.mode === 'rally' && !this.ideal && this.canDive) {
      this.reachSwipe = { sw, t: this.t };
      this.swingLock = this.t + 0.3;
      return;
    }
    this.swingLock = this.t + 0.3;
    P.swingT = this.t;
    P.swingShot = null;
    const c = this.ideal?.pos ?? sh.p;
    P.contact = this.rel(P, c, 'p');
    P.kind = swingKindFor(P.contact, null);
    if (this.mode !== 'rally' || !sh.live || sh.lastHitter !== 'a') return;
    const id = this.ideal;
    const dist = id ? hdist(id.pos, P) : Infinity;
    if (!id || dist > this.level.reach + 0.5) {
      this.emit({ type: 'swing', read: { shot: this.shotForPlayer(sw), power: sw.power, dt: 0, timing: 'miss' } });
      return this.whiff('Too far');
    }
    const low = this.stamina < 30 ? 0.8 : 1;
    const w = this.level.window * low, pf = this.level.perfect * low;
    const dt = this.t - Math.min(ageMs, 250) / 1000 * this.timeScale - id.t;
    // Early swings get a longer window than late ones: reaching out in front is easier than catching up.
    const span = dt < 0 ? w * EARLY : w;
    if (Math.abs(dt) > span) {
      this.emit({ type: 'swing', read: { shot: this.shotForPlayer(sw), power: sw.power, dt, timing: 'miss' } });
      return this.whiff(dt < 0 ? 'Too early' : 'Too late');
    }
    // A stretch past normal reach can't be Perfect and wobbles more the further it is.
    const stretch = Math.max(0, Math.min(1, (dist - REACH) / Math.max(0.1, this.level.reach - REACH)));
    const perfect = Math.abs(dt) <= pf && stretch < 0.25;
    const q = perfect ? 0 : Math.max(Math.abs(dt) / span, stretch * 0.75);
    const key = this.shotForPlayer(sw);
    const aim = aimPoint(key, sw, this.level.assist, this.level.overhit);
    const mishit = this.hit('p', key, aim.x, aim.depth, q, perfect, dt);
    const timing: SwingRead['timing'] = perfect ? 'perfect' : mishit ? 'mishit' : q < 0.4 ? 'good' : dt < 0 ? 'early' : 'late';
    this.emit({ type: 'swing', read: { shot: key, power: sw.power, dt, timing } });
  }

  /** The shot the swipe would play right now (for the preview marker and the swing). */
  shotForPlayer(sw: Swipe): ShotKey {
    const c = this.ideal?.pos ?? this.sh.p;
    return shotFor(sw, {
      h: c.y, fromNet: Math.abs(c.z), forward: this.move.z < -0.45,
      facingSmash: SHOTS[this.sh.shot].pace === 'smash', stamina: this.stamina,
    });
  }

  /** Where the swipe would land, for the preview marker (no timing spread). */
  previewTarget(sw: Swipe): { x: number; z: number } | null {
    if (!this.level.preview) return null;
    if (this.mode === 'serve') {
      if (this.server !== 'p') return null;
      const key: ShotKey = sw.long || sw.dir !== 'up' ? 'serveLong' : 'serveShort';
      const s = SHOTS[key];
      return { x: -(Math.sign(this.P.x) || 1) * 1.25 + sw.aim * 0.45, z: -(s.depth[0] + (s.depth[1] - s.depth[0]) * Math.min(1, sw.power)) };
    }
    if (!this.ideal) return null;
    const a = aimPoint(this.shotForPlayer(sw), sw, this.level.assist, this.level.overhit);
    return { x: a.x, z: -a.depth };
  }

  /** Could the player dive for the incoming shuttle right now? */
  get canDive() {
    return !!this.diveSpot && !this.diving && this.stamina >= DIVE_COST && this.t >= this.P.downUntil && this.mode === 'rally';
  }

  /** Is the player in a dive (in the air or on the floor)? */
  get isDiving() { return !!this.diving || this.t < this.P.downUntil; }

  /**
   * Dives automatically: when no normal hit is possible, the player is reaching for a low shuttle in
   * front (pushing the stick towards it, or has swiped at it) and waiting any longer would be too late.
   */
  private autoDive() {
    const spot = this.diveSpot, P = this.P;
    if (!spot || !this.canDive || this.autopilot || this.ideal) return;
    if (this.reachSwipe && this.t - this.reachSwipe.t > DIVE_SWIPE_MEMORY) this.reachSwipe = null;
    const dx = spot.pos.x - P.x, dz = spot.pos.z - P.z, d = Math.hypot(dx, dz);
    const m = Math.hypot(this.move.x, this.move.z);
    const towards = m > 0.3 && (this.move.x * dx + this.move.z * dz) / (m * d) > 0.55;
    if (!towards && !this.reachSwipe) return;
    // Launch as late as still gets there: a little anticipation crouch, then the flight.
    const lead = 0.12 + Math.max(0, d - DIVE_LAY) / DIVE_SPEED;
    if (spot.t - this.t > lead) return;
    this.diving = spot;
    this.stamina -= DIVE_COST;
    P.diveT = this.t;
    P.kind = 'dive';
    P.swingShot = 'dive';
    P.contact = this.rel(P, spot.pos, 'p');
    P.prepT = -9;
  }

  /**
   * The return off a dive: soft and short, aimed by the swipe if there was one. The further the
   * stretch and the lower the shuttle, the weaker it comes off, and some go into the net.
   */
  private diveReturn(stretch: number) {
    const sh = this.sh, sw = this.reachSwipe?.sw ?? null;
    this.reachSwipe = null;
    const low = clamp((0.6 - sh.p.y) / 0.5, 0, 1);
    const weak = clamp(0.35 + 0.4 * stretch + 0.25 * low, 0, 1);
    const aim = sw ? clamp(sw.aim, -1, 1) * 1.6 : (this.A.x > 0 ? -1.3 : 1.3);
    const d = SHOTS.dive.depth;
    const power = sw ? Math.min(1, sw.power) : 0.35;
    const depth = d[0] + (d[1] - d[0]) * power * (1 - 0.5 * weak);
    // Less power behind it: sometimes not enough to clear the tape.
    const netChance = 0.12 + 0.3 * weak;
    const scale = this.rand() < netChance ? 0.62 + this.rand() * 0.12 : 1;
    this.hit('p', 'dive', aim, depth, 0.25 + 0.35 * weak, false, 0, scale);
    this.emit({ type: 'swing', read: { shot: 'dive', power: power * (1 - 0.5 * weak), dt: 0, timing: scale < 1 ? 'mishit' : 'good' } });
  }

  /** A world point in a body's own frame: x to its right, y up, z forward (towards the net). */
  private rel(b: Body, p: V3, who: Side): V3 {
    const s = sideSign(who);
    return { x: (p.x - b.x) * s, y: p.y, z: -(p.z - b.z) * s };
  }

  dash() {
    if (this.mode !== 'rally' || this.stamina < 15 || this.autopilot) return;
    this.stamina -= 15;
    this.dashing = true;
  }

  // ---------------------------------------------------------------- internals

  private emit(e: GameEvent) { this.events.push(e); }

  private whiff(reason: string) { this.emit({ type: 'whiff', reason }); }

  private tick() {
    this.t += DT;
    this.modeT += DT;
    const sh = this.sh;
    if (this.mode === 'serve') {
      this.holdShuttle();
      const aiServes = this.server === 'a' || this.autopilot;
      if (aiServes && this.modeT > 1.1) this.brainServe(this.server);
      return;
    }
    if (this.mode === 'point') {
      this.moveBodies();
      if (this.modeT > 1.6) this.nextPoint();
      return;
    }
    if (this.mode === 'over') return;
    // Rally.
    if (sh.live) {
      if (step(sh.p, sh.v, DT, true)) sh.netHit = true;
      if (sh.p.y <= 0) { sh.p.y = 0; this.land(); }
    }
    this.updateIdeal();
    this.autoDive();
    if (this.diving) this.P.contact = this.rel(this.P, this.diving.pos, 'p');
    if (this.diving && this.t >= this.diving.t) {
      const reach = hdist(this.diving.pos, this.P);
      this.diving = null;
      if (sh.live && sh.lastHitter === 'a') {
        this.diveReturn(clamp((reach - DIVE_LAY) / (DIVE_REACH - DIVE_LAY), 0, 1));
      }
      this.P.downUntil = this.t + 0.9;
    }
    this.brain('a');
    if (this.autopilot) this.brain('p');
    this.moveBodies();
    this.stamina = clamp(this.stamina + DT * (Math.hypot(this.P.vx, this.P.vz) < 1.5 ? 9 : 3), 0, 100);
  }

  private holdShuttle() {
    const b = this.server === 'p' ? this.P : this.A, s = sideSign(this.server);
    this.sh.p = v3(b.x + 0.25 * s, 1.05, b.z - 0.35 * s);
    this.sh.v = v3();
  }

  private setupServe() {
    const srv = this.server;
    const even = this.score[srv] % 2 === 0;
    // Both players stand in their right court when the server's score is even. The player's right
    // is +x; the opponent faces us, so its right is -x.
    const px = even ? 0.65 : -0.65;
    Object.assign(this.P, mkBody(px, srv === 'p' ? 3.0 : 3.4));
    Object.assign(this.A, mkBody(-px, srv === 'a' ? -3.0 : -3.4));
    this.sh.held = true;
    this.sh.landing = null;
    this.sh.wobble = 0;
    this.sh.live = false;
    this.sh.netHit = false;
    this.sh.serve = null;
    this.ideal = null;
    this.diveSpot = null;
    this.diving = null;
    this.reachSwipe = null;
    this.plans = { p: null, a: null };
    this.rally = 0;
    this.rushUsed = false;
    this.mode = 'serve';
    this.modeT = 0;
    this.holdShuttle();
  }

  private nextPoint() {
    const { p, a } = this.score;
    const target = this.settings.points, cap = target === 21 ? 30 : target === 15 ? 21 : 15;
    const won = (x: number, y: number) => (x >= target && x - y >= 2) || x >= cap;
    if (won(p, a) || won(a, p)) {
      this.mode = 'over';
      this.emit({ type: 'over', winner: won(p, a) ? 'p' : 'a' });
      return;
    }
    this.setupServe();
  }

  /** Plays a shot from wherever the shuttle is now. */
  /** Plays the shot; returns true if it was a mishit off the frame. `dt` is the signed timing error. */
  private hit(who: Side, key: ShotKey, aimX: number, depth: number, q: number, perfect: boolean, dt = 0, scale = 1): boolean {
    const sh = this.sh, s = sideSign(who), body = who === 'p' ? this.P : this.A;
    const shot = SHOTS[key];
    let rush = false;
    if (who === 'p') {
      this.stats.hits++;
      if (perfect) { this.stats.perfects++; this.rushMeter = Math.min(100, this.rushMeter + 18); }
      if (this.rally >= 5) this.rushMeter = Math.min(100, this.rushMeter + 4);
      if (shot.overhead && this.rushMeter >= 100 && !this.rushUsed) {
        rush = true; this.rushUsed = true; this.rushMeter = 0; this.slowmo = 0.65;
        this.emit({ type: 'rush' });
      }
      this.stamina = Math.max(0, this.stamina - shot.stamina);
      if (key === 'smash' || key === 'jumpSmash') this.stats.smashes++;
    }
    // Off-centre timing spreads the shot and takes pace off it.
    // Off-centre timing: a little spread near the middle of the window; towards its edges the shot
    // wobbles (early goes long and pulled, late falls short and pushed), and right at the edge it
    // can come off the frame entirely.
    const spread = perfect ? 0 : q < 0.4 ? q : q * 1.7;
    const way = Math.sign(dt);
    let tx = aimX + (this.rand() - 0.5) * 1.3 * spread - way * q * q * 0.9;
    let tz = depth * (1 - 0.08 * spread - way * 0.14 * q * q) + (this.rand() - 0.5) * 0.9 * spread;
    const mishit = !perfect && q > 0.8 && this.rand() < 0.5;
    if (mishit) {
      tx = aimX + (this.rand() < 0.5 ? -1 : 1) * (1.4 + this.rand() * 1.4);
      tz = depth * (0.35 + this.rand() * 1.1);
    }
    const from = copy(sh.p);
    if (sh.held) { from.y = 1.0; }
    let v = solveLaunch(from, { x: tx, z: -s * tz }, shot.angle + (mishit ? 10 * (this.rand() - 0.3) : 0));
    if (mishit) v = { x: v.x * 0.9, y: v.y, z: v.z * 0.9 };
    if (scale !== 1) v = { x: v.x * scale, y: v.y * scale, z: v.z * scale };
    const boost = rush ? 1.2 : perfect ? 1.06 : 1;
    if (boost !== 1 && shot.pace === 'smash') v = { x: v.x * boost, y: v.y * boost, z: v.z * boost };
    sh.v = v;
    sh.p = from;
    sh.serve = key === 'serveLong' || key === 'serveShort' ? { fromX: body.x } : null;
    sh.held = false;
    sh.live = true;
    sh.netHit = false;
    sh.lastHitter = who;
    sh.shot = key;
    sh.wobble = perfect ? 0 : mishit ? 1 : q < 0.4 ? 0 : q;
    const path = predict(from, v, 6).pts;
    const land = path[path.length - 1] ?? from;
    sh.landing = copy(land);
    sh.landingIn = Math.abs(land.x) <= COURT.halfW + 0.02 && Math.abs(land.z) <= COURT.halfL + 0.02;
    this.mode = 'rally';
    this.rally++;
    body.swingT = this.t;
    body.swingShot = key;
    body.contact = this.rel(body, from, who);
    body.kind = swingKindFor(body.contact, key);
    if (key === 'jumpSmash') body.jumpT = this.t;
    body.prepT = -9;
    (who === 'p' ? this.A : this.P).splitT = this.t;
    this.ideal = null;
    this.plans[other(who)] = null;
    this.plans[who] = null;
    this.reactAt[other(who)] = this.t + (other(who) === 'a' || this.autopilot ? this.level.aiReact : 0);
    if (shot.pace === 'smash') this.hitstop = 0.07;
    this.emit({ type: 'hit', who, shot: key, perfect, rush, q, mishit });
    return mishit;
  }

  private land() {
    const sh = this.sh, p = sh.p;
    sh.live = false;
    const hitter = sh.lastHitter;
    let inside = Math.abs(p.x) <= COURT.halfW + 0.02 && Math.abs(p.z) <= COURT.halfL + 0.02;
    if (sh.serve) {
      const r = -sideSign(hitter);
      inside = inside && p.z * r > 0 && Math.abs(p.z) >= COURT.shortLine - 0.02 && p.x * -Math.sign(sh.serve.fromX) >= -0.02;
    }
    const landedOn: Side = p.z > 0 ? 'p' : 'a';
    const winner: Side = inside ? other(landedOn) : other(hitter);
    let reason: string;
    if (sh.netHit) reason = 'Net';
    else if (!inside) reason = sh.serve ? 'Service fault' : 'Out';
    else reason = winner === hitter ? 'Winner' : 'Into the net';
    if (inside && winner === hitter && hitter === 'p') { this.stats.winners++; this.rushMeter = Math.min(100, this.rushMeter + 20); }
    this.score[winner]++;
    this.server = winner;
    this.stats.longestRally = Math.max(this.stats.longestRally, this.rally);
    this.mode = 'point';
    this.modeT = 0;
    this.ideal = null;
    this.emit({ type: 'land', at: copy(p), inside });
    this.emit({ type: 'point', winner, reason });
  }

  /** The best moment for the player to hit the incoming shuttle: as high and as close as they can reach. */
  private updateIdeal() {
    const sh = this.sh;
    if (!sh.live || sh.lastHitter !== 'a' || this.autopilot) {
      this.ideal = null; this.diveSpot = null;
      if (!this.autopilot) this.P.prepT = -9;
      return;
    }
    if (this.ideal?.locked) { this.diveSpot = null; return; }
    const { pts } = predict(sh.p, sh.v, 2.5);
    // A dive reaches further but only for a low shuttle, and only if the player can get there in time.
    let dive: Ideal | null = null;
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i]!;
      if (q.z < 0.2 || q.y < 0.08 || q.y > DIVE_MAX_H) continue;
      const d = hdist(q, this.P), ti = (i + 1) * DT;
      if (d <= this.level.reach || d > Math.max(DIVE_REACH, this.level.reach + 1) || Math.max(0, d - DIVE_LAY) / DIVE_SPEED + 0.1 > ti) continue;
      // Only in front: a dive goes forwards (or forwards and across), never backwards.
      if ((this.P.z - q.z) / d < DIVE_FRONT) continue;
      if (!dive || q.y > dive.pos.y) dive = { t: this.t + ti, pos: q, locked: false };
    }
    let best: Ideal | null = null, bestScore = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i]!;
      if (q.z < 0.2 || q.y < 0.1 || q.y > MAX_CONTACT_H) continue;
      const d = hdist(q, this.P);
      if (d > this.level.reach) continue;
      const score = Math.min(q.y, 2.7) - 0.8 * d - (d > REACH ? 1.2 * (d - REACH) : 0);
      if (score > bestScore) { bestScore = score; best = { t: this.t + (i + 1) * DT, pos: q, locked: false }; }
    }
    if (best && best.t - this.t < 0.2) best.locked = true;
    this.ideal = best;
    // Dive only when no normal hit is possible.
    this.diveSpot = best ? null : dive;
    this.prep(this.P, best ? best.t : -9, best?.pos ?? null, 'p');
  }

  /** Marks the stroke a body is getting ready for, for the backswing animation. */
  private prep(b: Body, t: number, pos: V3 | null, who: Side) {
    b.prepT = t;
    if (!pos) return;
    b.prepContact = this.rel(b, pos, who);
    b.prepKind = swingKindFor(b.prepContact, null);
  }

  private moveBodies() {
    const P = this.P, A = this.A;
    if (!this.autopilot) {
      let tx = 0, tz = 0;
      const sp = RUN_SPEED * (this.stamina < 30 ? 0.8 : 1);
      const dv = this.diving;
      if (this.t < P.downUntil) { tx = 0; tz = 0; }
      else if (dv) {
        // Launch at the shuttle, stopping an arm and racket short of it.
        const dx = dv.pos.x - P.x, dz = dv.pos.z - P.z, d = Math.hypot(dx, dz);
        // A short crouch first, then the push off.
        const crouch = this.t - P.diveT < 0.1;
        const v = !crouch && d > DIVE_LAY ? Math.min(DIVE_SPEED * 1.2, (d - DIVE_LAY) / Math.max(0.05, dv.t - this.t) + 1) : 0;
        tx = d > 0 ? (dx / d) * v : 0; tz = d > 0 ? (dz / d) * v : 0;
        P.vx = tx; P.vz = tz;
      } else if (this.mode !== 'serve' && (this.move.x || this.move.z)) {
        tx = this.move.x * sp; tz = this.move.z * sp; this.dashing = false;
      } else if (this.dashing || (this.mode === 'rally' && this.sh.lastHitter === 'p')) {
        // Drift back to base after a shot; a dash gets there fast.
        const dx = -P.x * 0.9, dz = BASE_Z - P.z, d = Math.hypot(dx, dz);
        const v = this.dashing ? 9 : 2;
        if (d > 0.08) { tx = (dx / d) * Math.min(v, d * 6); tz = (dz / d) * Math.min(v, d * 6); } else this.dashing = false;
      }
      const k = Math.min(1, DT * 18);
      P.vx += (tx - P.vx) * k; P.vz += (tz - P.vz) * k;
      P.x += P.vx * DT; P.z += P.vz * DT;
    }
    P.x = clamp(P.x, -3.3, 3.3); P.z = clamp(P.z, 0.35, 7.6);
    A.x = clamp(A.x, -3.3, 3.3); A.z = clamp(A.z, -7.6, -0.35);
  }

  // ---------------------------------------------------------------- AI

  private brainServe(who: Side) {
    const b = who === 'p' ? this.P : this.A;
    const long = this.rand() < 0.6;
    const key: ShotKey = long ? 'serveLong' : 'serveShort';
    const s = SHOTS[key];
    this.hit(who, key, -Math.sign(b.x) * (1.1 + this.rand() * 0.5), s.depth[0] + this.rand() * (s.depth[1] - s.depth[0]), 0, false);
  }

  /** The AI for one side: read the flight, run to the best contact point, then hit or leave it. */
  private brain(who: Side) {
    const sh = this.sh, s = sideSign(who), body = who === 'p' ? this.P : this.A, L = this.level;
    const sp = L.aiSpeed;
    let tx: number, tz: number, vmax: number;
    if (this.mode === 'rally' && sh.live && sh.lastHitter !== who) {
      if (this.t < this.reactAt[who]) { tx = body.x; tz = body.z; vmax = 0; }
      else {
        let plan = this.plans[who];
        if (!plan) plan = this.plans[who] = this.makePlan(who);
        if (plan.leave) { tx = body.x; tz = body.z; vmax = 0; }
        else {
          tx = plan.pos.x; tz = plan.pos.z + s * 0.15; vmax = sp;
          if (!plan.done) this.prep(body, plan.t, plan.pos, who);
          if (!plan.done && this.t >= plan.t) {
            plan.done = true;
            if (hdist(sh.p, body) < REACH + 0.25 && sh.p.y < MAX_CONTACT_H + 0.1 && sh.p.z * s > 0) this.brainHit(who);
          }
        }
      }
    } else {
      // Recover towards base, shaded a little towards where the shuttle went.
      tx = clamp(sh.p.x * 0.25, -0.8, 0.8); tz = s * BASE_Z; vmax = sp * 0.7;
    }
    const dx = tx - body.x, dz = tz - body.z, d = Math.hypot(dx, dz);
    const v = Math.min(vmax, d * 8);
    const wx = d > 0.01 ? (dx / d) * v : 0, wz = d > 0.01 ? (dz / d) * v : 0;
    const k = Math.min(1, DT * 14);
    body.vx += (wx - body.vx) * k; body.vz += (wz - body.vz) * k;
    body.x += body.vx * DT; body.z += body.vz * DT;
  }

  private makePlan(who: Side): Plan {
    const sh = this.sh, s = sideSign(who), body = who === 'p' ? this.P : this.A;
    const { pts } = predict(sh.p, sh.v, 4);
    const land = pts[pts.length - 1] ?? sh.p;
    const out = Math.abs(land.x) > COURT.halfW + 0.05 || Math.abs(land.z) > COURT.halfL + 0.05 || land.z * s < 0;
    if (out && this.rand() < this.level.aiLeave) return { t: 0, pos: land, leave: true, done: true };
    let best: Plan | null = null, bestScore = -Infinity, fallback: Plan | null = null, gap = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i]!;
      if (q.z * s < 0.25 || q.y < 0.15 || q.y > MAX_CONTACT_H - 0.05) continue;
      const ti = (i + 1) * DT;
      const need = Math.max(0, hdist(q, body) - REACH * 0.6) / this.level.aiSpeed;
      const plan = { t: this.t + ti, pos: q, leave: false, done: false };
      if (need <= ti) {
        const score = Math.min(q.y, 2.6) - ti * 0.4;
        if (score > bestScore) { bestScore = score; best = plan; }
      } else if (need - ti < gap) { gap = need - ti; fallback = plan; }
    }
    return best ?? fallback ?? { t: 0, pos: land, leave: true, done: true };
  }

  private brainHit(who: Side) {
    const sh = this.sh, s = sideSign(who), r = this.rand();
    const h = sh.p.y, near = Math.abs(sh.p.z) < 2.2;
    const opp = who === 'p' ? this.A : this.P;
    let key: ShotKey;
    if (h > 1.7 && near) key = 'netKill';
    else if (h >= 1.9) key = Math.abs(sh.p.z) < 4.6 ? (r < 0.45 ? 'smash' : r < 0.75 ? 'drop' : 'clear') : r < 0.12 ? 'smash' : r < 0.55 ? 'drop' : 'clear';
    else if (h >= 1.1) key = r < 0.45 ? 'drive' : r < 0.75 ? 'clear' : 'drop';
    else if (SHOTS[sh.shot].pace === 'smash') key = r < 0.6 ? 'block' : 'lift';
    else key = near ? (r < 0.6 ? 'net' : 'lift') : r < 0.7 ? 'lift' : 'net';
    const shot = SHOTS[key];
    // Aim away from the opponent, from the hitter's own view (its x is mirrored for the AI).
    const away = opp.x > 0.2 ? -1 : opp.x < -0.2 ? 1 : this.rand() < 0.5 ? -1 : 1;
    const side = this.rand() < 0.75 ? away : -away;
    const err = this.level.aiError;
    let x = side * (1.2 + this.rand() * 0.8) + (this.rand() - 0.5) * 2 * err * 0.6;
    let depth = shot.depth[0] + this.rand() * (shot.depth[1] - shot.depth[0]) + (this.rand() - 0.5) * err;
    if (this.rand() < this.level.aiBlunder) depth += this.rand() < 0.5 ? 1.8 : -2.5;
    x = clamp(x, -3, 3);
    depth = Math.max(0.2, depth);
    void s;
    this.hit(who, key, x, depth, 0, false);
  }
}

function mkBody(x: number, z: number): Body {
  return {
    x, z, vx: 0, vz: 0, swingT: -9, swingShot: null, jumpT: -9, kind: 'overhead', contact: v3(0.35, 2.2, 0.3), diveT: -9, downUntil: -9,
    prepT: -9, prepKind: 'overhead', prepContact: v3(0.35, 2.2, 0.3), splitT: -9,
  };
}

export { speed };
