import './ui/styles.css';
import { Game, type Settings, type SwingRead } from './sim/game';
import { SHOTS, type Swipe } from './sim/shots';
import { Scene } from './render/scene';
import { Input } from './ui/input';
import { buzz, sfx, unlockAudio } from './ui/audio';

registerServiceWorker();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const KEY = 'baddy.settings.v1';

type AppSettings = Settings & { view: 'landscape' | 'portrait' };

function loadSettings(): AppSettings {
  const d: AppSettings = { points: 11, difficulty: 'standard', lefty: false, view: 'landscape' };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    if (s.points === 11 || s.points === 21) d.points = s.points;
    if (s.difficulty === 'casual' || s.difficulty === 'standard' || s.difficulty === 'pro') d.difficulty = s.difficulty;
    if (typeof s.lefty === 'boolean') d.lefty = s.lefty;
    const v = (s as Partial<AppSettings>).view;
    if (v === 'portrait' || v === 'landscape') d.view = v;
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
    scene.zoom = Math.min(1.6, Math.max(0.6, scene.zoom * f));
    clearTimeout(zoomSave);
    zoomSave = window.setTimeout(() => { try { localStorage.setItem('baddy.zoom', String(scene.zoom)); } catch { /* no storage */ } }, 400);
  },
});
input.lefty = settings.lefty;

// ------------------------------------------------------------------ menus
function syncSeg() {
  for (const seg of document.querySelectorAll<HTMLElement>('.seg')) {
    const k = seg.dataset.key as keyof AppSettings;
    for (const b of seg.querySelectorAll<HTMLButtonElement>('button')) b.classList.toggle('on', String(settings[k]) === b.dataset.v);
  }
  document.body.className = `want-${settings.view}${settings.lefty ? ' lefty' : ''}`;
  document.querySelectorAll('.side-move').forEach((e) => (e.textContent = settings.lefty ? 'right' : 'left'));
  document.querySelectorAll('.side-hit').forEach((e) => (e.textContent = settings.lefty ? 'left' : 'right'));
}
for (const seg of document.querySelectorAll<HTMLElement>('.seg')) {
  seg.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const k = seg.dataset.key!, v = b.dataset.v!;
    if (k === 'points') settings.points = v === '21' ? 21 : 11;
    if (k === 'difficulty') settings.difficulty = v as Settings['difficulty'];
    if (k === 'lefty') settings.lefty = v === 'true';
    if (k === 'view') settings.view = v === 'portrait' ? 'portrait' : 'landscape';
    input.lefty = settings.lefty;
    save(); syncSeg();
  });
}
syncSeg();

const show = (id: string, on: boolean) => { $(id).hidden = !on; };
function panels(which: string | null) {
  for (const id of ['menu', 'how', 'paused', 'result']) show(id, id === which);
  show('hud', state === 'play' || state === 'paused');
}

function startMatch() {
  unlockAudio();
  game = new Game({ ...settings });
  state = 'play';
  panels(null);
  void document.documentElement.requestFullscreen?.().catch(() => {});
  void (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.(settings.view).catch(() => {});
}
$('play').onclick = startMatch;
const diveBtn = $('dive');
diveBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (state === 'play') game.dive(); });
window.addEventListener('keydown', (e) => { if (e.key === ' ' && state === 'play') { e.preventDefault(); game.dive(); } });
$('again').onclick = startMatch;
$('howBtn').onclick = () => panels('how');
$('howBack').onclick = () => panels('menu');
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
  diveBtn.classList.toggle('ready', g.canDive);
  diveBtn.style.visibility = g.mode === 'rally' ? 'visible' : 'hidden';
  const side = settings.lefty ? 'left' : 'right';
  $('hint').textContent = g.mode === 'serve' && g.server === 'p'
    ? `Your serve: swipe up on the ${side}. Long for a deep serve, short for a short one.` : '';
}

function handleEvents() {
  for (const e of game.events.splice(0)) {
    if (state !== 'play') continue;
    switch (e.type) {
      case 'hit': {
        const shot = SHOTS[e.shot];
        sfx.hit(shot.pace, e.perfect);
        if (shot.pace === 'smash') scene.kick(e.rush ? 0.35 : 0.18);
        if (e.who === 'p') {
          if (e.rush) callout('RUSH!', 'perfect');
          else if (e.mishit) callout('Mishit!', 'bad');
          else if (e.perfect) callout('Perfect', 'perfect');
          buzz(shot.pace === 'smash' ? 30 : e.perfect ? 12 : 6);
        }
        if (game.rally === 20) sfx.crowd(20);
        break;
      }
      case 'whiff': callout(e.reason, 'bad'); break;
      case 'land': sfx.land(); if (e.inside) buzz(20); break;
      case 'swing': showRead(e.read); break;
      case 'point': {
        const mine = e.winner === 'p';
        const text = mine ? (e.reason === 'Winner' ? 'Winner!' : `${e.reason}: your point`) : e.reason === 'Winner' ? 'Point to CPU' : `${e.reason}: CPU point`;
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
    m.style.left = `${50 + Math.max(-1.15, Math.min(1.15, dt / w)) * 40}%`;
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
function drawOverlay(w: number, h: number) {
  const dpr = Math.min(devicePixelRatio, 2);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (state !== 'play') return;
  const g = game;
  // Timing ring around the incoming shuttle: closes on the ideal moment.
  if (g.ideal && g.sh.live && g.sh.lastHitter === 'a') {
    const tt = g.ideal.t - g.t;
    if (tt < 0.9 && tt > -g.level.window) {
      const s = scene.toScreen(g.sh.p, w, h);
      const r = 18 + Math.max(0, tt) * 120;
      const low = g.stamina < 30 ? 0.8 : 1;
      const inWin = Math.abs(tt) <= g.level.window * low, perfect = Math.abs(tt) <= g.level.perfect * low;
      ctx.lineWidth = 4;
      ctx.strokeStyle = perfect ? '#ffd23f' : inWin ? '#c6f432' : '#ffffffcc';
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffd23f88';
      ctx.beginPath(); ctx.arc(s.x, s.y, 18, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // Joystick ring, only while the thumb is down.
  const j = input.joy;
  if (j) {
    const R = Math.min(w, h) * 0.11;
    ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(j.cx, j.cy, R, 0, Math.PI * 2); ctx.stroke();
    let dx = j.x - j.cx, dy = j.y - j.cy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    ctx.fillStyle = '#ffffff66';
    ctx.beginPath(); ctx.arc(j.cx + dx, j.cy + dy, R * 0.38, 0, Math.PI * 2); ctx.fill();
  }
  // The swipe stroke.
  const st = input.stroke;
  if (st && st.length > 1) {
    ctx.strokeStyle = '#c6f432aa'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(st[0]!.x, st[0]!.y);
    for (const p of st) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
}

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
