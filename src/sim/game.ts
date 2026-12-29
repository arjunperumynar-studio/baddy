/**
 * The match simulation: bodies, shuttle, rally rules, scoring, the opponent AI and the player's
 * timing window. No rendering here, so a whole match can run headless in tests.
 */
import { COURT, DT, copy, hdist, predict, repace, solveLaunch, speed, step, v3, type V3 } from './physics';
import { SHOTS, aimPoint, shotFor, type ShotKey, type Swipe } from './shots';
import { defaultProfile, effectiveStats, type PlayerStats, type Profile } from './profile';

/** A team: 'p' is the near side (the local player's), 'a' the far side. */
export type Side = 'p' | 'a';
export type Difficulty = 'casual' | 'standard' | 'pro';
export type Format = 'singles' | 'doubles';
/**
 * Who drives a player slot. 'human' reads this device's input, 'ai' runs the built-in brain, and
 * 'remote' is driven from outside through the same calls as a human (`swing`, `dive`, `dash` and
 * the slot's `move`), for a second local player or a networked one later.
 */
export type Controller = 'human' | 'ai' | 'remote';

export interface Settings {
  points: 11 | 15 | 21;
  difficulty: Difficulty;
  lefty: boolean;
  /** Players driven by a person walk back to the centre by themselves after their shot. Off, they only move when told to. */
  autoCentre?: boolean;
  /** Shot tolerance, 0 (strict, the default) to 5: how much earlier than normal a person may swing. Late swings get nothing extra. */
  tolerance?: number;
  /** Singles (1 v 1) or doubles (2 v 2). Defaults to singles. */
  format?: Format;
  /**
   * Controller for each slot, in slot order: team p first, then team a. Slot 0 is this device's
   * player. Defaults to slot 0 human and everyone else AI.
   */
  controllers?: Controller[];
  /** Stats and gear for each slot, in slot order. Missing slots get the default (all 1) profile. */
  profiles?: Profile[];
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
  casual: { window: 0.15, perfect: 0.05, aiSpeed: 3.7, aiReact: 0.34, aiError: 0.85, aiLeave: 0.4, aiBlunder: 0.07, assist: 'snap', reach: 2.1, preview: true, overhit: false },
  standard: { window: 0.09, perfect: 0.03, aiSpeed: 4.9, aiReact: 0.24, aiError: 0.55, aiLeave: 0.75, aiBlunder: 0.035, assist: 'free', reach: 1.75, preview: true, overhit: false },
  pro: { window: 0.05, perfect: 0.015, aiSpeed: 5.4, aiReact: 0.16, aiError: 0.3, aiLeave: 0.95, aiBlunder: 0.015, assist: 'free', reach: 1.4, preview: false, overhit: true },
};

/** Horizontal reach from the body to the contact point, metres. */
export const REACH = 1.4;
/** The early side of the hit window is this much longer than the late side. */
export const EARLY = 1.5;
/** Extra seconds on the early side of the hit window for each step of shot tolerance. */
export const TOLERANCE_STEP = 0.05;
/** How far a dive can take the player to a low shuttle, metres. */
export const DIVE_REACH = 3.6;
/** Dives are switched off for now (too strong); flip to bring them back. */
export const DIVES_ENABLED = false;
const DIVE_SPEED = 7.5;
const DIVE_COST = 20;
/** The feet stop this far short of the shuttle: the body lies out along the floor and the racket reaches it. */
const DIVE_LAY = 2.45;
/** A dive only goes for a shuttle in front: its forward share of the distance must be at least this. */
const DIVE_FRONT = 0.3;
/** A swipe this recent still counts as reaching for the shuttle when the dive launches, seconds. */
const DIVE_SWIPE_MEMORY = 0.9;
/** Only a low shuttle is worth diving for, metres. */
const DIVE_MAX_H = 1.25;
/** Anticipation crouch before a dive from standing; from a run the player just launches. */
const DIVE_CROUCH = 0.1, DIVE_CROUCH_RUNNING = 0.03;
/** Time on the floor after a dive, seconds. */
const DIVE_DOWN = 0.6;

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
/** Doubles long service line: 0.76 m inside the back line. */
const DOUBLES_LONG_SERVE = COURT.halfL - 0.76;
const BASE_Z = 3.3;
/** Top running speed, m/s. */
const RUN_SPEED = 5.9;
/** Players push off and brake at these rates, m/s², so a run builds up and takes a step to stop. */
const RUN_ACCEL = 18;
const RUN_BRAKE = 28;
/** The burst of a double-tap dash. */
const DASH_ACCEL = 40;

/** Moves a body's velocity towards the one wanted, no faster than legs can push or brake. */
function accelerate(b: Body, tx: number, tz: number, agility: number, push = RUN_ACCEL) {
  const dx = tx - b.vx, dz = tz - b.vz, d = Math.hypot(dx, dz);
  if (d < 1e-6) return;
  // Slowing down or turning back is braking; anything else is pushing off.
  const braking = dx * b.vx + dz * b.vz < 0;
  const dv = Math.min(d * Math.min(1, DT * 24), Math.max(push, braking ? RUN_BRAKE : 0) * agility * DT);
  b.vx += (dx / d) * dv; b.vz += (dz / d) * dv;
}

/** Seconds to cover `d` metres from a standing start. */
const runTime = (d: number, top: number, agility: number) => {
  const a = RUN_ACCEL * agility;
  return d < (top * top) / (2 * a) ? Math.sqrt((2 * d) / a) : d / top + top / (2 * a);
};

/** The fastest a body can be going `d` metres from where it means to stop. */
const arrive = (d: number, vmax: number) => Math.min(vmax, d * 8, Math.sqrt(2 * RUN_BRAKE * 0.7 * d));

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

/** Where a doubles player stands: front or back in attack, left or right in defence. */
export type Role = 'front' | 'back' | 'left' | 'right';

/** One player slot: its body, who drives it, and its own input and timing state. */
export interface Player {
  slot: number;
  team: Side;
  ctrl: Controller;
  body: Body;
  /** Service court the player stands in, from their own view. Changes only when their side wins a point on their own serve. */
  court: 'R' | 'L';
  role: Role;
  /** Who this is: base stats and gear. */
  profile: Profile;
  /** The profile's stats with gear applied, worked out once at the start of the match. */
  stats: PlayerStats;
  stamina: number;
  /** Joystick input, each -1..1; z is towards the back of the court. Only read for human and remote slots. */
  move: { x: number; z: number };
  dashing: boolean;
  ideal: Ideal | null;
  /**
   * A low shuttle in front that is out of normal reach but a dive can still get to. Reaching for it
   * (running at it, or swiping) throws the player into a dive automatically at the last moment.
   */
  diveSpot: Ideal | null;
  diving: Ideal | null;
  /** The swipe that asked for a dive, kept until the dive launches. */
  reachSwipe: { sw: Swipe; t: number } | null;
  /** A swing made earlier than the normal window, let in by shot tolerance: it waits for the shuttle to come close. `dt` is its timing when made. */
  early: { sw: Swipe; dt: number } | null;
  /** How long this dive crouches before the push-off. */
  diveCrouch: number;
  swingLock: number;
  plan: Plan | null;
  reactAt: number;
}

