/**
 * The profile page's shuttle: 16 feathers, two for each of 8 shots, dyed from the bottom up by how
 * often the shot is played. A cone can unroll flat without stretching, so the whole shape is laid out
 * by one number, the cone's half angle: 21 degrees is a shuttle and 90 is an open fan. It has its own
 * small canvas, which goes with the page.
 */
import * as THREE from 'three';
import { BARE, CLOSED, END, LENGTH, START, type ShuttleParts } from './feather';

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
/** Seconds to open or close. */
const TURN = 0.9;
const { clamp, lerp } = THREE.MathUtils;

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
  constructor(private canvas: HTMLCanvasElement, private parts: ShuttleParts, private opts: Options) {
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
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose(); });
    this.parts.dispose();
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
    const { shape, vanes } = this.parts, quillMat = this.parts.quill(), threadMat = this.parts.thread();
    this.opts.shots.forEach((s, shot) => {
      // Any dye at all shows, however small the share.
      const dye = this.parts.vane(s.color, { value: s.fill > 0 ? Math.max(0.06, s.fill) : 0 });
      this.dyes.push(dye);
      for (const j of [0, 1]) {
        const group = new THREE.Group(), v = new THREE.Mesh(vanes[j]!, dye), q = new THREE.Mesh(shape.quill, quillMat), t = new THREE.Mesh(shape.thread, threadMat);
        group.matrixAutoUpdate = false;
        v.position.y = LENGTH * BARE;
        // Turned a little, so each feather tucks behind the next like a real one.
        v.rotation.y = 0.17;
        v.castShadow = v.receiveShadow = q.castShadow = q.receiveShadow = t.receiveShadow = true;
        v.userData.shot = shot;
        group.add(v, q, t);
        this.vanes.push(v);
        this.body.add(group);
        this.feathers.push({ group, shot, angle: (shot * 2 + j - 7.5) * STEP });
      }
    });
    const cork = new THREE.Mesh(shape.cork, this.parts.cork()), band = new THREE.Mesh(shape.band, this.parts.band());
    cork.castShadow = cork.receiveShadow = band.receiveShadow = true;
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
    // The cork's sockets stay with their quills.
    this.cork.rotation.y = (this.spin + STEP / 2) * (1 - t);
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
