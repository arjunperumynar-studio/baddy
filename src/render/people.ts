/**
 * The realistic crowd: eight low-poly people (public/models/crowd.glb) drawn as instanced meshes, one
 * draw call each. Every spectator gets their own top colour and timing. The arms are raised in the
 * vertex shader: each vertex knows how much it belongs to an arm, and turns about the shoulder by
 * that much. Loaded only with the realistic players.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Seat } from './fans';

export interface Spot extends Seat {
  /** Turn about the vertical, radians. 0 faces the near end of the court. */
  yaw?: number;
  /** Fixed top colour; otherwise one is picked. */
  top?: number;
}

const TOPS = [0xffb3a7, 0xb8a4f0, 0x6fcfa5, 0xffe0a8, 0xa9e2c8, 0xc9b8f5, 0xe8735f, 0x4a3d5e, 0xfffaf5, 0x7fc8f8, 0x3f6fa8, 0x8f3f4c];
const POSES = ['sway', 'sway', 'clap', 'wave', 'up'] as const;

interface Person extends Spot { pose: (typeof POSES)[number]; zeal: number; s: number }
interface Group { mesh: THREE.InstancedMesh; arms: THREE.InstancedBufferAttribute; people: Person[] }

function crowdMaterial(map: THREE.Texture | null, pivot: THREE.Vector3) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPivot = { value: pivot };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float _arm;
attribute float _tint;
attribute vec3 aArms; // left raise, right raise, forward swing
uniform vec3 uPivot;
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
      // The seat colour dyes the top only.
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = mix(vec3(1.0), vColor.rgb, _tint);');
  };
  m.customProgramCacheKey = () => 'crowd';
  return m;
}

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
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private sc = new THREE.Vector3();

  constructor(models: THREE.Mesh[], spots: Spot[]) {
    const rows = models.map(() => [] as Person[]);
    spots.forEach((s, i) => rows[(i * 5 + Math.floor(Math.random() * 3)) % models.length]!.push({
      ...s, pose: POSES[Math.floor(Math.random() * POSES.length)]!, zeal: 0.4 + Math.random() * 0.6, s: 0.95 + Math.random() * 0.1,
    }));
    const col = new THREE.Color();
    models.forEach((model, k) => {
      const people = rows[k]!;
      if (!people.length) return;
      const geo = model.geometry;
      const arms = new THREE.InstancedBufferAttribute(new Float32Array(people.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aArms', arms);
      const [x, y, z] = model.userData.pivot as [number, number, number];
      const mesh = new THREE.InstancedMesh(geo, crowdMaterial((model.material as THREE.MeshStandardMaterial).map, new THREE.Vector3(x, y, z)), people.length);
      mesh.frustumCulled = false;
      people.forEach((p, i) => mesh.setColorAt(i, col.setHex(p.top ?? TOPS[Math.floor(Math.random() * TOPS.length)]!)));
      this.group.add(mesh);
      this.groups.push({ mesh, arms, people });
    });
    this.update(0, 0);
  }

  /** excite 0..1: how much the crowd is cheering. */
  update(t: number, excite: number) {
    const { m, q, e, v, sc } = this;
    for (const { mesh, arms, people } of this.groups) {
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
      arms.needsUpdate = true;
    }
  }

  dispose() {
    for (const { mesh } of this.groups) {
      const mat = mesh.material as THREE.MeshLambertMaterial;
      mat.map?.dispose(); mat.dispose(); mesh.geometry.dispose(); mesh.dispose();
    }
  }
}
