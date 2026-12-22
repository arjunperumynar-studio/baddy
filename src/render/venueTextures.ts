/** Canvas textures for the venues beyond the hall: skies, floors, glass, foliage, fabric, facades. */
import * as THREE from 'three';
import { canvas, grain, tex } from './textures';

/** A vertical gradient for a sky dome (top of the canvas is the zenith), with optional stars and sun. */
export function skyTexture(stops: [number, string][], opts: { stars?: boolean; sun?: { u: number; v: number; r: number; color: string } } = {}) {
  const { c, g } = canvas(1024, 512);
  const grd = g.createLinearGradient(0, 0, 0, 512);
  for (const [p, col] of stops) grd.addColorStop(p, col);
  g.fillStyle = grd; g.fillRect(0, 0, 1024, 512);
  if (opts.stars) {
    for (let i = 0; i < 500; i++) {
      const y = Math.random() ** 1.6 * 230;
      g.fillStyle = `rgba(255,245,238,${0.3 + Math.random() * 0.6})`;
      const s = Math.random() < 0.08 ? 2.2 : 1.2;
      g.fillRect(Math.random() * 1024, y, s, s);
    }
  }
  if (opts.sun) {
    const { u, v, r, color } = opts.sun;
    const x = u * 1024, y = v * 512;
    const halo = g.createRadialGradient(x, y, r * 0.6, x, y, r * 3.2);
    halo.addColorStop(0, color + 'aa'); halo.addColorStop(1, color + '00');
    g.fillStyle = halo; g.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
    g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const t = tex(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Glazed floor tiles: cream and terracotta in a checker, with grout and wear. */
export function tileTexture() {
  const { c, g } = canvas(512, 512);
  const n = 8, s = 512 / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const base = (i + j) % 2 ? [236, 160, 128] : [250, 232, 214];
    const k = Math.random() * 14 - 7;
    g.fillStyle = `rgb(${base[0]! + k},${base[1]! + k},${base[2]! + k})`;
    g.fillRect(i * s, j * s, s, s);
  }
  grain(g, 512, 512, 9000, 0.06);
  g.strokeStyle = 'rgba(180,130,110,0.7)'; g.lineWidth = 3;
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, 512); g.moveTo(0, i * s); g.lineTo(512, i * s); g.stroke(); }
  return tex(c, [10, 10]);
}

/** Weathered deck boards with nail heads. */
export function deckTexture(tones = ['#c79a74', '#bf9069', '#cca07a', '#b98a63']) {
  const { c, g } = canvas(512, 512);
  const pw = 32;
  for (let i = 0; i < 512 / pw; i++) {
    g.fillStyle = tones[i % tones.length]!; g.fillRect(i * pw, 0, pw, 512);
    for (let k = 0; k < 10; k++) {
      g.fillStyle = `rgba(90,55,35,${0.05 + Math.random() * 0.07})`;
      g.fillRect(i * pw + Math.random() * pw, Math.random() * 512, 1 + Math.random(), 40 + Math.random() * 160);
    }
    g.fillStyle = 'rgba(70,45,30,0.5)'; g.fillRect(i * pw, 0, 2, 512);
    const off = (i * 211) % 512;
    g.fillRect(i * pw, off, pw, 2);
    g.fillStyle = 'rgba(70,50,40,0.6)';
    for (const y of [off + 10, off - 10]) { g.fillRect(i * pw + 6, (y + 512) % 512, 3, 3); g.fillRect(i * pw + pw - 9, (y + 512) % 512, 3, 3); }
  }
  grain(g, 512, 512, 6000, 0.05);
  return tex(c, [8, 8]);
}

