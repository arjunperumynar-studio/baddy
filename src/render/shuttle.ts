/**
 * The profile page's shuttle: 16 feathers, two for each of 8 shots, dyed from the bottom up by how
 * often the shot is played. A cone can unroll flat without stretching, so the whole shape is laid out
 * by one number, the cone's half angle: 21 degrees is a shuttle and 90 is an open fan. It has its own
 * small canvas, which goes with the page.
 */
import * as THREE from 'three';

export interface Feathers { color: string; /** 0 to 1: how much of the feather is dyed. */ fill: number }
interface Options {
  shots: Feathers[];
  pick: number;
  open: boolean;
  /** Jump instead of moving (reduced motion). */
  still: () => boolean;
  onPick: (shot: number) => void;
}

const COUNT = 16, STEP = (2 * Math.PI) / COUNT;
/** Half angle of the closed shuttle, and where a feather starts and ends, measured from the cone's point. */
const CLOSED = (21.2 * Math.PI) / 180, START = 3.05, END = 9.45, LENGTH = END - START;
/** The vane starts this far up the quill. */
const BARE = 0.42;
/** Seconds to open or close. */
const TURN = 0.9;
const { clamp, lerp } = THREE.MathUtils;

/** Half the vane's width, from its foot (0) to its tip (1). */
function halfWidth(v: number) {
  const tip = v > 0.86 ? Math.sqrt(Math.max(0, 1 - ((v - 0.86) / 0.14) ** 2 * 0.93)) : 1;
  return 0.71 * Math.min(1, v / 0.16) ** 0.55 * (0.84 + 0.16 * v) * tip;
}

