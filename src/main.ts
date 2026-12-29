import './ui/styles.css';
import { Game, TIRED, type Settings, type SwingRead } from './sim/game';
import { SHOTS, type Swipe } from './sim/shots';
import { Scene } from './render/scene';
import { DEFAULT_SENSITIVITY, Input, isSensitivity, stickRadius, type Sensitivity } from './ui/input';
import { buzz, canBuzz, haptics, hushAudio, setSound, setSounds, sfx, unlockAudio, wakeAudio } from './ui/audio';
import { Help } from './ui/help';
import { HOME_OPTIONS, HomeScroller } from './ui/home';
import { ShuttleHome } from './render/shuttleHome';
import { DEFAULT_ZOOM, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, cleanZoom, zoomDistance } from './ui/zoom';
import { fade, fading } from './ui/fade';
import { TAP_LEAD, tapped, watchTaps } from './ui/tap';
import { Opening, revealHome } from './ui/splash';
import { closeProfile, openProfile, openShots } from './ui/profile';
import { Tally, addMatch, loadRecord, saveRecord, summary } from './ui/record';
import { earnings, gearFor, item, loadLocker, outfitFor, saveLocker, type Locker } from './ui/shop';
import { ShopPage } from './ui/shopPage';
import type { Stage } from './render/stage';
import { FLOOR, FLOOR_KEY, HOME_KEY, PLAYER_KEY, SHOP, SHOP_KEY, SOUNDS_KEY, STYLE, STYLE_KEY, VENUE, VENUES, VENUE_KEY, readAthlete, readHome, readSounds, type HomeStyle, type AthleteId } from './render/style';
import { CHARACTERS, STAT_BARS, VENUE_NAMES, character, lineup, playerPicture, statBar, venuePicture } from './ui/roster';

// Changing the venue or art style reloads the page; the opening doesn't play again for that.
let reopening = false;
try { reopening = !!sessionStorage.getItem('shuttl.page'); } catch { /* no storage */ }
if (reopening) { document.getElementById('splash')?.remove(); revealHome(); }

registerServiceWorker();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const KEY = 'baddy.settings.v1';

/** The match settings plus the ones only this device's controls need. */
type AppSettings = Settings & { tolerance: number; sensitivity: Sensitivity; autoCentre: boolean; haptics: boolean; sound: boolean; zoom: number };

/** Shot tolerance runs in whole steps from 0 (strict) to 5. */
const isTolerance = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 5;

/** The settings that are simply on or off. */
type Switch = 'autoCentre' | 'haptics' | 'sound';

function loadSettings(): AppSettings {
  const d: AppSettings = { points: 11, difficulty: 'standard', lefty: false, format: 'singles', sensitivity: DEFAULT_SENSITIVITY, tolerance: 0, autoCentre: false, haptics: true, sound: true, zoom: DEFAULT_ZOOM };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AppSettings>;
    if (s.points === 11 || s.points === 15 || s.points === 21) d.points = s.points;
    if (s.difficulty === 'casual' || s.difficulty === 'standard' || s.difficulty === 'pro') d.difficulty = s.difficulty;
    if (typeof s.lefty === 'boolean') d.lefty = s.lefty;
    if (s.format === 'singles' || s.format === 'doubles') d.format = s.format;
    if (isSensitivity(s.sensitivity)) d.sensitivity = s.sensitivity;
    if (isTolerance(s.tolerance)) d.tolerance = s.tolerance;
    if (typeof s.autoCentre === 'boolean') d.autoCentre = s.autoCentre;
    if (typeof s.haptics === 'boolean') d.haptics = s.haptics;
    if (typeof s.sound === 'boolean') d.sound = s.sound;
    d.zoom = cleanZoom(s.zoom);
  } catch { /* no storage */ }
  return d;
}
const settings = loadSettings();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* no storage */ } };

const scene = new Scene($<HTMLCanvasElement>('gl'));
const fx = $<HTMLCanvasElement>('fx');
const ctx = fx.getContext('2d')!;
let game: Game = attract();
/** The system's reduced-motion setting: no screen shake, and nothing slides or walks across. */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
watchTaps(() => calm.matches);
let state: 'menu' | 'play' | 'paused' | 'result' = 'menu';
let draft: Swipe | null = null;
/** Seconds left before a rally picks up after a pause, so both thumbs can find their places. */
let hold = 0;
const HOLD = 1.8;

function attract() {
  const g = new Game({ ...settings, difficulty: 'pro' });
  g.autopilot = true;
  return g;
}