export interface Shuttle {
  p: V3; v: V3;
  held: boolean;
  live: boolean;
  lastHitter: Side;
  /** Slot of the player who struck it last. */
  lastSlot: number;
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
  | { type: 'hit'; who: Side; slot: number; shot: ShotKey; perfect: boolean; rush: boolean; q: number; mishit: boolean; /** Where it will land if nobody touches it. */ landing: V3 }
  | { type: 'swing'; slot: number; read: SwingRead }
  | { type: 'whiff'; slot: number; reason: string }
  | { type: 'land'; at: V3; inside: boolean }
  | { type: 'point'; winner: Side; reason: string }
  | { type: 'rush' }
  | { type: 'over'; winner: Side };

interface Plan { t: number; pos: V3; leave: boolean; done: boolean }

export interface Stats { hits: number; perfects: number; longestRally: number; winners: number; smashes: number }

const sideSign = (s: Side) => (s === 'p' ? 1 : -1);
const other = (s: Side): Side => (s === 'p' ? 'a' : 'p');
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** Shots that send the shuttle high and deep, handing the attack to the other side. */
const lofted = (k: ShotKey) => k === 'clear' || k === 'lift' || k === 'serveLong';

/** Below this much stamina (of 100) a player is slower, and a human's timing window is tighter. */
export const TIRED = 30;
/** How much a stat's change is felt: 0.1 more timing is a window 20% wider, and 0.1 more aim is 30% less spread. */
const TIMING_GEAR = 2, AIM_GEAR = 3;

export class Game {
  t = 0;
  mode: 'serve' | 'rally' | 'point' | 'over' = 'serve';
  modeT = 0;
  score = { p: 0, a: 0 };
  /** Slot of the player serving, and of the one who must return the serve. */
  serverSlot = 0;
  receiverSlot = 1;
  rally = 0;
  level: Level;
  format: Format;
  /** Every player on court, team p first, then team a. */
  players: Player[];
  /** The slot this device controls. Its player's state is what `P`, `stamina`, `ideal` and the rest expose. */
  you = 0;
  /** Half the width of the court in play: the singles or the doubles sideline. */
  halfW: number;
  sh: Shuttle = { p: v3(), v: v3(), held: true, live: false, lastHitter: 'a', lastSlot: 1, shot: 'clear', serve: null, netHit: false, wobble: 0, landing: null, landingIn: true };
  rushMeter = 0;
  rushUsed = false;
  timeScale = 1;
  slowmo = 0;
  hitstop = 0;
  events: GameEvent[] = [];
  stats: Stats = { hits: 0, perfects: 0, longestRally: 0, winners: 0, smashes: 0 };
  /** Lets the AI play the human slots too (tests, attract mode). */
  autopilot = false;
  /** Which teammate goes for the incoming shuttle, decided once per shot. */
  private owner: Record<Side, number | null> = { p: null, a: null };
  private acc = 0;

  constructor(public settings: Settings, private rand: () => number = Math.random) {
    this.level = LEVELS[settings.difficulty];
    this.format = settings.format ?? 'singles';
    this.halfW = this.format === 'doubles' ? COURT.doublesHalfW : COURT.halfW;
    const n = this.format === 'doubles' ? 2 : 1;
    const ctrls = settings.controllers ?? [];
    this.players = [];
    for (const team of ['p', 'a'] as const) {
      for (let i = 0; i < n; i++) {
        const slot = this.players.length;
        const profile = settings.profiles?.[slot] ?? defaultProfile();
        this.players.push({
          profile, stats: effectiveStats(profile),
          slot, team, ctrl: ctrls[slot] ?? (slot === 0 ? 'human' : 'ai'), body: mkBody(0, sideSign(team) * BASE_Z),
          court: i === 0 ? 'R' : 'L', role: i === 0 ? 'right' : 'left', stamina: 100, move: { x: 0, z: 0 }, dashing: false,
          ideal: null, diveSpot: null, diving: null, reachSwipe: null, early: null, diveCrouch: DIVE_CROUCH, swingLock: 0, plan: null, reactAt: 0,
        });
      }
    }
    this.serverSlot = 0;
    this.setupServe();
  }

  // ---------------------------------------------------------------- the local player, for the UI

  get me() { return this.players[this.you]!; }
  /** The local player's body. */
  get P() { return this.me.body; }
  /** The first opponent's body. */
  get A() { return this.players.find((p) => p.team !== this.me.team)!.body; }
  get stamina() { return this.me.stamina; }
  set stamina(v: number) { this.me.stamina = v; }
  get move() { return this.me.move; }
  get ideal() { return this.me.ideal; }
  get diveSpot() { return this.me.diveSpot; }
  /** The serving team. Setting it hands the serve to that team's player in the right service court. */
  get server(): Side { return this.players[this.serverSlot]!.team; }
  set server(team: Side) { this.serverSlot = this.servingSlot(team); this.receiverSlot = this.receivingSlot(); }
  get serverPlayer() { return this.players[this.serverSlot]!; }
  teammates(team: Side) { return this.players.filter((p) => p.team === team); }
  /** Is this slot driven by a person (here or remote), rather than the AI? */
  isHuman(pl: Player) { return pl.ctrl !== 'ai' && !this.autopilot; }

  /** Advance by real seconds; runs fixed 120 Hz steps, slowed by slow motion and frozen by hit-stop. */
  update(realDt: number) {
    realDt = Math.min(realDt, 0.1);
    if (this.hitstop > 0) { this.hitstop -= realDt; return; }
    if (this.slowmo > 0) this.slowmo -= realDt;
    this.timeScale = this.slowmo > 0 ? 0.3 : 1;
    this.acc += realDt * this.timeScale;
    while (this.acc >= DT) { this.acc -= DT; this.tick(); }
  }

