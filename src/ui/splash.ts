import type { ShuttleHome } from '../render/shuttleHome';
import { CORK, FOLDS, PIVOT, SKIRT, SORBET } from './logo';

/**
 * The opening, one movement from the tap on the app icon to home. An installed app on Android first shows
 * its own launch screen: the icon on the manifest's background colour. So the page starts as that exact
 * picture, the finished mark on ink, drawn by the HTML itself before any script runs. "shuttl" fades in
 * below it while it holds still (the 3D is loading, and a stutter must not make it jump). Then the mark folds its fan, springs up and turns
 * into home's 3D shuttle in mid-flight, as the ink warms to home's colour.
 */

/** The icon's artwork on Android's launch screen, in CSS pixels, measured from a recording on Arjun's phone. */
export const LAUNCH_ICON = 273;
/** Where the icon's 512 unit square has the mark's origin, its scale and its lean: the same as `iconSvg`. */
const MARK = { x: 232, y: 272, scale: 3.9, lean: 35 };
/** CSS pixels to one unit of the mark. */
const UNIT = (LAUNCH_ICON / 512) * MARK.scale;

const n = (v: number) => v.toFixed(1);
/** The opening's first picture, put into index.html when the page is built. */
export function splashHtml(): string {
  const line = (x1: number, y1: number, x2: number, y2: number, width: number) => `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke-width="${width}"/>`;
  return `<div class="sp-stage"><svg class="sp-mark" viewBox="0 0 512 512"><g transform="translate(${MARK.x} ${MARK.y}) scale(${MARK.scale}) rotate(${MARK.lean})">`
    + `<g class="sp-fan"><path d="${SKIRT}"/>${FOLDS.map(([x, y]) => line(0, PIVOT, x, y, 2)).join('')}${line(-12, 12.5, 12, 12.5, 3)}</g>`
    + `<circle cx="${CORK.cx}" cy="${CORK.cy}" r="${CORK.r}"/></g></svg><div class="sp-word"><span>shuttl</span></div></div>`;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };

/** Seconds from the mark's first move until it rests as home's shuttle, and when home's words start to come in. */
export const FLIGHT = 1.55, WORDS_IN = 0.95;
/** Everything that moves in the flight, `t` seconds in, from this one clock. */
export function flight(t: number) {
  const k = clamp((t - 0.24) / (FLIGHT - 0.24));
  return {
    /** The small pull back before it springs, 0 to 1 and back. */
    gather: smooth(0, 0.3, t) * (1 - smooth(0.28, 0.48, t)),
    /** From the mark's place (0) to home's shuttle (1): quick away, slow to settle. */
    travel: smooth(0, 1, 1 - (1 - k) ** 1.9),
    word: 1 - smooth(0, 0.24, t),
    /** The flat mark gives way to the 3D shuttle flying in the same place. */
    ground: 1 - smooth(0.38, 0.54, t),
    mark: 1 - smooth(0.44, 0.6, t),
    /** The ink turns to home's own colour. */
    warm: smooth(0.58, 1.3, t),
  };
}

/** Seconds to read the word once it has faded in, the longest wait for the 3D shuttle, and a plain fade. */
const READ = 0.2, PATIENCE = 5, FADE = 0.45;

export class Opening {
  private el = document.getElementById('splash')!;
  private mark = this.el.querySelector<SVGElement>('.sp-mark')!;
  private fan = this.el.querySelector<SVGElement>('.sp-fan')!;
  private word = this.el.querySelector<HTMLElement>('.sp-word span')!;
  private waited = 0;
  private read = 0;
  private t = 0;
  private way: 'wait' | 'fly' | 'fade' = 'wait';
  private hurry = false;
  private from = { x: 0, y: 0 };

  /** `shuttle` is home's shuttle, or null when home is something else and the ink just fades. */
  constructor(private shuttle: () => ShuttleHome | null, private done: () => void) {
    // A tap hurries it along rather than cutting it short.
    this.el.addEventListener('pointerdown', () => {
      this.hurry = true;
      for (const a of this.el.getAnimations({ subtree: true })) a.playbackRate = 2.5;
    });
  }

  /** Before each frame is drawn. A slow frame delays the movement instead of skipping part of it. */
  step(dt: number) {
    const shuttle = this.shuttle();
    if (this.way === 'wait') {
      this.waited += dt;
      if (shuttle && !shuttle.still) shuttle.arrival ??= { x: 0, y: 0, cm: 1, lean: MARK.lean, travel: 0, warm: 0, placed: () => {} };
      if (this.word.parentElement!.getAnimations().every((a) => a.playState === 'finished')) this.read += dt;
      if (this.read < (this.hurry ? 0.01 : READ) || (shuttle && !shuttle.ready && this.waited < PATIENCE)) return;
      this.way = shuttle?.ready && !shuttle.still ? 'fly' : 'fade';
      if (this.way === 'fade' && shuttle) shuttle.arrival = null;
      const box = this.mark.getBoundingClientRect();
      this.from = { x: box.left + (box.width * MARK.x) / 512, y: box.top + (box.height * MARK.y) / 512 };
    }
    this.t += Math.min(dt, 1 / 30) * (this.hurry ? 1.8 : 1);
    if (this.way === 'fly' && shuttle) this.fly(shuttle); else this.fade();
  }

  private fly(shuttle: ShuttleHome) {
    const f = flight(this.t), back = f.gather * 15, lean = (MARK.lean * Math.PI) / 180;
    if (this.t >= FLIGHT) { shuttle.arrival = null; this.finish(); return; }
    this.word.style.opacity = String(f.word);
    this.fan.style.transform = `scaleX(${1 - f.gather * 0.5})`;
    this.el.style.backgroundColor = `rgb(59 47 74 / ${f.ground})`;
    this.mark.style.opacity = String(f.mark);
    shuttle.arrival = {
      // Pulled back along its own length, towards the cork.
      x: this.from.x - Math.sin(lean) * back, y: this.from.y + Math.cos(lean) * back,
      cm: UNIT * UNITS_PER_CM * (1 - f.gather * 0.06), lean: MARK.lean, travel: f.travel, warm: f.warm,
      placed: (x, y, cm, tilt) => {
        this.mark.style.transform = `translate(${x - this.from.x}px, ${y - this.from.y}px) rotate(${tilt - MARK.lean}deg) scale(${cm / (UNIT * UNITS_PER_CM)})`;
      },
    };
    if (this.t >= WORDS_IN) this.reveal();
  }

  /** The quiet way out: reduced motion, the court home, or a shuttle that never came. */
  private fade() {
    this.el.style.opacity = String(1 - smooth(0, FADE, this.t));
    this.reveal();
    if (this.t >= FADE) this.finish();
  }

  private reveal() { this.el.style.pointerEvents = 'none'; revealHome(); }
  private finish() { this.reveal(); this.el.remove(); this.done(); }
}

/** The 3D shuttle is 8.4 cm long and the mark 76 units. */
const UNITS_PER_CM = 76 / 8.4;

/** Lets home's words in, and gives the phone's status bar home's colour. */
export function revealHome() {
  const root = document.documentElement;
  if (!root.classList.contains('opening')) return;
  root.classList.remove('opening');
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = SORBET.peach;
}
