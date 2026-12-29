/**
 * A player: a skinned model with its own animation clips (public/models/<name>.glb).
 * Clips are placed by hand each frame so a stroke's contact lands on the moment of the hit, then the
 * racket arm is bent the last bit so the strings meet the shuttle where the match says they did.
 * Downloaded when first needed: for a match, or on the Character page.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ShotKey } from '../sim/shots';
import type { SwingKind } from '../sim/game';
import { STROKES, strokeAt, type Stroke } from './strokes';
import type { AthleteId } from './style';
import { Motion } from './motion';
import { Wardrobe, type Outfit } from './outfit';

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

/** The models are life-size; a little larger reads better from the match camera. */
const SCALE = 1.1;
const BRIGHTEN = 1.5;
/** Ground speed of the run clip at normal pace, m/s. */
const RUN_PACE = 2.4;
/** Metres covered by one cycle of the walk clip, and by one of the run clip off court. */
const WALK_STRIDE = 1.19, RUN_STRIDE = 1.9;
/** Radians of lean per m/s² of acceleration. */
const LEAN = 0.014;
const ARM = [['wrist.R', 0.5], ['lowerarm01.R', 0.9], ['upperarm01.R', 0.9], ['clavicle.R', 0.25]] as const;
const ease = (u: number) => { const c = Math.max(0, Math.min(1, u)); return c * c * (3 - 2 * c); };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const UP = new THREE.Vector3(0, 1, 0);

interface Take { stroke: Stroke; action: THREE.AnimationAction; weight: number }

/** Half-size textures, for players seen from across the court: a quarter of the graphics memory. */
function halve(t: THREE.Texture | null) {
  if (!t) return null;
  const img = t.image as ImageBitmap, c = document.createElement('canvas');
  c.width = img.width / 2; c.height = img.height / 2;
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const small = new THREE.CanvasTexture(c);
  small.colorSpace = t.colorSpace; small.flipY = t.flipY; small.wrapS = t.wrapS; small.wrapT = t.wrapT;
  t.dispose();
  return small;
}

export async function loadAthlete(id: AthleteId, small: boolean): Promise<Athlete> {
  const gltf = await new GLTFLoader().loadAsync(`./models/${id}.glb`);
  if (small) {
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.MeshStandardMaterial;
      m.map = halve(m.map); m.normalMap = halve(m.normalMap);
    });
  }
  return new Athlete(gltf.scene, gltf.animations, id);
}

export class Athlete {
  root = new THREE.Group();
  /** Set while this player holds the shuttle to serve. */
  holding = false;
  /** World point the free hand points at (a high shuttle coming in), or null. */
  track: THREE.Vector3 | null = null;
  private model = new THREE.Group();
  private mixer: THREE.AnimationMixer;
  private ready: THREE.AnimationAction;
  private run: THREE.AnimationAction;
  /** Off court, on the Character page. */
  private idle: THREE.AnimationAction;
  private walk: THREE.AnimationAction;
  private gait = { walk: 0, run: 0 };
  /** Two takes of each stroke, so a stroke can blend into another go at itself. */
  private takes: Take[] = [];
  private take: Take | null = null;
  private loco = 1;
  private pace = 0;
  private yaw = 0;
  private aim = 0;
  private shift = new THREE.Vector3();
  private motion = new Motion();
  private lean = new THREE.Vector3();
  private tilt = new THREE.Euler();
  private bones = new Map<string, THREE.Object3D>();
  /** Bones changed after the clips are applied, with the clip's own rotation to put back. */
  private touched: { bone: THREE.Object3D; q: THREE.Quaternion }[] = [];
  /** Centre of the strings in the racket hand's frame. */
  private sweet = new THREE.Vector3();
  /** Where each stroke's own contact is, in the body's frame. */
  private natural = new Map<Stroke, THREE.Vector3>();
  /** Made the first time they wear something of the shop's, so everyone else keeps a plain material. */
  private wardrobe: Wardrobe | null = null;
  /** The blob under their feet. */
  readonly shadow: THREE.Mesh;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private c = new THREE.Vector3();
  private target = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private qp = new THREE.Quaternion();

