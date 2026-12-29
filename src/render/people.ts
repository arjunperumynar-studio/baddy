/**
 * The crowd: eight low-poly people (public/models/crowd.glb) drawn as instanced meshes, one
 * draw call each. Every spectator gets their own outfit and timing: the shader prints a pattern in two
 * colours on the top and dyes the trousers, and some wear a scarf or a cap. The arms are raised in the
 * vertex shader: each vertex knows how much it belongs to an arm, and turns about the shoulder by
 * that much. Downloaded with the first players.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface Seat { x: number; y: number; z: number; ph: number }

export interface Spot extends Seat {
  /** Turn about the vertical, radians. 0 faces the near end of the court. */
  yaw?: number;
  /** Fixed top colour; otherwise one is picked. */
  top?: number;
}

/** Outfits: main colour, second colour, trousers. Brights from the venue's own palette. */
const OUTFITS: [number, number, number][] = [
  [0xff6f61, 0xfff1dc, 0x4c6fb3], [0x7c5cff, 0xffd84d, 0x3b2f4a], [0x12b886, 0xf4fff7, 0xe9dcc3], [0xffc02e, 0xff5d8f, 0x4c6fb3],
  [0x2f9bff, 0xffffff, 0xf0e4cf], [0xff5d8f, 0xffd9e6, 0x5b4b8a], [0x00a7b5, 0xffa94d, 0x3b2f4a], [0xfff4e4, 0xff6f61, 0x2f6f73],
  [0xff8c42, 0x5b3fd0, 0xe9dcc3], [0xb7e36a, 0x1f7a5c, 0x4c6fb3], [0xc9a7ff, 0x5b3fd0, 0xfff4e4], [0xe03e5c, 0xffc9b0, 0x3d4a5c],
  [0xfff4e4, 0x2f9bff, 0xc96f4a], [0x3ddbb0, 0x5b3fd0, 0x3b2f4a],
];
/** Plain, hoops, pinstripes, colour block, contrast sleeves, sash, dots, check, chest band, tie-dye. */
const PATTERNS = [0, 1, 1, 2, 3, 4, 4, 5, 6, 7, 8, 9, 9];
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;
/** Models whose hair is short enough to sit under a cap. */
const CAPPED = new Set([3, 5, 7]);
const POSES = ['sway', 'sway', 'clap', 'wave', 'up'] as const;

interface Person extends Spot { pose: (typeof POSES)[number]; zeal: number; s: number; scarf: boolean; cap: boolean }
interface Group { mesh: THREE.InstancedMesh; extras: THREE.InstancedMesh[]; arms: THREE.InstancedBufferAttribute; people: Person[] }

function crowdMaterial(map: THREE.Texture | null, pivot: THREE.Vector3) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide });
  // The baked textures are a little dark under the hall lights.
  m.color.setScalar(1.25);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPivot = { value: pivot };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float _arm;
