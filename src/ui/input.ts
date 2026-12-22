/**
 * Touch controls: the screen is split into two invisible halves. One half is a floating joystick
 * (touch anywhere, drag to run, double-tap to dash home), the other reads swipes as shots.
 * Mouse drags work the same way, and WASD or the arrow keys move on a keyboard.
 */
import { readSwipe, type Stroke, type Swipe } from '../sim/shots';

/** Movement sensitivity, 1 (gentle) to 5 (twitchy). 3 is the default. */
export type Sensitivity = 1 | 2 | 3 | 4 | 5;
export const DEFAULT_SENSITIVITY: Sensitivity = 3;
export const isSensitivity = (v: unknown): v is Sensitivity => v === 1 || v === 2 || v === 3 || v === 4 || v === 5;

/** Thumb travel to full speed at each level, as a share of the screen's short side. */
const STICK_RADIUS: Record<Sensitivity, number> = { 1: 0.176, 2: 0.138, 3: 0.11, 4: 0.086, 5: 0.066 };
/** Dead zone, same units. The same size at every level, so a resting thumb never drifts. */
const DEAD_ZONE = 0.0132;

/** Joystick radius in pixels. `unit` is the screen's short side. */
export const stickRadius = (level: Sensitivity, unit: number) => STICK_RADIUS[level] * unit;

/** Turn a thumb drag (pixels) into a run direction of length 0..1. Top speed is the same at every level. */
export function readStick(dx: number, dy: number, level: Sensitivity, unit: number): { x: number; y: number } {
  const d = Math.hypot(dx, dy);
  if (d < DEAD_ZONE * unit) return { x: 0, y: 0 };
  const r = Math.max(d, stickRadius(level, unit));
  return { x: dx / r, y: dy / r };
}

export interface InputHandlers {
  move(x: number, z: number): void;
  dash(): void;
  /** ageMs: how long ago the swing started (the stroke first moved), for timing. */
  swipe(s: Swipe, ageMs: number): void;
  /** The swipe so far, for the landing preview; null when the finger lifts. */
  drafting(s: Swipe | null): void;
  /** Pinch or wheel: multiply the camera distance by this. */
  zoom(factor: number): void;
}

export class Input {
  lefty = false;
  sensitivity: Sensitivity = DEFAULT_SENSITIVITY;
  joy: { cx: number; cy: number; x: number; y: number } | null = null;
  stroke: Stroke[] | null = null;
  private joyId: number | null = null;
  private swipeId: number | null = null;
  private swingStart = 0;
  private lastTap = 0;
  private keys = new Set<string>();
  private down0 = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>();
  private pinch: { a: number; b: number; d: number } | null = null;

  constructor(private el: HTMLElement, private h: InputHandlers) {
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.moveEv(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.up(e, true));
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.h.zoom(e.deltaY > 0 ? 1.06 : 1 / 1.06); }, { passive: false });
    window.addEventListener('keydown', (e) => { this.keys.add(e.key.toLowerCase()); this.keyMove(); });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.key.toLowerCase()); this.keyMove(); });
    window.addEventListener('blur', () => { this.keys.clear(); this.keyMove(); });
  }

  private unit() { return Math.min(innerWidth, innerHeight); }
  private isMoveSide(x: number) { return (x < innerWidth / 2) !== this.lefty; }

  private down(e: PointerEvent) {
    e.preventDefault();
    this.el.setPointerCapture?.(e.pointerId);
    const now = performance.now();
    // Two fingers landing together, before either has moved, is a pinch to zoom, not play.
    if (this.down0.size === 1) {
      const [id, first] = [...this.down0][0]!;
      const still = Math.hypot(first.x - first.sx, first.y - first.sy) < 12;
      if (now - first.t < 220 && still) {
        this.down0.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: now });
        this.joyId = null; this.joy = null; this.h.move(0, 0);
        this.swipeId = null; this.stroke = null; this.h.drafting(null);
        this.pinch = { a: id, b: e.pointerId, d: Math.hypot(e.clientX - first.x, e.clientY - first.y) };
        return;
      }
    }
    this.down0.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: now });
    if (this.isMoveSide(e.clientX)) {
      if (this.joyId !== null) return;
      const now = performance.now();
      if (now - this.lastTap < 300) this.h.dash();
      this.lastTap = now;
      this.joyId = e.pointerId;
      this.joy = { cx: e.clientX, cy: e.clientY, x: e.clientX, y: e.clientY };
    } else {
      if (this.swipeId !== null) return;
      this.swipeId = e.pointerId;
      this.stroke = [{ t: performance.now(), x: e.clientX, y: e.clientY }];
      this.swingStart = 0;
    }
  }

  private moveEv(e: PointerEvent) {
    const d0 = this.down0.get(e.pointerId);
    if (d0) { d0.x = e.clientX; d0.y = e.clientY; }
    if (this.pinch) {
      const a = this.down0.get(this.pinch.a), b = this.down0.get(this.pinch.b);
      if (a && b) {
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > 10 && this.pinch.d > 10) this.h.zoom(this.pinch.d / d);
        this.pinch.d = d;
      }
      return;
    }
    if (e.pointerId === this.joyId && this.joy) {
      this.joy.x = e.clientX; this.joy.y = e.clientY;
      const m = readStick(this.joy.x - this.joy.cx, this.joy.y - this.joy.cy, this.sensitivity, this.unit());
      this.h.move(m.x, m.y);
    } else if (e.pointerId === this.swipeId && this.stroke) {
      this.stroke.push({ t: performance.now(), x: e.clientX, y: e.clientY });
      if (this.stroke.length > 60) this.stroke.splice(1, 1);
      // The swing counts from the moment the finger starts to travel, not from when it lifts.
      const a = this.stroke[0]!;
      if (!this.swingStart && Math.hypot(e.clientX - a.x, e.clientY - a.y) > this.unit() * 0.04) this.swingStart = performance.now();
      this.h.drafting(readSwipe(this.stroke, this.unit()));
    }
  }

  private up(e: PointerEvent, cancel = false) {
    this.down0.delete(e.pointerId);
    if (this.pinch) {
      if (e.pointerId === this.pinch.a || e.pointerId === this.pinch.b) this.pinch = null;
      return;
    }
    if (e.pointerId === this.joyId) {
      this.joyId = null; this.joy = null; this.h.move(0, 0);
    } else if (e.pointerId === this.swipeId && this.stroke) {
      this.stroke.push({ t: performance.now(), x: e.clientX, y: e.clientY });
      const s = cancel ? null : readSwipe(this.stroke, this.unit());
      const age = this.swingStart ? performance.now() - this.swingStart : 0;
      this.swipeId = null; this.stroke = null;
      this.h.drafting(null);
      if (s) this.h.swipe(s, age);
    }
  }

  private keyMove() {
    if (this.joy) return;
    const k = this.keys;
    const x = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    const z = (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0);
    const len = Math.hypot(x, z) || 1;
    this.h.move(x / len, z / len);
  }
}
