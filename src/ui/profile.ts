/** The Profile page (your play style and shots, as a shuttle) and the Shots page (where one lands). */
import { COURT } from '../sim/physics';
import { loadShuttle } from '../render/feather';
import type { ShuttleView } from '../render/shuttle';
import { MARKS, SHOT_LIST, STYLE_GAMES, summary, type Fate, type Group, type PlayerRecord } from './record';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const COLOR: Record<Group, string> = { attack: '#f58f7c', touch: '#8f76de', length: '#23805f' };
const GROUPS: [Group, string][] = [['attack', 'Attack'], ['touch', 'Touch'], ['length', 'Length']];
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') => {
  const e = document.createElement(tag);
  e.textContent = text; e.className = className;
  return e;
};

let pick = -1;
let open = false;
let view: ShuttleView | null = null;
/** Goes up each time the page opens or closes, so a slow download can't draw on a page that has gone. */
let visit = 0;

/** The most played shot, until another is chosen. */
function chosen(r: PlayerRecord) {
  if (pick >= 0) return pick;
  const n = SHOT_LIST.map((s) => r.shots[s.id].played);
  return n.some(Boolean) ? n.indexOf(Math.max(...n)) : 4;
}

function pills(box: string, r: PlayerRecord, choose: (i: number) => void) {
  $(box).replaceChildren(...SHOT_LIST.map((s, i) => {
    const b = el('button', s.name);
    b.setAttribute('aria-pressed', String(i === chosen(r)));
    b.onclick = () => choose(i);
    return b;
  }));
}
const press = (box: string, i: number) => [...$(box).children].forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));

export function openProfile(r: PlayerRecord, still: () => boolean) {
  const s = summary(r), me = ++visit, any = s.shares.some(Boolean);
  const togo = STYLE_GAMES - r.games;
  $('styleName').textContent = s.style?.name ?? 'No style yet';
  $('styleAbout').textContent = s.style?.about
    ?? (any ? `${togo === 1 ? 'One more game' : 'Two more games'} and we'll know how you play.` : 'Your feathers fill as you play. Three games show your style.');
  $('games').textContent = String(r.games);
  $('winRate').textContent = `${s.winRate}%`;
  $('bestStreak').textContent = String(r.bestStreak);
  // Before the first game there is nothing to choose between, so the page offers a match instead.
  $('profile').classList.toggle('new', !any);

  $('mix').replaceChildren(...GROUPS.filter(([g]) => s.groups[g]).map(([g]) => {
    const part = el('i'); part.style.flexGrow = String(s.groups[g]); part.style.background = COLOR[g]; return part;
  }));
  $('mixKey').replaceChildren(...GROUPS.map(([g, name]) => {
    const item = el('span', `${name} `), dot = el('i'); dot.style.background = COLOR[g];
    item.prepend(dot); item.append(el('b', `${s.groups[g]}%`)); return item;
  }));
  const wins = r.last.filter((g) => g.you > g.them).length;
  $('lastName').textContent = r.last.length < 10 ? 'Last games' : 'Last ten';
  $('lastDots').replaceChildren(...r.last.map((g) => el('i', '', g.you > g.them ? 'won' : '')));
  $('lastDots').setAttribute('aria-label', `${wins} won out of the last ${r.last.length}, newest last`);
  $('lastWon').textContent = String(wins);

  const tell = (i: number) => {
    const shot = SHOT_LIST[i]!, n = r.shots[shot.id];
    $('shotName').textContent = `${shot.name} ${s.shares[i]}%`;
    $('shotAbout').textContent = n.played ? `${n.played.toLocaleString()} played, ${Math.round((n.won / n.played) * 100)}% won the point` : 'Not played yet';
    press('shotPills', i);
    [...$('fanLabels').children].forEach((b, j) => b.classList.toggle('on', i === j));
  };
  const choose = (i: number) => { pick = i; view?.select(i); tell(i); };
  pills('shotPills', r, choose);
  const flip = $<HTMLButtonElement>('flip');
  const label = () => { flip.textContent = open ? 'Close' : 'Open out'; $('fanLabels').hidden = !open; };
  flip.onclick = () => { open = !open; view?.setOpen(open); label(); };

  const top = Math.max(...s.shares, 1);
  $('feathers').setAttribute('aria-label', any ? `A shuttle with feathers filled by how often you play each shot: ${SHOT_LIST.map((q, i) => `${q.name} ${s.shares[i]}%`).join(', ')}` : 'A shuttle with blank feathers');
  void Promise.all([import('../render/shuttle'), loadShuttle()]).then(([{ ShuttleView, fanLabel }, parts]) => {
    if (visit !== me) return;
    $('fanLabels').replaceChildren(...SHOT_LIST.map((q, i) => {
      const at = fanLabel(i), tag = el('span', q.name);
      tag.style.left = `calc(50% + ${at.x.toFixed(4)} * var(--stage))`; tag.style.top = `calc(${at.y.toFixed(4)} * var(--stage))`;
      tag.append(el('br'), `${s.shares[i]}%`);
      return tag;
    }));
    tell(chosen(r));
    // A new canvas each time: the last one's 3D context was given back when the page closed.
    const canvas = document.createElement('canvas');
    $('feathers').replaceChildren(canvas);
    view = new ShuttleView(canvas, parts, {
      shots: SHOT_LIST.map((q, i) => ({ color: COLOR[q.group], fill: s.shares[i]! / top })),
      pick: chosen(r), open, still, onPick: (i) => { pick = i; tell(i); },
    });
    flip.hidden = !any;
  }).catch((e) => {
    // No 3D on this device: everything else on the page still says it all.
    console.warn('The 3D shuttle could not be drawn', e);
    if (visit === me) { flip.hidden = true; $('feathers').replaceChildren(); }
  });
  flip.hidden = true;
  if (!any) open = false;
  label();
  tell(chosen(r));
}

