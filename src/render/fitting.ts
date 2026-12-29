/**
 * The shop's player: your character on a see-through canvas of their own, over the item's name. One finger
 * (or a mouse) turns them, two fingers (or the wheel) zoom, and a double tap goes back to the start.
 */
import * as THREE from 'three';
import { loadAthlete, type Athlete } from './athlete';
import type { AthleteId } from './style';
import type { Outfit } from './outfit';

const { clamp, lerp } = THREE.MathUtils;
/** Turned a little from facing you. */
const START = Math.PI + 0.35;
const CLOSEST = 2.6, TURN = 0.0105;
/** Metres from the floor to the top of the racket, and the least the canvas shows from top to bottom. */
const PLAYER = 1.86, ROOM = 2.72;
/** Pixels kept under the feet. */
const FLOOR = 42;

interface Options {
  /** Jump instead of moving (reduced motion). */
  still: () => boolean;
  /** How much of the canvas's top the stats take, in pixels. */
  above: () => number;
  /** They have been turned or zoomed, so the hint has done its job. */
  used: () => void;
  close: (zoomed: boolean) => void;
}

export class Fitting {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(20, 1, 0.1, 60);
  private athlete: Athlete | null = null;
  private outfit: Outfit = {};
  private yaw = START;
  private spin = 0;
  private zoom = 1;
  private look = 1;
  /** Where a reset is heading, or null. */
  private goal: { yaw: number | null; zoom: number; look: number } | null = null;
  private room = ROOM;
  private middle = 1;
  private height = 1;
  private fingers = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; y: number } | null = null;
  private moved = 0;
  private lastTap = 0;
  private dirty = true;
  private raf = 0;
  private last = 0;
  private gone = false;
  private off = new AbortController();
  private resized = new ResizeObserver(() => this.resize());

  /** Throws if the device can't draw 3D: the caller shows the page without it. */
  constructor(private canvas: HTMLCanvasElement, private opts: Options) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.85;
    this.scene.add(new THREE.HemisphereLight(0xfffaf5, 0xf0dfe0, 2));
    for (const [color, power, x, y, z] of [[0xfff1e2, 1.9, -1.8, 2.4, 5], [0xffffff, 1.3, 2.5, 3, -4]] as const) {
      const d = new THREE.DirectionalLight(color, power);
      d.position.set(x, y, z);
      this.scene.add(d);
    }
    const on = { signal: this.off.signal };
    canvas.addEventListener('pointerdown', this.down, on);
    canvas.addEventListener('pointermove', this.move, on);
    canvas.addEventListener('pointerup', this.up, on);
    canvas.addEventListener('pointercancel', this.up, on);
    canvas.addEventListener('wheel', this.wheel, { ...on, passive: false });
    canvas.addEventListener('keydown', this.key, on);
    this.resized.observe(canvas);
    this.resize();
  }

  async load(id: AthleteId) {
    const athlete = await loadAthlete(id, false);
    if (this.gone) { athlete.dispose(); return; }
    this.athlete = athlete;
    athlete.shadow.material = softShadow();
    athlete.shadow.scale.setScalar(1.7);
    athlete.wear(this.outfit);
    this.scene.add(athlete.root);
    this.raf = requestAnimationFrame(this.tick);
  }

  wear(outfit: Outfit) { this.outfit = outfit; this.athlete?.wear(outfit); this.dirty = true; }

  /** Back to the whole player, still facing the same way. */
  stepBack() { this.goal = { yaw: null, zoom: 1, look: this.middle }; }
  private reset() { this.spin = 0; this.goal = { yaw: START + Math.round((this.yaw - START) / (2 * Math.PI)) * 2 * Math.PI, zoom: 1, look: this.middle }; }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.off.abort(); this.resized.disconnect();
    if (this.athlete) { (this.athlete.shadow.material as THREE.MeshBasicMaterial).map?.dispose(); this.athlete.dispose(); }
    this.renderer.dispose();
    // Phones allow only a few 3D canvases, so give this one back at once.
    this.renderer.forceContextLoss();
  }

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // On a short screen they are drawn smaller, so the racket stays under the stats.
    this.room = Math.max(ROOM, (PLAYER * h) / Math.max(120, h - FLOOR - this.opts.above()), (1.5 * h) / w);
    this.height = h;
    this.middle = (0.5 - FLOOR / h) * this.room;
    if (this.zoom === 1) this.look = this.middle; else this.look = this.within(this.look, this.zoom);
    this.goal = null;
    this.draw();
  }

  /** Metres from the top of the canvas to the bottom. */
  private shown(zoom = this.zoom) { return this.room / zoom; }
  /** Closer up, the view may slide from the shoes to the racket. At full size it stays put. */
  private within(look: number, zoom: number) {
    const t = clamp((zoom - 1) / 0.5, 0, 1);
    return clamp(look, lerp(this.middle, 0.25, t), lerp(this.middle, 1.75, t));
  }
  /** Zooms about a height on the canvas, so what is under the fingers stays there. */
  private zoomAt(to: number, y: number) {
    const zoom = clamp(to, 1, CLOSEST), off = 0.5 - y / this.height, at = this.look + off * this.shown();
    this.look = this.within(at - off * this.shown(zoom), zoom);
    this.zoom = zoom; this.goal = null;
    this.touched();
  }
  private touched() { this.dirty = true; this.opts.used(); }

  private spot(e: PointerEvent | WheelEvent) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  private span() { const [a, b] = [...this.fingers.values()]; return { d: Math.hypot(a!.x - b!.x, a!.y - b!.y), y: (a!.y + b!.y) / 2 }; }

  private down = (e: PointerEvent) => {
    this.canvas.setPointerCapture(e.pointerId);
    this.fingers.set(e.pointerId, this.spot(e));
    this.spin = 0; this.goal = null;
    if (this.fingers.size === 1) this.moved = 0; else { this.moved = 99; this.pinch = this.span(); }
  };
  private move = (e: PointerEvent) => {
    const was = this.fingers.get(e.pointerId);
    if (!was) return;
    const now = this.spot(e), dx = now.x - was.x, dy = now.y - was.y;
    this.fingers.set(e.pointerId, now);
    if (this.fingers.size === 1) {
      this.moved += Math.hypot(dx, dy);
      if (this.moved < 5) return;
      this.yaw += dx * TURN; this.spin = lerp(this.spin, dx * TURN * 60, 0.5);
      this.look = this.within(this.look + (dy / this.height) * this.shown(), this.zoom);
      this.touched();
    } else if (this.fingers.size === 2 && this.pinch) {
      const p = this.span(), by = p.y - this.pinch.y;
      this.zoomAt((this.zoom * p.d) / Math.max(1, this.pinch.d), p.y);
      this.look = this.within(this.look + (by / this.height) * this.shown(), this.zoom);
      this.pinch = p;
    }
  };
  private up = (e: PointerEvent) => {
    if (!this.fingers.delete(e.pointerId)) return;
    this.pinch = this.fingers.size === 2 ? this.span() : null;
    if (e.type === 'pointerup' && this.moved < 5) {
      if (e.timeStamp - this.lastTap < 320) this.reset();
      this.lastTap = e.timeStamp;
    }
    if (this.fingers.size) this.spin = 0;
  };
  private wheel = (e: WheelEvent) => { e.preventDefault(); this.zoomAt(this.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0014)), this.spot(e).y); };
  private key = (e: KeyboardEvent) => {
    const turn = { ArrowLeft: -0.3, ArrowRight: 0.3 }[e.key], zoom = { '+': 1.2, '=': 1.2, '-': 1 / 1.2 }[e.key];
    if (turn) { this.yaw += turn; this.touched(); } else if (zoom) this.zoomAt(this.zoom * zoom, this.height * 0.55); else if (e.key === '0') this.reset(); else return;
    e.preventDefault();
  };

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60, still = this.opts.still(), g = this.goal;
    this.last = now;
    if (g) {
      const k = still ? 1 : 1 - Math.exp(-dt * 10);
      if (g.yaw !== null) this.yaw += (g.yaw - this.yaw) * k;
      this.zoom += (g.zoom - this.zoom) * k; this.look += (g.look - this.look) * k;
      if (Math.abs(g.zoom - this.zoom) + Math.abs(g.look - this.look) + Math.abs((g.yaw ?? this.yaw) - this.yaw) < 2e-3) {
        this.zoom = g.zoom; this.look = g.look; this.yaw = g.yaw ?? this.yaw; this.goal = null;
      }
      this.dirty = true;
    }
    if (this.fingers.size) this.spin *= Math.exp(-dt * 6);
    else if (Math.abs(this.spin) > 0.02) { if (still) this.spin = 0; this.yaw += this.spin * dt; this.spin *= Math.exp(-dt * 3.2); this.dirty = true; }
    if (!still) { this.athlete!.stand(dt); this.dirty = true; }
    if (this.dirty) this.draw();
  };

  private draw() {
    this.dirty = false;
    if (!this.athlete) return;
    this.athlete.root.rotation.y = this.yaw;
    const far = this.shown() / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    this.camera.position.set(0, this.look + far * 0.06, far);
    this.camera.lookAt(0, this.look, 0);
    this.camera.updateProjectionMatrix();
    this.opts.close(this.zoom > 1.35);
    this.renderer.render(this.scene, this.camera);
  }
}

function softShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, fade = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  fade.addColorStop(0, 'rgba(59,47,74,.42)'); fade.addColorStop(0.5, 'rgba(59,47,74,.16)'); fade.addColorStop(1, 'rgba(59,47,74,0)');
  g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
}
