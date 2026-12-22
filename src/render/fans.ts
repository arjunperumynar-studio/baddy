/**
 * The crowd in the polished look: small chibi fans with faces, six hair styles, knitted tops and
 * a prop each for some (a fan flag, a foam finger, a balloon or a sign). Every part is an
 * InstancedMesh, so a full stand is a handful of draw calls. Arms move with the cheer.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvas, grain, tex } from './textures';
import { SORBET } from '../ui/logo';

export interface Seat { x: number; y: number; z: number; ph: number; facing?: number }

const SHIRTS = [0xffb3a7, 0xb8a4f0, 0x6fcfa5, 0xffe0a8, 0xa9e2c8, 0xc9b8f5, 0xffc9bd, 0x3b2f4a, 0xfffaf5, 0x7fc8f8];
const SKINS = [0xf3d2b5, 0xe8b48f, 0xf0c8a0, 0xc98e66, 0xa86f4c, 0x8d5a3b];
const HAIRS = [0x2a1d14, 0x3a2418, 0x8a5a2b, 0x111111, 0xd8d2e0, 0xe8735f, 0xd9b26a];
const LINE = 0x75648a;

/** Knitted top: white ribs and speckle, tinted per fan by the instance colour. */
function knitTexture() {
  const { c, g } = canvas(128, 128);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 8) { g.fillStyle = 'rgba(59,47,74,0.10)'; g.fillRect(x, 0, 3, 128); }
  for (let y = 0; y < 128; y += 6) { g.fillStyle = 'rgba(59,47,74,0.05)'; g.fillRect(0, y, 128, 2); }
  grain(g, 128, 128, 1200, 0.08);
  // A cream band at the hem.
  g.fillStyle = 'rgba(255,250,245,0.9)'; g.fillRect(0, 112, 128, 10);
  return tex(c);
}

/** Hair strands, tinted by the instance colour. */
function hairTexture() {
  const { c, g } = canvas(128, 128);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 128;
    g.strokeStyle = `rgba(${Math.random() < 0.3 ? '255,255,255' : '40,30,50'},${0.08 + Math.random() * 0.12})`;
    g.lineWidth = 1 + Math.random();
    g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 6, 40, x - 6, 80, x + 3, 128); g.stroke();
  }
  return tex(c);
}

/**
 * The face, drawn on a white canvas wrapped round the head sphere; the skin tint multiplies it.
 * The front of a three.js sphere (+z) sits at u = 0.25.
 */
