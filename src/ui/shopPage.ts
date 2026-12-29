/** The shop: a fitting room where your character tries things on, and the screen takes the item's colour. */
import { ATHLETES, type AthleteId } from '../render/style';
import type { Fitting } from '../render/fitting';
import { character, statBar } from './roster';
import { KINDS, SHOP_ITEMS, SHOP_STATS, change, has, item, outfitFor, take, type Kind, type Locker } from './shop';

interface Hooks {
  locker: () => Locker;
  /** Keeps what was bought or put on. */
  save: (l: Locker) => void;
  still: () => boolean;
  tap: (bought: boolean) => void;
}

/** Where each kind's picture sits in its 82px place on the rail: width, height, left and top. */
const SPOT: Record<Kind, [number, number, number, number]> = { racket: [96, 160, -21, 5], kit: [46, 76, 18, 2], shoes: [74, 42, 4, 22], shuttle: [58, 68, 12, 5] };

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}
const SVG = 'http://www.w3.org/2000/svg';
function coin() {
  const s = document.createElementNS(SVG, 'svg'), u = document.createElementNS(SVG, 'use');
  s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'coin'); u.setAttribute('href', '#coin');
  s.append(u);
  return s;
}
const signed = (n: number) => (n > 0 ? '+' : '\u2212') + Math.abs(n);
const NAMES = Object.fromEntries(SHOP_STATS) as Record<string, string>;

export class ShopPage {
  private kind: Kind = 'racket';
  private pick = 'own';
  private who: AthleteId = 'tourpro';
  private fitting: Fitting | null = null;
  /** Counts openings, so a player who arrives after the page has closed is sent away. */
  private visit = 0;

  constructor(private hooks: Hooks) {
    $('shopTabs').append(...KINDS.map(([kind, name]) => make('button', { textContent: name, onclick: () => this.turnTo(kind) })));
    $('shopStats').append(...SHOP_STATS.map(([, name]) => make('div', {}, make('dt', { textContent: name }), make('dd', {}, make('i', {}, make('b', { className: 'base' }), make('b')), make('span')))));
    $('shopBuy').onclick = () => this.act();
    new ResizeObserver(() => this.fitWord()).observe($('shopWord').parentElement!);
  }

  /** It covers the whole screen, so nothing behind it needs drawing. */
  shown = false;

  open(who: AthleteId) {
    this.shown = true;
    this.who = who;
    this.pick = this.hooks.locker().worn[this.kind];
    this.rail(); this.draw();
    $('shopHint').classList.remove('off');
    void this.dress(++this.visit);
  }

  close() { this.shown = false; this.visit++; this.fitting?.dispose(); this.fitting = null; $('shopStand').replaceChildren(); $('shop').classList.remove('close'); }