  /** A finished swipe. `ageMs` is how long ago the swing began; timing is judged from then. */
  swing(sw: Swipe, ageMs = 0, slot = this.you) {
    const me = this.players[slot];
    if (!me || this.mode === 'over' || !this.isHuman(me)) return;
    const P = me.body, sh = this.sh;
    if (this.mode === 'serve') {
      if (this.serverSlot !== slot || !sh.held) return;
      const key: ShotKey = sw.long || sw.dir !== 'up' ? 'serveLong' : 'serveShort';
      const t = this.serveTarget(slot, key, sw.aim, Math.min(1, sw.power));
      this.hit(slot, key, t.x, t.depth, 0, false);
      this.emit({ type: 'swing', slot, read: { shot: key, power: sw.power, dt: 0, timing: 'good' } });
      return;
    }
    if (this.t < me.swingLock || this.t < P.downUntil || me.diving || me.early) return;
    // Out of reach but a dive can get there: the swipe becomes the reach for it.
    if (this.mode === 'rally' && !me.ideal && this.canDiveSlot(slot)) {
      me.reachSwipe = { sw, t: this.t };
      me.swingLock = this.t + 0.3;
      return;
    }
    if (this.mode === 'rally' && sh.live && sh.lastHitter !== me.team && me.ideal && hdist(me.ideal.pos, P) <= this.level.reach + 0.5) {
      const dt = this.t - Math.min(ageMs, 250) / 1000 * this.timeScale - me.ideal.t;
      // Early, but tolerance allows it: keep the racket back until the shuttle is close enough to strike.
      if (dt >= -this.earlyWindow(me) && this.t < me.ideal.t - this.strikeFrom(me)) { me.early = { sw, dt }; return; }
      return this.strike(me, sw, dt);
    }
    this.strike(me, sw, 0);
  }

  /** How early a person may swing, seconds before the ideal moment: the normal early side plus any shot tolerance. */
  earlyWindow(pl = this.me) {
    return this.strikeFrom(pl) + TOLERANCE_STEP * (this.settings.tolerance ?? 0) * this.focus(pl);
  }

  /** The early side without tolerance: the soonest before the ideal moment that the racket meets the shuttle. */
  private strikeFrom(pl: Player) { return this.level.window * EARLY * this.focus(pl); }

  /** How wide a player's timing window is: tighter when tired, wider with forgiving gear. */
  private focus(pl: Player) { return (pl.stamina < TIRED ? 0.8 : 1) * (1 + (pl.stats.timing - 1) * TIMING_GEAR); }

  /** The late side of your window and the Perfect band, seconds, as they are right now. */
  get lateWindow() { return this.level.window * this.focus(this.me); }
  get perfectWindow() { return this.level.perfect * this.focus(this.me); }

  /** Plays the swings that shot tolerance let in early, once the shuttle has come close enough. */
  private strikeEarly(pl: Player) {
    const e = pl.early;
    // Running out of reach while waiting still ends in a swing, at thin air.
    if (!e || (pl.ideal && this.t < pl.ideal.t - this.strikeFrom(pl))) return;
    pl.early = null;
    this.strike(pl, e.sw, e.dt);
  }

  /** Swings the racket now. `dt` is how the swipe was timed against the ideal moment; negative is early. */
  private strike(me: Player, sw: Swipe, dt: number) {
    const P = me.body, sh = this.sh, slot = me.slot;
    me.swingLock = this.t + 0.3;
    P.swingT = this.t;
    P.swingShot = null;
    const c = me.ideal?.pos ?? sh.p;
    P.contact = this.rel(P, c, me.team);
    P.kind = swingKindFor(P.contact, null);
    if (this.mode !== 'rally' || !sh.live || sh.lastHitter === me.team) return;
    const id = me.ideal;
    const dist = id ? hdist(id.pos, P) : Infinity;
    if (!id || dist > this.level.reach + 0.5) {
      this.emit({ type: 'swing', slot, read: { shot: this.shotForPlayer(sw, slot), power: sw.power, dt: 0, timing: 'miss' } });
      return this.whiff(slot, 'Too far');
    }
    const w = this.level.window * this.focus(me), pf = this.level.perfect * this.focus(me);
    // Early swings get a longer window than late ones: reaching out in front is easier than catching up.
    const span = dt < 0 ? this.earlyWindow(me) : w;
    if (Math.abs(dt) > span) {
      this.emit({ type: 'swing', slot, read: { shot: this.shotForPlayer(sw, slot), power: sw.power, dt, timing: 'miss' } });
      return this.whiff(slot, dt < 0 ? 'Too early' : 'Too late');
    }
    // A stretch past normal reach can't be Perfect and wobbles more the further it is.
    const stretch = Math.max(0, Math.min(1, (dist - REACH) / Math.max(0.1, this.level.reach - REACH)));
    const perfect = Math.abs(dt) <= pf && stretch < 0.25;
    const q = perfect ? 0 : Math.max(Math.abs(dt) / span, stretch * 0.75);
    const key = this.shotForPlayer(sw, slot);
    const aim = aimPoint(key, sw, this.level.assist, this.level.overhit);
    // The swipe's aim is from the player's own view; the far team looks the other way.
    const mishit = this.hit(slot, key, aim.x * sideSign(me.team), aim.depth, q, perfect, dt);
    const timing: SwingRead['timing'] = perfect ? 'perfect' : mishit ? 'mishit' : q < 0.4 ? 'good' : dt < 0 ? 'early' : 'late';
    this.emit({ type: 'swing', slot, read: { shot: key, power: sw.power, dt, timing } });
  }

  /** The shot the swipe would play right now (for the preview marker and the swing). */
  shotForPlayer(sw: Swipe, slot = this.you): ShotKey {
    const me = this.players[slot]!;
    const c = me.ideal?.pos ?? this.sh.p;
    return shotFor(sw, {
      h: c.y, fromNet: Math.abs(c.z), forward: me.move.z < -0.45,
      facingSmash: SHOTS[this.sh.shot].pace === 'smash', stamina: me.stamina,
    });
  }

  /** Where the swipe would land, for the preview marker (no timing spread). */
  previewTarget(sw: Swipe, slot = this.you): { x: number; z: number } | null {
    if (!this.level.preview) return null;
    const me = this.players[slot]!, s = sideSign(me.team);
    if (this.mode === 'serve') {
      if (this.serverSlot !== slot) return null;
      const key: ShotKey = sw.long || sw.dir !== 'up' ? 'serveLong' : 'serveShort';
      const t = this.serveTarget(slot, key, sw.aim, Math.min(1, sw.power));
      return { x: t.x, z: -s * t.depth };
    }
    if (!me.ideal) return null;
    const a = aimPoint(this.shotForPlayer(sw, slot), sw, this.level.assist, this.level.overhit);
    return { x: a.x * s, z: -s * a.depth };
  }