function vaneGeometry() {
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

/** A cream feather dyed up to `fill`, with barbs running up and out from the quill. */
function vaneTexture({ color, fill }: Feathers, seed: number) {
  const W = 256, H = 768, rise = 60, cream = '#fffaf3';
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.fillStyle = cream; x.fillRect(0, 0, W, H);
  // Any dye at all shows, however small the share.
  const top = fill > 0 ? H * (1 - Math.max(0.06, fill)) : H * 2;
  for (const d of [-1, 1]) for (let y = -10; y < H + rise + 10; y += 3) {
    const dyed = y > top + rnd() * 10 - 5;
    x.strokeStyle = dyed ? color : cream; x.lineWidth = 4.5; x.globalAlpha = 1;
    x.beginPath(); x.moveTo(W / 2, y); x.quadraticCurveTo(W / 2 + d * 60, y - rise * 0.35, W / 2 + (d * W) / 2, y - rise); x.stroke();
    x.strokeStyle = '#3b2f4a'; x.lineWidth = 1; x.globalAlpha = dyed ? 0.05 + rnd() * 0.1 : 0.02 + rnd() * 0.07; x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** The spin that brings a shot's two feathers to the front. */
const facing = (shot: number) => (7 - shot * 2) * STEP;
/** The same angle, by the shortest way round from `from`. */
const nearest = (angle: number, from: number) => angle + Math.round((from - angle) / (2 * Math.PI)) * 2 * Math.PI;

export class ShuttleView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(24, 1, 1, 100);
  private sky = new THREE.HemisphereLight('#ffffff', '#ffe3da', 2.6);
  private body = new THREE.Group();
  private cork = new THREE.Group();
  private feathers: { group: THREE.Group; shot: number; angle: number }[] = [];
  private vanes: THREE.Mesh[] = [];
  private dyes: THREE.MeshStandardMaterial[] = [];
  /** How far each shot's feathers stand out, 0 to 1: the chosen one's do. */
  private lift: number[];
  private pick: number;
  private open: boolean;
  /** 0 closed, 1 open. */
  private turn: number;
  private spin: number;
  private goal: number;
  private raf = 0;
  private last = 0;
  private drag: { id: number; x: number; y: number; spin: number; moved: number; width: number } | null = null;
  private off = new AbortController();
  private resized: ResizeObserver;

  /** Throws if the device can't draw 3D: the caller shows the page without it. */
  constructor(private canvas: HTMLCanvasElement, private opts: Options) {
    this.pick = opts.pick; this.open = opts.open;
    this.turn = opts.open ? 1 : 0;
    this.spin = this.goal = facing(opts.pick);
    this.lift = opts.shots.map((_, i) => (i === opts.pick ? 1 : 0));

    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.camera.position.z = 31;
    this.light();
    this.build();

    const on = { signal: this.off.signal };
    canvas.addEventListener('pointerdown', this.down, on);
    canvas.addEventListener('pointermove', this.move, on);
    canvas.addEventListener('pointerup', this.up, on);
    canvas.addEventListener('pointercancel', this.up, on);
    this.resized = new ResizeObserver(() => this.resize());
    this.resized.observe(canvas);
    this.resize();
  }

  select(shot: number) { this.pick = shot; this.goal = nearest(facing(shot), this.spin); this.wake(); }
  setOpen(open: boolean) { this.open = open; this.spin = nearest(this.spin, 0); this.goal = nearest(facing(this.pick), this.spin); this.wake(); }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.off.abort(); this.resized.disconnect();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      (o.geometry as THREE.BufferGeometry).dispose();
      const m = o.material as THREE.MeshStandardMaterial;
      m.map?.dispose(); m.dispose();
    });
    this.renderer.dispose();
    // Phones allow only a few 3D canvases, so give this one back at once.
    this.renderer.forceContextLoss();
  }

  private light() {
    const sun = new THREE.DirectionalLight('#fff6ea', 1.35), fill = new THREE.DirectionalLight('#ffffff', 0.55);
    sun.position.set(-7, 12, 14); fill.position.set(3, -4, 16);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 50 });
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 5; sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
    this.scene.add(this.sky, sun, fill, this.body);
  }

  private build() {
    const vane = vaneGeometry();
    const quill = new THREE.CylinderGeometry(0.035, 0.075, LENGTH * 0.985, 8).translate(0, (LENGTH * 0.985) / 2, 0);
    const quillMat = new THREE.MeshStandardMaterial({ color: '#dcc3ac', roughness: 0.5 });
    const threadMat = new THREE.MeshStandardMaterial({ color: '#ead7c6', roughness: 0.8 });
    // Two rings of thread tie the quills. Each feather carries its own piece, so they part with the cone.
    const threads = [0.95, 1.75].map((up) => {
      const width = (START + up) * STEP * Math.sin(CLOSED) * 1.04;
      return new THREE.CylinderGeometry(0.055, 0.055, width, 6).rotateZ(Math.PI / 2).translate(0, up, 0.03);
    });
    this.opts.shots.forEach((s, shot) => {
      const dye = new THREE.MeshStandardMaterial({ map: vaneTexture(s, 11 + shot * 97), roughness: 0.82, side: THREE.DoubleSide, emissive: '#fff1e8', emissiveIntensity: 0 });
      this.dyes.push(dye);
      for (const j of [0, 1]) {
        const group = new THREE.Group(), v = new THREE.Mesh(vane, dye), q = new THREE.Mesh(quill, quillMat);
        group.matrixAutoUpdate = false;
        v.position.y = LENGTH * BARE;
        // Turned a little, so each feather tucks behind the next like a real one.
        v.rotation.y = 0.17;
        v.castShadow = v.receiveShadow = q.castShadow = true;
        v.userData.shot = shot;
        group.add(v, q, ...threads.map((t) => new THREE.Mesh(t, threadMat)));
        this.vanes.push(v);
        this.body.add(group);
        this.feathers.push({ group, shot, angle: (shot * 2 + j - 7.5) * STEP });
      }
    });
    const outline: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) { const a = (i / 32) * Math.PI; outline.push(new THREE.Vector2(Math.sin(a) * 1.3, -1.05 - Math.cos(a) * 1.25)); }
    outline.push(new THREE.Vector2(1.27, 0.12), new THREE.Vector2(1.16, 0.24), new THREE.Vector2(0, 0.24));
    const cork = new THREE.Mesh(new THREE.LatheGeometry(outline, 48), new THREE.MeshStandardMaterial({ color: '#4a3c5d', roughness: 0.5 }));
    cork.castShadow = cork.receiveShadow = true;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.315, 1.315, 0.3, 48, 1, true), new THREE.MeshStandardMaterial({ color: '#ffb3a7', roughness: 0.6 }));
    band.position.y = -0.25;
    this.cork.add(cork, band);
    this.body.add(this.cork);
  }

  private pose() {
    const t = THREE.MathUtils.smoothstep(this.turn, 0, 1), cone = lerp(CLOSED, Math.PI / 2, t);
    // Opening the cone narrows the angle between feathers by just enough to keep their spacing.
    const narrow = Math.sin(CLOSED) / Math.sin(cone);
    const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), m = new THREE.Matrix4();
    for (const { group, shot, angle } of this.feathers) {
      const round = (angle + this.spin * (1 - t)) * narrow, lean = cone + this.lift[shot]! * 0.085 * (1 - t);
      const s = Math.sin(round), c = Math.cos(round), out = START + this.lift[shot]! * 0.35 * t;
      x.set(c, 0, -s);
      y.set(s * Math.sin(lean), Math.cos(lean), c * Math.sin(lean));
      z.set(s * Math.cos(lean), -Math.sin(lean), c * Math.cos(lean));
      m.makeBasis(x, y, z).setPosition(s * Math.sin(cone) * out, Math.cos(cone) * out, c * Math.sin(cone) * out);
      group.matrix.copy(m);
      group.matrixWorldNeedsUpdate = true;
    }
    // The shots you are not looking at fade a little towards cream.
    this.dyes.forEach((d, i) => { d.color.setScalar(lerp(0.8, 1, this.lift[i]!)); d.emissiveIntensity = lerp(0.2, 0, this.lift[i]!); });
    this.sky.intensity = lerp(2.65, 2.15, t);
    this.cork.position.y = Math.cos(cone) * START;
    const b = this.body;
    b.rotation.set(lerp(0.62, -Math.PI / 2, t), 0, lerp(-0.16, 0, t));
    b.scale.setScalar(lerp(1.03, 0.66, t));
    // Closed, the shuttle's middle sits in the middle of the frame. Open, the cork sits low, as in the mark.
    const middle = new THREE.Vector3(0, ((START + END) / 2) * Math.cos(CLOSED) - 0.9, 0).multiplyScalar((1 - t) * b.scale.x).applyEuler(b.rotation);
    b.position.set(-middle.x * (1 - t), -middle.y * (1 - t) - 3.4 * t, 0);
  }

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 3));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw();
  }
  private draw() { this.pose(); this.renderer.render(this.scene, this.camera); }

  /** Draws only while something is moving. */
  private wake() { if (!this.raf) this.raf = requestAnimationFrame(this.tick); }
  private tick = (now: number) => {
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60, jump = this.opts.still();
    this.raf = 0; this.last = now;
    const end = this.open ? 1 : 0, k = jump ? 1 : 1 - Math.exp(-dt * 9);
    this.turn = jump ? end : this.turn + clamp(end - this.turn, -dt / TURN, dt / TURN);
    if (!this.drag) this.spin += (this.goal - this.spin) * k;
    this.lift = this.lift.map((v, i) => v + ((i === this.pick ? 1 : 0) - v) * k);
    this.draw();
    const settled = !this.drag && this.turn === end && Math.abs(this.goal - this.spin) < 1e-3 && this.lift.every((v, i) => Math.abs(v - (i === this.pick ? 1 : 0)) < 2e-3);
    if (settled) this.last = 0; else this.wake();
  };

  private down = (e: PointerEvent) => {
    if (!e.isPrimary) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, spin: this.spin, moved: 0, width: this.canvas.clientWidth };
    this.canvas.setPointerCapture(e.pointerId);
  };
  private move = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    d.moved = Math.max(d.moved, Math.hypot(dx, e.clientY - d.y));
    if (this.open || d.moved < 6) return;
    this.spin = this.goal = d.spin + (dx / d.width) * 5;
    const front = this.front();
    if (front !== this.pick) { this.pick = front; this.opts.onPick(front); }
    this.wake();
  };
  private up = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    const shot = d.moved < 6 && e.type === 'pointerup' ? this.at(e) : null;
    if (shot !== null) { this.select(shot); this.opts.onPick(shot); } else this.goal = nearest(facing(this.pick), this.spin);
    this.wake();
  };
  /** The shot nearest the front. */
  private front() {
    const away = (i: number) => Math.abs(nearest(facing(i), this.spin) - this.spin);
    return this.opts.shots.reduce((best, _, i) => (away(i) < away(best) ? i : best), 0);
  }
  /** The shot whose feather is under a tap. */
  private at(e: PointerEvent): number | null {
    const r = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
    return (ray.intersectObjects(this.vanes)[0]?.object.userData.shot as number | undefined) ?? null;
  }
}

/** Where the open fan's labels go, in the canvas's own terms: across from its middle and down from its top, in canvas heights. */
export function fanLabel(shot: number): { x: number; y: number } {
  const a = (shot * 2 - 7) * STEP * Math.sin(CLOSED), r = 189 / 330;
  return { x: Math.sin(a) * r, y: 250 / 330 - Math.cos(a) * r };
}
