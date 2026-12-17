/** Textures drawn on canvases at start-up, so the game ships no image files. */
import * as THREE from 'three';
import { COURT } from '../sim/physics';
import { CORK, FOLDS, SKIRT, SORBET } from '../ui/logo';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}

function tex(c: HTMLCanvasElement, repeat?: [number, number]) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

/** A full badminton court mat with its surround, lines included. Size in metres: MAT_W × MAT_L. */
export const MAT_W = COURT.doublesHalfW * 2 + 2.4;
export const MAT_L = COURT.halfL * 2 + 3.2;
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
  g.fillStyle = line;
  const lw = 0.04 * ppm;
  const vline = (x: number, z1: number, z2: number) => g.fillRect(X(x) - lw / 2, Z(z1), lw, (z2 - z1) * ppm);
  const hline = (z: number) => g.fillRect(X(-W), Z(z) - lw / 2, W * 2 * ppm, lw);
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

const DISPLAY = "'DM Serif Display', Georgia, serif";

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
      g.font = `italic 400 ${Math.round(h * (t === '@' ? 0.66 : 0.5))}px ${DISPLAY}`;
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
    void document.fonts.load(`italic 400 40px 'DM Serif Display'`).then(() => { draw(); t.needsUpdate = true; }).catch(() => {});
  }
  return t;
}
