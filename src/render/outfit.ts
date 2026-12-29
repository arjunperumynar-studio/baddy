/**
 * Dresses a player model in gear from the shop. The clothes and shoes keep their own mesh: each point knows
 * which part it is on (parts.json, made by scripts/outfit-parts.ts) and the material dyes that part with a
 * pattern drawn in the model's own space. Rackets are built here and held exactly where the model's own was.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AthleteId } from './style';
import { PARTS } from './parts';
import runs from './parts.json';

/** Two main colours and a trim. */
export type Dye = readonly [string, string, string];
/** A kit's pattern: a diagonal sash, hoops, a fade, two halves, or feathers. */
export const PATTERNS = ['sash', 'hoops', 'fade', 'halves', 'feathers'] as const;
export interface KitLook { dye: Dye; pattern: typeof PATTERNS[number] }
export interface RacketLook {
  frame: string; accent: string; string: string; shaft: string; grip: string;
  /** The frame's colour at the bottom of the head, blending up to `frame`. */
  fade?: string;
  /** Painted stretches of the head, as turns from its right-hand side. */
  marks?: readonly (readonly [number, number])[];
  thick?: number;
  /** A squarer, isometric head. */
  iso?: boolean;
  bands?: boolean;
}
/** What to change. Anything missing stays as the character's own. */
export interface Outfit { racket?: RacketLook; kit?: KitLook; shoes?: Dye }

const is = (...names: (typeof PARTS[number])[]) => names.map((p) => `abs(part-${PARTS.indexOf(p)}.)<.5`).join('||');
const DYE = /* glsl */ `
  vec3 dye = vec3(-1.);
  float x = spot.x, y = spot.y, z = spot.z, edge = .004;
  if (kitOn > .5) {
    if (${is('shirt')}) {
      dye = kitA;
      if (pattern == 0) { float d = y + x * .75 - 1.27; dye = mix(dye, kitB, smoothstep(-edge, edge, .055 - abs(d))); dye = mix(dye, kitC, smoothstep(-edge, edge, .012 - abs(d - .085))); }
      if (pattern == 1) { float f = fract(y * 11.); dye = mix(kitA, kitB, smoothstep(0., .05, f) * smoothstep(.5, .45, f)); }
      if (pattern == 2) dye = mix(kitB, kitA, smoothstep(1.02, 1.5, y));
      if (pattern == 3) { dye = mix(kitA, kitB, smoothstep(-edge, edge, x)); dye = mix(dye, kitC, smoothstep(-edge, edge, .012 - abs(x))); }
      if (pattern == 4) { vec2 q = vec2(x, y) * 17.; q.x += mod(floor(q.y), 2.) * .5; float r = length(fract(q) - vec2(.5, .95));
        dye = mix(dye, kitB, smoothstep(.02, 0., abs(r - .47) - .05)); dye = mix(dye, kitC, smoothstep(.02, 0., r - .2)); }
      dye = mix(dye, kitC, smoothstep(-.003, .003, abs(x) - .262));
    }
    if (${is('shorts', 'sleeve')}) dye = kitC;
    if (${is('tight')}) dye = kitC * .8;
    if (${is('band')}) dye = kitB;
    if (${is('sock')}) dye = mix(vec3(.95, .92, .9), kitB, smoothstep(.004, 0., abs(y - .205) - .012));
  }
  if (shoesOn > .5) {
    if (${is('shoe')}) {
      float st = z + y * .9; dye = shoeA;
      dye = mix(dye, shoeB, smoothstep(.002, -.002, min(abs(st - .105), abs(st - .135)) - .0085));
      dye = mix(dye, shoeB, smoothstep(.018, .012, z)); dye = mix(dye, shoeC, smoothstep(.0265, .0245, y)); dye = mix(dye, shoeB, smoothstep(.009, .007, y));
    }
    if (${is('lace')}) dye = shoeC;
  }
  if (dye.r >= 0.) {
    // The cloth's own colours go, and its folds stay: how each spot differs from the cloth just around it.
    vec3 grey = vec3(.3, .59, .11);
    float fold = (dot(texture2D(map, vMapUv).rgb, grey) + .02) / (dot(textureLod(map, vMapUv, 4.).rgb, grey) + .02);
    diffuseColor.rgb = dye * clamp(mix(1., fold, .5), .72, 1.1) * diffuse / BRIGHT;
  }`;

