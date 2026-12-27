/** Textures drawn on canvases at start-up. The court mat and hall floor add shading baked in Blender (public/court). */
import * as THREE from 'three';
import { COURT } from '../sim/physics';
import { CORK, FOLDS, SKIRT, SORBET } from '../ui/logo';
import { FLOOR, polished } from './style';

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}

export function tex(c: HTMLCanvasElement, repeat?: [number, number]) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

/** A full badminton court mat with its surround, lines included. Size in metres: MAT_W × MAT_L. */
export const MAT_W = COURT.doublesHalfW * 2 + 2.4;
export const MAT_L = COURT.halfL * 2 + 3.2;
/** Where the far end's table, boards and stands start: open floor between them and the mat. */
export const FAR_END = -MAT_L / 2 - 1.4;
export function courtTexture(court: string, surround: string, line = '#ffffff', border?: string) {
  const ppm = 90;
  const { c, g } = canvas(Math.round(MAT_W * ppm), Math.round(MAT_L * ppm));
  g.fillStyle = surround;
  g.fillRect(0, 0, c.width, c.height);
  const X = (x: number) => (x + MAT_W / 2) * ppm, Z = (z: number) => (z + MAT_L / 2) * ppm;
  const W = COURT.doublesHalfW, L = COURT.halfL;
  g.fillStyle = court;
  g.fillRect(X(-W - 0.3), Z(-L - 0.3), (W * 2 + 0.6) * ppm, (L * 2 + 0.6) * ppm);
  // Fine grain so the mat doesn't look like plastic.
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},0.035)`;
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 2, 2);
  }
  if (border) {
    g.strokeStyle = border;
    g.lineWidth = 0.12 * ppm;
    g.strokeRect(X(-W - 0.3), Z(-L - 0.3), (W * 2 + 0.6) * ppm, (L * 2 + 0.6) * ppm);
  }
  if (polished) {
    // Polished: a heavier woven grain and faint seams where the mat rolls were joined.
    grain(g, c.width, c.height, 60000, 0.045);
    g.fillStyle = 'rgba(59,47,74,0.1)';
    for (const z of [-L / 2.6, L / 2.6, -L * 0.9, L * 0.9]) g.fillRect(X(-W - 0.3), Z(z), (W * 2 + 0.6) * ppm, 2);
  }
  g.fillStyle = line;
  const lw = 0.04 * ppm;
  // Polished lines are scuffed: flecks of the mat show through the paint.
  const wear = (x: number, y: number, w: number, h: number) => {
    if (!polished) return;
    g.fillStyle = court;
    for (let i = 0, n = (w * h) / 14; i < n; i++) {
      g.globalAlpha = 0.35 + Math.random() * 0.5;
      g.fillRect(x + Math.random() * w, y + Math.random() * h, 1.5, 1.5);
    }
    g.globalAlpha = 1; g.fillStyle = line;
  };
  const vline = (x: number, z1: number, z2: number) => { g.fillRect(X(x) - lw / 2, Z(z1), lw, (z2 - z1) * ppm); wear(X(x) - lw / 2, Z(z1), lw, (z2 - z1) * ppm); };
  const hline = (z: number) => { g.fillRect(X(-W), Z(z) - lw / 2, W * 2 * ppm, lw); wear(X(-W), Z(z) - lw / 2, W * 2 * ppm, lw); };
  for (const x of [-W, -COURT.halfW, COURT.halfW, W]) vline(x, -L, L);
  for (const z of [-L, L, -COURT.shortLine, COURT.shortLine, -(L - 0.76), L - 0.76]) hline(z);
  vline(0, -L, -COURT.shortLine);
  vline(0, COURT.shortLine, L);
  return tex(c);
}

export function concreteTexture() {
  const { c, g } = canvas(512, 512);
  g.fillStyle = '#efdcd3';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26000; i++) {
    const v = 205 + Math.random() * 40;
    g.fillStyle = `rgba(${v},${v - 12},${v - 16},0.22)`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
  // Slab joints.
  g.strokeStyle = 'rgba(180,140,130,0.35)';
  g.lineWidth = 3;
  g.strokeRect(0, 0, 512, 512);
  return tex(c, [12, 12]);
}

export function wallTexture() {
  const { c, g } = canvas(256, 512);
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#fde4dc');
  grd.addColorStop(1, '#f6cfc2');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 512);
  // Corrugated cladding.
  for (let x = 0; x < 256; x += 16) {
    g.fillStyle = 'rgba(255,255,255,0.05)';
    g.fillRect(x, 0, 5, 512);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(x + 9, 0, 4, 512);
  }
  return tex(c, [24, 1]);
}

/** A high window band: dusk sky through factory glazing. */
export function windowTexture() {
  const { c, g } = canvas(512, 128);
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, '#bfe3f7');
  grd.addColorStop(0.6, '#e8dcfb');
  grd.addColorStop(1, '#ffe2cf');
  g.fillStyle = grd;
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#e2bfb3';
  for (let x = 0; x < 512; x += 64) g.fillRect(x, 0, 6, 128);
  g.fillRect(0, 60, 512, 5);
  return tex(c, [8, 1]);
}

/** Text on a coloured board: banners and LED advertising boards. */
export function boardTexture(text: string, bg: string, fg: string, w = 1024, h = 128, accent?: string) {
  const { c, g } = canvas(w, h);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  if (accent) {
    g.fillStyle = accent;
    g.fillRect(0, h - h * 0.12, w, h * 0.12);
  }
  g.fillStyle = fg;
  g.font = `900 italic ${Math.round(h * 0.58)}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const words = text.split('|');
  words.forEach((t, i) => g.fillText(t.trim(), (w / words.length) * (i + 0.5), h * 0.48));
  return tex(c);
}

