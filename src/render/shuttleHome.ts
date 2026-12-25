/**
 * The scrolling home's 3D shuttle, and the plain wall behind it that takes its shadow. Each option has
 * a pose and a feather of its own; moving between options tumbles the shuttle and rolls the next feather
 * round. Drawn on the match's canvas, in place of the match, like the Player page's stage.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
// The skirt is a cone with its point at the origin, opening up +y. Distances run along a quill from there, in centimetres.
const LEAN = THREE.MathUtils.degToRad(21.2), FOOT = 3.05, TIP = 9.45, QUILL = TIP - FOOT;
/** How far up the quill the vane starts, and how long it is. */
const BARE = 0.42, VANE = QUILL * (1 - BARE);
/** The balance point, a little below halfway because of the cork. */
const MID = ((FOOT + TIP) / 2) * Math.cos(LEAN) - 0.9;
const FOV = 24;

const clamp = THREE.MathUtils.clamp, mix = THREE.MathUtils.lerp, smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);

interface Pose { rest: Rest; bg: THREE.Color; turn: number; way: THREE.Quaternion; middle: THREE.Vector3; size: THREE.Vector3; level: { value: number } }

export class ShuttleHome {
  /** Which option to show, in between while scrolling: the home screen sets it from the scroll. */
  goal = 0;
  /** Where the shuttle has got to: it follows `goal` on a light spring. */
  at = 0;
  /** Reduced motion: no idle sway, no spring, no entrance. */
  still = false;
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
    this.build();
    // Its own colours, not graded by the match's film look.
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).toneMapped = false; });
  }

  /** A small jump as an option is picked; `off` sends the shuttle out of the top of the screen. */
  pick(off: boolean) { this.hop = 1; this.leaving = off && !this.still; }

  /** Back on the home screen after a match or a page. */
  back() { this.leaving = false; }

  /** Turned in the fingers by a sideways drag; it settles back to its own feather once let go. */
  drag(radians: number, dt: number) {
    this.held = true;
    this.spin += radians;
    this.spinSpeed = mix(this.spinSpeed, clamp(radians / Math.max(dt, 0.004), -22, 22), 0.4);
  }

  drop() { this.held = false; }

  render(renderer: THREE.WebGLRenderer, dt: number) {
    dt = Math.min(dt, 0.05);
    this.move(dt);
    const last = this.poses.length - 1, i = clamp(Math.floor(this.at), 0, last - 1), k = this.at - i, near = clamp(k, 0, 1);
    const a = this.poses[i]!, b = this.poses[i + 1]!;
    this.poses.forEach((p, j) => { p.level.value = 1 - smooth(0.1, 0.95, Math.abs(j - this.at)); });
    this.backdrop.lerpColors(a.bg, b.bg, near);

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
    cam.position.set(0, 0, (mix(fit(a), fit(b), near) * size.y) / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    cam.setViewOffset(size.x, size.y, size.x / 2 - (box.left + box.width / 2), size.y / 2 - (box.top + box.height / 2), size.x, size.y);
    renderer.render(this.scene, cam);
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
    this.rise *= Math.exp(-dt * 4);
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

  private build() {
    const solid = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      this.roll.add(m);
    };
    const matte = (color: string, roughness: number) => new THREE.MeshStandardMaterial({ color, roughness });
    const barbs = barbTexture(), vane = vaneGeometry(), plain: THREE.BufferGeometry[] = [], quills: THREE.BufferGeometry[] = [], threads: THREE.BufferGeometry[] = [];
    const quill = new THREE.CylinderGeometry(0.035, 0.075, QUILL * 0.985, 8).translate(0, (QUILL * 0.985) / 2, 0);
    const sl = Math.sin(LEAN), cl = Math.cos(LEAN), every = spacing(this.poses.length);
    // Each vane is turned a little about its quill, so its edge tucks behind the next one.
    const seat = new THREE.Matrix4().makeTranslation(0, QUILL * BARE, 0).multiply(new THREE.Matrix4().makeRotationY(0.17));
    for (let k = 0; k < FEATHERS; k++) {
      const s = Math.sin((k / FEATHERS) * TAU), c = Math.cos((k / FEATHERS) * TAU);
      const place = new THREE.Matrix4().makeBasis(new THREE.Vector3(c, 0, -s), new THREE.Vector3(s * sl, cl, c * sl), new THREE.Vector3(s * cl, -sl, c * cl)).setPosition(s * sl * FOOT, cl * FOOT, c * sl * FOOT);
      const blade = vane.clone().applyMatrix4(seat).applyMatrix4(place), pose = k % every === 0 ? this.poses[k / every] : undefined;
      if (pose) solid(blade, featherMaterial(barbs, pose.rest.feather, pose.level)); else plain.push(blade);
      quills.push(quill.clone().applyMatrix4(place));
      for (const up of [0.95, 1.75]) threads.push(new THREE.CylinderGeometry(0.055, 0.055, ((FOOT + up) * TAU * sl * 1.04) / FEATHERS, 6).rotateZ(Math.PI / 2).translate(0, up, 0.03).applyMatrix4(place));
    }
    solid(mergeGeometries(plain), featherMaterial(barbs));
    solid(mergeGeometries(quills), matte('#dcc3ac', 0.5));
    solid(mergeGeometries(threads), matte('#ead7c6', 0.8));
    const y = cl * FOOT, side: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) { const a = ((i / 16) * Math.PI) / 2; side.push(new THREE.Vector2(Math.sin(a) * 1.3, -1.05 - Math.cos(a) * 1.25)); }
    side.push(new THREE.Vector2(1.27, 0.12), new THREE.Vector2(1.16, 0.24), new THREE.Vector2(0, 0.24));
    solid(new THREE.LatheGeometry(side, 48).translate(0, y, 0), matte('#4a3c5d', 0.42));
    solid(new THREE.CylinderGeometry(1.315, 1.315, 0.3, 48, 1, true).translate(0, y - 0.25, 0), matte('#ffb3a7', 0.6));
  }
}

