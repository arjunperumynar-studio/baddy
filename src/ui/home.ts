/**
 * The scrolling home: big words over a 3D shuttle that tumbles as you move between them. The words are
 * a real scroller covering the screen, so a swipe anywhere moves them with the phone's own feel. Turning
 * the shuttle with a sideways drag moves them too.
 */
import type { ShuttleHome, Rest } from '../render/shuttleHome';

export type HomeId = 'play' | 'player' | 'match' | 'profile' | 'settings';
/** What home offers, top to bottom. A new page (a shop, say) is one more entry here. */
export const HOME_OPTIONS: ({ id: HomeId; name: string } & Rest)[] = [
  { id: 'play', name: 'Play', bg: '#ffb3a7', feather: '#ee6a55', lie: [0.62, -0.5], face: 0 },
  { id: 'player', name: 'Player', bg: '#c9b8f5', feather: '#7d63d6', lie: [1.4, 0.12], face: Math.PI },
  { id: 'match', name: 'Match', bg: '#a5e2c8', feather: '#1f9a6c', lie: [0.22, -1.12], face: 0 },
  { id: 'profile', name: 'Profile', bg: '#fff0e6', feather: '#6a5580', lie: [0.35, 2.55], face: 0 },
  { id: 'settings', name: 'Settings', bg: '#ffdf94', feather: '#e09412', lie: [-1.02, 0.42], face: 0 },
];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
/** Seconds before the first hint, between hints, and how long one takes. */
const HINT_AFTER = 2.2, HINT_EVERY = 4.5, HINT = 1.1;

/**
 * How far the list lifts by itself, in options, `wait` seconds before (or, below zero, into) a hint.
 * It hints that there is more below, until the first scroll.
 */
export const hintLift = (wait: number) => (wait < 0 && wait > -HINT ? Math.sin((Math.PI * -wait) / HINT) ** 2 * 0.2 : 0);

/** Sideways pixels that turn the shuttle on by one option. */
const TURN = 130;
/** Where a drag let go at `at`, moving at `speed` options a second, comes to rest: a flick carries it one further. */
export const landing = (at: number, speed: number, last: number) => clamp(Math.round(at + clamp(speed * 0.15, -0.6, 0.6)), 0, last);

interface Hooks {
  /** A tap on an option, before the shuttle has moved: the moment a browser will allow sound. */
  tap: () => void;
  open: (id: HomeId) => void;
  /** The scroll passed on to another option. */
  passed: () => void;
}

export class HomeScroller {
  private list: HTMLElement;
  private rows: HTMLButtonElement[];
  private dots: HTMLElement[];
  private next: HTMLButtonElement;
  private rowHeight = 1;
  private scrolled = 0;
  private current = 0;
  private busy = false;
  private moved = false;
  private wait = HINT_AFTER;
  private lift = 0;
  /** Where a sideways drag is coming to rest. */
  private target = 0;

  constructor(root: HTMLElement, private shuttle: ShuttleHome, private hooks: Hooks) {
    const el = (tag: string, text = '') => { const e = document.createElement(tag); e.textContent = text; return e; };
    this.list = root.querySelector<HTMLElement>('.home-list')!;
    this.next = root.querySelector<HTMLButtonElement>('.home-next')!;
    this.rows = HOME_OPTIONS.map((o, i) => {
      const b = document.createElement('button');
      b.append(el('b', o.name), el('span'));
      b.addEventListener('click', () => this.choose(i));
      b.addEventListener('focus', () => { if (!this.busy && b.matches(':focus-visible')) this.goTo(i); });
      return b;
    });
    this.list.replaceChildren(...this.rows);
    this.dots = HOME_OPTIONS.map(() => el('i'));
    root.querySelector('.home-rail')!.replaceChildren(...this.dots);
    this.next.addEventListener('click', () => this.goTo(this.current < this.rows.length - 1 ? this.current + 1 : 0));
    this.list.addEventListener('scroll', () => { this.scrolled = this.list.scrollTop; if (Math.abs(this.scrolled - this.current * this.rowHeight) > this.rowHeight * 0.3) this.moved = true; }, { passive: true });
    this.spin();
  }

  /** The small line under an option: what is chosen there now. */
  note(id: HomeId, text: string) { this.rows[HOME_OPTIONS.findIndex((o) => o.id === id)]!.lastChild!.textContent = text; }

  /** After the screen changes size or home comes back: rows may have a new height, and stay on the same option. */
  measure() {
    const h = this.rows[0]!.offsetHeight;
    if (!h) return;
    this.rowHeight = h;
    this.list.scrollTop = this.scrolled = this.current * h;
  }

  back() { this.busy = false; this.shuttle.back(); this.measure(); }