  constructor(scene: THREE.Object3D, clips: THREE.AnimationClip[], private id: AthleteId) {
    scene.traverse((o) => {
      this.bones.set(o.name, o);
      if (!(o instanceof THREE.SkinnedMesh)) return;
      o.frustumCulled = false;
      // The hall is lit for matte materials, which also cost phones less than physical ones.
      const m = o.material as THREE.MeshStandardMaterial;
      o.material = new THREE.MeshLambertMaterial({ map: m.map, vertexColors: m.vertexColors, normalMap: m.normalMap, side: THREE.DoubleSide,
        // Hair is cut out rather than blended, so it hides what is behind it.
        ...(o.name === 'hair' ? { alphaTest: 0.4 } : { transparent: m.transparent, depthWrite: !m.transparent }) });
      // Baked shading plus the hall's soft light would leave the skin too dark to read.
      (o.material as THREE.MeshLambertMaterial).color.setScalar(BRIGHTEN);
      m.dispose();
    });
    this.model.add(scene);
    this.model.scale.setScalar(SCALE);
    this.root.add(this.model);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.012;
    this.root.add(this.shadow);
    for (const n of ['spine04', ...ARM.map(([name]) => name)]) this.touched.push({ bone: this.bone(n), q: this.bone(n).quaternion.clone() });

    this.mixer = new THREE.AnimationMixer(scene);
    const action = (name: string, copy = false) => {
      const clip = clips.find((k) => k.name === name);
      if (!clip) throw new Error(`Player model has no ${name} clip`);
      return this.mixer.clipAction(copy ? clip.clone() : clip).play().setEffectiveWeight(0);
    };
    this.ready = action('Ready');
    this.run = action('Run');
    this.idle = action('Idle');
    this.walk = action('Walk');
    for (const stroke of Object.keys(STROKES) as Stroke[]) {
      for (const copy of [false, true]) this.takes.push({ stroke, action: action(stroke, copy), weight: 0 });
    }

    // The strings' centre: found in the bind pose, then followed with the hand.
    const strings = this.bone('strings') as THREE.SkinnedMesh;
    strings.geometry.computeBoundingBox();
    strings.geometry.boundingBox!.getCenter(this.sweet);
    const hand = strings.skeleton.bones.findIndex((k) => k === this.bone('wrist.R'));
    this.sweet.applyMatrix4(strings.skeleton.boneInverses[hand]!);
    this.model.rotation.y = Math.PI;
    for (const t of this.takes) {
      if (this.natural.has(t.stroke)) continue;
      t.action.setEffectiveWeight(1).time = STROKES[t.stroke].contact;
      this.mixer.update(0);
      this.root.updateMatrixWorld(true);
      this.natural.set(t.stroke, this.racket(new THREE.Vector3()));
      t.action.setEffectiveWeight(0);
    }
  }

  private bone(name: string) {
    // GLTFLoader drops the dots, which are not allowed in animation track names.
    const b = this.bones.get(THREE.PropertyBinding.sanitizeNodeName(name));
    if (!b) throw new Error(`Player model has no ${name}`);
    return b;
  }

  private racket(out: THREE.Vector3) { return this.bone('wrist.R').localToWorld(out.copy(this.sweet)); }

  /** Turns a bone about a world-space axis, keeping its joint where it is. */
  private turn(bone: THREE.Object3D, axis: THREE.Vector3, angle: number) {
    bone.parent!.getWorldQuaternion(this.qp);
    this.q.setFromAxisAngle(this.c.copy(axis).applyQuaternion(this.qp.invert()), angle);
    bone.quaternion.premultiply(this.q);
    bone.updateMatrixWorld(true);
  }

  /** Puts on gear from the shop; an empty outfit is the character as they came. */
  wear(outfit: Outfit) {
    if (!this.wardrobe && !outfit.kit && !outfit.shoes && !outfit.racket) return;
    this.wardrobe ??= new Wardrobe(this.id, this.bone('smasher') as THREE.SkinnedMesh, this.bone('strings') as THREE.SkinnedMesh, this.bone('wrist.R'));
    this.wardrobe.wear(outfit);
  }