const input = new Input($('touch'), {
  move: (x, z) => { game.move.x = x; game.move.z = z; },
  dash: () => { if (!hold) game.dash(); },
  swipe: (s, age) => { if (state === 'play' && !hold) game.swing(s, age); },
  drafting: (s) => { draft = s; },
});
/** Pass the settings that act outside the match on to the parts that use them. */
function applySettings() {
  input.lefty = settings.lefty;
  input.sensitivity = settings.sensitivity;
  haptics.on = settings.haptics;
  setSound(settings.sound);
  scene.zoom = zoomDistance(settings.zoom);
  // The match plays from its own copy of the settings, and this one may change part-way.
  game.settings.autoCentre = settings.autoCentre;
  game.settings.tolerance = settings.tolerance;
}
applySettings();

let player = readAthlete();
/** Gets everyone the next match needs on court. Asking again is free once they are there, and retries whoever failed. */
const seatPlayers = () => scene.setPlayer(player, settings.format === 'doubles');
const applyPlayer = () => { seatPlayers().catch((e) => console.warn('A player model failed to load', e)); };

// ------------------------------------------------------------------ shop
let locker: Locker = loadLocker();
/** Puts what you wear on your player and on the shuttle. */
function wearGear() { if (SHOP) scene.wear(outfitFor(locker.worn), item('shuttle', locker.worn.shuttle).shuttle ?? null); }
wearGear();
const shop = SHOP ? new ShopPage({
  locker: () => locker,
  save: (l) => { locker = l; saveLocker(l); wearGear(); syncSeg(); },
  still: () => calm.matches,
  tap: (bought) => { wakeAudio(); if (bought) sfx.tap(); else sfx.tick(); buzz(bought ? 20 : 5); },
}) : null;
$('homeShop').hidden = !SHOP;

// ------------------------------------------------------------------ home
let sounds = readSounds();
let home: HomeStyle = readHome(), scroller: HomeScroller | null = null, shuttleHome: ShuttleHome | null = null;
/** Puts up the chosen home screen: the scrolling shuttle, or buttons over a live rally. */
function setHome(to: HomeStyle) {
  home = to;
  $('menu').dataset.home = home;
  if (home === 'shuttle' && !scroller) {
    const spot = document.querySelector('.home-spot')!, shuttle = new ShuttleHome(HOME_OPTIONS, () => spot.getBoundingClientRect());
    shuttle.still = calm.matches;
    calm.addEventListener('change', () => { shuttle.still = calm.matches; });
    scroller = new HomeScroller($('homeShuttle'), shuttle, {
      // Play has no racket sound: it would be a hit before the serve.
      tap: (id) => { wakeAudio(); if (id !== 'play') sfx.tap(); },
      open: (id) => { if (state === 'menu') { if (id === 'play') startMatch(); else go(id); } },
      passed: () => { sfx.tick(); buzz(5); },
    });
    shuttleHome = shuttle;
  }
  scene.home = home === 'shuttle' ? shuttleHome : null;
  // Without its model the shuttle home would be an empty wall, so show the court; choosing Shuttle again retries.
  if (home === 'shuttle') shuttleHome!.load().catch((e) => { console.warn('The shuttle could not be loaded', e); if (home === 'shuttle') { setHome('court'); syncSeg(); } });
}

// A browser only lets sound start from a touch, so the first one on home readies it for the scroll's ticks.
$('homeShuttle').addEventListener('pointerup', wakeAudio);
setHome(home);

