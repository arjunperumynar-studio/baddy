/**
 * A chibi badminton player: big head, short body, and a racket arm that swings at where the
 * shuttle was actually met: overhead, forehand, backhand, underarm, or full length in a dive.
 */
import * as THREE from 'three';
import type { ShotKey } from '../sim/shots';
import type { SwingKind } from '../sim/game';
import { polished } from './style';
import { Motion } from './motion';
import { kitTexture, stringTexture } from './textures';

export interface Pose {
  x: number; z: number; vx: number; vz: number;
  swingT: number; swingShot: ShotKey | null; jumpT: number;
  kind?: SwingKind;
  /** Contact point in the body's frame: x to its right, y up, z forward. */
  contact?: { x: number; y: number; z: number };
  diveT?: number;
  downUntil?: number;
  /** The stroke coming up, so the racket can take its backswing in time. */
  prepT?: number;
  prepKind?: SwingKind;
  prepContact?: { x: number; y: number; z: number };
  /** When the other side last hit: a small split-step hop. */
  splitT?: number;
}

/** Anything that can stand in for a player in a match. */
export interface Avatar {
  root: THREE.Object3D;
  /** Set while this player holds the shuttle to serve. */
  holding: boolean;
  /** World point the free hand points at (a high shuttle coming in), or null. */
  track: THREE.Vector3 | null;
  pose(b: Pose, t: number, facing: number, dt?: number): void;
  /** Off court: stands at ease, or walks when `step` metres forward were covered. The root stays put. */
  stroll(step: number, dt: number): void;
  /** The blob under their feet. */
  readonly shadow: THREE.Mesh;
  dispose(): void;
  handWorld(out: THREE.Vector3): THREE.Vector3;
}

export interface Look {
  shirt: number; shorts: number; skin: number; hair: number; shoes: number; trim?: number;
  /** Polished look only: iris colour, headband, wristband accent and racket grip. */
  eye?: number; band?: number; accent?: number; grip?: number;
}

/** The model is drawn small and scaled up, so the racket can reach real contact heights. */
const S = 1.22;
const SHOULDER = { x: 0.27, y: 0.95 };
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