  update(dt: number) {
    const still = this.shuttle.still, last = this.rows.length - 1;
    if (!this.moved && !this.busy && !still) { this.wait -= dt; if (this.wait < -HINT) this.wait = HINT_EVERY; this.lift = hintLift(this.wait); }
    else this.lift *= Math.exp(-dt * 14);
    this.shuttle.goal = clamp(this.scrolled / this.rowHeight + this.lift, 0, last);
    const at = this.shuttle.at, now = Math.round(clamp(at, 0, last));
    if (now !== this.current) {
      this.current = now;
      this.next.classList.toggle('up', now === last);
      this.next.setAttribute('aria-label', now === last ? 'Back to the first option' : 'Next option');
      this.hooks.passed();
    }
    this.rows.forEach((r, j) => {
      const d = Math.abs(j - at);
      r.style.transform = `translateY(${clamp(j - at, -1, 1) * -10 - this.lift * this.rowHeight * 1.3}px) scale(${1 - 0.48 * smooth(0, 1, d)})`;
      // Words leave upwards towards the shuttle, so they fade sooner that way.
      r.style.opacity = String(j < at ? 1 - smooth(0.05, 0.75, d) : (1 - 0.28 * smooth(0, 1, d)) * (1 - smooth(1.1, 1.7, d)));
      (r.lastChild as HTMLElement).style.opacity = String(1 - smooth(0, 0.45, d));
    });
    this.dots.forEach((dot, j) => { const near = 1 - clamp(Math.abs(j - at), 0, 1); dot.style.height = `${6 + near * 16}px`; dot.style.opacity = String(0.32 + near * 0.68); });
  }

  private goTo(i: number) { this.target = i; this.list.scrollTo({ top: i * this.rowHeight, behavior: this.shuttle.still ? 'auto' : 'smooth' }); }

  /** Rolls the option in if it isn't there yet, lets the shuttle jump (or fly off, for Play), then opens it. */
  private choose(i: number) {
    if (this.busy) return;
    this.busy = true;
    this.hooks.tap();
    const { id } = HOME_OPTIONS[i]!, still = this.shuttle.still, away = Math.abs(this.scrolled / this.rowHeight - i) > 0.3;
    if (away) this.goTo(i);
    window.setTimeout(() => {
      this.shuttle.pick(id === 'play');
      window.setTimeout(() => { this.busy = false; this.hooks.open(id); }, still ? 0 : id === 'play' ? 430 : 180);
    }, away && !still ? 480 : 0);
  }

  /**
   * A sideways drag turns the shuttle, and the list with it: left for the next option, right for the one
   * before. Past either end it only spins, and springs back. Up and down belong to the scroller, which
   * cancels the pointer.
   */
  private spin() {
    let from: { id: number; x: number; y: number; t: number; at: number; speed: number } | null = null, turning = false;
    const last = this.rows.length - 1;
    this.list.addEventListener('pointerdown', (e) => {
      turning = false;
      if (!e.isPrimary || this.busy) return;
      from = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, at: 0, speed: 0 };
      this.wait = HINT_EVERY; this.lift = 0;
    });
    window.addEventListener('pointermove', (e) => {
      if (!from || e.pointerId !== from.id) return;
      const dx = e.clientX - from.x;
      if (!turning) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - from.y)) return;
        turning = true;
        // Snapping would fight the finger: it is off until the list has settled again.
        this.list.style.scrollSnapType = 'none';
        from.at = this.list.scrollTop / this.rowHeight;
      }
      const dt = Math.max(0.004, (e.timeStamp - from.t) / 1000), step = -dx / TURN, to = from.at + step;
      from.speed += (step / dt - from.speed) * 0.4;
      from.at = clamp(to, 0, last);
      from.x = e.clientX; from.t = e.timeStamp;
      this.list.scrollTop = from.at * this.rowHeight;
      this.shuttle.drag((from.at - to) * TURN * 0.012, dt);
    });
    const end = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      // A finger that stopped before lifting isn't a flick.
      if (turning) this.settle(landing(from.at, e.timeStamp - from.t > 80 ? 0 : from.speed, last));
      from = null;
      this.shuttle.drop();
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    // A drag that ends on a word is not a tap on it.
    this.list.addEventListener('click', (e) => { if (turning && e.detail) { e.stopPropagation(); turning = false; } }, true);
    this.list.addEventListener('scrollend', () => { if (!from && this.list.style.scrollSnapType) this.settle(this.target); });
  }

  /** Rolls on to an option after a drag, and hands the list back to the phone's own snapping once there. */
  private settle(i: number) {
    if (Math.abs(this.list.scrollTop - i * this.rowHeight) < 1.5) this.list.style.scrollSnapType = '';
    else this.goTo(i);
  }
}