  /** Where a serve goes: diagonally across, as deep as the format's service court allows. */
  private serveTarget(slot: number, key: ShotKey, aim: number, power: number) {
    const b = this.players[slot]!.body, sx = Math.sign(b.x) || 1;
    const s = SHOTS[key];
    let [d0, d1] = s.depth;
    // The doubles service court is short: a long serve must land inside the long service line.
    if (this.format === 'doubles' && key === 'serveLong') { d0 = 5.2; d1 = DOUBLES_LONG_SERVE - 0.1; }
    const across = this.format === 'doubles' ? 1.45 : 1.25;
    return { x: -sx * across + aim * 0.45 * sideSign(this.players[slot]!.team), depth: d0 + (d1 - d0) * power };
  }

  /** Could the local player dive for the incoming shuttle right now? */
  get canDive() { return this.canDiveSlot(this.you); }
  /** Whether automatic dives are on in this match. */
  dives = DIVES_ENABLED;
  canDiveSlot(slot: number) {
    const me = this.players[slot]!;
    return !!me.diveSpot && !me.diving && me.stamina >= DIVE_COST && this.t >= me.body.downUntil && this.mode === 'rally';
  }

  /** Is the local player in a dive (in the air or on the floor)? */
  get isDiving() { return !!this.me.diving || this.t < this.P.downUntil; }

  /**
   * Dives automatically: when no normal hit is possible, the player is reaching for a low shuttle in
   * front (pushing the stick towards it, or has swiped at it) and waiting any longer would be too late.
   */
  private autoDive(pl: Player) {
    const spot = pl.diveSpot, P = pl.body, s = sideSign(pl.team);
    if (pl.reachSwipe && this.t - pl.reachSwipe.t > DIVE_SWIPE_MEMORY) pl.reachSwipe = null;
    // Swiped at it while it was out of reach, then ran into reach: play that swipe as a normal stroke
    // as soon as its timing window opens.
    if (pl.reachSwipe && pl.ideal && pl.ideal.t - this.t <= this.level.window * EARLY * 0.6) {
      const sw = pl.reachSwipe.sw;
      pl.reachSwipe = null;
      pl.swingLock = 0;
      this.swing(sw, 0, pl.slot);
      return;
    }
    if (!spot || !this.canDiveSlot(pl.slot) || !this.isHuman(pl) || pl.ideal) return;
    const dx = spot.pos.x - P.x, dz = spot.pos.z - P.z, d = Math.hypot(dx, dz);
    // The stick is from the player's own view; turn it into world directions.
    const mx = pl.move.x * s, mz = pl.move.z * s, m = Math.hypot(mx, mz);
    const towards = m > 0.3 && (mx * dx + mz * dz) / (m * d) > 0.35;
    // Already running at it counts as reaching too.
    const vel = Math.hypot(P.vx, P.vz);
    const running = vel > 2 && (P.vx * dx + P.vz * dz) / (vel * d) > 0.5;
    if (!towards && !running && !pl.reachSwipe) return;
    // Launch as late as still gets there: a little anticipation crouch (none from a run), then the flight.
    const crouch = running ? DIVE_CROUCH_RUNNING : DIVE_CROUCH;
    const lead = crouch + 0.02 + Math.max(0, d - DIVE_LAY) / DIVE_SPEED;
    if (spot.t - this.t > lead) return;
    pl.diving = spot;
    pl.diveCrouch = crouch;
    pl.stamina -= DIVE_COST / pl.stats.stamina;
    P.diveT = this.t;
    P.kind = 'dive';
    P.swingShot = 'dive';
    P.contact = this.rel(P, spot.pos, pl.team);
    P.prepT = -9;
  }

  /**
   * The return off a dive: soft and short, aimed by the swipe if there was one. The further the
   * stretch and the lower the shuttle, the weaker it comes off, and some go into the net.
   */
  private diveReturn(pl: Player, stretch: number) {
    const sh = this.sh, sw = pl.reachSwipe?.sw ?? null;
    pl.reachSwipe = null;
    const low = clamp((0.5 - sh.p.y) / 0.45, 0, 1);
    const weak = clamp(0.2 + 0.45 * stretch + 0.3 * low, 0, 1);
    const aim = sw ? clamp(sw.aim, -1, 1) * 1.5 * sideSign(pl.team) : this.openX(pl.team, 1.2);
    // A short swipe tries a soft net reply; otherwise (a long swipe, or just reaching with the stick)
    // it is a high, safe lift towards the back that buys time to get up. Weaker the worse the stretch.
    const tight = !!sw && !sw.long && sw.dir === 'up';
    const power = sw ? Math.min(1, sw.power) : 0.5;
    const [lo, hi] = tight ? [0.7, 1.6] : [4.6, 6.2];
    const depth = lo + (hi - lo) * power * (1 - 0.45 * weak);
    // Less power behind it: now and then not enough to clear the tape.
    const netChance = 0.03 + 0.12 * weak;
    const scale = this.rand() < netChance ? 0.62 + this.rand() * 0.12 : 1;
    this.hit(pl.slot, 'dive', aim, depth, 0.15 + 0.3 * weak, false, 0, scale, tight ? 30 : undefined);
    this.emit({ type: 'swing', slot: pl.slot, read: { shot: 'dive', power: power * (1 - 0.45 * weak), dt: 0, timing: scale < 1 ? 'mishit' : 'good' } });
  }

  /** A world point in a body's own frame: x to its right, y up, z forward (towards the net). */
  private rel(b: Body, p: V3, who: Side): V3 {
    const s = sideSign(who);
    return { x: (p.x - b.x) * s, y: p.y, z: -(p.z - b.z) * s };
  }

  dash(slot = this.you) {
    const me = this.players[slot]!;
    if (this.mode !== 'rally' || me.stamina < 15 || !this.isHuman(me)) return;
    me.stamina -= 15 / me.stats.stamina;
    me.dashing = true;
  }

  // ---------------------------------------------------------------- internals

  private emit(e: GameEvent) { this.events.push(e); }

  private whiff(slot: number, reason: string) { this.emit({ type: 'whiff', slot, reason }); }