const geo = {
  shoe: new THREE.SphereGeometry(0.1, 12, 8).scale(1, 0.7, 1.45).translate(0, -0.38, -0.04),
  leg: new THREE.CylinderGeometry(0.075, 0.07, 0.36, 10).translate(0, -0.18, 0),
  shorts: new THREE.CylinderGeometry(0.2, 0.23, 0.2, 14),
  torso: new THREE.CylinderGeometry(0.19, 0.24, 0.42, 14),
  collar: new THREE.TorusGeometry(0.15, 0.03, 6, 16).rotateX(Math.PI / 2),
  head: new THREE.SphereGeometry(0.33, 24, 18),
  hair: new THREE.SphereGeometry(0.35, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
  bang: new THREE.SphereGeometry(0.11, 10, 8),
  tuft: new THREE.ConeGeometry(0.06, 0.2, 8),
  eye: new THREE.SphereGeometry(0.05, 12, 10).scale(1, 1.4, 0.55),
  shine: new THREE.SphereGeometry(0.016, 6, 6),
  cheek: new THREE.SphereGeometry(0.045, 10, 8).scale(1.3, 0.7, 0.4),
  mouth: new THREE.TorusGeometry(0.035, 0.009, 4, 10, Math.PI),
  arm: new THREE.CylinderGeometry(0.062, 0.055, 0.32, 8).translate(0, 0.16, 0),
  hand: new THREE.SphereGeometry(0.07, 10, 8).translate(0, 0.34, 0),
  freeArm: new THREE.CylinderGeometry(0.062, 0.055, 0.32, 8).translate(0, -0.16, 0),
  freeHand: new THREE.SphereGeometry(0.07, 10, 8).translate(0, -0.34, 0),
  handle: new THREE.CylinderGeometry(0.018, 0.018, 0.32, 6).translate(0, 0.5, 0),
  frame: new THREE.TorusGeometry(0.12, 0.016, 6, 24).scale(0.85, 1.15, 1).translate(0, 0.8, 0),
  strings: new THREE.CircleGeometry(0.115, 20).scale(0.85, 1.15, 1).translate(0, 0.8, 0),
  // Polished extras.
  iris: new THREE.SphereGeometry(0.038, 12, 10).scale(1, 1.25, 0.4),
  shine2: new THREE.SphereGeometry(0.009, 6, 6),
  lash: new THREE.TorusGeometry(0.052, 0.011, 4, 14, Math.PI).scale(1, 1.35, 1),
  brow: new THREE.TorusGeometry(0.04, 0.009, 4, 10, Math.PI).scale(1, 0.6, 1),
  band: new THREE.TorusGeometry(0.29, 0.026, 8, 40),
  hairShine: new THREE.TorusGeometry(0.225, 0.012, 4, 24, Math.PI * 0.6),
  sleeve: new THREE.CylinderGeometry(0.078, 0.07, 0.13, 12).translate(0, 0.065, 0),
  forearm: new THREE.CylinderGeometry(0.055, 0.05, 0.3, 10).translate(0, 0.17, 0),
  freeSleeve: new THREE.CylinderGeometry(0.078, 0.07, 0.13, 12).translate(0, -0.065, 0),
  freeForearm: new THREE.CylinderGeometry(0.055, 0.05, 0.3, 10).translate(0, -0.17, 0),
  wrist: new THREE.CylinderGeometry(0.066, 0.066, 0.06, 12),
  sock: new THREE.CylinderGeometry(0.078, 0.076, 0.09, 12),
  sockStripe: new THREE.CylinderGeometry(0.081, 0.081, 0.018, 12),
  sole: new THREE.SphereGeometry(0.1, 12, 8).scale(1.08, 0.32, 1.5).translate(0, -0.42, -0.04),
};
/**
 * A cylinder with its top and bottom rims rounded over, for the polished look's soft edges.
 * UVs run up the height like a cylinder's side, so kit textures land where they did before.
 */
function rounded(rTop: number, rBot: number, h: number, radial: number, r: number) {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -h / 2)];
  const arc = (cx: number, cy: number, a0: number, a1: number) => {
    for (let i = 0; i <= 5; i++) { const a = a0 + (a1 - a0) * (i / 5); pts.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r)); }
  };
  arc(rBot - r, -h / 2 + r, -Math.PI / 2, 0);
  arc(rTop - r, h / 2 - r, 0, Math.PI / 2);
  pts.push(new THREE.Vector2(0, h / 2));
  const g = new THREE.LatheGeometry(pts, radial);
  const pos = g.attributes.position!, uv = g.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (pos.getY(i) + h / 2) / h);
  return g;
}
if (polished) {
  Object.assign(geo, {
    shorts: rounded(0.2, 0.23, 0.2, 24, 0.045),
    torso: rounded(0.19, 0.24, 0.42, 24, 0.07),
    leg: rounded(0.075, 0.07, 0.36, 14, 0.03).translate(0, -0.18, 0),
    sock: rounded(0.078, 0.076, 0.09, 16, 0.02),
    sleeve: rounded(0.078, 0.07, 0.13, 16, 0.03).translate(0, 0.065, 0),
    forearm: rounded(0.055, 0.05, 0.3, 14, 0.025).translate(0, 0.17, 0),
    freeSleeve: rounded(0.078, 0.07, 0.13, 16, 0.03).translate(0, -0.065, 0),
    freeForearm: rounded(0.055, 0.05, 0.3, 14, 0.025).translate(0, -0.17, 0),
    wrist: rounded(0.066, 0.066, 0.06, 16, 0.02),
  });
}
/**
 * Outline for the polished look: the back faces of each part, pushed out along its normals.
 * A soft plum rather than ink, and thin, so the edges read without looking hard.
 */