/** Feather skirt for the shuttle. */
export function featherTexture() {
  const { c, g } = canvas(256, 64);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 64);
  for (let x = 0; x < 256; x += 16) {
    g.fillStyle = 'rgba(160,170,190,0.55)';
    g.fillRect(x, 0, 2, 64);
  }
  g.fillStyle = 'rgba(30,40,70,0.7)';
  g.fillRect(0, 40, 256, 4);
  return tex(c);
}

export const DISPLAY = "'DM Serif Display', Georgia, serif";

/** Draws the Shuttl mark centred at (x, y), `size` pixels tall. */
function drawMark(g: CanvasRenderingContext2D, x: number, y: number, size: number, skirt: string, cork: string, ground: string) {
  const s = size / 100;
  g.save();
  g.translate(x - 6 * s, y + 8 * s); g.scale(s, s); g.rotate((35 * Math.PI) / 180);
  g.fillStyle = skirt; g.fill(new Path2D(SKIRT));
  g.strokeStyle = ground; g.lineCap = 'round'; g.lineWidth = 2;
  g.beginPath();
  for (const [fx, fy] of FOLDS) { g.moveTo(0, 12); g.lineTo(fx, fy); }
  g.stroke();
  g.lineWidth = 3; g.beginPath(); g.moveTo(-12, 12.5); g.lineTo(12, 12.5); g.stroke();
  g.fillStyle = cork; g.beginPath(); g.arc(CORK.cx, CORK.cy, CORK.r, 0, Math.PI * 2); g.fill();
  g.restore();
}

/**
 * Branded boards and banners. Each slot is '@' (the mark with the shuttl wordmark), '*' (the mark
 * alone) or plain text, set in the display face. Redrawn once the bundled font has loaded.
 */
