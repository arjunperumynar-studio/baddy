/**
 * The scrolling home's 3D shuttle, and the plain wall behind it that takes its shadow. Each option has
 * a pose and a feather of its own; moving between options tumbles the shuttle and rolls the next feather
 * round. Drawn on the match's canvas, in place of the match, like the Character page's stage.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BARE, CLOSED, END, LENGTH, START, loadShuttle, type ShuttleParts } from './feather';
import type { Region } from './stage';

/** How the shuttle rests for one option, and the colours it brings. */
export interface Rest {
  bg: string;
  /** The dye that climbs its feather. */
  feather: string;
  /** Turned about x, then about z. */
  lie: [number, number];
  /** Which way its feather points round the skirt: 0 is towards you while upright. */
  face: number;
}

export const FEATHERS = 16;
/** Feathers between one option's and the next, spread as far apart as they go. */
export const spacing = (options: number) => Math.max(1, Math.floor(FEATHERS / options));

const TAU = Math.PI * 2;
/** The balance point, a little below halfway because of the cork. */
const MID = ((START + END) / 2) * Math.cos(CLOSED) - 0.9;
const FOV = 24;
/** The shuttle's size next to the largest that fits its part of the screen. What it gives up is left free below it. */
const SIZE = 0.9;

const clamp = THREE.MathUtils.clamp, mix = THREE.MathUtils.lerp, smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);

/** The opening flying the shuttle in from the flat mark's place on the screen. */
export interface Arrival {
  /** Where the mark is, in pixels, how many of them make a centimetre of shuttle, and its lean in degrees. */
  x: number; y: number; cm: number; lean: number;
  /** 0 is the mark's place and pose, 1 is home's. */
  travel: number;
  /** 0 is the opening's ink, 1 is home's own colours. */
  warm: number;
  /** Told where the shuttle was drawn, so that the mark can fly along with it. */
  placed: (x: number, y: number, cm: number, lean: number) => void;
}
const INK = new THREE.Color('#3b2f4a');
/** The mark's peach cork, which the 3D one starts out as. */
const PEACH_CORK = new THREE.Color('#ffc4ba');
/** The mark's middle, measured up the shuttle from the balance point. */
const MARK_MID = -0.25;

interface Pose { rest: Rest; bg: THREE.Color; turn: number; way: THREE.Quaternion; middle: THREE.Vector3; size: THREE.Vector3; level: { value: number } }

