/** The shape both 3D shuttles share: the Profile page's and the scrolling home's. In centimetres. */
import * as THREE from 'three';

/** Half angle of the closed shuttle, and where a feather starts and ends, measured from the cone's point. */
export const CLOSED = (21.2 * Math.PI) / 180, START = 3.05, END = 9.45, LENGTH = END - START;
/** The vane starts this far up the quill. */
export const BARE = 0.42;

/** Half the vane's width, from its foot (0) to its tip (1). */
function halfWidth(v: number) {
  const tip = v > 0.86 ? Math.sqrt(Math.max(0, 1 - ((v - 0.86) / 0.14) ** 2 * 0.93)) : 1;
  return 0.71 * Math.min(1, v / 0.16) ** 0.55 * (0.84 + 0.16 * v) * tip;
}

/** One vane, standing on its foot: cupped across, bowed along, with a rounded tip. */
export function vaneGeometry() {
  const rows = 48, cols = 8, height = LENGTH * (1 - BARE);
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const v = r / rows, u = (c / cols) * 2 - 1, w = halfWidth(v);
    pos.push(u * w, v * height, -0.12 * u * u * w - 0.1 * v * v + 0.02);
    uv.push(0.5 + (u * w) / 1.6, v);
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = r * (cols + 1) + c, b = a + cols + 1;
    index.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