/** Rooftop pavers: soft pink-grey slabs with joints and a few stains. */
export function paverTexture() {
  const { c, g } = canvas(512, 512);
  const n = 4, s = 512 / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const k = Math.random() * 16;
    g.fillStyle = `rgb(${226 + k * 0.5},${214 + k * 0.4},${210 + k * 0.5})`;
    g.fillRect(i * s, j * s, s, s);
  }
  grain(g, 512, 512, 14000, 0.07, 2.5);
  for (let i = 0; i < 6; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = 20 + Math.random() * 40;
    const st = g.createRadialGradient(x, y, 0, x, y, r);
    st.addColorStop(0, 'rgba(120,100,110,0.12)'); st.addColorStop(1, 'rgba(120,100,110,0)');
    g.fillStyle = st; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.strokeStyle = 'rgba(150,130,135,0.8)'; g.lineWidth = 4;
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, 512); g.moveTo(0, i * s); g.lineTo(512, i * s); g.stroke(); }
  return tex(c, [8, 8]);
}

/** Pale sand with ripples and specks. */
export function sandTexture() {
  const { c, g } = canvas(512, 512);
  g.fillStyle = '#f6e3c4'; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 9) {
    g.strokeStyle = `rgba(200,160,110,${0.08 + Math.random() * 0.08})`; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x / 40 + y) * 3);
    g.stroke();
  }
  grain(g, 512, 512, 16000, 0.09, 2);
  return tex(c, [14, 14]);
}

/** Mint sea with white wave strokes; scroll its offset to move the water. */
export function seaTexture() {
  const { c, g } = canvas(512, 512);
  g.fillStyle = '#9fdcc2'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, w = 20 + Math.random() * 50;
    g.strokeStyle = `rgba(255,250,245,${0.3 + Math.random() * 0.4})`; g.lineWidth = 2 + Math.random() * 2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 5, x + w, y); g.stroke();
  }
  grain(g, 512, 512, 4000, 0.05);
  return tex(c, [10, 10]);
}

/** Dense leaves for hedges and shrubs. */
export function leafTexture() {
  const { c, g } = canvas(256, 256);
  g.fillStyle = '#3fae80'; g.fillRect(0, 0, 256, 256);
  const greens = ['#2f9a6f', '#4fbf8f', '#6fcfa5', '#3a9f74', '#8fdcb8'];
  for (let i = 0; i < 900; i++) {
    g.fillStyle = greens[Math.floor(Math.random() * greens.length)]!;
    g.save(); g.translate(Math.random() * 256, Math.random() * 256); g.rotate(Math.random() * Math.PI);
    g.beginPath(); g.ellipse(0, 0, 7, 3.5, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
  return tex(c, [4, 1]);
}

/** A fern or palm frond on clear, for alpha-tested planes. */
export function frondTexture(color = '#3fae80') {
  const { c, g } = canvas(64, 256);
  g.strokeStyle = color; g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(32, 0); g.lineTo(32, 256); g.stroke();
  g.fillStyle = color;
  for (let y = 8; y < 250; y += 9) {
    const w = 28 * Math.sin((y / 256) * Math.PI) + 4;
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(32 + s * w / 2, y + 4, w / 2, 3.5, s * 0.4, 0, Math.PI * 2); g.fill(); }
  }
  return tex(c);
}

/** Glass panes: faint tint, diagonal sheen and a white glazing grid. */
export function glassTexture(cols = 4, rows = 4) {
  const { c, g } = canvas(256, 256);
  g.fillStyle = 'rgba(255,250,245,0.12)'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6; i++) {
    const x = Math.random() * 256;
    g.fillStyle = `rgba(255,255,255,${0.08 + Math.random() * 0.1})`;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 30, 0); g.lineTo(x - 50, 256); g.lineTo(x - 80, 256); g.fill();
  }
  g.strokeStyle = 'rgba(255,250,245,0.95)'; g.lineWidth = 5;
  for (let i = 0; i <= cols; i++) { g.beginPath(); g.moveTo((i / cols) * 256, 0); g.lineTo((i / cols) * 256, 256); g.stroke(); }
  for (let i = 0; i <= rows; i++) { g.beginPath(); g.moveTo(0, (i / rows) * 256); g.lineTo(256, (i / rows) * 256); g.stroke(); }
  return tex(c);
}