attribute float _tint;
attribute vec3 aArms; // left raise, right raise, forward swing
uniform vec3 uPivot;
attribute vec3 aMain;
attribute vec3 aSecond;
attribute vec3 aLegs;
attribute float aPattern;
varying vec3 vMain, vSecond, vLegs, vCloth;
varying float vPattern, vTint, vSleeve;
mat3 armTurn() {
  float w = abs(_arm), left = step(0.0, _arm);
  float a = mix(-aArms.y, aArms.x, left) * w, f = -aArms.z * w;
  float c = cos(a), s = sin(a), d = cos(f), e = sin(f);
  return mat3(1.0, 0.0, 0.0, 0.0, d, e, 0.0, -e, d) * mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = armTurn() * objectNormal;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 shoulder = vec3(_arm < 0.0 ? -uPivot.x : uPivot.x, uPivot.yz);
transformed = armTurn() * (transformed - shoulder) + shoulder;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
vMain = aMain; vSecond = aSecond; vLegs = aLegs; vPattern = aPattern; vTint = _tint; vSleeve = abs(_arm);
vCloth = position - vec3(0.0, uPivot.y, 0.0);`);
    // _tint is 1 on the top, 0.5 on the trousers and 0 elsewhere.
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vMain, vSecond, vLegs, vCloth;
varying float vPattern, vTint, vSleeve;
float band(float x, float w) { return step(w, fract(x)); }
float printed(vec3 p, float sleeve) {
  int k = int(vPattern + 0.5);
  if (k == 1) return band(p.y * 9.0, 0.5);
  if (k == 2) return band(p.x * 16.0, 0.72);
  if (k == 3) return step(p.y, -0.2);
  if (k == 4) return step(0.45, sleeve);
  if (k == 5) return step(abs(p.x * 0.8 + p.y + 0.2), 0.07);
  if (k == 6) { vec2 q = vec2(p.x, p.y) * 13.0; q.x += 0.5 * mod(floor(q.y), 2.0); return step(length(fract(q) - 0.5), 0.27); }
  if (k == 7) return 0.5 * (band(p.x * 8.0, 0.55) + band(p.y * 8.0, 0.55));
  if (k == 8) return step(abs(p.y + 0.17), 0.065);
  if (k == 9) { float r = length(p.xy + vec2(0.03, 0.2)); return smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(r * 38.0 + 2.5 * atan(p.y + 0.2, p.x + 0.03))); }
  return 0.0;
}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
if (vTint > 0.75) diffuseColor.rgb *= mix(vMain, vSecond, printed(vCloth, vSleeve));
else if (vTint > 0.25) diffuseColor.rgb = vLegs * clamp(0.35 + 1.9 * dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)), 0.35, 1.1);`);
  };
  m.customProgramCacheKey = () => 'crowd';
  return m;
}

/** A knitted scarf: a loop round the neck and one end hanging down the front. */
function scarfGeometry() {
  const loop = new THREE.TorusGeometry(0.085, 0.034, 6, 14);
  loop.rotateX(Math.PI / 2 - 0.25); loop.scale(1, 1.1, 0.95);
  const end = new THREE.BoxGeometry(0.075, 0.3, 0.025);
  end.translate(0.045, -0.17, 0.115);
  return merge(loop, end);
}

/** A cap: half a dome with a peak at the front. */
function capGeometry() {
  const dome = new THREE.SphereGeometry(0.108, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, 0.95, 1.16);
  const peak = new THREE.CylinderGeometry(0.085, 0.085, 0.014, 12, 1, false, -Math.PI / 2, Math.PI);
  peak.scale(1, 1, 1.25); peak.translate(0, 0.008, 0.095);
  return merge(dome, peak);
}
const merge = (...parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;

export async function loadPeople(spots: Spot[]): Promise<People> {
  const gltf = await new GLTFLoader().loadAsync('./models/crowd.glb');
  const models: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => { if (o instanceof THREE.Mesh) models.push(o); });
  return new People(models, spots);
}

export class People {
  group = new THREE.Group();
  private groups: Group[] = [];
  private m = new THREE.Matrix4();
  private m2 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private sc = new THREE.Vector3();

