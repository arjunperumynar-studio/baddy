/**
 * What both 3D shuttles are made of: the Profile page's and the scrolling home's. The parts and their
 * fine detail (barbs, cord, leather) come from Blender in one small model, shuttle.glb, in centimetres:
 * each feather stands on its foot and the cork hangs below the point where the quills go in.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import url from './shuttle.glb?url';

/** Half angle of the closed shuttle, and where a feather starts and ends, measured from the cone's point. */
export const CLOSED = (21.2 * Math.PI) / 180, START = 3.05, END = 9.45, LENGTH = END - START;
/** The vane starts this far up the quill. */
export const BARE = 0.42;

const PARTS = ['vane', 'quill', 'thread', 'cork', 'band'] as const;
type Part = (typeof PARTS)[number];
interface Maps { map: THREE.Texture; normalMap: THREE.Texture }

/** The shuttle's parts, each caller with its own copy to throw away: a texture belongs to one canvas. */
export class ShuttleParts {
  readonly shape = {} as Record<Part, THREE.BufferGeometry>;
  /** The vane again, wearing the second of the two feather pictures, so neighbours are not twins. */
  readonly vanes: [THREE.BufferGeometry, THREE.BufferGeometry];
  private feather: Maps;
  private leather: Maps;

  constructor(model: THREE.Object3D) {
    const maps = (part: Part): Maps => {
      const m = (model.getObjectByName(part) as THREE.Mesh).material as THREE.MeshStandardMaterial;
      const [map, normalMap] = [m.map!.clone(), m.normalMap!.clone()];
      map.anisotropy = normalMap.anisotropy = 8;
      return { map, normalMap };
    };
    for (const part of PARTS) this.shape[part] = (model.getObjectByName(part) as THREE.Mesh).geometry.clone();
    this.feather = maps('vane');
    this.leather = maps('cork');
    const half = (offset: number) => {
      const g = this.shape.vane.clone(), uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 2 + offset);
      return g;
    };
    this.vanes = [half(0), half(0.5)];
  }

  /** A cream feather. With a dye, the colour climbs barb by barb from its foot up to `level`, 0 to 1. */
  vane(dye = '#ffffff', level = { value: 0 }) {
    const m = new THREE.MeshStandardMaterial({
      ...this.feather, roughness: 0.78, side: THREE.DoubleSide, normalScale: new THREE.Vector2(0.55, 0.55),
      emissive: '#fff1e8', emissiveIntensity: 0,
      // The outline and splits are cut by the picture. Blending as well keeps the soft edge pixels from showing the page through.
      alphaTest: 0.5, alphaToCoverage: true, blending: THREE.CustomBlending, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { dye: { value: new THREE.Color(dye) }, level });
      // The dye's edge follows the barbs, which rise .15 of the vane by the edge of the picture.
      shader.fragmentShader = 'uniform vec3 dye;uniform float level;\n' + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float along = 1. - vMapUv.y - pow(abs(fract(vMapUv.x * 2.) - .5) * 2., 1.25) * .15;
        float jag = fract(sin(floor(along * 165.) * 12.99) * 43758.5) * .025;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * dye, step(along + jag, level * 1.18 - .16));`)
        // Feathers let a little light through, in their own colour.
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * .17;')
        // Bright cream eases towards its limit instead of clipping, so the barbs still show in full light.
        .replace('#include <opaque_fragment>', `vec3 room = vec3(1., .975, .935) - .7;
        outgoingLight = mix(outgoingLight, .7 + room * (1. - exp((.7 - outgoingLight) / room)), step(.7, outgoingLight));
        #include <opaque_fragment>`);
    };
    return m;
  }

  quill() { return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }); }
  thread() { return new THREE.MeshStandardMaterial({ color: '#f1e2d2', roughness: 0.7 }); }
  cork() { return new THREE.MeshStandardMaterial({ ...this.leather, color: '#4a3c5d', roughness: 0.45, normalScale: new THREE.Vector2(0.6, 0.6) }); }
  band() { return new THREE.MeshStandardMaterial({ color: '#ffb3a7', roughness: 0.5 }); }

  dispose() {
    for (const g of [...Object.values(this.shape), ...this.vanes]) g.dispose();
    for (const t of [...Object.values(this.feather), ...Object.values(this.leather)] as THREE.Texture[]) t.dispose();
  }
}

let model: Promise<THREE.Object3D> | null = null;
/** Fetches the model once; a failed try can be made again. */
export async function loadShuttle() {
  model ??= new GLTFLoader().loadAsync(url).then((g) => g.scene);
  try { return new ShuttleParts(await model); } catch (e) { model = null; throw e; }
}
