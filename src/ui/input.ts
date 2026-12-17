/**
 * Touch controls: the screen is split into two invisible halves. One half is a floating joystick
 * (touch anywhere, drag to run, double-tap to dash home), the other reads swipes as shots.
 * Mouse drags work the same way, and WASD or the arrow keys move on a keyboard.
 */
import { readSwipe, type Stroke, type Swipe } from '../sim/shots';

export interface InputHandlers {
  move(x: number, z: number): void;
  dash(): void;
  /** ageMs: how long ago the swing started (the stroke first moved), for timing. */
  swipe(s: Swipe, ageMs: number): void;
  /** The swipe so far, for the landing preview; null when the finger lifts. */
  drafting(s: Swipe | null): void;
}

export class Input {
  lefty = false;
  joy: { cx: number; cy: number; x: number; y: number } | null = null;
  stroke: Stroke[] | null = null;
  private joyId: number | null = null;
  private swipeId: number | null = null;
  private swingStart = 0;
  private lastTap = 0;
  private keys = new Set<string>();

  constructor(private el: HTMLElement, private h: InputHandlers) {
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.moveEv(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.up(e, true));
    window.addEventListener('keydown', (e) => { this.keys.add(e.key.toLowerCase()); this.keyMove(); });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.key.toLowerCase()); this.keyMove(); });
    window.addEventListener('blur', () => { this.keys.clear(); this.keyMove(); });
  }

  private unit() { return Math.min(innerWidth, innerHeight); }
  private isMoveSide(x: number) { return (x < innerWidth / 2) !== this.lefty; }

  private down(e: PointerEvent) {
    e.preventDefault();
    this.el.setPointerCapture?.(e.pointerId);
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
    if (e.pointerId === this.joyId && this.joy) {
      this.joy.x = e.clientX; this.joy.y = e.clientY;
      const R = this.unit() * 0.11;
      let dx = (this.joy.x - this.joy.cx) / R, dy = (this.joy.y - this.joy.cy) / R;
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      // A small dead zone so a resting thumb doesn't drift.
      if (len < 0.12) { dx = 0; dy = 0; }
      this.h.move(dx, dy);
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
