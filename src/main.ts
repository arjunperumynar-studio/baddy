import './ui/styles.css';
import { EARLY, Game, type Settings, type SwingRead } from './sim/game';
import { SHOTS, type Swipe } from './sim/shots';
import { Scene } from './render/scene';
import { Input } from './ui/input';
import { buzz, sfx, unlockAudio } from './ui/audio';
import { CORK, FOLDS, SKIRT, SORBET } from './ui/logo';
import { playSplash } from './ui/splash';
import { STYLE, STYLE_KEY } from './render/style';

playSplash();

registerServiceWorker();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const KEY = 'baddy.settings.v1';

function loadSettings(): Settings {
  const d: Settings = { points: 11, difficulty: 'standard', lefty: false, format: 'singles' };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    if (s.points === 11 || s.points === 15 || s.points === 21) d.points = s.points;
    if (s.difficulty === 'casual' || s.difficulty === 'standard' || s.difficulty === 'pro') d.difficulty = s.difficulty;
    if (typeof s.lefty === 'boolean') d.lefty = s.lefty;
    if (s.format === 'singles' || s.format === 'doubles') d.format = s.format;
  } catch { /* no storage */ }
  return d;
}
const settings = loadSettings();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* no storage */ } };

const scene = new Scene($<HTMLCanvasElement>('gl'));
try { scene.zoom = Math.min(1.6, Math.max(0.6, Number(localStorage.getItem('baddy.zoom')) || 1)); } catch { /* no storage */ }
let zoomSave = 0;
const fx = $<HTMLCanvasElement>('fx');
const ctx = fx.getContext('2d')!;
let game: Game = attract();
let state: 'menu' | 'play' | 'paused' | 'result' = 'menu';
let draft: Swipe | null = null;

function attract() {
  const g = new Game({ ...settings, difficulty: 'pro' });
  g.autopilot = true;
  return g;
}

const input = new Input($('touch'), {
  move: (x, z) => { game.move.x = x; game.move.z = z; },
  dash: () => game.dash(),
  swipe: (s, age) => { if (state === 'play') game.swing(s, age); },
  drafting: (s) => { draft = s; },
  zoom: (f) => {
    // Zoom is free on the menu and while a point is being served, then locks for the rally.
    if ((state === 'play' && game.mode !== 'serve') || state === 'paused' || state === 'result') return;
    scene.zoom = Math.min(1.6, Math.max(0.6, scene.zoom * f));
    clearTimeout(zoomSave);
    zoomSave = window.setTimeout(() => { try { localStorage.setItem('baddy.zoom', String(scene.zoom)); } catch { /* no storage */ } }, 400);
  },
});
input.lefty = settings.lefty;

// ------------------------------------------------------------------ menus
type Lighting = 'soft' | 'normal' | 'bright';
let lighting: Lighting = (() => {
  const v = localStorage.getItem('shuttl.lights');
  return v === 'normal' || v === 'bright' ? v : 'soft';
})();
scene.setLighting(lighting);
function syncSeg() {
  for (const seg of document.querySelectorAll<HTMLElement>('.seg')) {
    const k = seg.dataset.key as keyof Settings | 'lights' | 'look';
    const cur = k === 'lights' ? lighting : k === 'look' ? STYLE : String(settings[k]);
    for (const b of seg.querySelectorAll<HTMLButtonElement>('button')) b.classList.toggle('on', cur === b.dataset.v);
  }
  document.body.className = settings.lefty ? 'lefty' : '';
  document.querySelectorAll('.side-move').forEach((e) => (e.textContent = settings.lefty ? 'right' : 'left'));
  document.querySelectorAll('.side-hit').forEach((e) => (e.textContent = settings.lefty ? 'left' : 'right'));
}
for (const seg of document.querySelectorAll<HTMLElement>('.seg')) {
  seg.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const k = seg.dataset.key!, v = b.dataset.v!;
    if (k === 'points') settings.points = v === '21' ? 21 : v === '15' ? 15 : 11;
    if (k === 'difficulty') settings.difficulty = v as Settings['difficulty'];
    if (k === 'lefty') settings.lefty = v === 'true';
    if (k === 'format') { settings.format = v === 'doubles' ? 'doubles' : 'singles'; if (state === 'menu') game = attract(); }
    // The art style is a feature flag read at start-up, so switching it reloads with the new look.
    if (k === 'look') { if (v !== STYLE) { try { localStorage.setItem(STYLE_KEY, v); } catch { /* no storage */ } location.reload(); } return; }
    if (k === 'lights') { lighting = v as Lighting; localStorage.setItem('shuttl.lights', v); scene.setLighting(lighting); }
    input.lefty = settings.lefty;
    save(); syncSeg();
  });
}
syncSeg();