  constructor(models: THREE.Mesh[], spots: Spot[]) {
    const rows = models.map(() => [] as Person[]);
    // Every model takes its turn along a row, so neighbours differ.
    spots.forEach((s, i) => rows[(i * 5 + Math.floor(Math.random() * 3)) % models.length]!.push({
      ...s, pose: pick(POSES), zeal: 0.4 + Math.random() * 0.6, s: 0.95 + Math.random() * 0.1,
      scarf: s.top === undefined && Math.random() < 0.16, cap: s.top === undefined && Math.random() < 0.3,
    }));
    const main = new THREE.Color(), second = new THREE.Color(), legs = new THREE.Color();
    models.forEach((model, k) => {
      const people = rows[k]!, n = people.length;
      if (!n) return;
      const geo = model.geometry;
      const inst = (name: string, size: number) => {
        const at = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
        geo.setAttribute(name, at);
        return at;
      };
      const arms = inst('aArms', 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      const aMain = inst('aMain', 3), aSecond = inst('aSecond', 3), aLegs = inst('aLegs', 3), aPattern = inst('aPattern', 1);
      const [x, y, z] = model.userData.pivot as [number, number, number];
      const mesh = new THREE.InstancedMesh(geo, crowdMaterial((model.material as THREE.MeshStandardMaterial).map, new THREE.Vector3(x, y, z)), n);
      const scarves: number[] = [], caps: number[] = [];
      people.forEach((p, i) => {
        const [a, b, c] = pick(OUTFITS);
        main.setHex(p.top ?? a); second.setHex(b); legs.setHex(p.top === undefined ? c : 0x3b3f52);
        aMain.setXYZ(i, main.r, main.g, main.b); aSecond.setXYZ(i, second.r, second.g, second.b); aLegs.setXYZ(i, legs.r, legs.g, legs.b);
        aPattern.setX(i, p.top === undefined ? pick(PATTERNS) : 0);
        if (p.scarf) scarves.push(i);
        if (p.cap && CAPPED.has(k)) caps.push(i);
      });
      geo.computeBoundingBox();
      const crown = geo.boundingBox!.max.y;
      const extra = (g: THREE.BufferGeometry, who: number[], at: THREE.Vector3) => {
        const e = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial(), who.length);
        who.forEach((_, i) => { const o = pick(OUTFITS); e.setColorAt(i, main.setHex(Math.random() < 0.6 ? o[0] : o[1])); });
        e.userData = { who, at };
        return e;
      };
      const extras: THREE.InstancedMesh[] = [];
      if (scarves.length) extras.push(extra(scarfGeometry(), scarves, new THREE.Vector3(0, y + 0.075, z - 0.005)));
      if (caps.length) extras.push(extra(capGeometry(), caps, new THREE.Vector3(0, crown - 0.095, z + 0.03)));
      for (const o of [mesh, ...extras]) { o.frustumCulled = false; this.group.add(o); }
      this.groups.push({ mesh, extras, arms, people });
    });
    this.update(0, 0);
  }

  /** excite 0..1: how much the crowd is cheering. */
  update(t: number, excite: number) {
    const { m, q, e, v, sc } = this;
    for (const { mesh, extras, arms, people } of this.groups) {
      people.forEach((p, i) => {
        const still = p.top !== undefined;
        const lift = still ? 0 : Math.min(1, excite * (0.6 + p.zeal));
        const jump = Math.max(0, Math.sin(t * 8 + p.ph)) * lift * (p.pose === 'up' ? 0.22 : 0.08);
        e.set(0, (p.yaw ?? 0) + Math.sin(t * 0.5 + p.ph) * 0.12, Math.sin(t * 1.4 + p.ph) * 0.025);
        m.compose(v.set(p.x, p.y + jump, p.z), q.setFromEuler(e), sc.setScalar(p.s));
        mesh.setMatrixAt(i, m);
        let left = 0.04 * Math.sin(t * 1.4 + p.ph), right = left, forward = 0;
        const up = 2.55 + Math.sin(t * 7 + p.ph) * 0.2;
        if (p.pose === 'up') left = right = up * lift;
        else if (p.pose === 'wave') right = up * lift;
        else if (p.pose === 'clap') { forward = 1.25 * lift; left = right = -0.28 * lift * (0.6 + 0.4 * Math.sin(t * 14 + p.ph)); }
        else forward = 0.3 * lift;
        arms.setXYZ(i, left, right, forward);
      });
      mesh.instanceMatrix.needsUpdate = true;
      for (const x of extras) {
        const { who, at } = x.userData as { who: number[]; at: THREE.Vector3 };
        who.forEach((p, i) => { mesh.getMatrixAt(p, m); x.setMatrixAt(i, m.multiply(this.m2.makeTranslation(at))); });
        x.instanceMatrix.needsUpdate = true;
      }
      arms.needsUpdate = true;
    }
  }

  dispose() {
    for (const { mesh, extras } of this.groups) {
      for (const x of extras) { (x.material as THREE.Material).dispose(); x.geometry.dispose(); x.dispose(); }
      const mat = mesh.material as THREE.MeshLambertMaterial;
      mat.map?.dispose(); mat.dispose(); mesh.geometry.dispose(); mesh.dispose();
    }
  }
}