  /** Stands ready to play, on the spot: racket up, for the shop. */
  stand(dt: number) {
    this.ready.setEffectiveWeight(1).time = (this.ready.time + dt) % this.ready.getClip().duration;
    this.mixer.update(0);
  }

  stroll(step: number, dt: number) {
    const v = dt > 0 ? step / dt : 0, g = this.gait, k = 1 - Math.exp(-dt * 12);
    // A wide screen has to be crossed quickly, and past a brisk walk that is a jog.
    const jog = clamp((v - 2.9) / 0.8, 0, 1);
    g.walk += (clamp(v / 0.7, 0, 1) * (1 - jog) - g.walk) * k;
    g.run += (jog - g.run) * k;
    const on = (a: THREE.AnimationAction, weight: number, d: number) => {
      a.setEffectiveWeight(weight).time = (a.time + d) % a.getClip().duration;
    };
    on(this.idle, 1 - g.walk - g.run, dt);
    on(this.walk, g.walk, step / WALK_STRIDE * this.walk.getClip().duration);
    on(this.run, g.run, step / RUN_STRIDE * this.run.getClip().duration);
    this.mixer.update(0);
  }

  pose(b: Pose, t: number, facing: number, dt = 1 / 60) {
    dt = Math.min(dt, 0.1);
    this.root.position.set(b.x, 0, b.z);
    this.root.rotation.y = facing === 1 ? 0 : Math.PI;
    const mo = this.motion;
    mo.update(b, dt);
    const sp = Math.hypot(mo.vx, mo.vz), fwd = -mo.vz * facing, right = mo.vx * facing;
    const since = t - b.swingT;
    const until = b.prepT !== undefined && b.prepT > 0 ? b.prepT - t : null;
    const kind = b.kind ?? 'overhead';
    const want = strokeAt({ holding: this.holding, since, kind, shot: b.swingShot, until, prepKind: b.prepKind ?? 'overhead', running: sp > 0.8 });

    // Blend: one take, or the ready-and-run pair, is on its way in while everything else fades.
    if (!want) this.take = null;
    else {
      const cur = this.take;
      if (!cur || cur.stroke !== want.stroke || want.time < cur.action.time - 0.12) {
        this.take = this.takes.filter((k) => k.stroke === want.stroke).reduce((x, y) => (y.weight < x.weight ? y : x));
      }
      this.take!.action.time = Math.min(want.time, STROKES[want.stroke].length - 0.001);
    }
    const hit = since >= 0 && since < 0.2;
    const k = 1 - Math.exp(-dt * (hit ? 32 : 13));
    for (const m of this.takes) {
      m.weight += ((m === this.take ? 1 : 0) - m.weight) * k;
      if (m.weight < 0.002 && m !== this.take) m.weight = 0;
      m.action.setEffectiveWeight(m.weight);
    }
    this.loco += ((want ? 0 : 1) - this.loco) * k;
    this.pace += (clamp((sp - 0.5) / 1.5, 0, 1) - this.pace) * (1 - Math.exp(-dt * 12));
    this.ready.setEffectiveWeight(this.loco * (1 - this.pace));
    this.run.setEffectiveWeight(this.loco * this.pace);

    // The legs turn towards the run; going back, the same steps are played in reverse.
    const back = fwd < -0.35 * sp;
    const loop = (act: THREE.AnimationAction, d: number) => { const len = act.getClip().duration; act.time = ((act.time + d) % len + len) % len; };
    loop(this.ready, dt);
    loop(this.run, dt * clamp(sp / RUN_PACE, 0.4, 2) * (back ? -1 : 1));
    const heading = sp < 0.3 ? 0 : back ? Math.atan2(right, -fwd) : Math.atan2(-right, fwd);
    this.yaw += (clamp(heading, -1.15, 1.15) * this.pace * this.loco - this.yaw) * (1 - Math.exp(-dt * 10));

    for (const m of this.touched) m.bone.quaternion.copy(m.q);
    this.mixer.update(0);
    for (const m of this.touched) m.q.copy(m.bone.quaternion);

    // Step towards the shuttle when the stroke's own reach isn't enough, then back under the body.
    const swinging = since >= 0 && since < 0.4;
    const contact = swinging ? b.contact : b.prepContact;
    const near = this.holding || !this.take || !contact ? 0 : swinging ? 1 - ease((since - 0.08) / 0.3) : until !== null ? ease(1 - until / 0.3) : 0;
    const own = this.take ? this.natural.get(this.take.stroke)! : null;
    this.a.set(0, 0, 0);
    if (near > 0 && contact && own) {
      this.a.set(contact.x - own.x, 0, -contact.z - own.z);
      const d = this.a.length();
      this.a.multiplyScalar(d > 0.05 ? Math.min(0.9, d - 0.05) / d * near : 0);
      // A small hop for a shuttle above the stroke's own height.
      this.a.y = clamp(contact.y - own.y - 0.02, 0, 0.6) * near;
    }
    this.shift.lerp(this.a, 1 - Math.exp(-dt * (hit ? 32 : 16)));
    this.model.position.copy(this.shift);
    // Lean into a push-off and back against a stop, from the feet.
    this.a.set(-mo.az * facing, 0, mo.ax * facing).multiplyScalar(-LEAN * (hit ? 0.4 : 1)).clampLength(0, 0.24);
    this.lean.lerp(this.a, 1 - Math.exp(-dt * 12));
    this.model.quaternion.setFromEuler(this.tilt.set(this.lean.x, 0, this.lean.z)).multiply(this.q.setFromAxisAngle(UP, Math.PI + this.yaw));
    this.root.updateMatrixWorld(true);
    if (Math.abs(this.yaw) > 0.01) this.turn(this.bone('spine04'), UP, -this.yaw * 0.7);

    // Bend the racket arm so the strings meet the shuttle.
    const goal = this.holding || !this.take || !contact ? 0 : swinging ? 1 - ease((since - 0.05) / 0.16) : until !== null ? ease(1 - Math.max(0, until) / 0.14) : 0;
    this.aim += (goal - this.aim) * (1 - Math.exp(-dt * 40));
    if (this.aim > 0.01 && contact) {
      this.target.set(contact.x, contact.y, -contact.z);
      this.root.localToWorld(this.target);
      this.target.lerpVectors(this.racket(this.a), this.target, this.aim);
      for (let i = 0; i < 10; i++) {
        for (const [name, limit] of ARM) {
          const bone = this.bone(name);
          bone.getWorldPosition(this.b);
          this.racket(this.a).sub(this.b).normalize();
          this.b.subVectors(this.target, this.b).normalize();
          const angle = this.a.angleTo(this.b);
          if (angle > 0.002) this.turn(bone, this.a.cross(this.b).normalize(), Math.min(angle, limit * 0.5));
        }
      }
    }
    const lift = Math.max(0, this.bone('root').position.y) + this.shift.y;
    this.shadow.position.set(this.shift.x, 0.012, this.shift.z);
    this.shadow.scale.setScalar(1 - 0.35 * Math.min(1, lift));
  }

  /** Where the free hand is in the world (for the held shuttle). */
  handWorld(out: THREE.Vector3) {
    const hand = this.bone('wrist.L');
    hand.updateWorldMatrix(true, false);
    return hand.localToWorld(out.set(0, 0.13, 0));
  }

  dispose() {
    this.mixer.stopAllAction();
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.MeshLambertMaterial;
      m.map?.dispose(); m.normalMap?.dispose(); m.dispose(); o.geometry.dispose();
      if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose();
    });
  }

  /** Distance from the strings to a point given in the body's frame, for tests. */
  miss(p: { x: number; y: number; z: number }) {
    this.root.updateMatrixWorld(true);
    return this.racket(this.a).distanceTo(this.root.localToWorld(this.b.set(p.x, p.y, -p.z)));
  }
}
