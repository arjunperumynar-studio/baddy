/**
 * How to play: a sheet of cards over home or the pause menu. Each card plays a short clip filmed from the
 * game, with the thumb, the timing ring and labels drawn over it in step. Swipe sideways between cards;
 * swipe down anywhere on the sheet to close it.
 */
import { CLIPS, type Clip, type ClipName } from './helpClips';

/** The clips play a little faster than the game; the timing one was filmed at half speed. */
const SPEED = 1.3, TIMING_SPEED = 1.5;
/** Milliseconds between one clip and the next. */
const PAUSE = 350;
/** A swipe down closes the sheet past this many pixels, or sooner at this speed (pixels a millisecond). */
const FAR = 90, FAST = 0.25;
const VEIL = 0.62;
const INK = '#3b2f4a', CORAL = '#e8735f', GOLD = '#f0a92e', RING = [INK, '#2fae7f', GOLD];
/** Thumb strokes in screen pixels: x from the hitting side's edge, y from the bottom (negative) or the middle of the picture. */
const STROKES: Partial<Record<ClipName, { from: [number, number]; by: [number, number]; middle?: boolean }>> = {
  hit: { from: [54, -120], by: [0, 66] },
  in: { from: [54, -120], by: [0, 66] },
  clear: { from: [44, 10], by: [0, -76], middle: true },
  drop: { from: [44, -12], by: [0, -32], middle: true },
  smash: { from: [44, -66], by: [0, 76], middle: true },
  drive: { from: [104, -28], by: [66, 0], middle: true },
};

