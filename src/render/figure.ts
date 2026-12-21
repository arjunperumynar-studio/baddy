/**
 * A chibi badminton player: big head, short body, and a racket arm that swings at where the
 * shuttle was actually met: overhead, forehand, backhand, underarm, or full length in a dive.
 */
import * as THREE from 'three';
import type { ShotKey } from '../sim/shots';
import type { SwingKind } from '../sim/game';

export interface Pose {
  x: number; z: number; vx: number; vz: number;
  swingT: number; swingShot: ShotKey | null; jumpT: number;
  kind?: SwingKind;
  /** Contact point in the body's frame: x to its right, y up, z forward. */
  contact?: { x: number; y: number; z: number };
  diveT?: number;
  downUntil?: number;
}

export interface Look { shirt: number; shorts: number; skin: number; hair: number; shoes: number; trim?: number }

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
};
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
  dive: new THREE.Vector3(-1, 0, 0),
};
const SWING: Record<SwingKind, [number, number]> = {
  // [backswing, follow-through] in radians
  overhead: [1.5, 1.7], forehand: [1.4, 1.5], backhand: [1.2, 1.3], under: [1.3, 1.2], underBack: [1.1, 1.1], dive: [0.7, 0.6],
};
const REST = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(0.25, 0.9, -0.35).normalize());
const ease = (u: number) => u * u * (3 - 2 * u);
/** Free arm held out in front, shuttle in hand, before a serve. */
const HOLD_X = 1.15, HOLD_Z = -0.15;

