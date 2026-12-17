/** A low-poly badminton player: legs that run, a free arm, and a racket arm that swings. */
import * as THREE from 'three';
import type { ShotKey } from '../sim/shots';

export interface Pose {
  x: number; z: number; vx: number; vz: number;
  swingT: number; swingShot: ShotKey | null; jumpT: number;
}

export interface Look { shirt: number; shorts: number; skin: number; hair: number; shoes: number; trim?: number }

const geo = {
  leg: new THREE.CylinderGeometry(0.075, 0.06, 0.86, 8).translate(0, -0.43, 0),
  shoe: new THREE.BoxGeometry(0.13, 0.09, 0.28).translate(0, -0.86, -0.05),
  shorts: new THREE.CylinderGeometry(0.2, 0.22, 0.28, 10),
  torso: new THREE.CylinderGeometry(0.22, 0.18, 0.6, 10),
  trim: new THREE.CylinderGeometry(0.225, 0.225, 0.06, 10),
  head: new THREE.SphereGeometry(0.135, 14, 10),
  hair: new THREE.SphereGeometry(0.145, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
  arm: new THREE.CylinderGeometry(0.05, 0.042, 0.62, 7).translate(0, 0.31, 0),
  freeArm: new THREE.CylinderGeometry(0.05, 0.042, 0.62, 7).translate(0, -0.31, 0),
  handle: new THREE.CylinderGeometry(0.016, 0.016, 0.42, 6).translate(0, 0.83, 0),
  frame: new THREE.TorusGeometry(0.115, 0.013, 6, 24).scale(0.85, 1.15, 1).translate(0, 1.17, 0),
  strings: new THREE.CircleGeometry(0.11, 20).scale(0.85, 1.15, 1).translate(0, 1.17, 0),
};
const stringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, side: THREE.DoubleSide });

export class Figure {
  root = new THREE.Group();
  private body = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private arm = new THREE.Group();
  private free = new THREE.Group();
  private phase = Math.random() * 6;

  constructor(look: Look, racketColor = 0xff6b5a) {
    const m = (c: number) => new THREE.MeshLambertMaterial({ color: c });
    const shirt = m(look.shirt), skin = m(look.skin), shorts = m(look.shorts), shoes = m(look.shoes);
    for (const [leg, x] of [[this.legL, -0.11], [this.legR, 0.11]] as const) {
      leg.position.set(x, 0.92, 0);
      leg.add(new THREE.Mesh(geo.leg, skin), new THREE.Mesh(geo.shoe, shoes));
      this.body.add(leg);
    }
    const sh = new THREE.Mesh(geo.shorts, shorts); sh.position.y = 0.98;
    const torso = new THREE.Mesh(geo.torso, shirt); torso.position.y = 1.4;
    const trim = new THREE.Mesh(geo.trim, m(look.trim ?? look.shorts)); trim.position.y = 1.62;
    const head = new THREE.Mesh(geo.head, skin); head.position.y = 1.85;
    const hair = new THREE.Mesh(geo.hair, m(look.hair)); hair.position.set(0, 1.87, 0.015);
    this.body.add(sh, torso, trim, head, hair);
    this.arm.position.set(0.27, 1.62, 0);
    this.arm.add(new THREE.Mesh(geo.arm, skin), new THREE.Mesh(geo.handle, m(0x222633)), new THREE.Mesh(geo.frame, m(racketColor)), new THREE.Mesh(geo.strings, stringMat));
    this.free.position.set(-0.27, 1.62, 0);
    this.free.add(new THREE.Mesh(geo.freeArm, skin));
    this.body.add(this.arm, this.free);
    this.root.add(this.body);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    this.root.add(shadow);
  }

  /** facing 1 looks towards -z, -1 towards +z. */
  pose(b: Pose, t: number, facing: number, dt = 1 / 60) {
    this.root.position.set(b.x, 0, b.z);
    this.root.rotation.y = facing === 1 ? 0 : Math.PI;
    const sp = Math.hypot(b.vx, b.vz);
    this.phase += dt * (4 + sp * 2.6);
    const stride = Math.min(1, sp / 4) * 0.75;
    this.legL.rotation.x = Math.sin(this.phase) * stride;
    this.legR.rotation.x = -Math.sin(this.phase) * stride;
    const jump = t - b.jumpT;
    const hop = jump < 0.5 ? Math.sin((jump / 0.5) * Math.PI) * 0.5 : 0;
    // Ready stance: a small bounce on the spot when still (the split step).
    this.body.position.y = hop + (sp < 0.4 ? Math.abs(Math.sin(t * 5 + this.phase)) * 0.025 : Math.abs(Math.sin(this.phase)) * 0.05);
    this.body.rotation.x = -b.vz * facing * 0.035;
    this.body.rotation.z = -b.vx * facing * 0.035;
    const since = t - b.swingT;
    // Overhead shots swing over the top; low shots sweep up from below.
    const low = b.swingShot === 'lift' || b.swingShot === 'net' || b.swingShot === 'block' || b.swingShot === 'serveLong' || b.swingShot === 'serveShort';
    // Rotation about x: positive tips the racket back behind the player, negative forward.
    const ease = (u: number) => u * u * (3 - 2 * u);
    let a: number, side = -0.35;
    if (low) {
      if (since < 0.1) a = 2.0 + (since / 0.1) * 0.4;
      else if (since < 0.3) a = 2.4 - ease((since - 0.1) / 0.2) * 3.3;
      else if (since < 0.65) a = -0.9 + ease((since - 0.3) / 0.35) * 0.75;
      else a = -0.15;
      side = -0.55;
    } else if (since < 0.1) a = -0.15 + ease(since / 0.1) * 1.45;
    else if (since < 0.28) a = 1.3 - ease((since - 0.1) / 0.18) * 3.2;
    else if (since < 0.65) a = -1.9 + ease((since - 0.28) / 0.37) * 1.75;
    else a = -0.15 + Math.sin(t * 2 + this.phase) * 0.03;
    this.arm.rotation.x = a;
    this.arm.rotation.z = side;
    this.free.rotation.x = Math.sin(this.phase) * stride * 0.8 - (since < 0.4 ? 0.9 : 0);
    this.free.rotation.z = 0.25;
  }
}