  private tick() {
    this.t += DT;
    this.modeT += DT;
    const sh = this.sh;
    if (this.mode === 'serve') {
      this.holdShuttle();
      if (!this.isHuman(this.serverPlayer) && this.modeT > 1.1) this.brainServe(this.serverSlot);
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
    for (const pl of this.players) {
      if (!this.isHuman(pl)) { pl.ideal = pl.diveSpot = null; continue; }
      this.updateIdeal(pl);
      this.strikeEarly(pl);
      this.autoDive(pl);
      if (pl.diving) pl.body.contact = this.rel(pl.body, pl.diving.pos, pl.team);
      if (pl.diving && this.t >= pl.diving.t) {
        const reach = hdist(pl.diving.pos, pl.body);
        pl.diving = null;
        if (sh.live && sh.lastHitter !== pl.team && this.mode === 'rally') {
          this.diveReturn(pl, clamp((reach - DIVE_LAY) / (DIVE_REACH - DIVE_LAY), 0, 1));
        }
        pl.body.downUntil = this.t + DIVE_DOWN;
      }
    }
    for (const pl of this.players) if (!this.isHuman(pl)) this.brain(pl);
    this.moveBodies();
    for (const pl of this.players) {
      pl.stamina = clamp(pl.stamina + DT * (Math.hypot(pl.body.vx, pl.body.vz) < 1.5 ? 9 : 3) * pl.stats.stamina, 0, 100);
    }
  }

  private holdShuttle() {
    const b = this.serverPlayer.body, s = sideSign(this.server);
    this.sh.p = v3(b.x + 0.25 * s, 1.05, b.z - 0.35 * s);
    this.sh.v = v3();
  }

  /** The player of a team who serves at its current score: the one in the right court when it is even. */
  private servingSlot(team: Side) {
    const court = this.score[team] % 2 === 0 ? 'R' : 'L';
    const mates = this.teammates(team);
    return (mates.find((p) => p.court === court) ?? mates[0]!).slot;
  }

  /** The receiver stands diagonally opposite the server: in the same-named court on the other side. */
  private receivingSlot() {
    const srv = this.serverPlayer;
    const mates = this.teammates(other(srv.team));
    return (mates.find((p) => p.court === srv.court) ?? mates[0]!).slot;
  }

  private setupServe() {
    const srv = this.server;
    this.serverSlot = this.servingSlot(srv);
    this.receiverSlot = this.receivingSlot();
    const even = this.score[srv] % 2 === 0;
    const doubles = this.format === 'doubles';
    for (const pl of this.players) {
      const s = sideSign(pl.team);
      // A player's right is +x on the near side and -x on the far side (they face each other).
      // In singles both players stand in their right court when the server's score is even; in
      // doubles each player keeps their own court, so the server and receiver are always diagonal.
      const court = doubles ? pl.court : even ? 'R' : 'L';
      const cx = (court === 'R' ? 1 : -1) * s;
      let x: number, z: number;
      if (pl.slot === this.serverSlot) { x = cx * (doubles ? 0.55 : 0.65); z = doubles ? 2.35 : 3.0; }
      else if (pl.slot === this.receiverSlot) { x = cx * (doubles ? 0.9 : 0.65); z = doubles ? 2.5 : 3.4; }
      else if (pl.team === srv) { x = cx * 1.3; z = 4.2; }
      else { x = cx * 1.5; z = 3.7; }
      Object.assign(pl.body, mkBody(x, s * z));
      pl.role = court === 'R' ? (s > 0 ? 'right' : 'left') : (s > 0 ? 'left' : 'right');
      pl.ideal = pl.diveSpot = pl.diving = pl.plan = pl.reachSwipe = pl.early = null;
      pl.dashing = false;
    }
    this.sh.held = true;
    this.sh.landing = null;
    this.sh.wobble = 0;
    this.sh.live = false;
    this.sh.netHit = false;
    this.sh.serve = null;
    this.owner = { p: null, a: null };
    this.rally = 0;
    this.rushUsed = false;
    this.mode = 'serve';
    this.modeT = 0;
    this.holdShuttle();
  }

  /** Does x points against y win the game? By two clear points, or at the cap. */
  private wins(x: number, y: number) {
    const target = this.settings.points, cap = target === 21 ? 30 : target === 15 ? 21 : 15;
    return (x >= target && x - y >= 2) || x >= cap;
  }
  /** One more point to either side would win the game. */
  get gamePoint() {
    const { p, a } = this.score;
    return !this.wins(p, a) && !this.wins(a, p) && (this.wins(p + 1, a) || this.wins(a + 1, p));
  }

  private nextPoint() {
    const { p, a } = this.score;
    if (this.wins(p, a) || this.wins(a, p)) {
      this.mode = 'over';
      this.emit({ type: 'over', winner: this.wins(p, a) ? 'p' : 'a' });
      return;
    }
    this.setupServe();
  }

  /** Plays the shot; returns true if it was a mishit off the frame. `aimX` is a world x; `dt` is the signed timing error. */
  private hit(slot: number, key: ShotKey, aimX: number, depth: number, q: number, perfect: boolean, dt = 0, scale = 1, angle?: number): boolean {
    const pl = this.players[slot]!, who = pl.team;
    const sh = this.sh, s = sideSign(who), body = pl.body;
    const shot = SHOTS[key];
    let rush = false;
    if (slot === this.you) {
      this.stats.hits++;
      if (perfect) { this.stats.perfects++; this.rushMeter = Math.min(100, this.rushMeter + 18); }
      if (this.rally >= 5) this.rushMeter = Math.min(100, this.rushMeter + 4);
      if (shot.overhead && this.rushMeter >= 100 && !this.rushUsed) {
        rush = true; this.rushUsed = true; this.rushMeter = 0; this.slowmo = 0.65;
        this.emit({ type: 'rush' });
      }
      if (key === 'smash' || key === 'jumpSmash') this.stats.smashes++;
    }
    pl.stamina = Math.max(0, pl.stamina - shot.stamina / pl.stats.stamina);
    // Off-centre timing: a little spread near the middle of the window; towards its edges the shot
    // wobbles (early goes long and pulled, late falls short and pushed), and right at the edge it
    // can come off the frame entirely.
    const spread = (perfect ? 0 : q < 0.4 ? q : q * 1.7) * Math.max(0, 1 - (pl.stats.aim - 1) * AIM_GEAR);
    const way = Math.sign(dt);
    let tx = aimX + (this.rand() - 0.5) * 1.3 * spread - way * q * q * 0.9 * s;
    let tz = depth * (1 - 0.08 * spread - way * 0.14 * q * q) + (this.rand() - 0.5) * 0.9 * spread;
    const mishit = !perfect && q > 0.8 && this.rand() < 0.5;
    if (mishit) {
      tx = aimX + (this.rand() < 0.5 ? -1 : 1) * (1.4 + this.rand() * 1.4);
      tz = depth * (0.35 + this.rand() * 1.1);
    }
    const from = copy(sh.p);
    if (sh.held) { from.y = 1.0; }
    let v = solveLaunch(from, { x: tx, z: -s * tz }, (angle ?? shot.angle) + (mishit ? 10 * (this.rand() - 0.3) : 0));
    if (mishit) v = { x: v.x * 0.9, y: v.y, z: v.z * 0.9 };
    if (scale !== 1) v = { x: v.x * scale, y: v.y * scale, z: v.z * scale };
    const boost = (rush ? 1.2 : perfect ? 1.06 : 1) * pl.stats.power;
    if (boost !== 1 && shot.pace === 'smash') v = mishit || scale !== 1 ? { x: v.x * boost, y: v.y * boost, z: v.z * boost } : repace(from, { x: tx, z: -s * tz }, angle ?? shot.angle, v, boost);
    sh.v = v;
    sh.p = from;
    sh.serve = key === 'serveLong' || key === 'serveShort' ? { fromX: body.x } : null;
    sh.held = false;
    sh.live = true;
    sh.netHit = false;
    sh.lastHitter = who;
    sh.lastSlot = slot;
    sh.shot = key;
    sh.wobble = perfect ? 0 : mishit ? 1 : q < 0.4 ? 0 : q;
    const path = predict(from, v, 6).pts;
    const land = path[path.length - 1] ?? from;
    sh.landing = copy(land);
    sh.landingIn = Math.abs(land.x) <= this.halfW + 0.02 && Math.abs(land.z) <= COURT.halfL + 0.02;
    this.mode = 'rally';
    this.rally++;
    body.swingT = this.t;
    body.swingShot = key;
    body.contact = this.rel(body, from, who);
    body.kind = swingKindFor(body.contact, key);
    if (key === 'jumpSmash') body.jumpT = this.t;
    body.prepT = -9;
    for (const o of this.players) {
      o.ideal = null;
      o.early = null;
      o.plan = null;
      if (o.team !== who) o.body.splitT = this.t;
      if (o.team !== who) o.reactAt = this.t + (this.isHuman(o) ? 0 : this.level.aiReact);
    }
    this.owner = { p: null, a: null };
    this.setRoles(who, key);
    if (shot.pace === 'smash') this.hitstop = 0.07;
    this.emit({ type: 'hit', who, slot, shot: key, perfect, rush, q, mishit, landing: copy(land) });
    return mishit;
  }

  /**
   * Doubles formation after each shot. The side that can now hit down attacks front and back; the
   * side that has to lift defends side by side. Whoever is already nearer a spot takes it.
   */
  private setRoles(hitter: Side, key: ShotKey) {
    if (this.format !== 'doubles') return;
    for (const team of ['p', 'a'] as const) {
      const [m1, m2] = this.teammates(team);
      if (!m1 || !m2) continue;
      const s = sideSign(team);
      const attacking = team === hitter ? !lofted(key) : lofted(key);
      if (attacking) {
        const front = Math.abs(m1.body.z) <= Math.abs(m2.body.z) ? m1 : m2;
        front.role = 'front';
        (front === m1 ? m2 : m1).role = 'back';
      } else {
        // 'right' is the player's own right: +x on the near side, -x on the far side.
        const right = m1.body.x * s >= m2.body.x * s ? m1 : m2;
        right.role = 'right';
        (right === m1 ? m2 : m1).role = 'left';
      }
    }
  }

  /** Where a player heads between shots: base in singles, their formation spot in doubles. */
  home(pl: Player): { x: number; z: number } {
    const s = sideSign(pl.team), sx = this.sh.p.x;
    if (this.format !== 'doubles') return { x: clamp(sx * 0.25, -0.8, 0.8), z: s * BASE_Z };
    switch (pl.role) {
      case 'front': return { x: clamp(sx * 0.35, -1.2, 1.2), z: s * 2.2 };
      case 'back': return { x: clamp(sx * 0.3, -1, 1), z: s * 4.7 };
      case 'right': return { x: s * 1.45 + clamp(sx * 0.15, -0.4, 0.4), z: s * 3.8 };
      case 'left': return { x: -s * 1.45 + clamp(sx * 0.15, -0.4, 0.4), z: s * 3.8 };
    }
  }

  private land() {
    const sh = this.sh, p = sh.p;
    sh.live = false;
    const hitter = sh.lastHitter;
    let inside = Math.abs(p.x) <= this.halfW + 0.02 && Math.abs(p.z) <= COURT.halfL + 0.02;
    if (sh.serve) {
      const r = -sideSign(hitter);
      // Doubles serves must also land inside the long service line, 0.76 m short of the back line.
      const long = this.format === 'doubles' ? DOUBLES_LONG_SERVE : COURT.halfL;
      inside = inside && p.z * r > 0 && Math.abs(p.z) >= COURT.shortLine - 0.02 && Math.abs(p.z) <= long + 0.02 && p.x * -Math.sign(sh.serve.fromX) >= -0.02;
    }
    const landedOn: Side = p.z > 0 ? 'p' : 'a';
    const winner: Side = inside ? other(landedOn) : other(hitter);
    let reason: string;
    if (sh.netHit) reason = 'Net';
    else if (!inside) reason = sh.serve ? 'Service fault' : 'Out';
    else reason = winner === hitter ? 'Winner' : 'Into the net';
    if (inside && winner === hitter && sh.lastSlot === this.you) { this.stats.winners++; this.rushMeter = Math.min(100, this.rushMeter + 20); }
    this.score[winner]++;
    this.awardServe(winner);
    this.stats.longestRally = Math.max(this.stats.longestRally, this.rally);
    this.mode = 'point';
    this.modeT = 0;
    for (const pl of this.players) pl.ideal = pl.diveSpot = pl.early = null;
    this.emit({ type: 'land', at: copy(p), inside });
    this.emit({ type: 'point', winner, reason });
  }

  /**
   * Doubles service order: when the serving side wins the rally, the same player serves again from
   * the other court (the pair swap courts). When the receivers win, the serve passes to them and
   * nobody moves; the new server is whoever stands in the court that matches their score.
   */
  private awardServe(winner: Side) {
    if (this.format === 'doubles' && winner === this.server) {
      for (const pl of this.teammates(winner)) pl.court = pl.court === 'R' ? 'L' : 'R';
    }
    this.serverSlot = this.servingSlot(winner);
    this.receiverSlot = this.receivingSlot();
  }

  /** The best moment for a human player to hit the incoming shuttle: as high and as close as they can reach. */
  private updateIdeal(pl: Player) {
    const sh = this.sh, P = pl.body, s = sideSign(pl.team);
    // Only the receiver may return a serve.
    if (!sh.live || sh.lastHitter === pl.team || (sh.serve && pl.slot !== this.receiverSlot)) {
      pl.ideal = null; pl.diveSpot = null; P.prepT = -9;
      return;
    }
    if (pl.ideal?.locked) { pl.diveSpot = null; return; }
    const { pts } = predict(sh.p, sh.v, 2.5);
    // A dive reaches further but only for a low shuttle, and only if the player can get there in time.
    let dive: Ideal | null = null;
    if (this.dives) for (let i = 0; i < pts.length; i++) {
      const q = pts[i]!;
      if (q.z * s < 0.2 || q.y < 0.05 || q.y > DIVE_MAX_H) continue;
      const d = hdist(q, P), ti = (i + 1) * DT;
      if (d <= this.level.reach || d > Math.max(DIVE_REACH, this.level.reach + 1) || Math.max(0, d - DIVE_LAY) / (DIVE_SPEED * 1.2) + DIVE_CROUCH_RUNNING > ti) continue;
      // Only in front: a dive goes forwards (or forwards and across), never backwards.
      if (((P.z - q.z) * s) / d < DIVE_FRONT) continue;
      if (!dive || q.y > dive.pos.y) dive = { t: this.t + ti, pos: q, locked: false };
    }
    let best: Ideal | null = null, bestScore = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i]!;
      if (q.z * s < 0.2 || q.y < 0.1 || q.y > MAX_CONTACT_H) continue;
      const d = hdist(q, P);
      if (d > this.level.reach) continue;
      const score = Math.min(q.y, 2.7) - 0.8 * d - (d > REACH ? 1.2 * (d - REACH) : 0);
      if (score > bestScore) { bestScore = score; best = { t: this.t + (i + 1) * DT, pos: q, locked: false }; }
    }
    if (best && best.t - this.t < 0.2) best.locked = true;
    pl.ideal = best;
    // Dive only when no normal hit is possible.
    pl.diveSpot = best ? null : dive;
    this.prep(P, best ? best.t : -9, best?.pos ?? null, pl.team);
  }