const show = (id: string, on: boolean) => { $(id).hidden = !on; };
function panels(which: string | null) {
  for (const id of ['menu', 'how', 'paused', 'result']) show(id, id === which);
  if (which === 'how' && state === 'menu') show('menu', true);
  show('hud', state === 'play' || state === 'paused');
}

function startMatch() {
  unlockAudio();
  game = new Game({ ...settings });
  state = 'play';
  panels(null);
  void document.documentElement.requestFullscreen?.().catch(() => {});
}
$('play').onclick = startMatch;
$('again').onclick = startMatch;
$('howBtn').onclick = () => panels('how');
let helpInPlay = false;
$('helpBtn').onclick = () => { if (state === 'play') { state = 'paused'; helpInPlay = true; panels('how'); } };
$('howBack').onclick = () => {
  if (helpInPlay) { helpInPlay = false; state = 'play'; panels(null); } else panels('menu');
};
$('pause').onclick = () => { if (state === 'play') { state = 'paused'; panels('paused'); } };
$('resume').onclick = () => { state = 'play'; panels(null); };
const toMenu = () => { state = 'menu'; game = attract(); panels('menu'); };
$('quit').onclick = toMenu;
$('toMenu').onclick = toMenu;
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') { state = 'paused'; panels('paused'); } });

// ------------------------------------------------------------------ HUD
let calloutTimer = 0;
function callout(text: string, tone: 'perfect' | 'good' | 'bad' | '' = '') {
  const el = $('callout');
  el.textContent = text;
  el.className = '';
  void el.offsetWidth;
  el.className = `show ${tone}`;
  clearTimeout(calloutTimer);
  calloutTimer = window.setTimeout(() => (el.className = ''), 950);
}

function hud() {
  const g = game;
  $('sp').textContent = String(g.score.p);
  $('sa').textContent = String(g.score.a);
  $('srvp').className = g.server === 'p' ? 'on' : '';
  $('srva').className = g.server === 'a' ? 'on' : '';
  ($('stamina').querySelector('b') as HTMLElement).style.width = `${g.stamina}%`;
  ($('rush').querySelector('b') as HTMLElement).style.width = `${g.rushMeter}%`;
  $('rush').classList.toggle('full', g.rushMeter >= 100);
  const r = $('rally');
  r.style.opacity = g.rally >= 6 && g.mode === 'rally' ? '1' : '0';
  if (g.rally >= 6) r.textContent = `Rally ${g.rally}`;
  tip(g);
}

