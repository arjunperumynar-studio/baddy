/**
 * The four venues from the background mocks, built around the show court at the origin. Each
 * returns its sky colour, fog, stand layout and an optional per-frame update. The hall lives in
 * arena.ts.
 */
import * as THREE from 'three';
import { MAT_L, MAT_W, brandTexture } from './textures';
import {
  brickTexture, deckTexture, facadeTexture, frondTexture, glassTexture, glowTexture, hillsTexture, lanternTexture,
  leafTexture, paverTexture, sandTexture, seaTexture, skyTexture, stripeTexture, tileTexture,
} from './venueTextures';

export interface StandOpts { rows: number; w: number; z0: number; depth: number; rise: number; colors: [number, number]; rail: number }
export interface VenueBuild { sky: number; fog: [number, number]; stands: StandOpts; update?: (t: number, excite: number) => void }

const lam = (color: number, map?: THREE.Texture) => new THREE.MeshLambertMaterial({ color, map: map ?? null });
const FAR_Z = -MAT_L / 2;

function dome(g: THREE.Group, map: THREE.Texture) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(95, 40, 20), new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -1;
  g.add(m);
}
function ground(g: THREE.Group, mat: THREE.Material, w: number, l: number, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mat);
  m.rotation.x = -Math.PI / 2; m.position.set(0, y, z);
  g.add(m);
  return m;
}
function box(g: THREE.Group, mat: THREE.Material | THREE.Material[], w: number, h: number, d: number, x: number, y: number, z: number) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); g.add(m);
  return m;
}
function banner(g: THREE.Group, w: number, h: number, x: number, y: number, z: number, bg = '#fffaf5') {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: brandTexture(['*', '@', 'Open', '*'], bg, '#3b2f4a', 2048, 256, '#ffb3a7'), side: THREE.DoubleSide }));
  m.position.set(x, y, z); g.add(m);
  return m;
}
/** A potted shrub: a terracotta pot and a round leafy top. */
function shrub(g: THREE.Group, x: number, z: number, s = 1, pot = 0xe8a08a) {
  const leaves = lam(0xffffff, leafTexture());
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * s, 0.32 * s, 0.6 * s, 14), lam(pot));
  p.position.set(x, 0.3 * s, z);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42 * s, 0.05 * s, 6, 18), lam(0xfffaf5));
  rim.rotation.x = Math.PI / 2; rim.position.set(x, 0.6 * s, z);
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62 * s, 2), leaves);
  top.position.set(x, 1.15 * s, z);
  g.add(p, rim, top);
}