// ------------------------------------------------------------------ menus
// Court lighting is always Soft (the Normal and Bright options were removed).
scene.setLighting('soft');
function syncSeg() {
  for (const seg of document.querySelectorAll<HTMLElement>('.seg')) {
    const k = seg.dataset.key as keyof AppSettings | 'look' | 'floor' | 'home' | 'sounds' | 'shop';
    const cur = k === 'look' ? STYLE : k === 'floor' ? FLOOR : k === 'home' ? home : k === 'sounds' ? sounds : k === 'shop' ? (SHOP ? 'on' : 'off') : String(settings[k]);
    for (const b of seg.querySelectorAll<HTMLButtonElement>('button')) b.classList.toggle('on', cur === b.dataset.v);
  }
  for (const sw of document.querySelectorAll<HTMLElement>('[role=switch]')) sw.setAttribute('aria-checked', String(settings[sw.dataset.key as Switch]));
  for (const b of document.querySelectorAll<HTMLElement>('.pick')) b.setAttribute('aria-pressed', String(b.dataset.v === VENUE));
  $<HTMLImageElement>('homePlayer').src = playerPicture(player);
  $('homePlayerName').textContent = character(player).name;
  $<HTMLImageElement>('homeVenue').src = venuePicture(VENUE);
  const format = `${settings.format === 'doubles' ? 'Doubles' : 'Singles'} to ${settings.points}`;
  $('homeMatch').textContent = format;
  scroller?.note('match', format);
  scroller?.note('player', character(player).name);
  scroller?.note('play', `${VENUE_NAMES[VENUE]}, ${settings.difficulty} opponent${settings.format === 'doubles' ? 's' : ''}`);
  scroller?.note('settings', 'Controls and display');
  if (SHOP) { scroller?.note('shop', `${locker.coins} coins`); $('homeCoins').textContent = `${locker.coins} coins`; }
  $('zoomPct').textContent = `${settings.zoom}%`;
  $<HTMLButtonElement>('zoomOut').disabled = settings.zoom <= ZOOM_MIN;
  $<HTMLButtonElement>('zoomIn').disabled = settings.zoom >= ZOOM_MAX;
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
    if (k === 'format') { settings.format = v === 'doubles' ? 'doubles' : 'singles'; if (state === 'menu') game = attract(); applyPlayer(); }
    if (k === 'sensitivity') { const n = Number(v); if (isSensitivity(n)) settings.sensitivity = n; }
    if (k === 'tolerance') { const n = Number(v); if (isTolerance(n)) settings.tolerance = n; }
    // The art style and court are feature flags read at start-up, so switching one reloads with the new look.
    if (k === 'look') { if (v !== STYLE) restartWith(STYLE_KEY, v, 'settings'); return; }
    if (k === 'floor') { if (v !== FLOOR) restartWith(FLOOR_KEY, v, 'settings'); return; }
    if (k === 'shop') { if ((v === 'on') !== SHOP) restartWith(SHOP_KEY, v, 'settings'); return; }
    if (k === 'home') { setHome(v === 'court' ? 'court' : 'shuttle'); try { localStorage.setItem(HOME_KEY, home); } catch { /* no storage */ } }
    if (k === 'sounds') {
      sounds = v === 'classic' ? 'classic' : 'court';
      try { localStorage.setItem(SOUNDS_KEY, sounds); } catch { /* no storage */ }
      setSounds(sounds); unlockAudio();
      sfx.hit('smash', { q: 0, perfect: true, mishit: false }, true);
    }
    if (k === 'zoom') settings.zoom = v === 'reset' ? DEFAULT_ZOOM : cleanZoom(settings.zoom + Number(v) * ZOOM_STEP);
    applySettings();
    save(); syncSeg();
  });
}
for (const sw of document.querySelectorAll<HTMLElement>('[role=switch]')) {
  sw.addEventListener('click', () => {
    const k = sw.dataset.key as Switch;
    settings[k] = !settings[k];
    applySettings();
    if (k === 'haptics') buzz(20);
    if (k === 'sound' && settings.sound) { unlockAudio(); sfx.hit('drive', { q: 0.2, perfect: false, mishit: false }, true); }
    save(); syncSeg();
  });
}
/** Saves something the scene is built from, then reloads and comes back to the same page. */
const PAGE_KEY = 'shuttl.page';
function restartWith(key: string, value: string, page: string) {
  try { localStorage.setItem(key, value); sessionStorage.setItem(PAGE_KEY, page); } catch { /* no storage */ }
  location.reload();
}
function picks(box: string, items: { id: string; name: string; src: string }[], choose: (id: string) => void) {
  $(box).replaceChildren(...items.map(({ id, name, src }) => {
    const b = document.createElement('button'), img = document.createElement('img');
    b.className = 'pick'; b.dataset.v = id; img.src = src; img.alt = '';
    b.append(img, name);
    b.onclick = () => choose(id);
    return b;
  }));
}
picks('venuePicks', VENUES.map((id) => ({ id, name: VENUE_NAMES[id], src: venuePicture(id) })), (id) => {
  if (id !== VENUE) restartWith(VENUE_KEY, id, 'match');
});
// Safari on iPhone has no vibration for web pages, so say so instead of offering a dead switch.
if (!canBuzz()) {
  document.querySelector<HTMLButtonElement>('.switch[data-key=haptics]')!.hidden = true;
  $('hapticsNone').hidden = false;
}
syncSeg();
// The match's models are large enough to stutter the opening, so they are fetched once it has landed.
let opening = reopening ? null : new Opening(() => (home === 'shuttle' ? shuttleHome : null), () => { opening = null; applyPlayer(); });
if (!opening) applyPlayer();