/** Context tips in the floating card at the bottom. Each one shows a few times, then retires. */
const tipSeen: Record<string, number> = {};
let tipKey = '';
function tip(g: Game) {
  const side = settings.lefty ? 'left' : 'right';
  let key = '', text = '';
  const doubles = g.format === 'doubles';
  if (g.mode === 'serve' && g.serverSlot === g.you) {
    key = 'serve'; text = doubles
      ? `Your serve: swipe up on the ${side}. Short is the doubles serve; a long one must land before the inner back line.`
      : `Your serve: swipe up on the ${side}. Long for deep, short for short. Pinch to zoom now; it locks once the rally starts.`;
  } else if (doubles && g.mode === 'serve' && g.receiverSlot !== g.you && g.server !== g.me.team) {
    key = 'dreceive'; text = 'Your partner receives this serve. Only the player diagonal to the server may return it.';
  } else if (doubles && g.mode === 'serve' && g.server === g.me.team) {
    key = 'dpartner'; text = 'Your partner serves this point. Get ready in your court.';
  } else if (g.mode === 'serve') {
    key = 'zoom'; text = 'Pinch to zoom while the serve is set up. The view locks once the rally starts.';
  } else if (g.canDive) {
    key = 'dive'; text = 'Out of reach? Keep running at it or swipe, and you\'ll dive for it. A long swipe lifts it deep, a short one drops it at the net.';
  } else if (g.rally <= 2 && g.mode === 'rally' && g.sh.lastHitter === 'a') {
    key = 'ring'; text = `Swipe on the ${side} as the ring closes. Gold is Perfect; a touch early is safer than late.`;
  }
  if (key !== tipKey) {
    if (tipKey) tipSeen[tipKey] = (tipSeen[tipKey] ?? 0) + 1;
    tipKey = key;
  }
  const retired = key !== 'serve' && (tipSeen[key] ?? 0) >= 3;
  const el = $('hint');
  if (key && !retired) { $('hintText').textContent = text; el.classList.remove('off'); } else el.classList.add('off');
}

function handleEvents() {
  for (const e of game.events.splice(0)) {
    if (state !== 'play') continue;
    switch (e.type) {
      case 'hit': {
        const shot = SHOTS[e.shot];
        sfx.hit(shot.pace, e.perfect);
        if (shot.pace === 'smash') scene.kick(e.rush ? 0.35 : 0.18);
        if (e.slot === game.you) {
          if (e.rush) callout('RUSH!', 'perfect');
          else if (e.shot === 'dive') callout('Dive!', 'good');
          else if (e.mishit) callout('Mishit!', 'bad');
          else if (e.perfect) callout('Perfect', 'perfect');
          buzz(shot.pace === 'smash' ? 30 : e.perfect ? 12 : 6);
        }
        if (game.rally === 20) sfx.crowd(20);
        break;
      }
      case 'whiff': if (e.slot === game.you) callout(e.reason, 'bad'); break;
      case 'land': sfx.land(); if (e.inside) buzz(20); break;
      case 'swing': if (e.slot === game.you) showRead(e.read); break;
      case 'point': {
        const mine = e.winner === 'p';
        const partner = mine && e.reason === 'Winner' && game.sh.lastSlot !== game.you;
        const text = mine ? (e.reason === 'Winner' ? (partner ? 'Partner winner!' : 'Winner!') : `${e.reason}: your point`) : e.reason === 'Winner' ? 'Point to CPU' : `${e.reason}: CPU point`;
        callout(text, mine ? 'good' : 'bad');
        sfx.crowd(game.rally);
        scene.arena.cheer(game.rally);
        break;
      }
      case 'over': setTimeout(() => results(e.winner === 'p'), 900); break;
      case 'rush': break;
    }
  }
}

// ------------------------------------------------------------------ power and timing readout
let readT = 0;
const TIMING: Record<SwingRead['timing'], [string, string]> = {
  perfect: ['Perfect', 'perfect'], good: ['Good', 'good'], early: ['Early: wobbly', 'warn'],
  late: ['Late: wobbly', 'warn'], mishit: ['Mishit', 'bad'], miss: ['Missed', 'bad'],
};
function setPower(shot: string, power: number, label: string, tone: string, dt: number | null) {
  const el = $('power');
  el.classList.add('show');
  $('pwShot').textContent = shot;
  const t = $('pwTime');
  t.textContent = label;
  t.className = tone;
  $('pwFill').style.width = `${Math.min(100, (power / 1.3) * 100)}%`;
  $('pwFill').className = power > 1 ? 'over' : '';
  $('pwPct').textContent = `${Math.round(Math.min(power, 1.3) * 100)}%`;
  const m = $('twMark');
  if (dt === null) m.style.opacity = '0';
  else {
    const w = game.level.window;
    m.style.opacity = '1';
    m.style.left = `${50 + Math.max(-1.15, Math.min(1.15, dt / (dt < 0 ? w * EARLY : w))) * 40}%`;
  }
}
function showRead(r: SwingRead) {
  const [label, tone] = TIMING[r.timing];
  const text = r.timing === 'miss' ? (r.dt === 0 ? 'Out of reach' : r.dt < 0 ? 'Too early' : 'Too late') : label;
  setPower(SHOTS[r.shot].name, r.power, text, tone, r.timing === 'miss' && r.dt === 0 ? null : r.dt);
  readT = performance.now();
}
function livePower() {
  if (draft && state === 'play') {
    const name = game.mode === 'serve' ? (draft.long || draft.dir !== 'up' ? 'Long serve' : 'Short serve') : SHOTS[game.shotForPlayer(draft)].name;
    setPower(name, draft.power, '', '', null);
    readT = performance.now();
  } else if (performance.now() - readT > 1800) $('power').classList.remove('show');
}