const outlines = new Map<number, THREE.MeshBasicMaterial>();
const OUTLINE_SCALE = 0.6;
function outlineMat(w: number) {
  let mat = outlines.get(w);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color: 0x75648a, side: THREE.BackSide });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * ${(w * OUTLINE_SCALE).toFixed(4)};`);
    };
    mat.customProgramCacheKey = () => `outline${w}`;
    outlines.set(w, mat);
  }
  return mat;
}
function outline<T extends THREE.Mesh>(mesh: T, w = 0.014): T {
  if (polished) mesh.add(new THREE.Mesh(mesh.geometry, outlineMat(w)));
  return mesh;
}
let strings: THREE.Material | null = null;
const ink = new THREE.MeshBasicMaterial({ color: 0x1a1426 });
const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
const blush = new THREE.MeshBasicMaterial({ color: 0xff8f9a, transparent: true, opacity: 0.75 });
const stringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, side: THREE.DoubleSide });

/** Swing plane for each stroke: the racket turns about this axis (body frame); + is the backswing. */
const AXES: Record<SwingKind, THREE.Vector3> = {
  overhead: new THREE.Vector3(1, 0, 0),
  forehand: new THREE.Vector3(0, -1, 0),
  backhand: new THREE.Vector3(0, 1, 0),
  under: new THREE.Vector3(-1, 0, 0),
  underBack: new THREE.Vector3(-1, 0, 0),
  dive: new THREE.Vector3(1, 0, 0),
};
const SWING: Record<SwingKind, [number, number]> = {
  // [backswing, follow-through] in radians
  overhead: [1.5, 1.7], forehand: [1.4, 1.5], backhand: [1.2, 1.3], under: [1.3, 1.2], underBack: [1.1, 1.1], dive: [0.35, -0.55],
};
const REST = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(0.25, 0.9, -0.35).normalize());
const ease = (u: number) => { const c = Math.max(0, Math.min(1, u)); return c * c * (3 - 2 * c); };
const clamp01 = (u: number) => Math.max(0, Math.min(1, u));
/** Leans stay within about 14 degrees. */
const clamp11 = (u: number) => Math.max(-0.24, Math.min(0.24, u));
/** Body lying full length in a dive, radians of forward pitch. */
const LAY = 1.38;
/** Free arm held out in front, shuttle in hand, before a serve. */
const HOLD_X = 1.15, HOLD_Z = -0.15;

export class Figure implements Avatar {
  root = new THREE.Group();
  private body = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private arm = new THREE.Group();
  private free = new THREE.Group();
  private phase = Math.random() * 6;
  private q = new THREE.Quaternion();
  private qa = new THREE.Quaternion();
  private qi = new THREE.Quaternion();
  private target = new THREE.Quaternion();
  private from = new THREE.Quaternion();
  private v = new THREE.Vector3();
  readonly shadow: THREE.Mesh;
  private strolled = { d: 0, t: 0 };
  private lastSwingT = -9;
  /** Smoothed values, so leans and turns ease in and out instead of snapping with the velocity. */
  private lean = { x: 0, z: 0, yaw: 0 };
  private motion = new Motion();
  /** Set while this player holds the shuttle to serve: the free hand reaches out with it. */
  holding = false;
  private hold = 0;
  /** World point the free hand points at for balance (a high shuttle coming in), or null. */
  track: THREE.Vector3 | null = null;
  private point = 0;
  private qf = new THREE.Quaternion();
  private qp = new THREE.Quaternion();
  private e = new THREE.Euler();
  private w = new THREE.Vector3();

  constructor(look: Look, racketColor = 0xff6b5a) {
    const m = (c: number) => new THREE.MeshLambertMaterial({ color: c });
    const trim = look.trim ?? 0xffffff;
    const skin = m(look.skin), shoes = m(look.shoes), hairM = m(look.hair);
    const shirt = polished ? new THREE.MeshLambertMaterial({ map: kitTexture(look.shirt, trim, { piping: true, chest: true }) }) : m(look.shirt);
    const sleeveM = polished ? new THREE.MeshLambertMaterial({ map: kitTexture(look.shirt, trim) }) : shirt;
    const shorts = polished ? new THREE.MeshLambertMaterial({ map: kitTexture(look.shorts, 0xfffaf5, { rib: true, piping: true }) }) : m(look.shorts);
    const O = outline;
    for (const [leg, x] of [[this.legL, -0.1], [this.legR, 0.1]] as const) {
      leg.position.set(x, 0.44, 0);
      leg.add(O(new THREE.Mesh(geo.leg, skin)), O(new THREE.Mesh(geo.shoe, shoes)));
      if (polished) {
        // Cream socks with a stripe, and a cream sole under a coloured upper.
        const sock = O(new THREE.Mesh(geo.sock, m(0xfffaf5)), 0.01); sock.position.y = -0.3;
        const stripe = new THREE.Mesh(geo.sockStripe, m(trim === 0xfffaf5 ? look.shirt : trim)); stripe.position.y = -0.275;
        leg.add(sock, stripe, O(new THREE.Mesh(geo.sole, m(0xfffaf5)), 0.01));
      }
      this.body.add(leg);
    }
    const add = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(g, mat); mesh.position.set(x, y, z); this.body.add(mesh); return mesh;
    };
    O(add(geo.shorts, shorts, 0, 0.5, 0));
    O(add(geo.torso, shirt, 0, 0.8, 0));
    add(geo.collar, m(trim), 0, 1.0, 0);
    O(add(geo.head, skin, 0, 1.36, 0), 0.016);
    const hair = O(add(geo.hair, hairM, 0, 1.4, 0.03), 0.016);
    hair.rotation.x = -0.25;
    for (const x of [-0.17, -0.05, 0.08, 0.19]) add(geo.bang, hairM, x, 1.56 - Math.abs(x) * 0.3, -0.24);
    O(add(geo.tuft, hairM, 0.03, 1.77, 0.02), 0.01).rotation.z = -0.4;
    for (const x of [-0.12, 0.12]) {
      add(geo.eye, ink, x, 1.36, -0.3);
      if (polished) {
        // Coloured iris, a big and a small highlight, a lash line and a brow.
        add(geo.iris, m(look.eye ?? 0x8a5a3c), x, 1.345, -0.318);
        add(geo.shine, white, x - 0.016, 1.385, -0.337);
        add(geo.shine2, white, x + 0.017, 1.325, -0.336);
        add(geo.lash, ink, x, 1.36, -0.312).rotation.x = -0.15;
        add(geo.brow, ink, x * 1.05, 1.47, -0.292).rotation.x = -0.35;
      } else add(geo.shine, white, x + 0.018, 1.39, -0.33);
      add(geo.cheek, blush, x * 1.65, 1.27, -0.27);
    }
    add(geo.mouth, ink, 0, 1.25, -0.32).rotation.z = Math.PI;
    if (polished) {
      // Hair shine, and a headband for those who wear one. Both follow the tilt of the hair.
      const cap = new THREE.Group();
      cap.position.copy(hair.position); cap.rotation.x = hair.rotation.x;
      const shine = new THREE.Mesh(geo.hairShine, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
      shine.position.y = 0.27; shine.rotation.set(-Math.PI / 2, 0, Math.PI * 0.2);
      cap.add(shine);
      if (look.band !== undefined) {
        const band = O(new THREE.Mesh(geo.band, m(look.band)), 0.01);
        // Stretched forward a little so it sits over the fringe at the front.
        band.position.set(0, 0.2, -0.035); band.rotation.x = Math.PI / 2; band.scale.set(1, 1.13, 1);
        cap.add(band);
      }
      this.body.add(cap);
    }
    this.arm.position.set(SHOULDER.x, SHOULDER.y, 0);
    strings ??= polished ? new THREE.MeshBasicMaterial({ map: stringTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false }) : stringMat;
    const grip = m(polished ? look.grip ?? 0xb8a4f0 : 0x222633);
    if (polished) {
      const wrist = O(new THREE.Mesh(geo.wrist, m(look.accent ?? trim)), 0.008); wrist.position.y = 0.27;
      this.arm.add(O(new THREE.Mesh(geo.sleeve, sleeveM)), O(new THREE.Mesh(geo.forearm, skin)), wrist);
    } else this.arm.add(new THREE.Mesh(geo.arm, shirt));
    this.arm.add(O(new THREE.Mesh(geo.hand, skin), 0.01), O(new THREE.Mesh(geo.handle, grip), 0.006),
      O(new THREE.Mesh(geo.frame, m(racketColor)), 0.008), new THREE.Mesh(geo.strings, strings));
    this.free.position.set(-SHOULDER.x, SHOULDER.y, 0);
    if (polished) {
      const wrist = O(new THREE.Mesh(geo.wrist, m(look.accent ?? trim)), 0.008); wrist.position.y = -0.27;
      this.free.add(O(new THREE.Mesh(geo.freeSleeve, sleeveM)), O(new THREE.Mesh(geo.freeForearm, skin)), wrist);
    } else this.free.add(new THREE.Mesh(geo.freeArm, shirt));
    this.free.add(O(new THREE.Mesh(geo.freeHand, skin), 0.01));
    this.body.add(this.arm, this.free);
    this.body.scale.setScalar(S);
    this.root.add(this.body);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    this.root.add(shadow);
    this.shadow = shadow;
    this.body.rotation.order = 'YXZ';
    this.arm.quaternion.copy(REST);
  }

  /** facing 1 looks towards -z, -1 towards +z. */
  pose(b: Pose, t: number, facing: number, dt = 1 / 60) {
    dt = Math.min(dt, 0.1);
    this.root.position.set(b.x, 0, b.z);
    this.root.rotation.y = facing === 1 ? 0 : Math.PI;
    const mo = this.motion;
    mo.update(b, dt);
    const sp = Math.hypot(mo.vx, mo.vz);
    // Velocity in the body's own frame: forward towards the net, right to its right.
    const fwd = -mo.vz * facing, right = mo.vx * facing;
    // Push-off and braking, in the same frame.
    const push = -mo.az * facing, pushR = mo.ax * facing;
    this.phase += dt * (4 + sp * 2.8);
    const stride = Math.min(1, sp / 4) * 0.8;
    const side = Math.min(1, Math.abs(right) / Math.max(0.5, sp));
    const kind: SwingKind = b.kind ?? (b.swingShot === 'lift' || b.swingShot === 'net' ? 'under' : 'overhead');
    const c = b.contact ?? { x: 0.4, y: kind === 'under' ? 0.8 : 2.3, z: 0.4 };
    const since = t - b.swingT;
    if (b.swingT !== this.lastSwingT) { this.lastSwingT = b.swingT; this.from.copy(this.arm.quaternion); }
    const jump = t - b.jumpT;
    // A hop for the jump smash, and a little leap to reach a high overhead.
    const reachHop = kind === 'overhead' && c.y > 2.35 ? Math.max(0, Math.sin(Math.max(0, since + 0.12) / 0.45 * Math.PI)) * (c.y - 2.3) * 0.8 : 0;
    const split = t - (b.splitT ?? -9);
    const splitHop = split < 0.26 && since > 0.3 ? Math.sin((split / 0.26) * Math.PI) * 0.07 : 0;
    const hop = (jump < 0.5 ? Math.sin((jump / 0.5) * Math.PI) * 0.5 : 0) + (since < 0.33 ? reachHop : 0) + splitHop;
    // Squash and stretch: stretch on take-off, squash on landing from a jump or a split step.
    let squash = 0;
    if (jump < 0.12) squash -= Math.sin((jump / 0.12) * Math.PI) * 0.07;
    else if (jump >= 0.5 && jump < 0.66) squash += Math.sin(((jump - 0.5) / 0.16) * Math.PI) * 0.1;
    if (split >= 0.26 && split < 0.38) squash += Math.sin(((split - 0.26) / 0.12) * Math.PI) * 0.05;
    const k = 1 - Math.exp(-dt * 9);
    const diving = b.diveT !== undefined && t - b.diveT < 2.4 && (b.downUntil === undefined || b.downUntil < b.diveT || t < b.downUntil + 0.5);
    let shadowStretch = 0;
    if (diving) {
      const dv = t - (b.diveT ?? 0);
      // Crouch and load, push off into a flat flight, land along the floor, then push back up.
      const crouch = ease(dv / 0.1), fly = ease((dv - 0.1) / 0.22);
      const down = b.downUntil !== undefined && b.downUntil > (b.diveT ?? 0);
      const up = down && t > b.downUntil! ? ease((t - b.downUntil!) / 0.5) : 0;
      const pitch = (0.35 * crouch + (LAY - 0.35) * fly) * (1 - up);
      const yaw = Math.atan2(-c.x, Math.max(0.3, c.z)) * Math.max(crouch, fly) * (1 - up);
      const arc = Math.sin(clamp01((dv - 0.1) / 0.32) * Math.PI) * 0.2;
      const pushUp = up > 0 && up < 1 ? Math.sin(up * Math.PI) * 0.12 : 0;
      this.body.rotation.set(-pitch, yaw, 0);
      this.body.position.y = (-0.1 * crouch * (1 - fly) + (0.26 * fly + arc) * (1 - up)) + pushUp;
      // Legs kick out behind in the flight and tuck back under to stand.
      this.legL.rotation.set((0.5 * crouch - 0.8 * fly) * (1 - up), 0, -0.12 * fly * (1 - up));
      this.legR.rotation.set((0.2 * crouch - 0.5 * fly) * (1 - up), 0, 0.12 * fly * (1 - up));
      this.lean.x = 0; this.lean.z = 0; this.lean.yaw = 0;
      shadowStretch = fly * (1 - up);
    } else {
      this.legL.rotation.set(Math.sin(this.phase) * stride * (1 - side * 0.6), 0, -Math.max(0, Math.sin(this.phase)) * side * stride * 0.45);
      this.legR.rotation.set(-Math.sin(this.phase) * stride * (1 - side * 0.6), 0, Math.max(0, -Math.sin(this.phase)) * side * stride * 0.45);
      // Lean into the run (forwards when running forwards), eased so it doesn't twitch.
      this.lean.x += (-fwd * 0.025 - clamp11(push * 0.014) - this.lean.x) * k;
      this.lean.z += (-right * 0.02 - clamp11(pushR * 0.014) - this.lean.z) * k;
      const swinging = since < 0.6;
      // Turn a little towards a sideways run, but square up for a stroke.
      this.lean.yaw += ((swinging ? 0 : Math.max(-0.35, Math.min(0.35, -right * 0.07))) - this.lean.yaw) * k;
      // Shoulders turn into the stroke; a low shot in front is a lunge onto the racket leg.
      const pk = b.prepKind ?? kind;
      const prepping = b.prepT !== undefined && b.prepT > 0 && t > b.prepT - 0.45 && t < b.prepT + 0.15 && since > 0.3;
      const pu = prepping ? ease((t - (b.prepT! - 0.45)) / 0.3) : 0;
      const prepTwist = pu * (pk === 'forehand' ? 0.45 : pk === 'backhand' || pk === 'underBack' ? -0.5 : pk === 'overhead' ? 0.4 : 0);
      const twist = (since < 0.6 ? (kind === 'backhand' || kind === 'underBack' ? 0.8 : kind === 'forehand' ? -0.4 : kind === 'overhead' ? -0.5 * (1 - ease(since / 0.3)) : 0) * (1 - ease((since - 0.3) / 0.3)) : 0) + prepTwist;
      const lungeAmt = since < 0.7 ? Math.min(0.35, Math.max(0, Math.hypot(c.x, c.z) - 0.7) * 0.4) * ease(since / 0.08) * (1 - ease((since - 0.3) / 0.4)) : 0;
      const lowLunge = (kind === 'under' || kind === 'underBack') && c.z > 0.2 ? lungeAmt / 0.35 : 0;
      this.body.position.y = hop - 0.12 * lowLunge + (sp < 0.4 ? Math.abs(Math.sin(t * 5 + this.phase)) * 0.03 : Math.abs(Math.sin(this.phase)) * 0.06);
      this.body.rotation.set(this.lean.x - lungeAmt * Math.sign(c.z || 1), twist + this.lean.yaw, this.lean.z + lungeAmt * Math.sign(-c.x) * 0.5);
      if (lowLunge > 0) {
        this.legR.rotation.x += 0.9 * lowLunge;
        this.legL.rotation.x -= 0.55 * lowLunge;
      }
    }
    const sy = 1 - squash, sxz = 1 / Math.sqrt(sy);
    this.body.scale.set(S * sxz, S * sy, S * sxz);
    this.shadow.scale.set(1 - 0.1 * shadowStretch, 1 + 1.6 * shadowStretch, 1);
    this.shadow.position.set(0, 0.012, -0.75 * shadowStretch);
    this.shadow.rotation.z = diving ? -Math.atan2(-c.x, Math.max(0.3, c.z)) * shadowStretch : 0;

    // Aim the racket at the contact point, then turn it through the stroke about the swing axis.
    this.aimAt(c, this.q);
    const [back, through] = SWING[kind];
    const follow = 1 - Math.exp(-dt * 14);
    if (since >= 0 && since < 0.05) {
      // Into the contact from wherever the racket was (ideally already in its backswing).
      this.target.setFromAxisAngle(AXES[kind], back * 0.15).multiply(this.q);
      this.arm.quaternion.slerpQuaternions(this.from, this.target, ease(since / 0.05));
    } else if (since >= 0.05 && since < 0.27) {
      this.qa.setFromAxisAngle(AXES[kind], back * 0.15 - (through + back * 0.15) * ease((since - 0.05) / 0.22));
      this.arm.quaternion.copy(this.qa.multiply(this.q));
    } else if (diving) {
      // Reaching out along the floor at the shuttle, then held there until getting up.
      const dv = t - (b.diveT ?? 0);
      const reachOut = since < 2 && since >= 0.27;
      this.target.setFromAxisAngle(AXES.dive, reachOut ? -through : back * ease(dv / 0.2)).multiply(this.q);
      const up = b.downUntil !== undefined && b.downUntil > (b.diveT ?? 0) && t > b.downUntil;
      this.arm.quaternion.slerp(up ? REST : this.target, up ? Math.min(1, dt * 6) : follow);
    } else if (since >= 0.27 && since < 0.7) {
      this.qa.setFromAxisAngle(AXES[kind], -through);
      this.arm.quaternion.copy(this.qa.multiply(this.q)).slerp(REST, ease((since - 0.27) / 0.43));
    } else if (b.prepT !== undefined && b.prepT > 0 && t > b.prepT - 0.45 && t < b.prepT + 0.15) {
      // Racket back and ready before the shuttle arrives.
      const pk = b.prepKind ?? 'overhead';
      this.aimAt(b.prepContact ?? c, this.target);
      this.qa.setFromAxisAngle(AXES[pk], SWING[pk][0] * 0.9);
      this.target.premultiply(this.qa);
      this.arm.quaternion.slerp(this.target, follow * ease((t - (b.prepT - 0.45)) / 0.2));
    } else this.arm.quaternion.slerp(REST, Math.min(1, dt * 8));

    this.hold += ((this.holding ? 1 : 0) - this.hold) * Math.min(1, dt * 10);
    if (diving) {
      // Free arm out in front for the landing, then pushing off the floor.
      const dv = t - (b.diveT ?? 0);
      const up = b.downUntil !== undefined && b.downUntil > (b.diveT ?? 0) && t > b.downUntil ? ease((t - b.downUntil) / 0.5) : 0;
      this.e.set(2.4 * ease((dv - 0.08) / 0.2) * (1 - up) + 1.2 * Math.sin(up * Math.PI), 0, 0.3);
    } else {
      const swingFree = Math.sin(this.phase) * stride * 0.8 - (since < 0.4 && kind === 'overhead' ? 2.2 * (1 - ease(since / 0.4)) : 0);
      this.e.set(swingFree * (1 - this.hold) + HOLD_X * this.hold, 0, 0.3 + (HOLD_Z - 0.3) * this.hold);
    }
    this.qf.setFromEuler(this.e);
    // Balance: the free hand points up at a high shuttle as it comes in, and through an overhead
    // or smash, the way real players use it to line up the hit.
    const overhead = kind === 'overhead' && since < 0.45 && !diving;
    let aim: THREE.Vector3 | null = null;
    if (overhead) aim = this.w.set(c.x / S + SHOULDER.x, (c.y - hop) / S - SHOULDER.y, -c.z / S);
    else if (this.track && !diving && this.hold < 0.5) {
      this.root.updateMatrixWorld(true);
      this.body.worldToLocal(this.w.copy(this.track));
      aim = this.w.set(this.w.x + SHOULDER.x, this.w.y - SHOULDER.y, this.w.z);
    }
    this.point += ((aim ? 1 : 0) - this.point) * Math.min(1, dt * (overhead ? 14 : 7));
    if (aim) {
      // Lead with the arm out in front and across a little, never straight behind the head.
      aim.z = Math.min(aim.z, -0.25); aim.x = Math.min(aim.x, 0.6);
      this.qp.setFromUnitVectors(DOWN, aim.normalize());
    }
    if (this.point > 0.01) this.qf.slerp(this.qp, this.point);
    this.free.quaternion.copy(this.qf);
  }

  stroll(step: number, dt: number) {
    const s = this.strolled;
    s.d += step; s.t += dt;
    this.pose({ x: 0, z: -s.d, vx: 0, vz: 0, swingT: -9, swingShot: null, jumpT: -9 }, s.t, 1, dt);
    this.root.position.z = 0;
  }

  /** Shapes are shared between the cartoons and stay. So are a few materials, which three.js rebuilds if needed. */
  /** Sits behind a table: no racket, legs or shadow, and both hands forward on the table top. */
  sit() {
    this.legL.visible = this.legR.visible = this.shadow.visible = false;
    for (const o of this.arm.children.slice(-3)) o.visible = false;
    this.v.set(-0.35, -0.62, -0.7).normalize();
    this.arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.v);
    this.v.x *= -1;
    this.free.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), this.v);
  }

  dispose() { this.root.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose(); }); }

  /** The arm rotation that points the racket from the shoulder at a contact point given in the body frame. */
  private aimAt(c: { x: number; y: number; z: number }, out: THREE.Quaternion) {
    this.body.updateMatrix();
    this.v.set(c.x, c.y, -c.z).sub(this.body.position)
      .applyQuaternion(this.qi.copy(this.body.quaternion).invert()).divide(this.body.scale);
    this.v.x -= SHOULDER.x; this.v.y -= SHOULDER.y;
    if (this.v.lengthSq() < 1e-6) this.v.set(0, 1, 0);
    return out.setFromUnitVectors(UP, this.v.normalize());
  }

  /** Where the free hand is in the world (for the held shuttle). */
  handWorld(out: THREE.Vector3) {
    this.free.updateWorldMatrix(true, false);
    return this.free.localToWorld(out.set(0, -0.4, 0));
  }
}