// The Character page: the character stands on a stage of their own, and a swipe brings on the next one.
let stage: Stage | null = null;
$('dots').replaceChildren(...CHARACTERS.map(() => document.createElement('i')));
function writeBio(way: number) {
  const me = character(player), bio = $('bio');
  $('heroName').textContent = me.name;
  $('heroAbout').textContent = me.about;
  $('heroStats').replaceChildren(...STAT_BARS.map(([key, label]) => {
    const box = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label;
    dd.style.setProperty('--v', `${statBar(me.stats[key])}%`);
    dd.setAttribute('aria-label', `${statBar(me.stats[key])} out of 100`);
    box.append(dt, dd);
    return box;
  }));
  [...$('dots').children].forEach((d, i) => d.classList.toggle('on', CHARACTERS[i] === me));
  // On a wide screen people cross behind the words, so those wait for them to pass.
  if (way && !calm.matches) bio.animate([{ opacity: 0, transform: `translateX(${-way * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'ease-out', fill: 'backwards', delay: W > H ? 520 : 0 });
}
function openStage() {
  $('playerNote').textContent = '';
  writeBio(0);
  standing = null;
  stage = scene.openStage(() => $('stand').getBoundingClientRect(), character(player).tint);
  bringOn(player, 0);
}
/** The match gets the character chosen, once, when the page closes. */
function closeStage() {
  scene.closeStage(); stage = null;
  applyPlayer();
}
/** Neighbours are fetched once someone is standing there, so the next swipe has them ready. */
const beside = (id: AthleteId, step: number) => {
  const at = CHARACTERS.indexOf(character(id));
  return CHARACTERS[(at + step + CHARACTERS.length) % CHARACTERS.length]!.id;
};
const WAITING = 'On their way';
/** Who to go back to if the next download fails. */
let standing: AthleteId | null = null;
function bringOn(id: AthleteId, way: -1 | 0 | 1) {
  const on = stage!;
  const slow = window.setTimeout(() => { if (stage === on && player === id) $('playerNote').textContent = WAITING; }, 500);
  on.still = calm.matches;
  on.show(id, way, character(id).tint).then(() => {
    if (stage !== on || player !== id) return;
    standing = id;
    if ($('playerNote').textContent === WAITING) $('playerNote').textContent = '';
    window.setTimeout(() => { if (stage === on) for (const s of [1, -1]) on.load(beside(id, s)).catch(() => {}); }, way ? 900 : 100);
  }, (e) => {
    console.warn('Player model failed to load', e);
    if (stage !== on || player !== id) return;
    if (standing) choose(standing, 0);
    $('playerNote').textContent = `Couldn't load ${character(id).name}. Check your connection and try again.`;
  }).finally(() => clearTimeout(slow));
}
function choose(id: AthleteId, way: -1 | 0 | 1) {
  if (!stage) return;
  $('playerNote').textContent = '';
  bringOn(id, way);
  player = id;
  try { localStorage.setItem(PLAYER_KEY, id); } catch { /* no storage */ }
  writeBio(way); syncSeg();
}
/** Swiping left walks everyone left, and the next one comes on from the right. */
const nextPlayer = (step: 1 | -1) => choose(beside(player, step), step === 1 ? -1 : 1);
$('prevPlayer').onclick = () => nextPlayer(-1);
$('nextPlayer').onclick = () => nextPlayer(1);
window.addEventListener('keydown', (e) => { if (stage && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) nextPlayer(e.key === 'ArrowRight' ? 1 : -1); });
{
  const page = $('player');
  let from: { id: number; x: number; y: number } | null = null;
  page.addEventListener('pointerdown', (e) => { if (e.isPrimary) from = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
  page.addEventListener('pointermove', (e) => {
    if (!from || e.pointerId !== from.id) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (Math.abs(dx) < 32 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    from = null;
    nextPlayer(dx < 0 ? 1 : -1);
  });
  for (const end of ['pointerup', 'pointercancel']) page.addEventListener(end, () => { from = null; });
}

/** It slides away by itself, then says so. */
const help = new Help($('how'), () => calm.matches, () => closeTop());
const show = (id: string, on: boolean) => { $(id).hidden = !on; };
function waiting(text: string) { $('waiting').textContent = text; show('waiting', !!text); }
function panels(which: string | null) {
  asked++;
  waiting('');
  for (const id of ['menu', 'profile', 'shots', 'player', 'shop', 'match', 'settings', 'how', 'paused', 'result']) show(id, id === which);
  // Help is a sheet over the page it was opened from.
  if (which === 'how') show(state === 'paused' ? 'paused' : 'menu', true);
  show('hud', state === 'play');
  // Rows that reload the app or change home can't be used mid-match.
  $('settings').classList.toggle('in-match', state === 'paused');
  if (which === 'how') help.open(settings.lefty); else help.stop();
  if (which === 'paused') openPause();
  if (which === 'menu' && home === 'shuttle') { scroller?.note('profile', summary(record).style?.name ?? 'Your games and shots'); scroller?.back(); }
  if (which === 'player') openStage(); else if (stage) closeStage();
  shop?.close();
  if (which === 'shop') shop?.open(player);
  closeProfile();
  if (which === 'profile') openProfile(record, () => calm.matches);
  if (which === 'shots') openShots(record);
}

/** Your games so far, and the one being played: it joins them when it is finished. */
let record = loadRecord();
let tally = new Tally(0);
/** Coins from the match just finished. */
let earned = 0;

/** Counts the calls to startMatch and to panels, so a match that was waiting doesn't start once you have moved on. */
let asked = 0;
/** The colour to fade through: the option's own on the shuttle home, so that home melts into its background. */
function fadeColour(to: string) {
  if (state === 'paused') return '#3b2f4a';
  return (home === 'shuttle' && !$('menu').hidden && HOME_OPTIONS.find((o) => o.id === to)?.bg) || '#fff5ee';
}
/** Fades into a match once its players are on court: at once, unless they are still downloading. */
async function startMatch() {
  if (fading()) return;
  unlockAudio();
  const mine = ++asked;
  const slow = window.setTimeout(() => { if (mine === asked) waiting('Players on their way'); }, 300);
  try { await seatPlayers(); } catch (e) {
    console.warn('A player model failed to load', e);
    if (mine === asked) waiting("Couldn't load the players. Check your connection and try again.");
    return;
  } finally { clearTimeout(slow); }
  if (mine === asked) await fade(fadeColour('play'), calm.matches, () => { if (mine === asked) beginMatch(); });
}
function beginMatch() {
  game = new Game({ ...settings, profiles: lineup(player, settings.format === 'doubles', SHOP ? gearFor(locker.worn) : {}) });
  earned = 0;
  tally = new Tally(game.you);
  state = 'play';
  setHold(0);
  closePages();
  panels(null);
  void document.documentElement.requestFullscreen?.().catch(() => {});
}
$('play').onclick = startMatch;
// The page closes first, so the phone's back button doesn't reopen it after the match.
$('firstGame').onclick = () => { if (pageOpen()) history.replaceState(null, ''); startMatch(); };
$('again').onclick = startMatch;
/** Leaves the page once the tapped words have moved, unless something else has by then. */
function leave(then: () => void) {
  if (calm.matches) { then(); return; }
  const mine = asked;
  window.setTimeout(() => { if (mine === asked) then(); }, TAP_LEAD);
}
// Anything with data-go opens that page; a page's back button goes to 'menu', and doesn't wait.
for (const b of document.querySelectorAll<HTMLElement>('[data-go]')) {
  const to = b.dataset.go!;
  b.addEventListener('click', () => { if (to === 'menu') go(to); else leave(() => go(to)); });
}
/** Pages opened from home are history entries, so the phone's back button closes them. */
type Entry = { page?: string; depth?: number } | null;
const pageOpen = () => (history.state as Entry)?.page;
const depth = () => (history.state as Entry)?.depth ?? 0;
/** Drops every page's history entry at once, for leaving a match or its pause menu. */
function closePages() { if (depth()) history.go(-depth()); }
function go(page: string) {
  if (page === 'menu') { if (pageOpen()) history.back(); else panels('menu'); return; }
  const open = () => { history.pushState({ page, depth: depth() + 1 }, ''); panels(page); };
  // Help is a sheet that slides up over home, so home stays in sight.
  if ($('menu').hidden || page === 'how') { open(); return; }
  const mine = asked;
  void fade(fadeColour(page), calm.matches, () => {
    if (mine !== asked) return;
    open();
    // The fade stands in for the page's own way in.
    for (const a of $(page).getAnimations()) a.finish();
  });
}
addEventListener('popstate', () => {
  if (state === 'menu') panels(pageOpen() ?? 'menu');
  // Back out of the pause menu is back to the match.
  else if (state === 'paused') { const page = pageOpen(); if (page) panels(page); else resume(); }
});
/** Stops the match and opens the pause menu over it. */
function pause() { if (state === 'play') { state = 'paused'; setHold(0); go('paused'); } }
function resume() {
  state = 'play';
  setHold(game.mode === 'rally' ? HOLD : 0);
  panels(null);
}
function setHold(s: number) {
  hold = Math.max(0, s);
  show('ready', hold > 0);
  if (hold) $('ready').textContent = String(Math.ceil(hold / HOLD * 3));
}
/** Closes the page on top; from the first one over a match, that is back to the match. */
function closeTop() { if (state === 'paused' && depth() <= 1) { resume(); closePages(); } else if (state !== 'play') go('menu'); }
$('pause').onclick = pause;
$('resume').onclick = () => leave(closeTop);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.repeat) { if (state === 'paused') closeTop(); else pause(); } });
const toMenu = () => { state = 'menu'; closePages(); game = attract(); panels('menu'); };
/** Restart and Quit throw the match away, so the first tap asks and the second does it. */
const RISKY: [string, () => void][] = [['restart', startMatch], ['quit', toMenu]];
/** A nervous double tap isn't an answer, and a question left alone is taken back. */
const DOUBLE_TAP = 400, ASK_FOR = 4000;
let askedAt = 0, askTimer = 0;
function ask(which: string | null) {
  clearTimeout(askTimer);
  for (const [id] of RISKY) {
    const b = $(id), asking = id === which, word = b.querySelector('span')!;
    b.classList.toggle('asking', asking);
    word.textContent = word.textContent!.replace('?', '') + (asking ? '?' : '');
    b.querySelector('small')!.textContent = asking ? 'Tap again to confirm' : '';
  }
  if (which) { askedAt = performance.now(); askTimer = window.setTimeout(() => ask(null), ASK_FOR); }
}
for (const [id, act] of RISKY) {
  $(id).onclick = (e) => {
    e.stopPropagation();
    tapped($(id), calm.matches);
    if (!$(id).classList.contains('asking')) ask(id);
    else if (performance.now() - askedAt > DOUBLE_TAP) act();
  };
}
$('paused').addEventListener('click', () => ask(null));
function openPause() {
  ask(null);
  $('pauseYou').textContent = String(game.score.p);
  $('pauseThem').textContent = String(game.score.a);
  $('pauseFormat').textContent = `${settings.format === 'doubles' ? 'Doubles' : 'Singles'} to ${settings.points}`;
  $('paused').focus({ preventScroll: true });
}
$('toMenu').onclick = toMenu;
document.addEventListener('visibilitychange', () => { hushAudio(document.hidden); if (document.hidden) pause(); });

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
  ($('rush').querySelector('b') as HTMLElement).style.width = `${g.rushMeter}%`;
  $('rush').classList.toggle('full', g.rushMeter >= 100);
  const r = $('rally');
  const under = g.rally >= 6 && g.mode === 'rally' ? `Rally ${g.rally}` : g.gamePoint ? 'Game point' : '';
  r.style.opacity = under ? '1' : '0';
  if (under && r.textContent !== under) r.textContent = under;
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
      : `Your serve: swipe up on the ${side}. Long for deep, short for short.`;
  } else if (doubles && g.mode === 'serve' && g.receiverSlot !== g.you && g.server !== g.me.team) {
    key = 'dreceive'; text = 'Your partner receives this serve. Only the player diagonal to the server may return it.';
  } else if (doubles && g.mode === 'serve' && g.server === g.me.team) {
    key = 'dpartner'; text = 'Your partner serves this point. Get ready in your court.';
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
    tally.see(e);
    switch (e.type) {
      case 'hit': {
        const shot = SHOTS[e.shot];
        const mine = e.slot === game.you, smash = shot.pace === 'smash';
        sfx.hit(e.shot, e, mine, e.who !== game.me.team, game.sh.p.x, game.rally);
        if (mine) {
          // Only a perfectly timed smash (or a Rush one) shakes the screen, and only a little.
          if (shot.overhead && smash && (e.perfect || e.rush) && !calm.matches) scene.kick(e.rush ? 0.35 : 0.24);
          if (e.rush) callout('RUSH!', 'perfect');
          else if (e.shot === 'dive') callout('Dive!', 'good');
          else if (e.mishit) callout('Mishit!', 'bad');
          else if (e.perfect) callout('Perfect', 'perfect');
          buzz(e.mishit ? [8, 30, 8] : smash ? (e.perfect ? 40 : 25) : e.perfect ? 15 : 8);
        }
        if (game.rally === 20) sfx.longRally();
        break;
      }
      case 'whiff': if (e.slot === game.you) { callout(e.reason, 'bad'); sfx.miss(game.P.x); } break;
      case 'land': if (!touchedDown) sfx.land(e.at.x); if (e.inside) buzz(20); break;
      case 'swing': if (e.slot === game.you) showRead(e.read); break;
      case 'point': {
        const mine = e.winner === 'p';
        const partner = mine && e.reason === 'Winner' && game.sh.lastSlot !== game.you;
        const text = mine ? (e.reason === 'Winner' ? (partner ? 'Partner winner!' : 'Winner!') : `${e.reason}: your point`) : e.reason === 'Winner' ? 'Point to CPU' : `${e.reason}: CPU point`;
        callout(text, mine ? 'good' : 'bad');
        sfx.point(game.rally);
        scene.arena.cheer(game.rally);
        break;
      }
      case 'over':
        record = addMatch(record, tally, game.score.p, game.score.a);
        saveRecord(record);
        if (SHOP) { earned = earnings(game.score.p, e.winner === 'p', settings.difficulty); locker = { ...locker, coins: locker.coins + earned }; saveLocker(locker); syncSeg(); }
        sfx.over(e.winner === 'p');
        setTimeout((over: Game) => { if (game === over) results(e.winner === 'p'); }, 900, game);
        break;
      case 'rush': break;
    }
  }
}