/** The brightness the athlete's material is turned up by, which dyes don't need as much of. */
const BRIGHT = 1.35;

export class Wardrobe {
  private uniforms = {
    kitOn: { value: 0 }, shoesOn: { value: 0 }, pattern: { value: 0 },
    kitA: { value: new THREE.Color() }, kitB: { value: new THREE.Color() }, kitC: { value: new THREE.Color() },
    shoeA: { value: new THREE.Color() }, shoeB: { value: new THREE.Color() }, shoeC: { value: new THREE.Color() },
  };
  private whole: THREE.BufferAttribute;
  private bare: THREE.BufferAttribute;
  private racket: THREE.Mesh | null = null;
  private place: THREE.Matrix4;
  private stringColor: THREE.Color;

  constructor(id: AthleteId, private body: THREE.SkinnedMesh, private strings: THREE.SkinnedMesh, private hand: THREE.Object3D) {
    const geo = body.geometry, points = geo.attributes.position as THREE.BufferAttribute;
    const part = new Uint8Array(points.count), RACKET = PARTS.indexOf('racket');
    let at = 0;
    for (const [p, n] of runs[id] as [number, number][]) { part.fill(p, at, at + n); at += n; }
    if (at !== part.length) throw new Error(`parts.json is out of date for ${id}`);
    geo.setAttribute('part', new THREE.BufferAttribute(part, 1));
    this.whole = geo.index!;
    this.bare = new THREE.BufferAttribute(new Uint16Array(Array.from(this.whole.array).filter((_, i, all) => part[all[i - (i % 3)]!] !== RACKET)), 1);
    this.stringColor = (strings.material as THREE.MeshLambertMaterial).color.clone();

    // The model's own racket: from the middle of its grip to the middle of its strings, facing as they do.
    const read = (a: THREE.BufferAttribute, i: number) => new THREE.Vector3().fromBufferAttribute(a, i);
    const web = strings.geometry.attributes.position as THREE.BufferAttribute, middle = new THREE.Vector3(), grip = new THREE.Vector3();
    for (let i = 0; i < web.count; i++) middle.addScaledVector(read(web, i), 1 / web.count);
    let held = 0;
    for (let i = 0; i < part.length; i++) if (part[i] === RACKET && points.getZ(i) < 0.28) { grip.add(read(points, i)); held++; }
    const up = middle.clone().sub(grip.divideScalar(held)).normalize();
    const out = read(web, 0).sub(middle).cross(read(web, 7).sub(middle)).normalize(), side = up.clone().cross(out).normalize();
    const bone = body.skeleton.bones.indexOf(hand as THREE.Bone);
    this.place = body.skeleton.boneInverses[bone]!.clone()
      .multiply(new THREE.Matrix4().makeBasis(side, up, side.clone().cross(up).normalize()).setPosition(middle));

    const m = body.material as THREE.MeshLambertMaterial;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float part;\nvarying float vPart;\nvarying vec3 spot;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part; spot = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying float vPart; varying vec3 spot;
uniform float kitOn, shoesOn; uniform int pattern; uniform vec3 kitA, kitB, kitC, shoeA, shoeB, shoeC;`)
        .replace('#include <map_fragment>', `#include <map_fragment>\nfloat part = vPart;${DYE.replace('BRIGHT', BRIGHT.toFixed(2))}`);
    };
    m.customProgramCacheKey = () => 'dyed';
    m.needsUpdate = true;
  }

  wear({ kit, shoes, racket }: Outfit) {
    const u = this.uniforms;
    u.kitOn.value = kit ? 1 : 0; u.shoesOn.value = shoes ? 1 : 0;
    if (kit) { u.kitA.value.set(kit.dye[0]); u.kitB.value.set(kit.dye[1]); u.kitC.value.set(kit.dye[2]); u.pattern.value = PATTERNS.indexOf(kit.pattern); }
    if (shoes) { u.shoeA.value.set(shoes[0]); u.shoeB.value.set(shoes[1]); u.shoeC.value.set(shoes[2]); }

    if (this.racket) { this.racket.removeFromParent(); this.racket.geometry.dispose(); (this.racket.material as THREE.Material).dispose(); this.racket = null; }
    this.body.geometry.setIndex(racket ? this.bare : this.whole);
    const web = (this.strings.material as THREE.MeshLambertMaterial).color.copy(this.stringColor);
    if (!racket) return;
    web.multiply(new THREE.Color(racket.string));
    this.racket = new THREE.Mesh(racketShape(racket), new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x555060 }));
    this.racket.frustumCulled = false;
    this.racket.castShadow = this.body.castShadow;
    this.racket.matrixAutoUpdate = false;
    this.racket.matrix.copy(this.place);
    this.hand.add(this.racket);
  }
}