  private async dress(visit: number) {
    const note = $('shopNote'), canvas = make('canvas', { tabIndex: 0 });
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${character(this.who).name}, wearing what you are looking at. Left and right arrows turn them, plus and minus zoom.`);
    $('shopStand').replaceChildren(canvas);
    note.textContent = '';
    const slow = window.setTimeout(() => { if (visit === this.visit) note.textContent = 'Getting dressed'; }, 500);
    try {
      const { Fitting } = await import('../render/fitting');
      if (visit !== this.visit) return;
      const stats = $('shopStats');
      const on = this.fitting = new Fitting(canvas, {
        still: this.hooks.still,
        // On a wide stage the stats are beside the player, so there is nothing to stay clear of.
        above: () => (canvas.clientWidth < 440 ? stats.offsetTop + stats.offsetHeight + 6 : 24),
        used: () => $('shopHint').classList.add('off'),
        close: (near) => $('shop').classList.toggle('close', near),
      });
      on.wear(outfitFor(this.trying()));
      await on.load(this.who);
      if (visit === this.visit) note.textContent = '';
    } catch (e) {
      console.warn('The shop could not dress the player', e);
      if (visit === this.visit) { note.textContent = `Couldn't load ${character(this.who).name}. You can still shop.`; $('shopHint').classList.add('off'); }
    } finally { clearTimeout(slow); }
  }

  private trying() { return { ...this.hooks.locker().worn, [this.kind]: this.pick }; }

  private turnTo(kind: Kind) {
    if (kind === this.kind) return;
    this.kind = kind;
    this.pick = this.hooks.locker().worn[kind];
    this.rail(); this.draw();
    this.fitting?.stepBack();
    this.hooks.tap(false);
  }

  private look(id: string) { if (id === this.pick) return; this.pick = id; this.draw(); this.hooks.tap(false); }

  /** Buys what you are looking at and puts it on, or just puts it on. */
  private act() {
    const was = this.hooks.locker(), now = take(was, this.kind, this.pick);
    if (now === was) return;
    this.hooks.save(now);
    this.hooks.tap(now.coins !== was.coins);
    this.draw();
  }

  /** A picture from the shop's sheets of six. Yours from the start are pictured as this character wears them. */
  private picture(kind: Kind, id: string) {
    const [w, h, x, y] = SPOT[kind], own = id === 'own' && kind !== 'shuttle';
    const n = own ? ATHLETES.indexOf(this.who) : SHOP_ITEMS[kind].findIndex((i) => i.id === id);
    const pic = make('div');
    pic.style.cssText = `width:${w}px;height:${h}px;left:${x}px;top:${y}px;background-image:url(./img/shop/${own ? 'own-' : ''}${kind}.webp);background-position:${n * 20}% 0`;
    return pic;
  }

  private rail() {
    const rail = $('shopRail');
    rail.replaceChildren(...SHOP_ITEMS[this.kind].map(({ id }) => make('button', { onclick: () => this.look(id) }, make('div', { className: `pic ${this.kind}` }, this.picture(this.kind, id)), make('span'))));
    rail.scrollLeft = 0;
    rail.children[SHOP_ITEMS[this.kind].findIndex((i) => i.id === this.pick)]!.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  private draw() {
    const { kind, pick } = this, l = this.hooks.locker(), it = item(kind, pick), mine = has(l, kind, pick), on = l.worn[kind] === pick, short = it.price - l.coins;
    $('shop').style.setProperty('--tint', it.tint);
    const word = $('shopWord');
    if (word.textContent !== it.name) {
      word.textContent = it.name;
      this.fitWord();
      if (!this.hooks.still()) word.animate([{ opacity: 0, translate: '18px 0' }, {}], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    $('shopCoins').replaceChildren(coin(), make('b', { textContent: String(l.coins) }));
    $('shopCoins').setAttribute('aria-label', `${l.coins} coins`);
    [...$('shopTabs').children].forEach((b, i) => b.setAttribute('aria-pressed', String(KINDS[i]![0] === kind)));
    [...$('shopRail').children].forEach((b, i) => {
      const s = SHOP_ITEMS[kind][i]!, tag = l.worn[kind] === s.id ? 'Wearing' : has(l, kind, s.id) ? 'Yours' : null;
      b.lastChild!.textContent = tag ?? String(s.price);
      b.setAttribute('aria-pressed', String(s.id === pick));
      b.setAttribute('aria-label', `${s.name}, ${tag?.toLowerCase() ?? `${s.price} coins`}`);
    });

    // Each bar is the character's own part, then what everything worn adds to it or takes away.
    const worn = this.trying(), me = character(this.who);
    SHOP_STATS.forEach(([stat], i) => {
      const base = statBar(me.stats[stat]), by = change(worn, stat), now = Math.max(0, Math.min(100, base + by));
      const row = $('shopStats').children[i]!, bar = row.querySelector('i')!, [own, gear] = bar.children as unknown as [HTMLElement, HTMLElement];
      own.style.width = `${Math.min(base, now)}%`;
      gear.className = by < 0 ? 'loss' : 'gain';
      gear.style.left = `${Math.min(base, now)}%`; gear.style.width = `${Math.abs(now - base)}%`;
      row.querySelector('span')!.textContent = by ? signed(by) : '';
      bar.setAttribute('role', 'img');
      bar.setAttribute('aria-label', `${now} out of 100, ${base} without gear`);
    });

    $('shopName').textContent = it.name;
    $('shopAbout').textContent = it.about;
    const points = Object.entries(it.points ?? {});
    $('shopPoints').replaceChildren(...(points.length ? points.map(([k, v]) => make('span', { className: v > 0 ? 'up' : 'down', textContent: `${NAMES[k]} ${signed(v)}` }))
      : [make('span', { textContent: kind === 'racket' || kind === 'shoes' ? 'No boost' : 'Just for looks' })]));
    const buy = $<HTMLButtonElement>('shopBuy');
    buy.disabled = on || (!mine && short > 0);
    buy.replaceChildren(...(on ? ['Wearing'] : mine ? ['Equip'] : short > 0 ? [`${short} short`] : ['Buy', coin(), String(it.price)]));
    const bird = $('shopBird');
    bird.classList.toggle('on', kind === 'shuttle');
    if (kind === 'shuttle') bird.style.backgroundPosition = `${SHOP_ITEMS.shuttle.indexOf(it) * 20}% 0`;
    this.fitting?.wear(outfitFor(worn));
  }

  /** As wide as the page allows, up to a height that still leaves it a backdrop. */
  private fitWord() {
    const word = $('shopWord'), wide = word.parentElement!.clientWidth;
    if (!wide) return;
    word.style.fontSize = '100px';
    const range = document.createRange();
    range.selectNodeContents(word);
    word.style.fontSize = `${Math.min(150, (100 * (wide - 20)) / (range.getBoundingClientRect().width || 1))}px`;
  }
}