/** Shoes squeak when you stop or turn hard at speed. */
const feet = { vx: 0, vz: 0, wait: 0 };
function footwork(dt: number) {
  const { vx, vz } = game.P, was = Math.hypot(feet.vx, feet.vz);
  const braking = was > 0 && dt > 0 ? -((vx - feet.vx) * feet.vx + (vz - feet.vz) * feet.vz) / was / dt : 0;
  feet.vx = vx; feet.vz = vz; feet.wait -= dt;
  if (state !== 'play' || game.mode !== 'rally' || feet.wait > 0 || was < 4 || braking < 16) return;
  feet.wait = 0.7;
  sfx.squeak(Math.min(1, (was - 4) / 2), game.P.x);
}
/** A footfall for every stride anyone takes. */
const strides = new Map<number, number>();
function footsteps(dt: number) {
  if (state !== 'play' || game.mode !== 'rally') return;
  for (const { slot, team, body } of game.players) {
    const speed = Math.hypot(body.vx, body.vz);
    if (speed < 0.8) { strides.set(slot, 0.4); continue; }
    // Faster means longer strides.
    const gone = (strides.get(slot) ?? 0) + (speed * dt * game.timeScale) / (0.65 + speed * 0.1);
    strides.set(slot, gone % 1);
    if (gone >= 1) sfx.step(body.x, team === game.me.team);
  }
}
/** Phones play a sound a moment after it is asked for, so the landing is asked for just before it happens, once nobody can reach it. */
const LAND_EARLY = 0.06;
let touchedDown = false;
function landing() {
  const { p, v, live } = game.sh;
  if (!live || v.y >= 0) { touchedDown = false; return; }
  if (touchedDown || state !== 'play' || p.y > -v.y * game.timeScale * LAND_EARLY) return;
  if (p.y > 0.12 && game.players.some(({ body }) => body.z * p.z > 0 && Math.hypot(body.x - p.x, body.z - p.z) < 2.2)) return;
  touchedDown = true;
  sfx.land(p.x);
}
/** What the stands and the venue should sound like now. */
function atmosphere() {
  const g = game;
  sfx.mood({ playing: state === 'play' || state === 'result', mode: g.mode, shots: g.rally, matchPoint: g.gamePoint, netted: g.sh.netHit, x: g.sh.p.x });
}