  /** Marks the stroke a body is getting ready for, for the backswing animation. */
  private prep(b: Body, t: number, pos: V3 | null, who: Side) {
    b.prepT = t;
    if (!pos) return;
    b.prepContact = this.rel(b, pos, who);
    b.prepKind = swingKindFor(b.prepContact, null);
  }

  /** How fast a player's legs carry them: their speed, and a fifth less when tired. The same for the CPU. */
  private legs(pl: Player) { return pl.stats.speed * (pl.stamina < TIRED ? 0.8 : 1); }

  private moveBodies() {
    for (const pl of this.players) {
      const P = pl.body, s = sideSign(pl.team);
      if (this.isHuman(pl)) {
        let tx = 0, tz = 0;
        const sp = RUN_SPEED * this.legs(pl);
        const dv = pl.diving;
        if (this.t < P.downUntil) { tx = 0; tz = 0; }
        else if (dv) {
          // Launch at the shuttle, stopping an arm and racket short of it.
          const dx = dv.pos.x - P.x, dz = dv.pos.z - P.z, d = Math.hypot(dx, dz);
          // A short crouch first, then the push off.
          const crouch = this.t - P.diveT < pl.diveCrouch;
          const v = !crouch && d > DIVE_LAY ? Math.min(DIVE_SPEED * 1.2, (d - DIVE_LAY) / Math.max(0.05, dv.t - this.t) + 1) : 0;
          tx = d > 0 ? (dx / d) * v : 0; tz = d > 0 ? (dz / d) * v : 0;
          P.vx = tx; P.vz = tz;
        } else if (this.mode !== 'serve' && (pl.move.x || pl.move.z)) {
          // The joystick is from the player's own view: the far team runs the other way round.
          tx = pl.move.x * sp * s; tz = pl.move.z * sp * s; pl.dashing = false;
        } else if (pl.dashing || (this.settings.autoCentre && this.mode === 'rally' && this.sh.lastHitter === pl.team)) {
          // Drift back to base after a shot, if that setting is on; a dash gets there fast.
          const h = this.format === 'doubles' ? this.home(pl) : { x: P.x * 0.1, z: s * BASE_Z };
          const dx = h.x - P.x, dz = h.z - P.z, d = Math.hypot(dx, dz);
          const v = pl.dashing ? 9 : 2;
          if (d > 0.08) { tx = (dx / d) * arrive(d, v); tz = (dz / d) * arrive(d, v); } else pl.dashing = false;
        }
        if (!dv) accelerate(P, tx, tz, pl.stats.speed, pl.dashing ? DASH_ACCEL : RUN_ACCEL);
        P.x += P.vx * DT; P.z += P.vz * DT;
      }
      P.x = clamp(P.x, -3.3, 3.3);
      P.z = s > 0 ? clamp(P.z, 0.35, 7.6) : clamp(P.z, -7.6, -0.35);
    }
    // Partners keep out of each other's way: the AI one steps aside.
    if (this.format === 'doubles') {
      for (const team of ['p', 'a'] as const) {
        const [m1, m2] = this.teammates(team);
        if (!m1 || !m2) continue;
        const dx = m2.body.x - m1.body.x, dz = m2.body.z - m1.body.z, d = Math.hypot(dx, dz);
        if (d >= 0.75 || d < 1e-6) continue;
        const push = (0.75 - d) * 0.5, ux = dx / d, uz = dz / d;
        const h1 = this.isHuman(m1), h2 = this.isHuman(m2);
        const f1 = h1 && !h2 ? 0 : h2 && !h1 ? 2 : 1, f2 = 2 - f1;
        m1.body.x -= ux * push * f1; m1.body.z -= uz * push * f1;
        m2.body.x += ux * push * f2; m2.body.z += uz * push * f2;
      }
    }
  }