function faceTexture() {
  const { c, g } = canvas(512, 256);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 256);
  grain(g, 512, 256, 1500, 0.03);
  const cx = 128, cy = 136;
  for (const s of [-1, 1]) {
    g.fillStyle = '#2a2036';
    g.beginPath(); g.ellipse(cx + s * 22, cy - 8, 8, 11, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath(); g.arc(cx + s * 22 - 3, cy - 12, 3.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,120,140,0.45)';
    g.beginPath(); g.ellipse(cx + s * 38, cy + 12, 11, 6, 0, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#2a2036';
  g.beginPath(); g.moveTo(cx - 10, cy + 12); g.quadraticCurveTo(cx, cy + 30, cx + 10, cy + 12); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,140,150,0.9)';
  g.beginPath(); g.ellipse(cx, cy + 20, 5, 3, 0, 0, Math.PI * 2); g.fill();
  return tex(c);
}

function signTexture() {
  const { c, g } = canvas(256, 128);
  g.fillStyle = '#fffaf5'; g.fillRect(0, 0, 256, 128);
  grain(g, 256, 128, 800, 0.05);
  g.strokeStyle = '#ffb3a7'; g.lineWidth = 8; g.strokeRect(6, 6, 244, 116);
  g.fillStyle = '#e8735f'; g.font = "400 64px 'DM Serif Display', Georgia, serif";
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Rally!', 128, 68);
  return tex(c);
}

/** A pleated fan flag: a peach fan with cream folds and a lavender cork. */
function flagTexture() {
  const { c, g } = canvas(128, 128);
  g.clearRect(0, 0, 128, 128);
  g.fillStyle = SORBET.peach;
  g.beginPath(); g.moveTo(10, 118); g.arc(10, 118, 110, -Math.PI / 2, 0); g.closePath(); g.fill();
  g.strokeStyle = '#fffaf5'; g.lineWidth = 4;
  for (let i = 1; i < 5; i++) { const a = -Math.PI / 2 + (i / 5) * (Math.PI / 2); g.beginPath(); g.moveTo(10, 118); g.lineTo(10 + Math.cos(a) * 108, 118 + Math.sin(a) * 108); g.stroke(); }
  g.fillStyle = SORBET.lavInk; g.beginPath(); g.arc(10, 118, 12, 0, Math.PI * 2); g.fill();
  return tex(c);
}

const outlineMats = new Map<number, THREE.MeshBasicMaterial>();
function outlineMat(w: number) {
  let m = outlineMats.get(w);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: LINE, side: THREE.BackSide });
    m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * ${w.toFixed(4)};`); };
    m.customProgramCacheKey = () => `fanOutline${w}`;
    outlineMats.set(w, m);
  }
  return m;
}

function bean(r: number, h: number) {
  const c = 0.06, top = r * 0.85;
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, 0)];
  for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + (i / 5) * (Math.PI / 2); pts.push(new THREE.Vector2(r - c + Math.cos(a) * c, c + Math.sin(a) * c)); }
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.cos(a) * top, h - top + Math.sin(a) * top)); }
  const g = new THREE.LatheGeometry(pts, 12);
  const pos = g.attributes.position!, uv = g.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - pos.getY(i) / h);
  return g;
}

/** Six hair shapes over a head of radius r centred at the origin. */
function hairStyles(r: number): THREE.BufferGeometry[] {
  const cap = (k = 1.08, cut = 0.5) => new THREE.SphereGeometry(r * k, 12, 7, 0, Math.PI * 2, 0, Math.PI * cut);
  const tilt = (g: THREE.BufferGeometry) => g.rotateX(-0.25).translate(0, 0, -r * 0.08);
  const curls: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    curls.push(new THREE.SphereGeometry(r * 0.36, 6, 4).translate(Math.cos(a) * r * 0.78, r * 0.55, Math.sin(a) * r * 0.78 - r * 0.15));
  }
  curls.push(new THREE.SphereGeometry(r * 0.5, 8, 6).translate(0, r * 0.88, -r * 0.1));
  const strip = (g: THREE.BufferGeometry) => { g.deleteAttribute('uv'); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position!.count * 2), 2)); return g; };
  const norm = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => strip(g.toNonIndexed())))!;
  return [
    // Bob: a long cap that comes down the sides and back.
    tilt(cap(1.1, 0.62)),
    // Short crop.
    tilt(cap(1.06, 0.42)),
    // Curls.
    norm(curls),
    // Bun.
    norm([tilt(cap(1.06, 0.45)), new THREE.SphereGeometry(r * 0.42, 8, 6).translate(0, r * 1.05, r * 0.35)]),
    // Cap with a brim at the front.
    norm([cap(1.07, 0.42), new THREE.CylinderGeometry(r * 0.75, r * 0.75, r * 0.06, 16, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 0.9).translate(0, r * 0.32, r * 0.35)]),
    // Headband over a crop.
    norm([tilt(cap(1.06, 0.42)), new THREE.TorusGeometry(r * 1.03, r * 0.1, 6, 24).rotateX(Math.PI / 2 - 0.35).translate(0, r * 0.32, 0)]),
  ];
}

type Pose = 'sway' | 'clap' | 'wave' | 'up';
interface Fan extends Seat { pose: Pose; zeal: number; prop: number; s: number }

export class Fans {
  group = new THREE.Group();
  private fans: Fan[] = [];
  private body: THREE.InstancedMesh;
  private head: THREE.InstancedMesh;
  private hair: { mesh: THREE.InstancedMesh; idx: number[] }[] = [];
  private armL: THREE.InstancedMesh;
  private armR: THREE.InstancedMesh;
  private hands: THREE.InstancedMesh;
  private props: { mesh: THREE.InstancedMesh; idx: number[]; off: THREE.Matrix4 }[] = [];
  private sync: [THREE.InstancedMesh, THREE.InstancedMesh][] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private root = new THREE.Matrix4();
  private hand = new THREE.Matrix4();
  private headM: THREE.Matrix4[] = [];

  constructor(seats: Seat[], scale = 1) {
    const n = seats.length;
    const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]!;
    const poses: Pose[] = ['sway', 'sway', 'clap', 'wave', 'up'];
    this.fans = seats.map((s) => ({ ...s, pose: pick(poses), zeal: 0.4 + Math.random() * 0.6, prop: Math.random() < 0.3 ? Math.floor(Math.random() * 4) : -1, s: scale * (0.92 + Math.random() * 0.16) }));
    const col = new THREE.Color();
    const R = 0.17;
    const knit = new THREE.MeshLambertMaterial({ map: knitTexture() });
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number, outline = 0) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
      im.count = count; im.frustumCulled = false;
      this.group.add(im);
      if (outline) {
        const o = new THREE.InstancedMesh(geo, outlineMat(outline), Math.max(1, count));
        o.count = count; o.frustumCulled = false; o.instanceMatrix = im.instanceMatrix;
        this.group.add(o); this.sync.push([im, o]);
      }
      return im;
    };
    this.body = inst(bean(0.2, 0.5), knit, n, 0.012);
    this.head = inst(new THREE.SphereGeometry(R, 14, 10), new THREE.MeshLambertMaterial({ map: faceTexture() }), n, 0.012);
    const arm = new THREE.CapsuleGeometry(0.05, 0.22, 2, 6).translate(0, -0.16, 0);
    this.armL = inst(arm, knit, n);
    this.armR = inst(arm, knit, n);
    this.hands = inst(new THREE.SphereGeometry(0.055, 6, 4), new THREE.MeshLambertMaterial(), n * 2);
    const hairMat = new THREE.MeshLambertMaterial({ map: hairTexture() });
    const styles = hairStyles(R);
    const byStyle = styles.map(() => [] as number[]);
    this.fans.forEach((_, i) => byStyle[Math.floor(Math.random() * styles.length)]!.push(i));
    styles.forEach((geo, k) => {
      const mesh = inst(geo, hairMat, byStyle[k]!.length);
      byStyle[k]!.forEach((fi, j) => mesh.setColorAt(j, col.setHex(fi % 9 === 0 ? 0xd8d2e0 : pick(HAIRS))));
      this.hair.push({ mesh, idx: byStyle[k]! });
    });
    this.fans.forEach((_, i) => {
      const shirt = pick(SHIRTS), skin = pick(SKINS);
      this.body.setColorAt(i, col.setHex(shirt));
      this.armL.setColorAt(i, col.setHex(shirt));
      this.armR.setColorAt(i, col.setHex(shirt));
      this.head.setColorAt(i, col.setHex(skin));
      this.hands.setColorAt(i * 2, col.setHex(skin));
      this.hands.setColorAt(i * 2 + 1, col.setHex(skin));
    });
    // Props, held in the right hand: offsets are in the hand's frame (the arm points along -y).
    const propIdx = [0, 1, 2, 3].map((p) => this.fans.map((f, i) => (f.prop === p ? i : -1)).filter((i) => i >= 0));
    const flag = mergeGeometries([
      new THREE.CylinderGeometry(0.012, 0.012, 0.7, 5).translate(0, 0.25, 0).toNonIndexed(),
      new THREE.PlaneGeometry(0.42, 0.42).translate(0.21, 0.42, 0).toNonIndexed(),
    ])!;
    const finger = mergeGeometries([
      new THREE.BoxGeometry(0.16, 0.18, 0.1).translate(0, 0.06, 0).toNonIndexed(),
      new THREE.CapsuleGeometry(0.035, 0.18, 3, 6).translate(0, 0.27, 0).toNonIndexed(),
    ])!;
    const balloon = mergeGeometries([
      new THREE.CylinderGeometry(0.004, 0.004, 0.75, 3).translate(0, 0.37, 0).toNonIndexed(),
      new THREE.SphereGeometry(0.17, 12, 10).scale(1, 1.18, 1).translate(0, 0.92, 0).toNonIndexed(),
    ])!;
    const sign = new THREE.BoxGeometry(0.7, 0.34, 0.03).translate(-0.3, 0.2, 0);
    const flagMat = new THREE.MeshLambertMaterial({ map: flagTexture(), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
    const propGeo: [THREE.BufferGeometry, THREE.Material, number][] = [
      [flag, flagMat, 0xffffff], [finger, new THREE.MeshLambertMaterial(), 0x6fcfa5],
      [balloon, new THREE.MeshLambertMaterial(), 0xb8a4f0], [sign, new THREE.MeshLambertMaterial({ map: signTexture() }), 0xffffff],
    ];
    propGeo.forEach(([geo, mat, c], p) => {
      const mesh = inst(geo, mat, propIdx[p]!.length);
      propIdx[p]!.forEach((_, j) => mesh.setColorAt(j, col.setHex(p === 2 ? pick([0xb8a4f0, 0xffb3a7, 0xffe0a8, 0x6fcfa5]) : c)));
      // The hand frame points down the arm; turn props upright when the arm is raised.
      this.props.push({ mesh, idx: propIdx[p]!, off: new THREE.Matrix4().makeRotationZ(Math.PI).premultiply(new THREE.Matrix4().makeTranslation(0, -0.33, 0)) });
    });
    // Balloons float on a string from a lowered hand instead: fans with one keep their arm down.
    for (const i of propIdx[2]!) this.fans[i]!.pose = 'sway';
    // Sign holders hold it up with both hands.
    for (const i of propIdx[3]!) this.fans[i]!.pose = 'up';
    this.update(0, 0);
    for (const im of [this.body, this.head, this.armL, this.armR, this.hands, ...this.hair.map((h) => h.mesh), ...this.props.map((p) => p.mesh)]) {
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }

  /** excite 0..1: how much the crowd is cheering. */
  update(t: number, excite: number) {
    const { m, q, e, v, sc, root, hand } = this;
    const hairPos = this.headM;
    this.fans.forEach((f, i) => {
      const lift = Math.min(1, excite * (0.6 + f.zeal));
      const jump = f.pose === 'up' ? Math.max(0, Math.sin(t * 9 + f.ph)) * lift * 0.3 : Math.max(0, Math.sin(t * 8 + f.ph)) * lift * 0.12;
      const sway = Math.sin(t * 1.4 + f.ph) * 0.06;
      e.set(0, f.facing === -1 ? Math.PI : 0, sway);
      q.setFromEuler(e);
      root.compose(v.set(f.x, f.y + jump, f.z), q, sc.setScalar(f.s));
      this.body.setMatrixAt(i, root);
      m.makeTranslation(0, 0.66, 0).premultiply(root);
      // Heads tilt a little with the sway and look up on a cheer.
      m.multiply(hand.makeRotationX(-0.12 * lift));
      this.head.setMatrixAt(i, m);
      (hairPos[i] ??= new THREE.Matrix4()).copy(m);
      // Arms: down at rest (a little out), then raised by pose as the cheer builds.
      const idleWave = f.prop === 0 || f.prop === 1 ? 0.55 + 0.25 * Math.sin(t * 3 + f.ph) : 0;
      let aL = 0.25, aR = 0.25, fwd = 0;
      const up = 2.6 + Math.sin(t * 7 + f.ph) * 0.15;
      if (f.pose === 'up') { aL = aR = 0.25 + (up - 0.25) * Math.max(lift, f.prop === 3 ? 1 : 0); }
      else if (f.pose === 'wave') { aR = 0.25 + (up - 0.25) * Math.max(lift, idleWave); aL = 0.25; }
      else if (f.pose === 'clap') { fwd = 1.1 * lift; aL = aR = 0.25 - 0.45 * lift * (0.5 + 0.5 * Math.sin(t * 14 + f.ph)); }
      else if (idleWave) aR = 0.25 + (up - 0.25) * idleWave;
      for (const [side, a, mesh] of [[-1, aL, this.armL], [1, aR, this.armR]] as const) {
        e.set(-fwd, 0, side * a);
        q.setFromEuler(e);
        m.compose(v.set(side * 0.2, 0.42, 0.02), q, sc.setScalar(1)).premultiply(root);
        mesh.setMatrixAt(i, m);
        hand.makeTranslation(0, -0.33, 0).premultiply(m);
        this.hands.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), hand);
        if (side > 0 && f.prop >= 0) {
          const p = this.props[f.prop]!;
          const j = p.idx.indexOf(i);
          if (f.prop === 2) {
            // Balloon: upright from the hand whatever the arm does, bobbing.
            q.setFromEuler(e.set(Math.sin(t * 1.1 + f.ph) * 0.12, 0, Math.sin(t * 0.9 + f.ph) * 0.15));
            m.compose(v.setFromMatrixPosition(hand), q, sc.setScalar(f.s));
          } else m.copy(m).multiply(p.off);
          p.mesh.setMatrixAt(j, m);
        }
      }
    });
    for (const h of this.hair) h.idx.forEach((fi, j) => h.mesh.setMatrixAt(j, hairPos[fi]!));
    for (const im of [this.body, this.head, this.armL, this.armR, this.hands, ...this.hair.map((h) => h.mesh), ...this.props.map((p) => p.mesh)]) im.instanceMatrix.needsUpdate = true;
  }
}