/** Awning canvas: peach and cream stripes with a woven grain. */
export function stripeTexture(a = '#ffb3a7', b = '#fffaf5', n = 8) {
  const { c, g } = canvas(256, 256);
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect((i / n) * 256, 0, 256 / n, 256); }
  for (let y = 0; y < 256; y += 3) { g.fillStyle = 'rgba(59,47,74,0.04)'; g.fillRect(0, y, 256, 1); }
  grain(g, 256, 256, 3000, 0.05);
  return tex(c);
}

/** A building face: a pastel wall with rows of windows, sills and a few lit or curtained ones. */
export function facadeTexture(wall: string) {
  const { c, g } = canvas(256, 512);
  g.fillStyle = wall; g.fillRect(0, 0, 256, 512);
  grain(g, 256, 512, 5000, 0.05);
  for (let y = 24; y < 500; y += 48) for (let x = 20; x < 240; x += 56) {
    const r = Math.random();
    g.fillStyle = r < 0.15 ? '#ffe9b8' : r < 0.3 ? '#ffd6cc' : '#b9c7e8';
    g.fillRect(x, y, 34, 30);
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(x + 3, y + 3, 10, 24);
    g.fillStyle = 'rgba(59,47,74,0.25)'; g.fillRect(x + 16, y, 2, 30);
    g.fillStyle = 'rgba(255,250,245,0.9)'; g.fillRect(x - 3, y + 30, 40, 4);
  }
  return tex(c);
}

/** Rolling hills on clear, wrapped round a cylinder at the horizon. */
export function hillsTexture(color: string, seed: number) {
  const { c, g } = canvas(2048, 256);
  g.fillStyle = color;
  g.beginPath(); g.moveTo(0, 256);
  for (let x = 0; x <= 2048; x += 16) {
    const y = 120 + Math.sin(x / 210 + seed) * 46 + Math.sin(x / 77 + seed * 2) * 16 + Math.sin(x / 31) * 4;
    g.lineTo(x, y);
  }
  g.lineTo(2048, 256); g.closePath(); g.fill();
  // Tiny trees along the ridge.
  for (let x = 0; x < 2048; x += 24 + Math.random() * 40) {
    const y = 120 + Math.sin(x / 210 + seed) * 46 + Math.sin(x / 77 + seed * 2) * 16;
    g.beginPath(); g.moveTo(x - 6, y + 6); g.lineTo(x, y - 14 - Math.random() * 8); g.lineTo(x + 6, y + 6); g.fill();
  }
  const t = tex(c, [1, 1]);
  return t;
}

/** Paper lantern skin: white ribs, tinted per lantern. */
export function lanternTexture() {
  const { c, g } = canvas(64, 128);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 128);
  for (let y = 6; y < 128; y += 12) { g.fillStyle = 'rgba(160,110,80,0.25)'; g.fillRect(0, y, 64, 2); }
  g.fillStyle = 'rgba(59,47,74,0.6)'; g.fillRect(0, 0, 64, 8); g.fillRect(0, 120, 64, 8);
  return tex(c);
}

/** A soft round glow for additive sprites. */
export function glowTexture(color = '255,207,110') {
  const { c, g } = canvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, `rgba(${color},0.9)`); grd.addColorStop(0.35, `rgba(${color},0.35)`); grd.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return tex(c);
}

/** Painted brick parapet. */
export function brickTexture(base = '#f2c4b8') {
  const { c, g } = canvas(256, 128);
  g.fillStyle = '#e9d8d2'; g.fillRect(0, 0, 256, 128);
  for (let r = 0; r < 8; r++) for (let i = -1; i < 9; i++) {
    const x = i * 32 + (r % 2 ? 16 : 0);
    g.fillStyle = base; g.globalAlpha = 0.85 + Math.random() * 0.15;
    g.fillRect(x + 1, r * 16 + 1, 30, 14);
  }
  g.globalAlpha = 1;
  grain(g, 256, 128, 2500, 0.06);
  return tex(c, [12, 1]);
}