  // ---------------------------------------------------------------- AI

  private brainServe(slot: number) {
    const b = this.players[slot]!.body;
    // Doubles pairs mostly serve short to the T; singles players mostly serve long.
    const long = this.rand() < (this.format === 'doubles' ? 0.2 : 0.6);
    const key: ShotKey = long ? 'serveLong' : 'serveShort';
    const s = SHOTS[key];
    if (this.format === 'doubles') {
      const t = this.serveTarget(slot, key, 0, this.rand());
      const across = long ? 1.0 + this.rand() * 1.1 : 0.35 + this.rand() * 0.7;
      this.hit(slot, key, -Math.sign(b.x) * across, t.depth, 0, false);
      return;
    }
    this.hit(slot, key, -Math.sign(b.x) * (1.1 + this.rand() * 0.5), s.depth[0] + this.rand() * (s.depth[1] - s.depth[0]), 0, false);
  }

  /**
   * Which teammate goes for the incoming shuttle: the receiver for a serve, otherwise whoever is
   * nearer its flight. A person gets a little priority so the AI partner doesn't poach their shot.
   */
  ownerOf(team: Side): number {
    const cached = this.owner[team];
    if (cached !== null) return cached;
    const mates = this.teammates(team);
    let slot = mates[0]!.slot;
    if (this.sh.serve) slot = this.receiverSlot;
    else if (mates.length > 1) {
      const s = sideSign(team);
      const { pts } = predict(this.sh.p, this.sh.v, 3);
      let best = Infinity;
      for (const m of mates) {
        let d = Infinity;
        for (const q of pts) {
          if (q.z * s < 0.25 || q.y < 0.15 || q.y > MAX_CONTACT_H) continue;
          d = Math.min(d, hdist(q, m.body));
        }
        if (this.isHuman(m)) d -= 0.35;
        if (d < best) { best = d; slot = m.slot; }
      }
    }
    this.owner[team] = slot;
    return slot;
  }

