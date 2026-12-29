/**
 * Works out which part of each player model is the shirt, the shorts, the shoes and so on, so the shop can
 * dye them, and writes src/render/parts.json. Run it again whenever a player model changes:
 *   npx tsx scripts/outfit-parts.ts
 * Clothes, shoes and racket are separate pieces of one mesh (no shared corners). Pieces come from the same
 * templates on everyone, so their size and place on the body tell them apart. Anything unknown is left as it is.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { ATHLETES } from '../src/render/style';
import { PARTS, type Part } from '../src/render/parts';

const root = new URL('..', import.meta.url);

function body(id: string) {
  const file = readFileSync(new URL(`public/models/${id}.glb`, root)), jsonLength = file.readUInt32LE(12);
  const gltf = JSON.parse(file.toString('utf8', 20, 20 + jsonLength)), bin = 28 + jsonLength;
  const prim = gltf.meshes[gltf.nodes.find((n: { name: string }) => n.name === 'smasher').mesh].primitives[0];
  const read = (index: number, width: number) => {
    const a = gltf.accessors[index], v = gltf.bufferViews[a.bufferView], size = a.componentType === 5126 || a.componentType === 5125 ? 4 : 2;
    const at = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), step = v.byteStride ?? size * width;
    return Array.from({ length: a.count * width }, (_, i) => {
      const p = at + Math.floor(i / width) * step + (i % width) * size;
      return a.componentType === 5126 ? file.readFloatLE(p) : size === 4 ? file.readUInt32LE(p) : file.readUInt16LE(p);
    });
  };
  return { points: read(prim.attributes.POSITION, 3), faces: read(prim.indices, 1) };
}

/** What a piece is, from how many points it has and the box around it. */
function name(n: number, [x0, y0, z0]: number[], [x1, y1, z1]: number[]): Part {
  if (n > 1800 && n < 2600 && x0! < -0.25 && x1! > 0.25) return 'shirt';
  if (n > 1200 && n < 1600 && x0! < -0.15 && x1! > 0.15) return 'shorts';
  if (n >= 400 && n <= 425 && y1! < 0.14) return 'shoe';
  if (n >= 114 && n <= 125 && y1! < 0.28) return 'sock';
  if (n >= 100 && n <= 106 && y0! > 0.55 && y1! < 0.75) return 'tight';
  if (n === 361 && y1! > 1.3) return 'sleeve';
  if ((n >= 84 && n <= 95) && y0! > 0.9 && z0! > 0.09 && z1! < 0.25) return 'band';
  if (x1! < -0.38 && ([440, 66, 40, 38, 36, 28].includes(n) || (n > 350 && n < 440 && z1! - z0! > 0.15 && y1! - y0! < 0.08))) return 'racket';
  return 'own';
}

const out: Record<string, [number, number][]> = {};
for (const id of ATHLETES) {
  const { points, faces } = body(id), n = points.length / 3, at = new Map<string, number>(), up: number[] = [];
  const spot = Array.from({ length: n }, (_, i) => {
    const key = points.slice(i * 3, i * 3 + 3).map((v) => Math.round(v * 1e4)).join();
    if (!at.has(key)) { at.set(key, up.length); up.push(up.length); }
    return at.get(key)!;
  });
  const top = (a: number) => { while (up[a] !== a) a = up[a] = up[up[a]!]!; return a; };
  for (let i = 0; i < faces.length; i += 3) for (const j of [1, 2]) up[top(spot[faces[i]!]!)] = top(spot[faces[i + j]!]!);
  const pieces = new Map<number, { n: number; lo: number[]; hi: number[] }>();
  for (let i = 0; i < n; i++) {
    const k = top(spot[i]!), p = points.slice(i * 3, i * 3 + 3);
    const box = pieces.get(k) ?? { n: 0, lo: [9, 9, 9], hi: [-9, -9, -9] };
    box.n++; box.lo = box.lo.map((v, j) => Math.min(v, p[j]!)); box.hi = box.hi.map((v, j) => Math.max(v, p[j]!));
    pieces.set(k, box);
  }
  const names = new Map([...pieces].map(([k, b]) => [k, name(b.n, b.lo, b.hi)]));
  // Laces are too small to know by size: they are whatever sits within a shoe.
  const shoes = [...pieces].filter(([k]) => names.get(k) === 'shoe').map(([, b]) => b);
  for (const [k, b] of pieces) if (b.n < 32 && shoes.some((s) => b.lo.every((v, j) => v > s.lo[j]! - 0.01) && b.hi.every((v, j) => v < s.hi[j]! + 0.01))) names.set(k, 'lace');
  // Points in a row that belong to the same part, as [part, how many].
  const runs: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const p = PARTS.indexOf(names.get(top(spot[i]!))!), last = runs[runs.length - 1];
    if (last?.[0] === p) last[1]++; else runs.push([p, 1]);
  }
  out[id] = runs;
  const tally = new Map<Part, number>();
  for (const [k] of pieces) tally.set(names.get(k)!, (tally.get(names.get(k)!) ?? 0) + 1);
  console.log(id, n, 'points,', runs.length, 'runs,', [...tally].map(([p, c]) => `${p} ${c}`).join(', '));
}
writeFileSync(new URL('src/render/parts.json', root), JSON.stringify(out));