export function brandTexture(slots: string[], bg: string, fg: string, w = 2048, h = 128, accent?: string, mark = { skirt: SORBET.peach, cork: SORBET.lavInk }) {
  const { c, g } = canvas(w, h);
  const draw = () => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (accent) { g.fillStyle = accent; g.fillRect(0, h - h * 0.1, w, h * 0.1); }
    const tall = h > w;
    const slot = tall ? h / slots.length : w / slots.length;
    slots.forEach((t, i) => {
      const cx = tall ? w / 2 : slot * (i + 0.5), cy = tall ? slot * (i + 0.5) : h * 0.47;
      const size = tall ? w * 0.8 : h * 0.78;
      if (t === '*') { drawMark(g, cx, cy, size, mark.skirt, mark.cork, bg); return; }
      g.fillStyle = fg; g.textBaseline = 'middle';
      g.font = `400 ${Math.round(h * (t === '@' ? 0.66 : 0.5))}px ${DISPLAY}`;
      if (t === '@') {
        const word = 'shuttl', tw = g.measureText(word).width, gap = size * 0.12;
        const x0 = cx - (size * 0.8 + gap + tw) / 2;
        drawMark(g, x0 + size * 0.4, cy, size, mark.skirt, mark.cork, bg);
        g.textAlign = 'left';
        g.fillText(word, x0 + size * 0.8 + gap, cy + h * 0.02);
      } else {
        g.textAlign = 'center';
        g.fillText(t, cx, cy + h * 0.02);
      }
    });
  };
  draw();
  const t = tex(c);
  if (typeof document !== 'undefined' && document.fonts) {
    void document.fonts.load(`400 40px 'DM Serif Display'`).then(() => { draw(); t.needsUpdate = true; }).catch(() => {});
  }
  return t;
}