// ------------------------------------------------------------------ Glasshouse
export function glasshouse(g: THREE.Group): VenueBuild {
  dome(g, skyTexture([[0, '#ffc2ad'], [0.45, '#ffd9c4'], [0.52, '#fff1e4'], [1, '#f6e3d6']], { sun: { u: 0.25, v: 0.4, r: 26, color: '#ffe2a8' } }));
  ground(g, lam(0xffffff, tileTexture()), 70, 70);
  const R = 16, z0 = -30, z1 = 20, len = z1 - z0;
  // Glass skin: a half-cylinder along z, and a glass half-disc closing the far end.
  const glassMat = new THREE.MeshBasicMaterial({ map: glassTexture(10, 6), transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const skin = new THREE.Mesh(new THREE.CylinderGeometry(R, R, len, 48, 1, true, -Math.PI / 2, Math.PI), glassMat);
  skin.rotation.x = -Math.PI / 2; skin.position.set(0, 0, (z0 + z1) / 2);
  g.add(skin);
  const endMat = new THREE.MeshBasicMaterial({ map: glassTexture(8, 5), transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const end = new THREE.Mesh(new THREE.CircleGeometry(R, 48, 0, Math.PI), endMat);
  end.position.set(0, 0, z0); g.add(end);
  // White iron ribs and a ridge.
  const iron = lam(0xfffaf5);
  for (let z = z0; z <= z1; z += 5) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(R, 0.14, 6, 48, Math.PI), iron);
    rib.position.z = z; g.add(rib);
  }
  for (const a of [0.35, 0.8, 1.2, 1.57, 1.94, 2.34, 2.79]) {
    const purlin = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 6), iron);
    purlin.rotation.x = Math.PI / 2; purlin.position.set(Math.cos(a) * R, Math.sin(a) * R, (z0 + z1) / 2);
    g.add(purlin);
  }
  // Hanging ferns from the ribs: a pot on chains and drooping fronds.
  const fern = new THREE.MeshLambertMaterial({ map: frondTexture('#3fae80'), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
  const frond = new THREE.PlaneGeometry(0.5, 2).translate(0, -1, 0);
  for (const z of [-25, -15, -5, 5]) for (const x of [-9, 9]) {
    const y = Math.sqrt(R * R - x * x) - 2.6;
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), lam(0xe8a08a));
    pot.position.set(x, y, z); g.add(pot);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.2), lam(0x75648a));
    chain.position.set(x, y + 1.1, z); g.add(chain);
    for (let i = 0; i < 9; i++) {
      const f = new THREE.Mesh(frond, fern);
      const a = (i / 9) * Math.PI * 2;
      f.position.set(x + Math.cos(a) * 0.3, y + 0.05, z + Math.sin(a) * 0.3);
      f.rotation.set(0, -a + Math.PI / 2, 0); f.rotateX(0.5 + Math.random() * 0.3);
      g.add(f);
    }
  }
  // Clipped hedges along the sides and topiary at the corners.
  const hedge = lam(0xffffff, leafTexture());
  for (const s of [-1, 1]) {
    box(g, hedge, 1.1, 1.1, 18, s * (MAT_W / 2 + 3), 0.55, -1);
    for (const z of [-10, 8]) shrub(g, s * (MAT_W / 2 + 3), z, 1.2);
  }
  // Beds of flowers in front of the hedges.
  const petals = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshLambertMaterial(), 160);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  for (let i = 0; i < 160; i++) {
    const s = i % 2 ? 1 : -1;
    m.makeTranslation(s * (MAT_W / 2 + 2.3 + Math.random() * 0.3), 0.1 + Math.random() * 0.2, -9 + Math.random() * 17);
    petals.setMatrixAt(i, m); petals.setColorAt(i, col.setHex([0xffb3a7, 0xffe0a8, 0xfffaf5, 0xb8a4f0][i % 4]!));
  }
  g.add(petals);
  banner(g, 14, 2, 0, 9.5, z0 + 0.2);
  g.add(new THREE.HemisphereLight(0xfff1e6, 0xe8c9b8, 1.25));
  const sun = new THREE.DirectionalLight(0xffe6cc, 1.2); sun.position.set(-10, 16, -8); g.add(sun);
  return { sky: 0xffe3d4, fog: [40, 95], stands: { rows: 7, w: 14, z0: FAR_Z - 2.2, depth: 0.85, rise: 0.46, colors: [0xfffaf5, 0xd6efe2], rail: 0xfffaf5 } };
}