export class ShuttleHome {
  /** Which option to show, in between while scrolling: the home screen sets it from the scroll. */
  goal = 0;
  /** Where the shuttle has got to: it follows `goal` on a light spring. */
  at = 0;
  /** Reduced motion: no idle sway, no spring, no entrance. */
  still = false;
  /** Set while the opening plays. */
  arrival: Arrival | null = null;
  private built = false;
  /** Frames drawn smoothly since the shuttle was built, and seconds since. */
  private smoothFrames = 0;
  private sinceBuilt = 0;
  private cork: { mat: THREE.MeshStandardMaterial; own: THREE.Color } | null = null;
  private speed = 0;
  private spin = 0;
  private spinSpeed = 0;
  private held = false;
  private hop = 0;
  private rise = 1;
  private leaving = false;
  private gone = 0;
  private t = 0;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 160);
  private backdrop = new THREE.Color();
  private body = new THREE.Group();
  private roll = new THREE.Group();
  private poses: Pose[];
  private sway = new THREE.Quaternion();
  private flat = new THREE.Quaternion();
  private euler = new THREE.Euler();
  private v = new THREE.Vector3();
  private view = new THREE.Vector2();

  constructor(rests: Rest[], private region: () => Region) {
    this.poses = rests.map((rest, i) => {
      const way = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rest.lie[1]).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rest.lie[0]));
      const box = new THREE.Box3().setFromPoints(outline().map((p) => p.applyQuaternion(way)));
      return { rest, bg: new THREE.Color(rest.bg), turn: rest.face - (i * spacing(rests.length) * TAU) / FEATHERS, way, middle: box.getCenter(new THREE.Vector3()).setZ(0), size: box.getSize(new THREE.Vector3()), level: { value: i ? 0 : 1 } };
    });
    this.backdrop.copy(this.poses[0]!.bg);
    this.scene.background = this.backdrop;
    this.light();
    this.body.add(this.roll);
    this.roll.position.y = -MID;
    this.scene.add(this.body);
  }

  /** Fetches the shuttle, if it isn't here yet. Until then there is only the wall, and the entrance waits. */
  async load() {
    const parts = await loadShuttle();
    if (this.built) return parts.dispose();
    this.build(parts);
    // Its own colours, not graded by the match's film look.
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).toneMapped = false; });
    this.built = true;
  }

  /** Loaded, and past the slow first frames while the graphics chip takes it in. */
  get ready() { return this.built && (this.smoothFrames >= 4 || this.sinceBuilt > 1.5); }

  /** A small jump as an option is picked; `off` sends the shuttle out of the top of the screen. */
  pick(off: boolean) { this.hop = 1; this.leaving = off && !this.still; }

  /** Back on the home screen after a match or a page. */
  back() { this.leaving = false; }

  /** Turned further in the fingers when there is no option left to roll to; it settles back to its own feather once let go. */
  drag(radians: number, dt: number) {
    this.held = true;
    this.spin += radians;
    this.spinSpeed = mix(this.spinSpeed, clamp(radians / Math.max(dt, 0.004), -22, 22), 0.4);
  }

  drop() { this.held = false; }

  render(renderer: THREE.WebGLRenderer, dt: number) {
    if (this.built) { this.sinceBuilt += dt; if (dt < 0.045) this.smoothFrames++; else this.smoothFrames = 0; }
    dt = Math.min(dt, 0.05);
    this.move(dt);
    const last = this.poses.length - 1, i = clamp(Math.floor(this.at), 0, last - 1), k = this.at - i, near = clamp(k, 0, 1);
    const a = this.poses[i]!, b = this.poses[i + 1]!;
    this.poses.forEach((p, j) => { p.level.value = 1 - smooth(0.1, 0.95, Math.abs(j - this.at)); });
    this.backdrop.lerpColors(a.bg, b.bg, near);
    const from = this.arrival;
    if (from) {
      this.rise = 0;
      this.backdrop.lerpColors(INK, a.bg, from.warm);
      a.level.value *= from.warm;
    }
    if (this.cork) this.cork.mat.color.lerpColors(PEACH_CORK, this.cork.own, from ? from.warm : 1);

    const idle = this.still ? 0 : 1, t = this.t;
    this.sway.setFromEuler(this.euler.set(Math.sin(t * 0.9) * 0.045 * idle, 0, Math.sin(t * 0.67) * 0.05 * idle));
    this.body.quaternion.slerpQuaternions(a.way, b.way, k).premultiply(this.sway);
    // One whole extra turn between options, on top of bringing the next feather round.
    this.roll.rotation.y = mix(a.turn, b.turn, k) - this.at * TAU + this.spin + this.rise * 5 + this.hop * 0.5;
    this.v.lerpVectors(a.middle, b.middle, k);
    this.body.position.set(-this.v.x, -this.v.y + Math.sin(t * 1.1) * 0.12 * idle + this.rise * 9 + this.gone * this.gone * 22, 0);
    this.body.scale.setScalar(1 + this.hop * 0.07);

    // Centimetres per pixel that fit the pose into its part of the screen, then the camera slid to stand it there.
    const size = renderer.getSize(this.view), box = this.region(), cam = this.camera;
    const fit = (p: Pose) => Math.max(p.size.y / box.height, p.size.x / box.width) * 1.04;
    cam.aspect = size.x / size.y;
    const scale = mix(fit(a), fit(b), near), up = ((1 - SIZE) / 2) * mix(a.size.y, b.size.y, near) / scale;
    cam.position.set(0, 0, ((scale / SIZE) * size.y) / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    cam.setViewOffset(size.x, size.y, size.x / 2 - (box.left + box.width / 2), size.y / 2 - (box.top + box.height / 2 - up), size.x, size.y);
    if (from) this.fly(from, scale / SIZE, box.left + box.width / 2, box.top + box.height / 2 - up);
    renderer.render(this.scene, cam);
  }

  /** Puts the shuttle between the mark's place and home's. `px` is centimetres to a pixel, and (cx, cy) the pixel home's shuttle is centred on. */
  private fly(from: Arrival, px: number, cx: number, cy: number) {
    const k = from.travel, body = this.body, lean = -THREE.MathUtils.degToRad(from.lean), s = from.cm * px;
    this.flat.setFromAxisAngle(this.v.set(0, 0, 1), lean);
    body.quaternion.copy(this.flat.slerp(body.quaternion, k));
    this.v.set((from.x - cx) * px, (cy - from.y) * px, 0);
    // The balance point sits a little up the shuttle from the mark's middle.
    this.v.x += Math.sin(-lean) * -MARK_MID * s; this.v.y += Math.cos(lean) * -MARK_MID * s;
    body.position.lerpVectors(this.v, body.position, k);
    body.scale.setScalar(mix(s, body.scale.x, k));
    // Spun off fast, slowing to rest with its own feather in front.
    this.roll.rotation.y -= (1 - k) * 7;
    // Where that is on the screen, for the mark.
    this.v.set(0, 1, 0).applyQuaternion(body.quaternion);
    const tilt = Math.atan2(this.v.x, this.v.y), now = body.scale.x;
    from.placed(cx + (body.position.x + Math.sin(tilt) * MARK_MID * now) / px, cy - (body.position.y + Math.cos(tilt) * MARK_MID * now) / px, now / px, THREE.MathUtils.radToDeg(tilt));
  }

  private move(dt: number) {
    this.t += dt;
    const goal = clamp(this.goal, 0, this.poses.length - 1);
    if (this.still) { this.at = goal; this.speed = this.rise = 0; }
    // Small steps keep the spring steady on a slow frame.
    else for (let n = Math.ceil(dt / 0.008), h = dt / n; n > 0; n--) { this.speed += ((goal - this.at) * 260 - this.speed * 24) * h; this.at += this.speed * h; }
    if (!this.held) {
      const rest = Math.round((this.spin + this.spinSpeed * 0.3) / TAU) * TAU;
      this.spinSpeed += ((rest - this.spin) * 16 - this.spinSpeed * 4.4) * dt;
      this.spin += this.spinSpeed * dt;
    }
    this.hop *= Math.exp(-dt * 7);
    if (this.built) this.rise *= Math.exp(-dt * 4);
    this.gone = this.leaving ? this.gone + dt * 2.6 : this.gone * Math.exp(-dt * 6);
  }

  /** Mostly soft sky, with one warm lamp from the upper left throwing the shadow. */
  private light() {
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#ffe3da', 2.3));
    const front = new THREE.DirectionalLight('#ffffff', 0.5);
    front.position.set(3, -4, 16);
    const sun = new THREE.DirectionalLight('#fff6ea', 1.5);
    sun.position.set(-7, 12, 15);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 5, far: 45 });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ color: '#3b2f4a', opacity: 0.13 }));
    wall.position.z = -6;
    wall.receiveShadow = true;
    this.scene.add(front, sun, wall);
  }

  private build(parts: ShuttleParts) {
    const solid = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      this.roll.add(m);
    };
    const { shape } = parts, plain: THREE.BufferGeometry[] = [], quills: THREE.BufferGeometry[] = [], threads: THREE.BufferGeometry[] = [];
    const sl = Math.sin(CLOSED), cl = Math.cos(CLOSED), every = spacing(this.poses.length);
    // Each vane is turned a little about its quill, so its edge tucks behind the next one.
    const seat = new THREE.Matrix4().makeTranslation(0, LENGTH * BARE, 0).multiply(new THREE.Matrix4().makeRotationY(0.17));
    for (let k = 0; k < FEATHERS; k++) {
      const s = Math.sin((k / FEATHERS) * TAU), c = Math.cos((k / FEATHERS) * TAU);
      const place = new THREE.Matrix4().makeBasis(new THREE.Vector3(c, 0, -s), new THREE.Vector3(s * sl, cl, c * sl), new THREE.Vector3(s * cl, -sl, c * cl)).setPosition(s * sl * START, cl * START, c * sl * START);
      const blade = parts.vanes[k % 2]!.clone().applyMatrix4(seat).applyMatrix4(place), pose = k % every === 0 ? this.poses[k / every] : undefined;
      if (pose) solid(blade, parts.vane(pose.rest.feather, pose.level)); else plain.push(blade);
      quills.push(shape.quill.clone().applyMatrix4(place));
      threads.push(shape.thread.clone().applyMatrix4(place));
    }
    solid(mergeGeometries(plain), parts.vane());
    solid(mergeGeometries(quills), parts.quill());
    solid(mergeGeometries(threads), parts.thread());
    const cork = parts.cork();
    this.cork = { mat: cork, own: cork.color.clone() };
    solid(shape.cork.translate(0, cl * START, 0), cork);
    solid(shape.band.translate(0, cl * START, 0), parts.band());
  }
}

/** Points round the skirt's rim and over the cork, to measure how much room a pose needs. */
function outline() {
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k < 24; k++) {
    const s = Math.sin((k / 24) * TAU), c = Math.cos((k / 24) * TAU);
    pts.push(new THREE.Vector3(s * 3.75, END * Math.cos(CLOSED) + 0.1 - MID, c * 3.75));
    for (const up of [-1, 0, 1]) pts.push(new THREE.Vector3(s * 1.3 * Math.cos(up), Math.cos(CLOSED) * START - 1.05 + up * 1.25 - MID, c * 1.3 * Math.cos(up)));
  }
  return pts;
}