  /** The AI for one player: read the flight, run to the best contact point, then hit or leave it. */
  private brain(pl: Player) {
    const sh = this.sh, s = sideSign(pl.team), body = pl.body, L = this.level;
    const sp = L.aiSpeed * this.legs(pl);
    let tx: number, tz: number, vmax: number;
    if (this.mode === 'rally' && sh.live && sh.lastHitter !== pl.team) {
      if (this.t < pl.reactAt) { tx = body.x; tz = body.z; vmax = 0; }
      else if (this.ownerOf(pl.team) !== pl.slot) {
        // Partner's shuttle: cover the formation spot.
        const h = this.home(pl);
        tx = h.x; tz = h.z; vmax = sp * 0.8;
      } else {
        let plan = pl.plan;
        if (!plan) plan = pl.plan = this.makePlan(pl);
        if (plan.leave) { tx = body.x; tz = body.z; vmax = 0; }
        else {
          tx = plan.pos.x; tz = plan.pos.z + s * 0.15; vmax = sp;
          if (!plan.done) this.prep(body, plan.t, plan.pos, pl.team);
          if (!plan.done && this.t >= plan.t) {
            plan.done = true;
            if (hdist(sh.p, body) < REACH + 0.25 && sh.p.y < MAX_CONTACT_H + 0.1 && sh.p.z * s > 0) this.brainHit(pl);
          }
        }
      }
    } else {
      // Recover towards base (or the formation spot), shaded a little towards the shuttle.
      const h = this.home(pl);
      tx = h.x; tz = h.z; vmax = sp * 0.7;
    }
    const dx = tx - body.x, dz = tz - body.z, d = Math.hypot(dx, dz);
    const v = arrive(d, vmax);
    const wx = d > 0.01 ? (dx / d) * v : 0, wz = d > 0.01 ? (dz / d) * v : 0;
    accelerate(body, wx, wz, pl.stats.speed);
    body.x += body.vx * DT; body.z += body.vz * DT;
  }

  private makePlan(pl: Player): Plan {
    const sh = this.sh, s = sideSign(pl.team), body = pl.body;
    const { pts } = predict(sh.p, sh.v, 4);
    const land = pts[pts.length - 1] ?? sh.p;
    const out = Math.abs(land.x) > this.halfW + 0.05 || Math.abs(land.z) > COURT.halfL + 0.05 || land.z * s < 0;
    if (out && this.rand() < this.level.aiLeave) return { t: 0, pos: land, leave: true, done: true };
    let best: Plan | null = null, bestScore = -Infinity, fallback: Plan | null = null, gap = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i]!;
      if (q.z * s < 0.25 || q.y < 0.15 || q.y > MAX_CONTACT_H - 0.05) continue;
      const ti = (i + 1) * DT;
      const need = runTime(Math.max(0, hdist(q, body) - REACH * 0.6), this.level.aiSpeed * this.legs(pl), pl.stats.speed) + 0.05;
      const plan = { t: this.t + ti, pos: q, leave: false, done: false };
      if (need <= ti) {
        const score = Math.min(q.y, 2.6) - ti * 0.4;
        if (score > bestScore) { bestScore = score; best = plan; }
      } else if (need - ti < gap) { gap = need - ti; fallback = plan; }
    }
    return best ?? fallback ?? { t: 0, pos: land, leave: true, done: true };
  }

  /** World x of the open side of the other team's court, `dist` from the centre line. */
  private openX(team: Side, dist: number) {
    const opps = this.teammates(other(team));
    const ox = opps.reduce((a, o) => a + o.body.x, 0) / opps.length;
    return ox > 0 ? -dist : dist;
  }

  private brainHit(pl: Player) {
    const sh = this.sh, r = this.rand();
    const h = sh.p.y, near = Math.abs(sh.p.z) < 2.2;
    const opps = this.teammates(other(pl.team));
    let key: ShotKey;
    if (h > 1.7 && near) key = 'netKill';
    else if (h >= 1.9) key = Math.abs(sh.p.z) < 4.6 ? (r < 0.45 ? 'smash' : r < 0.75 ? 'drop' : 'clear') : r < 0.12 ? 'smash' : r < 0.55 ? 'drop' : 'clear';
    else if (h >= 1.1) key = r < 0.45 ? 'drive' : r < 0.75 ? 'clear' : 'drop';
    else if (SHOTS[sh.shot].pace === 'smash') key = r < 0.6 ? 'block' : 'lift';
    else key = near ? (r < 0.6 ? 'net' : 'lift') : r < 0.7 ? 'lift' : 'net';
    const shot = SHOTS[key];
    const err = this.level.aiError;
    let x: number;
    if (opps.length === 1) {
      // Aim away from the opponent (world x).
      const opp = opps[0]!.body;
      const away = opp.x > 0.2 ? -1 : opp.x < -0.2 ? 1 : this.rand() < 0.5 ? -1 : 1;
      const side = this.rand() < 0.75 ? away : -away;
      x = side * (1.2 + this.rand() * 0.8) + (this.rand() - 0.5) * 2 * err * 0.6;
    } else {
      // Doubles: find the gap, the line furthest from both opponents.
      let best = 0, bestGap = -Infinity;
      for (const cx of [-2.3, -1.2, 0, 1.2, 2.3]) {
        const g = Math.min(...opps.map((o) => Math.abs(o.body.x - cx))) + this.rand() * 0.7;
        if (g > bestGap) { bestGap = g; best = cx; }
      }
      x = best + (this.rand() - 0.5) * 2 * err * 0.6;
    }
    let depth = shot.depth[0] + this.rand() * (shot.depth[1] - shot.depth[0]) + (this.rand() - 0.5) * err;
    if (this.rand() < this.level.aiBlunder) depth += this.rand() < 0.5 ? 1.8 : -2.5;
    x = clamp(x, -this.halfW - 0.4, this.halfW + 0.4);
    depth = Math.max(0.2, depth);
    this.hit(pl.slot, key, x, depth, 0, false);
  }
}

function mkBody(x: number, z: number): Body {
  return {
    x, z, vx: 0, vz: 0, swingT: -9, swingShot: null, jumpT: -9, kind: 'overhead', contact: v3(0.35, 2.2, 0.3), diveT: -9, downUntil: -9,
    prepT: -9, prepKind: 'overhead', prepContact: v3(0.35, 2.2, 0.3), splitT: -9,
  };
}

export { speed };