// ------------------------------------------------------------------ Lantern night
export function lantern(g: THREE.Group): VenueBuild {
  dome(g, skyTexture([[0, '#241c36'], [0.25, '#3b2f4a'], [0.42, '#6a52c0'], [0.5, '#c7b3ff'], [1, '#3b2f4a']], { stars: true }));
  // Crescent moon.
  const moon = new THREE.Mesh(new THREE.CircleGeometry(3.2, 32), new THREE.MeshBasicMaterial({ color: 0xfff5ee, fog: false }));
  moon.position.set(22, 34, -80); moon.lookAt(0, 4, 0); g.add(moon);
  const bite = new THREE.Mesh(new THREE.CircleGeometry(3, 32), new THREE.MeshBasicMaterial({ color: 0x3f3260, fog: false }));
  bite.position.set(23.3, 34.6, -79.6); bite.lookAt(0, 4, 0); g.add(bite);
  // Two bands of hills round the horizon.
  for (const [r, h, c, seed] of [[80, 22, '#7d63d6', 1], [62, 14, '#9a84e6', 4]] as const) {
    const hills = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 64, 1, true), new THREE.MeshBasicMaterial({ map: hillsTexture(c, seed), transparent: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    hills.position.y = h / 2 - 2; hills.renderOrder = -1; g.add(hills);
  }
  ground(g, lam(0x4a3d6e), 200, 200, -0.02);
  ground(g, lam(0xffffff, deckTexture()), 26, 34, 0, -3);
  // Deck edging.
  for (const s of [-1, 1]) box(g, lam(0x8f6a4f), 0.3, 0.3, 34, s * 13, 0.1, -3);
  // Posts and strings of lanterns across the court and over the stands.
  const post = lam(0x3b2f4a);
  const posts: [number, number][] = [[-7.5, -11], [7.5, -11], [-7.5, 0], [7.5, 0], [-7.5, 9], [7.5, 9], [-7.5, -19], [7.5, -19]];
  for (const [x, z] of posts) {
    box(g, post, 0.22, 7.5, 0.22, x, 3.75, z);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), lam(0xffcf6e)); cap.position.set(x, 7.6, z); g.add(cap);
  }
  const strings: [THREE.Vector3, THREE.Vector3][] = [];
  const P = (x: number, z: number) => new THREE.Vector3(x, 7.2, z);
  // Strings run over the far half and the stands, and down the sides, so none hang in front of the camera.
  strings.push([P(-7.5, -11), P(7.5, -11)], [P(-7.5, -19), P(7.5, -19)], [P(-7.5, -19), P(7.5, -11)], [P(7.5, -19), P(-7.5, -11)],
    [P(-7.5, -11), P(-7.5, 0)], [P(7.5, -11), P(7.5, 0)], [P(-7.5, 0), P(-7.5, 9)], [P(7.5, 0), P(7.5, 9)]);
  const lanterns: THREE.Vector3[] = [];
  const wire = new THREE.LineBasicMaterial({ color: 0x241c36 });
  for (const [a, b] of strings) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const k = i / 24, p = a.clone().lerp(b, k);
      p.y -= Math.sin(k * Math.PI) * 1.6;
      pts.push(p);
      if (i % 3 === 0 && i > 0 && i < 24) lanterns.push(p.clone().add(new THREE.Vector3(0, -0.35, 0)));
    }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wire));
  }
  const lmesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 14, 10).scale(1, 1.25, 1), new THREE.MeshBasicMaterial({ map: lanternTexture() }), lanterns.length);
  const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const glows: THREE.Sprite[] = [];
  const cols = [0xffb3a7, 0xffcf6e, 0x9fe0c2, 0xfff5ee];
  const m = new THREE.Matrix4(), col = new THREE.Color();
  lanterns.forEach((p, i) => {
    m.makeTranslation(p.x, p.y, p.z); lmesh.setMatrixAt(i, m); lmesh.setColorAt(i, col.setHex(cols[i % cols.length]!));
    const s = new THREE.Sprite(glowMat); s.position.copy(p); s.scale.setScalar(2.2); g.add(s); glows.push(s);
  });
  g.add(lmesh);
  // Warm pools of light under the strings, and a dusk sky light.
  g.add(new THREE.HemisphereLight(0xb9a6ff, 0x3b2f4a, 1.05));
  const key = new THREE.DirectionalLight(0xffe2c4, 0.75); key.position.set(4, 12, 10); g.add(key);
  for (const [x, z] of [[0, -12], [-6, 2], [6, 2]] as const) { const pl = new THREE.PointLight(0xffcf8e, 10, 14, 1.6); pl.position.set(x, 6, z); g.add(pl); }
  // Low lilac shrubs along the deck edge.
  for (const z of [-14, -6, 2, 10]) for (const s of [-1, 1]) shrub(g, s * 11.5, z, 0.9, 0xb8a4f0);
  banner(g, 12, 1.6, 0, 6.2, -19.05, '#fff5ee');
  return {
    sky: 0x4b3d78, fog: [45, 110],
    stands: { rows: 6, w: 13, z0: FAR_Z - 2.2, depth: 0.85, rise: 0.46, colors: [0xa9805f, 0x8f6a4f], rail: 0x3b2f4a },
    update: (t, excite) => glows.forEach((s, i) => s.scale.setScalar(2.1 + Math.sin(t * 3 + i * 1.7) * 0.12 + excite * 0.8)),
  };
}