/** One coloured mesh, standing on its handle with the middle of the head at the origin. The strings are the model's own. */
function racketShape(o: RacketLook) {
  const pieces: THREE.BufferGeometry[] = [], WIDE = 0.096, TALL = 0.123, thick = 0.0058 * (o.thick ?? 1);
  const add = (g: THREE.BufferGeometry, color: THREE.ColorRepresentation) => {
    const c = new THREE.Color(color), n = g.attributes.position!.count, all = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(all, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(all, 3));
    pieces.push(g);
  };
  /** Part of the head, from one turn to another. */
  class Rim extends THREE.Curve<THREE.Vector3> {
    constructor(private from: number, private to: number) { super(); }
    override getPoint(u: number, out = new THREE.Vector3()) {
      const a = (this.from + (this.to - this.from) * u) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      return out.set(c * WIDE * (1 + 0.05 * s) * (o.iso ? 1 + 0.07 * Math.max(0, s) * c * c : 1), s * TALL, 0);
    }
  }
  const steps = o.fade ? 24 : 1;
  for (let i = 0; i < steps; i++) {
    const height = Math.sin(((i + 0.5) / steps) * Math.PI * 2) * 0.5 + 0.5;
    add(new THREE.TubeGeometry(new Rim(i / steps - 0.001, (i + 1) / steps + 0.001), o.fade ? 4 : 72, thick, 10, false), o.fade ? new THREE.Color(o.fade).lerp(new THREE.Color(o.frame), height) : o.frame);
  }
  for (const [from, to] of o.marks ?? []) add(new THREE.TubeGeometry(new Rim(from, to), 16, thick * 1.06, 10, false), o.accent);
  const rod = (y0: number, y1: number, r0: number, r1: number, color: string) => add(new THREE.CylinderGeometry(r1, r0, y1 - y0, 16).translate(0, (y0 + y1) / 2, 0), color);
  const END = -0.615;
  rod(-0.44, 0.002 - TALL, 0.0038, 0.0036, o.shaft);
  rod(-0.2, -TALL, 0.0046, 0.0066, o.frame);
  if (o.bands) for (let i = 0; i < 3; i++) rod(-0.33 - i * 0.016, -0.324 - i * 0.016, 0.0045, 0.0045, o.accent);
  rod(-0.455, -0.425, 0.0125, 0.0058, o.accent);
  rod(END, -0.455, 0.0142, 0.0132, o.grip);
  rod(END - 0.009, END, 0.0168, 0.0162, o.frame);
  for (let i = 0; i < 14; i++) add(new THREE.TorusGeometry(0.0141, 0.0011, 5, 16).rotateX(Math.PI / 2 + 0.22).translate(0, END + 0.006 + i * 0.0112, 0), o.grip);
  const whole = mergeGeometries(pieces);
  for (const p of pieces) p.dispose();
  return whole;
}