// ------------------------------------------------------------------ power and timing readout
let readT = 0;
const TIMING: Record<SwingRead['timing'], [string, string]> = {
  perfect: ['Perfect', 'perfect'], good: ['Good', 'good'], early: ['Too early', 'warn'],
  late: ['Too late', 'warn'], mishit: ['Mishit', 'bad'], miss: ['Missed', 'bad'],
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
    const w = game.lateWindow;
    m.style.opacity = '1';
    m.style.left = `${50 + Math.max(-1.15, Math.min(1.15, dt / (dt < 0 ? game.earlyWindow() : w))) * 40}%`;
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
  if (state !== 'play' && state !== 'paused') return;
  state = 'result';
  closePages();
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
  show('resCoins', earned > 0);
  $('resCoins').textContent = `You earned ${earned} coins`;
  panels('result');
}

// ------------------------------------------------------------------ overlay
/**
 * Your stamina: a short arc beside your player, on the side away from the racket. It empties from the
 * top, turns gold when you are tired, and is faint while full. Only you see yours; the CPU's is hidden.
 */
function drawStamina(w: number, h: number) {
  const g = game, { x, z } = g.P, full = g.stamina / 100;
  const feet = scene.toScreen({ x, y: 0, z }, w, h), head = scene.toScreen({ x, y: 1.8, z }, w, h);
  const tall = feet.y - head.y, r = Math.max(26, tall * 0.62), cy = feet.y - tall * 0.5;
  const half = 0.75, from = Math.PI - half, to = Math.PI + half;
  ctx.save();
  ctx.globalAlpha = full > 0.99 ? 0.55 : 1;
  ctx.lineCap = 'round';
  const arc = (a: number, b: number, color: string, width: number) => {
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.beginPath(); ctx.arc(feet.x, cy, r, a, b); ctx.stroke();
  };
  arc(from, to, '#fff5eee6', 5);
  arc(from, to, '#3b2f4a59', 3);
  if (full > 0.01) arc(from, from + (to - from) * full, g.stamina < TIRED ? '#f0a92e' : '#e8735f', 3);
  ctx.restore();
}