/** Points round the skirt's rim and over the cork, to measure how much room a pose needs. */
function outline() {
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k < 24; k++) {
    const s = Math.sin((k / 24) * TAU), c = Math.cos((k / 24) * TAU);
    pts.push(new THREE.Vector3(s * 3.75, TIP * Math.cos(LEAN) + 0.1 - MID, c * 3.75));
    for (const up of [-1, 0, 1]) pts.push(new THREE.Vector3(s * 1.3 * Math.cos(up), Math.cos(LEAN) * FOOT - 1.05 + up * 1.25 - MID, c * 1.3 * Math.cos(up)));
  }
  return pts;
}

/** One vane, standing on its lower edge: cupped across, bowed along, with a rounded tip. */
function vaneGeometry() {
  const rows = 48, cols = 8, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const half = (v: number) => 0.71 * Math.pow(Math.min(1, v / 0.16), 0.55) * (0.84 + 0.16 * v) * (v > 0.86 ? Math.sqrt(Math.max(0, 1 - ((v - 0.86) / 0.14) ** 2 * 0.93)) : 1);
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const v = r / rows, u = (c / cols) * 2 - 1, w = half(v);
    pos.push(u * w, v * VANE, -0.12 * u * u * w - 0.1 * v * v + 0.02);
    uv.push(0.5 + (u * w) / 1.6, v);
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b = a + cols + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Fine barbs, running up and out from the quill. */
function barbTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 768;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fffaf3'; x.fillRect(0, 0, 256, 768);
  x.strokeStyle = '#3b2f4a';
  for (const side of [-1, 1]) for (let y = -10; y < 840; y += 3) {
    x.globalAlpha = 0.03 + Math.random() * 0.09;
    x.beginPath(); x.moveTo(128, y); x.quadraticCurveTo(128 + side * 60, y - 21, 128 + side * 128, y - 60); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A cream feather. With a dye, the colour climbs barb by barb from its foot up to `level`. */
function featherMaterial(map: THREE.Texture, dye?: string, level = { value: 0 }) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.82, side: THREE.DoubleSide, emissive: '#fff1e8', emissiveIntensity: dye ? 0.05 : 0.12 });
  if (!dye) return m;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { dye: { value: new THREE.Color(dye) }, level });
    shader.fragmentShader = 'uniform vec3 dye;uniform float level;\n' + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float along = vMapUv.y - pow(abs(vMapUv.x - .5) * 2., 1.4) * .078;
      float jag = fract(sin(floor(along * 190.) * 12.99) * 43758.5) * .03;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * dye, step(along + jag, level * 1.06 - .02));`);
  };
  return m;
}