function results(won: boolean) {
  if (state !== 'play') return;
  state = 'result';
  const g = game, s = g.stats;
  if (s.longestRally > best) { best = s.longestRally; try { localStorage.setItem('shuttl.best', String(best)); } catch { /* no storage */ } }
  showBest();
  $('resTitle').textContent = `${won ? 'You win' : 'CPU wins'} ${g.score.p}–${g.score.a}`;
  const items: [string, string][] = [
    ['Longest rally', String(s.longestRally)],
    ['Perfect hits', s.hits ? `${Math.round((s.perfects / s.hits) * 100)}%` : '0%'],
    ['Winners', String(s.winners)],
    ['Smashes', String(s.smashes)],
  ];
  const box = $('resStats');
  box.replaceChildren(...items.map(([k, v]) => {
    const d = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = v;
    d.append(b, k);
    return d;
  }));
  panels('result');
}

// ------------------------------------------------------------------ overlay
let overlayDt = 0;
function drawOverlay(w: number, h: number) {
  const dpr = Math.min(devicePixelRatio, 2);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (state === 'menu' && $('how').hidden) drawToy(w, h, overlayDt);
  if (state !== 'play') return;
  const g = game;
  // Timing ring around the incoming shuttle: closes on the ideal moment.
  if (g.ideal && g.sh.live && g.sh.lastHitter === 'a') {
    const tt = g.ideal.t - g.t;
    if (tt < 0.9 && tt > -g.level.window) {
      const s = scene.toScreen(g.sh.p, w, h);
      const r = 18 + Math.max(0, tt) * 120;
      const low = g.stamina < 30 ? 0.8 : 1;
      const inWin = tt <= g.level.window * low * EARLY && -tt <= g.level.window * low, perfect = Math.abs(tt) <= g.level.perfect * low;
      ctx.lineWidth = 4;
      ctx.strokeStyle = perfect ? '#f0a92e' : inWin ? '#2fae7f' : '#3b2f4acc';
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#f0a92e88';
      ctx.beginPath(); ctx.arc(s.x, s.y, 18, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // Joystick ring, only while the thumb is down.
  const j = input.joy;
  if (j) {
    const R = Math.min(w, h) * 0.11;
    ctx.strokeStyle = '#3b2f4a55'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(j.cx, j.cy, R, 0, Math.PI * 2); ctx.stroke();
    let dx = j.x - j.cx, dy = j.y - j.cy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    ctx.fillStyle = '#3b2f4a40';
    ctx.beginPath(); ctx.arc(j.cx + dx, j.cy + dy, R * 0.38, 0, Math.PI * 2); ctx.fill();
  }
  drawSwipe();
}

/**
 * The swipe is drawn as its direction only: a soft line from where the thumb landed, eased towards
 * the way the swipe is heading, which fades out after release.
 */
const trail = { x: 0, y: 0, a: 0, len: 0, alpha: 0, live: false };
function drawSwipe() {
  const st = input.stroke;
  if (st && st.length > 1) {
    const a = st[0]!, b = st[st.length - 1]!;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d > 6) {
      const ang = Math.atan2(dy, dx);
      if (!trail.live) { trail.a = ang; trail.len = 0; }
      let da = ang - trail.a;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      trail.a += da * 0.35;
      trail.len += (Math.min(150, d) - trail.len) * 0.35;
      trail.x = a.x; trail.y = a.y; trail.alpha = 1; trail.live = true;
    }
  } else {
    trail.live = false;
    trail.alpha = Math.max(0, trail.alpha - 0.07);
  }
  if (trail.alpha <= 0 || trail.len < 4) return;
  const ex = trail.x + Math.cos(trail.a) * trail.len, ey = trail.y + Math.sin(trail.a) * trail.len;
  const grad = ctx.createLinearGradient(trail.x, trail.y, ex, ey);
  grad.addColorStop(0, 'rgba(232,115,95,0)');
  grad.addColorStop(1, `rgba(232,115,95,${0.75 * trail.alpha})`);
  ctx.strokeStyle = grad; ctx.lineCap = 'round'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(trail.x, trail.y); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.fillStyle = `rgba(232,115,95,${0.85 * trail.alpha})`;
  ctx.beginPath(); ctx.arc(ex, ey, 6, 0, Math.PI * 2); ctx.fill();
}

// ------------------------------------------------------------------ homepage: flick the shuttle, tilt the tile
let best = 0;
try { best = Number(localStorage.getItem('shuttl.best')) || 0; } catch { /* no storage */ }
function showBest() { const el = $('best'); el.hidden = !best; el.innerHTML = best ? `Best rally <b>${best}</b>` : ''; }
showBest();
const skirt = new Path2D(SKIRT);
const toy = { x: 0, y: 0, fx: 0, fy: 0, tx: 0, ty: 0, t: 1, dur: 0.6, arc: 0, rot: 0, placed: false,
  trail: [] as { x: number; y: number }[], bursts: [] as { x: number; y: number; t: number }[] };
$('menu').addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('.tile') || !$('how').hidden) return;
  unlockAudio();
  const p = toyPos();
  toy.fx = p.x; toy.fy = p.y; toy.tx = e.clientX; toy.ty = e.clientY; toy.t = 0;
  const d = Math.hypot(toy.tx - toy.fx, toy.ty - toy.fy);
  toy.dur = 0.35 + Math.min(0.45, d / 1400);
  toy.arc = Math.min(220, 40 + d * 0.45);
  sfx.hit(d > 500 ? 'smash' : d > 220 ? 'drive' : 'soft', false);
  buzz(8);
  $('menu').classList.add('flicked');
});
function toyPos() {
  if (toy.t >= 1) return { x: toy.x, y: toy.y };
  const k = toy.t, e = 1 - (1 - k) * (1 - k);
  return { x: toy.fx + (toy.tx - toy.fx) * e, y: toy.fy + (toy.ty - toy.fy) * e - toy.arc * Math.sin(Math.PI * e) };
}
function drawToy(w: number, h: number, dt: number) {
  if (!toy.placed || w !== lastW) { toy.x = w * (w > h ? 0.4 : 0.72); toy.y = h * (w > h ? 0.38 : 0.3); toy.placed = true; lastW = w; }
  const before = toyPos();
  if (toy.t < 1) {
    toy.t = Math.min(1, toy.t + dt / toy.dur);
    if (toy.t >= 1) { toy.x = toy.tx; toy.y = toy.ty; toy.bursts.push({ x: toy.x, y: toy.y, t: 0 }); sfx.land(); }
  }
  const p = toyPos();
  const vx = p.x - before.x, vy = p.y - before.y;
  const target = toy.t < 1 && Math.hypot(vx, vy) > 0.5 ? Math.atan2(-vx, vy) : 0.6 + Math.sin(performance.now() / 700) * 0.08;
  let dr = target - toy.rot;
  while (dr > Math.PI) dr -= Math.PI * 2;
  while (dr < -Math.PI) dr += Math.PI * 2;
  toy.rot += dr * Math.min(1, dt * 14);
  const bob = toy.t >= 1 ? Math.sin(performance.now() / 600) * 5 : 0;
  toy.trail.push({ x: p.x, y: p.y + bob });
  if (toy.trail.length > 18) toy.trail.shift();
  for (let i = 1; i < toy.trail.length; i++) {
    const a = toy.trail[i - 1]!, b = toy.trail[i]!;
    ctx.strokeStyle = `rgba(232,115,95,${(i / toy.trail.length) * 0.5})`;
    ctx.lineWidth = 2 + (i / toy.trail.length) * 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (const b of toy.bursts) {
    b.t += dt;
    const k = b.t / 0.6;
    ctx.strokeStyle = `rgba(232,115,95,${1 - k})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(b.x, b.y, 10 + k * 46, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, r = 14 + k * 60;
      ctx.fillStyle = i % 2 ? `rgba(184,164,240,${1 - k})` : `rgba(111,207,165,${1 - k})`;
      ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r, 3 * (1 - k) + 1, 0, Math.PI * 2); ctx.fill();
    }
  }
  toy.bursts = toy.bursts.filter((b) => b.t < 0.6);
  const s = Math.min(w, h) / 900;
  ctx.save();
  ctx.translate(p.x, p.y + bob); ctx.rotate(toy.rot); ctx.scale(s, s);
  ctx.shadowColor = 'rgba(232,115,95,.45)'; ctx.shadowBlur = 22;
  ctx.fillStyle = SORBET.peach;
  ctx.fill(skirt);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#fffaf5'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [x, y] of FOLDS) { ctx.moveTo(0, 12); ctx.lineTo(x, y); }
  ctx.moveTo(-12, 12.5); ctx.lineTo(12, 12.5);
  ctx.stroke();
  ctx.fillStyle = SORBET.lavInk;
  ctx.beginPath(); ctx.arc(CORK.cx, CORK.cy, CORK.r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
let lastW = 0;
// The tile leans a little towards the pointer, or with the phone's tilt.
const tile = $('tile');
window.addEventListener('pointermove', (e) => {
  if (state !== 'menu') return;
  tile.style.setProperty('--ry', `${((e.clientX / innerWidth) - 0.5) * 8}deg`);
  tile.style.setProperty('--rx', `${(0.5 - e.clientY / innerHeight) * 6}deg`);
});
window.addEventListener('deviceorientation', (e) => {
  if (state !== 'menu' || e.gamma === null || e.beta === null) return;
  tile.style.setProperty('--ry', `${Math.max(-6, Math.min(6, e.gamma / 6))}deg`);
  tile.style.setProperty('--rx', `${Math.max(-5, Math.min(5, (45 - e.beta) / 9))}deg`);
});

// ------------------------------------------------------------------ loop
let W = 0, H = 0;
function resize() {
  W = innerWidth; H = innerHeight;
  scene.resize(W, H);
  const dpr = Math.min(devicePixelRatio, 2);
  fx.width = Math.round(W * dpr); fx.height = Math.round(H * dpr);
}
addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (state === 'play' || state === 'menu') game.update(dt);
  if (state === 'menu' && game.mode === 'over') game = attract();
  handleEvents();
  if (state === 'play') hud();
  const preview = state === 'play' && draft ? game.previewTarget(draft) : null;
  livePower();
  scene.render(game, preview, dt, { attract: state === 'menu', markers: state === 'play' });
  overlayDt = dt;
  tile.style.setProperty('--fy', `${Math.sin(now / 900) * 4}px`);
  drawOverlay(W, H);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
panels('menu');
(window as unknown as { baddy: unknown }).baddy = { get game() { return game; }, scene, start: startMatch };

/** The service worker (dist/sw.js, written at build time) caches the whole app on first visit. */
function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      const hadController = !!navigator.serviceWorker.controller;
      const startedAt = performance.now();
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController && performance.now() - startedAt < 8000) location.reload();
      });
      if (reg.waiting) reg.waiting.postMessage('skip-waiting');
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && hadController && performance.now() - startedAt < 8000) w.postMessage('skip-waiting');
        });
      });
    } catch (e) {
      console.warn('Service worker registration failed', e);
    }
  });
}