export function closeProfile() { visit++; view?.dispose(); view = null; }

// ------------------------------------------------------------------ one shot on the court
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
/** Pixels a metre, and the picture: the far half of the court from above, with the net at the bottom. */
const M = 46, W = 390, TOP = 34, NET = TOP + COURT.halfL * M;

function drawCourt() {
  const w = COURT.doublesHalfW * M, s = COURT.halfW * M, mid = W / 2, front = NET - COURT.shortLine * M, back = TOP + 0.76 * M;
  const lines = svg('g', { class: 'lines' });
  lines.append(svg('rect', { x: mid - w, y: TOP, width: 2 * w, height: NET - TOP }));
  for (const [x1, y1, x2, y2] of [[mid - s, TOP, mid - s, NET], [mid + s, TOP, mid + s, NET], [mid - w, back, mid + w, back], [mid - w, front, mid + w, front], [mid, TOP, mid, front]] as const) lines.append(svg('line', { x1, y1, x2, y2 }));
  $('court').replaceChildren(
    svg('rect', { class: 'mat', x: mid - w - 26, y: 0, width: 2 * w + 52, height: NET, rx: 14 }),
    svg('rect', { class: 'floor', x: mid - w, y: TOP, width: 2 * w, height: NET - TOP }),
    lines, svg('g', { id: 'marks' }),
    svg('rect', { class: 'tape', x: mid - w - 32, y: NET - 2, width: 2 * w + 64, height: 5, rx: 2.5 }),
  );
}

export function openShots(r: PlayerRecord) {
  const s = summary(r);
  drawCourt();
  const tell = (i: number) => {
    const shot = SHOT_LIST[i]!, n = r.shots[shot.id];
    $('oneName').textContent = shot.name;
    $('onePlayed').textContent = `${n.played.toLocaleString()} played in ${r.games.toLocaleString()} ${r.games === 1 ? 'game' : 'games'}`;
    $('oneShare').textContent = `${s.shares[i]}%`;
    // A shot into the net never got to the court. The rest stay inside the picture, however far out they flew.
    const over = n.marks.filter((m) => m.y > 0), order: Fate[] = ['missed', 'back', 'won'];
    const half = COURT.doublesHalfW + 0.4;
    $('marks').replaceChildren(...[...over].sort((a, b) => order.indexOf(a.fate) - order.indexOf(b.fate)).map((m) => svg('circle', {
      class: m.fate, r: m.fate === 'won' ? 7.5 : 5.5,
      cx: (W / 2 + Math.max(-half, Math.min(half, m.x)) * M).toFixed(1), cy: (NET - Math.min(COURT.halfL + 0.55, m.y) * M).toFixed(1),
    })));
    const left = over.length ? Math.round((over.filter((m) => m.x < 0).length / over.length) * 100) : 0;
    $('court').setAttribute('aria-label', over.length ? `Where your last ${over.length} landed: ${left}% left, ${100 - left}% right` : 'Nothing to show yet');
    $('mapNote').textContent = n.marks.length ? `Your last ${Math.min(MARKS, n.marks.length)}` : 'Not played yet';
    $('oneWon').textContent = n.played ? `${Math.round((n.won / n.played) * 100)}%` : '–';
    $('oneLeft').textContent = over.length ? `${left}%` : '–';
    $('oneRight').textContent = over.length ? `${100 - left}%` : '–';
    press('onePills', i);
  };
  pills('onePills', r, (i) => { pick = i; tell(i); });
  tell(chosen(r));
}
