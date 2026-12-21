/**
 * The Shuttl mark: a shuttle whose skirt is a pleated, folding-fan edge, over a round cork,
 * tilted 35 degrees as if in flight. Drawn in a 100-unit box centred on the origin, pointing up
 * before the tilt. Sorbet palette: cream pleats, peach ground, lavender cork.
 */
const PLEATS = 7, HALF = 42, R = 50, NOTCH = 9;
export const PIVOT = 12;
const pol = (deg: number, r: number): [number, number] => {
  const t = (deg * Math.PI) / 180;
  return [Math.sin(t) * r, PIVOT - Math.cos(t) * r];
};
const f = (n: number) => n.toFixed(1);

/** The skirt: a fan with a zig-zag (pleated) top edge. */
export const SKIRT = (() => {
  const pts: string[] = [];
  for (let i = 0; i <= PLEATS * 2; i++) {
    const [x, y] = pol(-HALF + (2 * HALF * i) / (PLEATS * 2), i % 2 === 0 ? R : R - NOTCH);
    pts.push(`L${f(x)} ${f(y)}`);
  }
  const [ax, ay] = pol(-HALF, 9), [bx, by] = pol(HALF, 9);
  return `M${f(ax)} ${f(ay)} ${pts.join(' ')} L${f(bx)} ${f(by)}Z`;
})();
/** The folds: lines from the pivot to each inner corner of the zig-zag. */
export const FOLDS: [number, number][] = [];
for (let i = 1; i < PLEATS * 2; i += 2) FOLDS.push(pol(-HALF + (2 * HALF * i) / (PLEATS * 2), R - NOTCH));
export const CORK = { cx: 0, cy: 25, r: 13 };

export const SORBET = { cream: '#fff5ee', peach: '#ffb3a7', peachInk: '#e8735f', lav: '#b8a4f0', lavInk: '#8f76de', mint: '#a8d8c8', ink: '#3b2f4a', gold: '#ffcf6e' };

/** The mark as SVG: skirt colour, cork colour, and the colour behind it (for the folds and the gap). */
export function glyph(skirt = '#fffaf5', cork = SORBET.lavInk, ground = SORBET.peach, tilt = 35): string {
  return `<g transform="rotate(${tilt})"><path d="${SKIRT}" fill="${skirt}"/>`
    + FOLDS.map(([x, y]) => `<line x1="0" y1="${PIVOT}" x2="${f(x)}" y2="${f(y)}" stroke="${ground}" stroke-width="2" stroke-linecap="round"/>`).join('')
    + `<line x1="-12" y1="12.5" x2="12" y2="12.5" stroke="${ground}" stroke-width="3"/>`
    + `<circle cx="${CORK.cx}" cy="${CORK.cy}" r="${CORK.r}" fill="${cork}"/></g>`;
}

/** The app icon: cream pleats and a peach cork on deep Sorbet ink, for contrast on any home screen. */
export function iconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${SORBET.ink}"/>
  <g transform="translate(232 272) scale(3.9)">${glyph('#fff5ee', SORBET.peach, SORBET.ink)}</g>
</svg>`;
}