export class Figure {
  root = new THREE.Group();
  private body = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private arm = new THREE.Group();
  private free = new THREE.Group();
  private phase = Math.random() * 6;
  private q = new THREE.Quaternion();
  private qa = new THREE.Quaternion();
  private v = new THREE.Vector3();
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
    const shirt = m(look.shirt), skin = m(look.skin), shorts = m(look.shorts), shoes = m(look.shoes), hairM = m(look.hair);
    for (const [leg, x] of [[this.legL, -0.1], [this.legR, 0.1]] as const) {
      leg.position.set(x, 0.44, 0);
      leg.add(new THREE.Mesh(geo.leg, skin), new THREE.Mesh(geo.shoe, shoes));
      this.body.add(leg);
    }
    const add = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(g, mat); mesh.position.set(x, y, z); this.body.add(mesh); return mesh;
    };
    add(geo.shorts, shorts, 0, 0.5, 0);
    add(geo.torso, shirt, 0, 0.8, 0);
    add(geo.collar, m(look.trim ?? 0xffffff), 0, 1.0, 0);
    add(geo.head, skin, 0, 1.36, 0);
    add(geo.hair, hairM, 0, 1.4, 0.03).rotation.x = -0.25;
    for (const x of [-0.17, -0.05, 0.08, 0.19]) add(geo.bang, hairM, x, 1.56 - Math.abs(x) * 0.3, -0.24);
    add(geo.tuft, hairM, 0.03, 1.77, 0.02).rotation.z = -0.4;
    for (const x of [-0.12, 0.12]) {
      add(geo.eye, ink, x, 1.36, -0.3);
      add(geo.shine, white, x + 0.018, 1.39, -0.33);
      add(geo.cheek, blush, x * 1.65, 1.27, -0.27);
    }
    add(geo.mouth, ink, 0, 1.25, -0.32).rotation.z = Math.PI;
    this.arm.position.set(SHOULDER.x, SHOULDER.y, 0);
    this.arm.add(new THREE.Mesh(geo.arm, shirt), new THREE.Mesh(geo.hand, skin), new THREE.Mesh(geo.handle, m(0x222633)),
      new THREE.Mesh(geo.frame, m(racketColor)), new THREE.Mesh(geo.strings, stringMat));
    this.free.position.set(-SHOULDER.x, SHOULDER.y, 0);
    this.free.add(new THREE.Mesh(geo.freeArm, shirt), new THREE.Mesh(geo.freeHand, skin));
    this.body.add(this.arm, this.free);
    this.body.scale.setScalar(S);
    this.root.add(this.body);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    this.root.add(shadow);
    this.arm.quaternion.copy(REST);
  }

  /** facing 1 looks towards -z, -1 towards +z. */
  pose(b: Pose, t: number, facing: number, dt = 1 / 60) {
    this.root.position.set(b.x, 0, b.z);
    this.root.rotation.y = facing === 1 ? 0 : Math.PI;
    const sp = Math.hypot(b.vx, b.vz);
    this.phase += dt * (4 + sp * 2.8);
    const stride = Math.min(1, sp / 4) * 0.8;
    this.legL.rotation.x = Math.sin(this.phase) * stride;
    this.legR.rotation.x = -Math.sin(this.phase) * stride;
    const kind: SwingKind = b.kind ?? (b.swingShot === 'lift' || b.swingShot === 'net' ? 'under' : 'overhead');
    const c = b.contact ?? { x: 0.4, y: kind === 'under' ? 0.8 : 2.3, z: 0.4 };
    const since = t - b.swingT;
    const jump = t - b.jumpT;
    // A hop for the jump smash, and a little leap to reach a high overhead.
    const reachHop = kind === 'overhead' && c.y > 2.35 ? Math.max(0, Math.sin(Math.max(0, since + 0.12) / 0.45 * Math.PI)) * (c.y - 2.3) * 0.8 : 0;
    const hop = (jump < 0.5 ? Math.sin((jump / 0.5) * Math.PI) * 0.5 : 0) + (since < 0.33 ? reachHop : 0);
    const diving = b.diveT !== undefined && t - b.diveT < 1.6 && (b.downUntil === undefined || t < (b.downUntil ?? 0) + 0.35);
    if (diving) {
      // Full stretch towards the shuttle, then lie there until getting up.
      const dv = t - (b.diveT ?? 0);
      const k = Math.min(1, dv / 0.25);
      const up = b.downUntil !== undefined && t > b.downUntil ? Math.min(1, (t - b.downUntil) / 0.35) : 0;
      this.body.rotation.set(-1.35 * k * (1 - up), Math.atan2(-c.x, Math.max(0.2, c.z)) * k * (1 - up), 0);
      this.body.position.y = (0.32 * k + Math.sin(Math.min(1, dv / 0.4) * Math.PI) * 0.15) * (1 - up);
      this.legL.rotation.x = 0.2 * k; this.legR.rotation.x = 0.35 * k;
    } else {
      this.body.position.y = hop + (sp < 0.4 ? Math.abs(Math.sin(t * 5 + this.phase)) * 0.03 : Math.abs(Math.sin(this.phase)) * 0.06);
      // Lean into the run, and turn the shoulders into the stroke.
      const twist = since < 0.6 ? (kind === 'backhand' || kind === 'underBack' ? 0.8 : kind === 'forehand' ? -0.4 : kind === 'overhead' ? -0.5 * (1 - ease(Math.min(1, since / 0.3))) : 0) * (1 - ease(Math.max(0, (since - 0.3) / 0.3))) : 0;
      const lunge = since < 0.6 ? Math.min(0.35, Math.max(0, Math.hypot(c.x, c.z) - 0.7) * 0.4) * (1 - ease(Math.max(0, (since - 0.25) / 0.35))) : 0;
      this.body.rotation.set(-b.vz * facing * 0.035 - lunge * Math.sign(c.z || 1), twist, -b.vx * facing * 0.035 + lunge * Math.sign(-c.x) * 0.5);
    }

    // Aim the racket at the contact point, then turn it through the stroke about the swing axis.
    this.v.set(c.x / S - SHOULDER.x, (c.y - hop) / S - SHOULDER.y, -c.z / S).normalize();
    this.q.setFromUnitVectors(UP, this.v);
    const [back, through] = SWING[kind];
    let a: number | null;
    if (since < 0.06) a = back * (1 - ease(since / 0.06));
    else if (since < 0.28) a = -through * ease((since - 0.06) / 0.22);
    else a = null;
    if (a !== null) {
      this.qa.setFromAxisAngle(AXES[kind], a);
      this.arm.quaternion.copy(this.qa.multiply(this.q));
    } else if (since < 0.7 && !diving) {
      this.qa.setFromAxisAngle(AXES[kind], -through);
      this.arm.quaternion.copy(this.qa.multiply(this.q)).slerp(REST, ease((since - 0.28) / 0.42));
    } else if (!diving) this.arm.quaternion.slerp(REST, Math.min(1, dt * 8));
    this.hold += ((this.holding ? 1 : 0) - this.hold) * Math.min(1, dt * 10);
    const swingFree = Math.sin(this.phase) * stride * 0.8 - (since < 0.4 && kind === 'overhead' ? 2.2 * (1 - ease(since / 0.4)) : 0);
    this.e.set(swingFree * (1 - this.hold) + HOLD_X * this.hold, 0, 0.3 + (HOLD_Z - 0.3) * this.hold);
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

  /** Where the free hand is in the world (for the held shuttle). */
  handWorld(out: THREE.Vector3) {
    this.free.updateWorldMatrix(true, false);
    return this.free.localToWorld(out.set(0, -0.4, 0));
  }
}