function drawOverlay(w: number, h: number) {
  const dpr = Math.min(devicePixelRatio, 2);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (state !== 'play') return;
  const g = game;
  // Timing ring around the incoming shuttle: closes on the ideal moment.
  if (g.ideal && g.sh.live && g.sh.lastHitter === 'a') {
    const tt = g.ideal.t - g.t;
    if (tt < 0.9 && tt > -g.lateWindow) {
      const s = scene.toScreen(g.sh.p, w, h);
      const r = 18 + Math.max(0, tt) * 120;
      const inWin = tt <= g.earlyWindow() && -tt <= g.lateWindow, perfect = Math.abs(tt) <= g.perfectWindow;
      ctx.lineWidth = 4;
      ctx.strokeStyle = perfect ? '#f0a92e' : inWin ? '#2fae7f' : '#3b2f4acc';
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#f0a92e88';
      ctx.beginPath(); ctx.arc(s.x, s.y, 18, 0, Math.PI * 2); ctx.stroke();
    }
  }
  drawStamina(w, h);
  // Joystick ring, only while the thumb is down.
  const j = input.joy;
  if (j) {
    const R = stickRadius(input.sensitivity, Math.min(w, h));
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

// ------------------------------------------------------------------ loop
let W = 0, H = 0;
function resize() {
  W = innerWidth; H = innerHeight;
  scene.resize(W, H);
  const dpr = Math.min(devicePixelRatio, 2);
  fx.width = Math.round(W * dpr); fx.height = Math.round(H * dpr);
  scroller?.measure();
}
addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const atHome = state === 'menu' && !stage && home === 'shuttle';
  if (state === 'play' && hold) setHold(hold - dt);
  else if (state === 'play' || (state === 'menu' && !stage && !atHome)) game.update(dt);
  if (atHome) scroller?.update(opening ? 0 : dt);
  opening?.step(dt);
  if (state === 'menu' && game.mode === 'over') game = attract();
  handleEvents();
  footwork(dt);
  footsteps(dt);
  landing();
  atmosphere();
  if (state === 'play') hud();
  const preview = state === 'play' && draft ? game.previewTarget(draft) : null;
  livePower();
  if (!shop?.shown) scene.render(game, preview, dt, { attract: state === 'menu', markers: state === 'play' });
  drawOverlay(W, H);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
let first = 'menu';
try { first = sessionStorage.getItem(PAGE_KEY) ?? 'menu'; sessionStorage.removeItem(PAGE_KEY); } catch { /* no storage */ }
if (first === 'match' || first === 'settings') panels(first);
else { if (history.state) history.replaceState(null, ''); panels('menu'); }
(window as unknown as { baddy: unknown }).baddy = { get game() { return game; }, scene, start: startMatch };

/**
 * The service worker (dist/sw.js, written at build time) caches the whole app on first visit. A new version
 * downloads in the background and waits until the app is out of sight (or opened afresh), so an update never
 * restarts the opening or a match in front of you.
 */
function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      let updating = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!updating) return;
        try { sessionStorage.setItem(PAGE_KEY, 'menu'); } catch { /* no storage */ }
        location.reload();
      });
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden || !reg.waiting || state !== 'menu' || pageOpen()) return;
        updating = true;
        reg.waiting.postMessage('skip-waiting');
      });
    } catch (e) {
      console.warn('Service worker registration failed', e);
    }
  });
}