export const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** Fine speckle over a whole canvas, light and dark, so surfaces read as cloth or matting. */
export function grain(g: CanvasRenderingContext2D, w: number, h: number, n: number, a = 0.05, size = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '59,47,74'},${a})`;
    g.fillRect(Math.random() * w, Math.random() * h, size, size);
  }
}

/**
 * Polished kit, wrapped round a cylinder (u = 0 is the back, 0.5 the front, 0.25 and 0.75 the
 * sides): mesh dots or ribbing, side piping, and on shirts two buttons and the fan mark on the chest.
 */
export function kitTexture(base: number, trim: number, opts: { rib?: boolean; piping?: boolean; chest?: boolean } = {}) {
  const w = 256, h = 128;
  const { c, g } = canvas(w, h);
  g.fillStyle = hex(base); g.fillRect(0, 0, w, h);
  if (opts.rib) {
    g.fillStyle = 'rgba(59,47,74,0.09)';
    for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 2, h);
  } else {
    g.fillStyle = 'rgba(59,47,74,0.11)';
    for (let y = 2; y < h; y += 5) for (let x = (y % 10) / 2; x < w; x += 5) g.fillRect(x, y, 1.6, 1.6);
  }
  grain(g, w, h, 2500, 0.06);
  if (opts.piping) {
    g.fillStyle = hex(trim);
    for (const u of [0.25, 0.75]) g.fillRect(u * w - 4, 0, 8, h);
  }
  if (opts.chest) {
    g.fillStyle = '#fffaf5'; g.strokeStyle = '#3b2f4a'; g.lineWidth = 1;
    for (const y of [16, 30]) { g.beginPath(); g.arc(w * 0.5, y, 2.6, 0, Math.PI * 2); g.fill(); g.stroke(); }
    drawMark(g, w * 0.58, 34, 22, '#fffaf5', hex(trim), hex(base));
    // A small mark between the shoulders on the back too.
    drawMark(g, w * 0.02, 30, 26, '#fffaf5', hex(trim), hex(base));
    drawMark(g, w * 1.02, 30, 26, '#fffaf5', hex(trim), hex(base));
  }
  return tex(c);
}

/** A racket's string bed: a pale grid on clear. */
export function stringTexture() {
  const { c, g } = canvas(64, 64);
  g.strokeStyle = 'rgba(255,250,245,0.85)'; g.lineWidth = 1.4;
  g.beginPath();
  for (let i = 2; i < 64; i += 6) { g.moveTo(i, 0); g.lineTo(i, 64); g.moveTo(0, i); g.lineTo(64, i); }
  g.stroke();
  return tex(c);
}

/** Maple boards for the hall floor: warm planks with staggered joints and grain. */
export function plankTexture() {
  const { c, g } = canvas(512, 512);
  const tones = ['#f3cfa8', '#ecc296', '#f1c8a0', '#e8bd90', '#efc59b'];
  const pw = 32;
  for (let i = 0; i < 512 / pw; i++) {
    g.fillStyle = tones[(i * 3) % tones.length]!;
    g.fillRect(i * pw, 0, pw, 512);
    // Grain: long faint streaks along the board.
    for (let k = 0; k < 9; k++) {
      g.fillStyle = `rgba(150,95,55,${0.05 + Math.random() * 0.06})`;
      g.fillRect(i * pw + Math.random() * pw, Math.random() * 512, 1 + Math.random(), 60 + Math.random() * 200);
    }
    g.fillStyle = 'rgba(150,100,65,0.45)';
    g.fillRect(i * pw, 0, 1.5, 512);
    const off = (i * 197) % 512;
    for (const y of [off, (off + 256) % 512]) g.fillRect(i * pw, y, pw, 1.5);
  }
  grain(g, 512, 512, 6000, 0.04);
  return tex(c, [16, 14]);
}

/** Net mesh: an ink grid on clear, tiled along the net. */
export function netTexture() {
  const { c, g } = canvas(64, 64);
  g.strokeStyle = 'rgba(59,47,74,0.85)'; g.lineWidth = 2;
  g.beginPath();
  for (let i = 1; i < 64; i += 16) { g.moveTo(i, 0); g.lineTo(i, 64); g.moveTo(0, i); g.lineTo(64, i); }
  g.stroke();
  return tex(c, [70, 9]);
}

/** Loads one of the textures baked in Blender. */
const baked = (name: string) => new Promise<HTMLImageElement>((ok, fail) => {
  const im = new Image();
  im.onload = () => ok(im); im.onerror = () => fail(new Error(`${name} failed to load`));
  im.src = `./court/${name}.webp`;
});
let matShade: Promise<HTMLImageElement> | null = null;
let pebble: THREE.Texture | null = null;

/**
 * The court mat: flat colours and crisp lines drawn here, then shaded with the bake (pebbled grain,
 * raised line edges, shoe scuffs). The bake is neutral grey, so one file serves every court colour.
 */
export function courtMaterial(court: string, surround: string, line = '#ffffff', border?: string): THREE.Material {
  if (FLOOR === 'plain') return new THREE.MeshLambertMaterial({ map: courtTexture(court, surround, line, border) });
  const ppm = 160;
  const { c, g } = canvas(Math.round(MAT_W * ppm), Math.round(MAT_L * ppm));
  const W = COURT.doublesHalfW, L = COURT.halfL, S = COURT.shortLine, h = 0.02;
  const bar = (x0: number, x1: number, z0: number, z1: number) => g.fillRect((x0 + MAT_W / 2) * ppm, (z0 + MAT_L / 2) * ppm, (x1 - x0) * ppm, (z1 - z0) * ppm);
  g.fillStyle = surround; g.fillRect(0, 0, c.width, c.height);
  if (border) { g.fillStyle = border; bar(-W - 0.36, W + 0.36, -L - 0.36, L + 0.36); }
  const e = border ? 0.24 : 0.3;
  g.fillStyle = court; bar(-W - e, W + e, -L - e, L + e);
  g.fillStyle = line;
  for (const x of [-W, -COURT.halfW, COURT.halfW, W]) bar(x - h, x + h, -L - h, L + h);
  for (const z of [-L, L, -S, S, -(L - 0.76), L - 0.76]) bar(-W - h, W + h, z - h, z + h);
  bar(-h, h, -L, -S); bar(-h, h, S, L);
  const map = tex(c);
  matShade ??= baked('mat');
  matShade.then((im) => {
    g.globalCompositeOperation = 'hard-light';
    g.drawImage(im, 0, 0, c.width, c.height);
    map.needsUpdate = true;
  }).catch((err) => console.warn(err));
  if (!pebble) {
    pebble = new THREE.TextureLoader().load('./court/grain.webp');
    pebble.wrapS = pebble.wrapT = THREE.RepeatWrapping;
    pebble.repeat.set(MAT_W / 0.5, MAT_L / 0.5);
    pebble.anisotropy = 8;
  }
  return new THREE.MeshPhongMaterial({ map, normalMap: pebble, normalScale: new THREE.Vector2(0.6, 0.6), specular: 0x4a4a4a, shininess: 36 });
}

/** The hall's maple floor, `w` by `l` metres. */
export function floorTexture(w: number, l: number) {
  if (FLOOR === 'plain') return polished ? plankTexture() : concreteTexture();
  const t = new THREE.TextureLoader().load('./court/floor.webp');
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 3.75, l / 3.75);
  t.anisotropy = 8;
  return t;
}