// ------------------------------------------------------------------ Rooftop
export function rooftop(g: THREE.Group): VenueBuild {
  dome(g, skyTexture([[0, '#c9bbff'], [0.35, '#d9d0ff'], [0.5, '#fff0e6'], [1, '#e8ddd4']]));
  const roofW = 30, roofL = 44, rz = -5;
  ground(g, lam(0xffffff, paverTexture()), roofW, roofL, 0, rz);
  // Parapet with a painted brick face and a rail on top.
  const brick = lam(0xffffff, brickTexture());
  const rail = lam(0x75648a);
  for (const [w, d, x, z] of [[roofW, 0.4, 0, rz - roofL / 2], [roofW, 0.4, 0, rz + roofL / 2], [0.4, roofL, -roofW / 2, rz], [0.4, roofL, roofW / 2, rz]] as const) {
    box(g, brick, w, 1.1, d, x, 0.55, z);
    box(g, rail, w + 0.05, 0.06, d + 0.05, x, 2.1, z);
  }
  for (let x = -roofW / 2; x <= roofW / 2; x += 2) for (const z of [rz - roofL / 2, rz + roofL / 2]) box(g, rail, 0.05, 1, 0.05, x, 1.6, z);
  for (let z = rz - roofL / 2; z <= rz + roofL / 2; z += 2) for (const x of [-roofW / 2, roofW / 2]) box(g, rail, 0.05, 1, 0.05, x, 1.6, z);
  // The city around: pastel towers with windows, rising from far below.
  const walls = ['#ffc9bd', '#c9b8f5', '#a9e2c8', '#ffe0a8', '#f6d2e2', '#bfe0f2'];
  const facades = walls.map((w) => facadeTexture(w));
  let k = 0;
  for (let a = 0; a < Math.PI * 2; a += 0.17) {
    const r = 34 + Math.random() * 18, h = 14 + Math.random() * 36, w = 6 + Math.random() * 6;
    const tx = facades[k++ % facades.length]!.clone(); tx.needsUpdate = true; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(w / 6, (h + 30) / 14);
    const b = box(g, lam(0xffffff, tx), w, h + 30, w, Math.cos(a) * r, (h - 30) / 2, Math.sin(a) * r + rz);
    b.lookAt(0, b.position.y, rz);
    const top = box(g, lam(0xfffaf5), w + 0.4, 0.5, w + 0.4, b.position.x, h + 0.25, b.position.z); top.rotation.copy(b.rotation);
  }
  // A lilac water tower behind the stands.
  const tower = new THREE.Group();
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3.2, 20), lam(0xb8a4f0));
  tank.position.y = 7.6;
  const hoops = [6.4, 7.6, 8.8].map((y) => { const h = new THREE.Mesh(new THREE.TorusGeometry(2.22, 0.06, 6, 24), lam(0x75648a)); h.rotation.x = Math.PI / 2; h.position.y = y; return h; });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(2.5, 1.6, 20), lam(0x8f76de)); cone.position.y = 10;
  tower.add(tank, cone, ...hoops);
  for (const [x, z] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 6), lam(0x3b2f4a)); leg.position.set(x, 3, z); tower.add(leg);
  }
  tower.position.set(10, 0, -22); g.add(tower);
  // Roof clutter: AC units, a vent, potted shrubs at the court corners, a bench.
  for (const [x, z] of [[-12, -20], [-9.5, -20], [12.5, -12]] as const) {
    box(g, lam(0xe8e2ec), 2, 1.2, 1.4, x, 0.6, z);
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 16), lam(0x75648a)); fan.position.set(x, 1.23, z); g.add(fan);
  }
  for (const [x, z] of [[-7, -10], [7, -10], [-7, 8], [7, 8], [-12, 0], [12, 4]] as const) shrub(g, x, z, 1.1);
  // Strings of pennants between the rails.
  const pennant = new THREE.ConeGeometry(0.22, 0.5, 3).rotateX(Math.PI);
  const pts: THREE.Vector3[] = [];
  for (const [a, b] of [[new THREE.Vector3(-15, 4, -18), new THREE.Vector3(15, 4, -18)], [new THREE.Vector3(-15, 4, -24), new THREE.Vector3(15, 4, -24)]] as const) {
    for (let i = 1; i < 30; i++) { const k2 = i / 30; const p = a.clone().lerp(b, k2); p.y -= Math.sin(k2 * Math.PI) * 1.2; pts.push(p); }
  }
  const pen = new THREE.InstancedMesh(pennant, new THREE.MeshLambertMaterial(), pts.length);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  pts.forEach((p, i) => { m.makeTranslation(p.x, p.y - 0.25, p.z); pen.setMatrixAt(i, m); pen.setColorAt(i, col.setHex([0xffb3a7, 0xb8a4f0, 0x6fcfa5, 0xffe0a8][i % 4]!)); });
  g.add(pen);
  // Clouds: clusters of puffs, far off.
  const puff = new THREE.MeshLambertMaterial({ color: 0xfffaf5, emissive: 0xfff0f0, emissiveIntensity: 0.35 });
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI * 0.2 - Math.random() * Math.PI * 0.6, r = 70;
    const cl = new THREE.Group();
    for (let j = 0; j < 5; j++) { const s = new THREE.Mesh(new THREE.SphereGeometry(2.5 + Math.random() * 2, 12, 8), puff); s.position.set(j * 3 - 6, Math.random() * 1.5, Math.random()); s.scale.y = 0.7; cl.add(s); }
    cl.position.set(Math.cos(a) * r, 30 + Math.random() * 14, Math.sin(a) * r); cl.lookAt(0, cl.position.y, 0); g.add(cl);
  }
  banner(g, 12, 1.6, 0, 3.4, rz - roofL / 2 + 0.3);
  g.add(new THREE.HemisphereLight(0xf4efff, 0xd9cfc9, 1.2));
  const sun = new THREE.DirectionalLight(0xfff2e0, 1.15); sun.position.set(12, 16, 6); g.add(sun);
  return { sky: 0xeee6f6, fog: [50, 110], stands: { rows: 6, w: 13, z0: FAR_Z - 2.2, depth: 0.85, rise: 0.46, colors: [0xd9d0ff, 0xb8a4f0], rail: 0x75648a } };
}