interface Card { names: ClipName[]; now: ClipName; videos: Map<ClipName, HTMLVideoElement>; svg: SVGSVGElement; drawn: string }

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export class Help {
  private sheet: HTMLElement;
  private veil: HTMLElement;
  private strip: HTMLElement;
  private tabs: HTMLElement[];
  private moves: HTMLElement[];
  private cards: Card[] = [];
  private at = 0;
  private isOpen = false;
  private lefty = false;
  private next = 0;
  private closing = 0;
  private frame = 0;
  private loading = false;

  /** `closed` is called once the sheet has slid away. */
  constructor(private root: HTMLElement, private calm: () => boolean, private closed: () => void) {
    const find = (q: string) => root.querySelector<HTMLElement>(q)!;
    this.sheet = find('.sheet'); this.veil = find('.veil'); this.strip = find('.cards');
    this.tabs = [...find('.tabs').children] as HTMLElement[];
    this.moves = [...find('.moves').children] as HTMLElement[];
    for (const el of this.strip.children as HTMLCollectionOf<HTMLElement>) {
      const names = el.dataset.clips!.split(' ') as ClipName[];
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 390 390');
      svg.setAttribute('aria-hidden', 'true');
      el.querySelector('.pic')!.append(svg);
      this.cards.push({ names, now: names[0]!, videos: new Map(), svg, drawn: '' });
    }
    this.tabs.forEach((t, i) => t.addEventListener('click', () => this.go(i)));
    for (const b of this.moves) b.addEventListener('click', () => { this.halt(); this.card.now = b.dataset.clip as ClipName; this.play(); });
    this.strip.addEventListener('scroll', () => this.mark(Math.round(this.strip.scrollLeft / (this.strip.clientWidth || 1))), { passive: true });
    // Turning the phone keeps the same card.
    new ResizeObserver(() => { if (this.isOpen) this.strip.scrollLeft = this.at * this.strip.clientWidth; }).observe(this.strip);
    find('.shut').addEventListener('click', () => this.close());
    this.veil.addEventListener('click', () => this.close());
    document.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') this.close();
      else if (e.key === 'ArrowRight') this.go(this.at + 1);
      else if (e.key === 'ArrowLeft') this.go(this.at - 1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    this.drag();
  }

  private get card() { return this.cards[this.at]!; }

  /** Slides the sheet in, on the card it was left on. */
  open(lefty: boolean) {
    if (this.isOpen) return;
    clearTimeout(this.closing);
    this.isOpen = true;
    this.lefty = lefty;
    void this.load();
    this.place(this.sheet.offsetHeight * 1.05, 0);
    this.sheet.getBoundingClientRect();
    this.place(0, 340);
    this.strip.scrollLeft = this.at * this.strip.clientWidth;
    this.mark(this.at);
    this.play();
    this.root.focus({ preventScroll: true });
    const tick = () => { this.draw(); this.frame = requestAnimationFrame(tick); };
    this.frame = requestAnimationFrame(tick);
  }

  /** Slides the sheet out, then hands over. */
  close() {
    if (!this.isOpen) return;
    this.stop();
    this.place(this.sheet.offsetHeight * 1.05, 240);
    this.closing = window.setTimeout(this.closed, this.calm() ? 0 : 240);
  }

  /** The page has gone, by the phone's back button or a close of our own. */
  stop() {
    clearTimeout(this.closing);
    this.isOpen = false;
    this.halt();
    cancelAnimationFrame(this.frame);
  }

  private place(y: number, ms: number) {
    const t = ms && !this.calm() ? `${ms}ms cubic-bezier(.2,.8,.3,1)` : '0s';
    this.sheet.style.transition = `transform ${t}`;
    this.veil.style.transition = `opacity ${t}`;
    this.sheet.style.transform = `translateY(${y}px)`;
    this.veil.style.opacity = String(VEIL * clamp(1 - y / (this.sheet.offsetHeight || 1), 0, 1));
  }

  private go(i: number) {
    this.strip.scrollTo({ left: clamp(i, 0, this.cards.length - 1) * this.strip.clientWidth, behavior: this.calm() ? 'auto' : 'smooth' });
  }

  private mark(i: number) {
    i = clamp(i, 0, this.cards.length - 1);
    this.tabs.forEach((t, k) => t.setAttribute('aria-current', String(k === i)));
    if (i === this.at) return;
    this.halt();
    this.at = i;
    this.card.now = this.card.names[0]!;
    if (this.isOpen) this.play();
  }

  // ---------------------------------------------------------------- clips

  /** Fetches the clips, the open card's first. One that fails is tried again the next time help opens. */
  private async load() {
    if (this.loading) return;
    this.loading = true;
    const order = [this.card, ...this.cards.filter((c) => c !== this.card)];
    for (const c of order) {
      for (const name of c.names) {
        if (c.videos.has(name)) continue;
        try {
          const res = await fetch(`./help/${name}.mp4`);
          if (!res.ok) continue;
          const v = document.createElement('video');
          v.muted = v.playsInline = true;
          v.preload = 'auto';
          v.src = URL.createObjectURL(await res.blob());
          v.defaultPlaybackRate = v.playbackRate = name === 'hit' ? TIMING_SPEED : SPEED;
          if (name === 'out') v.style.objectPosition = '100% 50%';
          c.videos.set(name, v);
          c.svg.before(v);
          if (this.isOpen && c === this.card && c.now === name) this.play();
        } catch { /* offline: the words still say it */ }
      }
    }
    this.loading = false;
  }

  private halt() {
    clearTimeout(this.next);
    for (const v of this.card.videos.values()) { v.onended = null; v.pause(); }
  }

  private play() {
    clearTimeout(this.next);
    const c = this.card, v = c.videos.get(c.now), clip: Clip = CLIPS[c.now];
    for (const [name, video] of c.videos) video.classList.toggle('on', name === c.now);
    for (const b of this.moves) b.classList.toggle('on', b.dataset.clip === c.now);
    // The clip of a shuttle going out keeps the right-hand sideline in the picture.
    c.svg.setAttribute('preserveAspectRatio', c.now === 'out' ? 'xMaxYMid slice' : 'xMidYMid slice');
    if (!v) return;
    if (this.calm()) { v.currentTime = (clip.hit ? clip.hit - 2 : 30) / clip.fps; return; }
    v.currentTime = 0;
    v.play().catch(() => { /* interrupted by the next one */ });
    v.onended = () => {
      this.next = window.setTimeout(() => {
        c.now = c.names[(c.names.indexOf(c.now) + 1) % c.names.length]!;
        this.play();
      }, PAUSE);
    };
  }

  // ---------------------------------------------------------------- drawn over the clip

  private draw() {
    const c = this.card, v = c.videos.get(c.now), w = c.svg.clientWidth, h = c.svg.clientHeight;
    const f = v?.readyState ? Math.floor(v.currentTime * CLIPS[c.now].fps + 0.01) : -1;
    const key = `${c.now} ${f} ${w} ${h}`;
    if (key === c.drawn || !w || !h) return;
    c.drawn = key;
    c.svg.innerHTML = f < 0 ? '' : this.overlay(c.now, f, w, h);
  }

  private overlay(name: ClipName, f: number, w: number, h: number): string {
    const clip: Clip = CLIPS[name];
    // One screen pixel in the picture's units, and the part of the picture that shows: thumbs keep their size and are never cut off.
    const px = 390 / Math.max(w, h), vw = w * px, vh = h * px;
    const left = name === 'out' ? 390 - vw : (390 - vw) / 2, right = left + vw, bottom = (390 + vh) / 2;
    const thumb = (x: number, y: number, a: number) => `<circle cx="${x}" cy="${y}" r="${12 * px}" opacity="${a}" fill="#fffaf5" fill-opacity=".92" stroke="${INK}" stroke-opacity=".5" stroke-width="${1.5 * px}"/>`;
    const circle = (x: number, y: number, r: number, color: string, width: number, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${color}" stroke-width="${width * px}" ${more}/>`;
    const tag = (x: number, y: number, text: string, bg = INK, fg = '#fff5ee') => {
      const half = text.length * 3.4 + 9;
      x = clamp(x, left + (half + 6) * px, right - (half + 6) * px);
      return `<g transform="translate(${x} ${y}) scale(${px})"><rect x="${-half}" y="-11" width="${half * 2}" height="22" rx="11" fill="${bg}"/><text y="4" text-anchor="middle" fill="${fg}">${text}</text></g>`;
    };
    let out = '';
    if (clip.stick) {
      const [mx, my] = clip.stick[Math.min(f, clip.stick.length - 1)]!, R = 26 * px;
      const x = this.lefty ? right - 60 * px : left + 60 * px, y = bottom - 66 * px;
      const dash = f > 56, tap = f > 58 && f < 72 && (f - 58) % 7 < 4, resting = !mx && !my && f > 50 && !tap;
      out += circle(x, y, R, INK, 2, 'stroke-opacity=".55"') + (tap ? circle(x, y, R * 0.75, CORAL, 3) : '');
      out += thumb(x + mx * R * 0.8, y + my * R * 0.8, resting ? 0.35 : 1) + tag(x, y + 44 * px, dash ? 'Double-tap' : 'Drag');
    }
    const ring = clip.ring?.[f];
    if (ring) {
      const [x, y, gap, state] = ring, r = (11 + gap * 0.5) * px;
      out += circle(x, y, r, '#fffaf5', 5, 'stroke-opacity=".6"') + circle(x, y, r, RING[state]!, 2.5) + circle(x, y, 11 * px, GOLD, 1.5);
    }
    const s = STROKES[name], hit = clip.hit;
    if (s && hit !== undefined) {
      // The timing clip has twice the frames.
      const slow = name === 'hit' ? 2 : 1, from = hit - 7 * slow, to = hit + slow;
      const p = clamp((f - from) / (to - from), 0, 1), e = p * p * (3 - 2 * p), fade = clamp(1 - (f - to) / (12 * slow), 0, 1);
      // A left-hander's drive starts nearer the edge, so it still runs to the right.
      const x0 = this.lefty ? left + (s.from[0] - s.by[0]) * px : right - s.from[0] * px;
      const y0 = (s.middle ? 195 : bottom) + s.from[1] * px, x = x0 + s.by[0] * e * px, y = y0 + s.by[1] * e * px;
      if (p > 0 && fade > 0) out += `<line x1="${x0}" y1="${y0}" x2="${x}" y2="${y}" stroke="${CORAL}" stroke-opacity="${0.85 * fade}" stroke-width="${7 * px}" stroke-linecap="round"/>`;
      if (fade > 0) out += thumb(x, y, fade);
    }
    if (clip.struck && hit !== undefined && f >= hit && f < hit + 22) out += tag(clip.struck[0], clip.struck[1] - 20 * px, 'Perfect', '#ffcf6e', INK);
    if (clip.land && f >= clip.landFrom!) {
      const [x, y] = clip.land;
      if (name === 'out') out += tag(x - 68 * px, y, 'Out, leave it', '#b8432f', '#fff');
      else if (f <= hit! + 3) out += tag(x + 38 * px, y, 'In', '#1f7a57', '#fff');
    }
    if (clip.you && clip.partner) {
      const i = Math.min(f, clip.you.length - 1), a = clip.you[i]!, b = clip.partner[i]!;
      out += tag(a[0], a[1] - 4 * px, 'You', '#ffb3a7', INK) + tag(b[0], b[1] - 4 * px, 'Partner');
    }
    return out;
  }

  // ---------------------------------------------------------------- swiping the sheet away

  private drag() {
    const { sheet, strip } = this;
    let d: { id: number; x: number; y: number; top: number; scroll: number; way: 'down' | 'side' | null; trail: [number, number][] } | null = null;
    let moved = false;
    sheet.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || !this.isOpen) return;
      moved = false;
      d = { id: e.pointerId, x: e.clientX, y: e.clientY, top: 0, scroll: strip.scrollLeft, way: null, trail: [[e.timeStamp, e.clientY]] };
    });
    sheet.addEventListener('pointermove', (e) => {
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.way) {
        if (Math.hypot(dx, dy) < 8) return;
        d.way = Math.abs(dy) > Math.abs(dx) ? 'down' : 'side';
        // Touch scrolls the cards by itself; a mouse needs a hand.
        if (d.way === 'side' && e.pointerType !== 'mouse') { d = null; return; }
        moved = true;
        d.top = e.clientY;
        sheet.setPointerCapture(e.pointerId);
        if (d.way === 'side') strip.style.scrollSnapType = 'none';
      }
      if (d.way === 'side') { strip.scrollLeft = d.scroll - dx; return; }
      d.trail.push([e.timeStamp, e.clientY]);
      if (d.trail.length > 6) d.trail.shift();
      const y = e.clientY - d.top;
      // Upwards it only gives a little.
      this.place(y > 0 ? y : y * 0.12, 0);
    });
    const end = (e: PointerEvent) => {
      if (!d || e.pointerId !== d.id) return;
      const { way, top, x, scroll, trail } = d;
      d = null;
      if (way === 'side') {
        const dx = e.clientX - x;
        this.go(Math.round(scroll / strip.clientWidth) - (Math.abs(dx) > 50 ? Math.sign(dx) : 0));
        setTimeout(() => { strip.style.scrollSnapType = ''; }, 400);
      } else if (way === 'down' && this.isOpen) {
        const y = e.clientY - top, [t0, y0] = trail[0]!, speed = (e.clientY - y0) / Math.max(1, e.timeStamp - t0);
        if (e.type === 'pointerup' && y > 0 && (speed > FAST || (y > FAR && speed > -0.1))) this.close();
        else this.place(0, 260);
      }
    };
    sheet.addEventListener('pointerup', end);
    sheet.addEventListener('pointercancel', end);
    // Letting go over a button after a drag isn't a tap on it.
    sheet.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  }
}