// ------------------------------------------------------------------ Seaside pavilion
export function seaside(g: THREE.Group): VenueBuild {
  dome(g, skyTexture([[0, '#ffe8d6'], [0.42, '#fff1e4'], [0.5, '#ffd9c4'], [1, '#f6e3c4']], { sun: { u: 0.75, v: 0.4, r: 14, color: '#ffcf6e' } }));
  const sea = seaTexture();
  const water = ground(g, new THREE.MeshLambertMaterial({ map: sea }), 240, 170, -0.25, -100);
  (water.material as THREE.MeshLambertMaterial).fog = false;
  ground(g, lam(0xffffff, sandTexture()), 80, 40, -0.05, 2);
  ground(g, lam(0xffffff, deckTexture(['#e9c9a0', '#e2bf94', '#edd0aa', '#dcb88c'])), 20, 28, 0, -2);
  // The pavilion over the stands: posts, a striped awning and a scalloped valance.
  const ink = lam(0x3b2f4a);
  const zf = FAR_Z - 1.8, zb = FAR_Z - 8.8, top = 6.4;
  for (const x of [-8, 8]) for (const z of [zf, zb]) box(g, ink, 0.25, top, 0.25, x, top / 2, z);
  const stripes = stripeTexture('#ffb3a7', '#fffaf5', 12);
  const roof = box(g, [lam(0xfffaf5), lam(0xfffaf5), lam(0xffffff, stripes), lam(0xffffff, stripes), lam(0xfffaf5), lam(0xfffaf5)], 16.5, 0.25, 8, 0, top + 0.6, (zf + zb) / 2);
  roof.rotation.x = -0.12;
  box(g, ink, 16.6, 0.18, 0.18, 0, top + 1.1, zf);
  const scallop = new THREE.CircleGeometry(0.55, 16, Math.PI, Math.PI);
  const val = new THREE.InstancedMesh(scallop, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 15);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  for (let i = 0; i < 15; i++) { m.makeTranslation(-7.7 + i * 1.1, top + 1.05, zf + 0.05); val.setMatrixAt(i, m); val.setColorAt(i, col.setHex(i % 2 ? 0xfffaf5 : 0xffb3a7)); }
  g.add(val);
  // Palms either side.
  const frond = new THREE.MeshLambertMaterial({ map: frondTexture('#3fae80'), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
  const leaf = new THREE.PlaneGeometry(1.1, 4).translate(0, 2, 0);
  const bark = lam(0xc49a6c);
  for (const [x, z, lean] of [[-12, -6, 0.18], [13, -9, -0.22], [-14, 6, 0.1], [11, 7, -0.12]] as const) {
    const palm = new THREE.Group();
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.2 - i * 0.012, 0.24 - i * 0.012, 1.05, 10), i % 2 ? bark : lam(0xb38a5e));
      seg.position.set(Math.sin(i * 0.12) * i * lean * 1.2, 0.5 + i, 0); palm.add(seg);
    }
    const crown = new THREE.Vector3(Math.sin(0.84) * 7 * lean * 1.2, 8.2, 0);
    for (let i = 0; i < 9; i++) {
      const f = new THREE.Mesh(leaf, frond);
      f.position.copy(crown); f.rotation.set(0, (i / 9) * Math.PI * 2, 0); f.rotateX(1.0 + Math.random() * 0.4);
      palm.add(f);
    }
    const nuts = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), lam(0x8a6a3c)); nuts.position.copy(crown).add(new THREE.Vector3(0.2, -0.25, 0.1)); palm.add(nuts);
    palm.position.set(x, 0, z); g.add(palm);
  }
  // Beach umbrellas and towels along the sides.
  const umbrella = (x: number, z: number, c: string) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6), lam(0xfffaf5)); pole.position.set(x, 1.3, z);
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.6, 12, 1, true), new THREE.MeshLambertMaterial({ map: stripeTexture(c, '#fffaf5', 12), side: THREE.DoubleSide }));
    canopy.position.set(x, 2.7, z);
    const towel = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.8), new THREE.MeshLambertMaterial({ map: stripeTexture(c, '#fffaf5', 6) }));
    towel.rotation.x = -Math.PI / 2; towel.position.set(x + 1.1, 0.01, z);
    g.add(pole, canopy, towel);
  };
  umbrella(-10, -1, '#b8a4f0'); umbrella(10.5, 1, '#6fcfa5'); umbrella(-11, 11, '#ffe0a8'); umbrella(12, -15, '#ffb3a7');
  banner(g, 12, 1.4, 0, top - 0.4, zb + 0.15);
  g.add(new THREE.HemisphereLight(0xfff6ea, 0xf0dcc0, 1.25));
  const sunL = new THREE.DirectionalLight(0xfff0d8, 1.2); sunL.position.set(14, 18, -10); g.add(sunL);
  return {
    sky: 0xfff0e2, fog: [50, 120],
    stands: { rows: 6, w: 14, z0: FAR_Z - 2.2, depth: 0.85, rise: 0.42, colors: [0xfffaf5, 0xffd9cc], rail: 0x3b2f4a },
    update: (t) => { sea.offset.set(t * 0.004, t * 0.012); },
  };
}
