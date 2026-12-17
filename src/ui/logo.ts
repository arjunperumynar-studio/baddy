/**
 * The Shuttl mark: a shuttle in flight, three lime feathers and a coral cork, tilted 35 degrees.
 * Drawn in a 100-unit box centred on the origin, pointing up before the tilt.
 */
export const FEATHERS = [
  'M-5.5 11 L5.5 11 L8.5 -40 Q0 -47 -8.5 -40 Z',
  'M-10 9.5 L-15.5 5.5 L-34 -31 Q-27.5 -39.5 -18.5 -37.5 Z',
  'M10 9.5 L15.5 5.5 L34 -31 Q27.5 -39.5 18.5 -37.5 Z',
];
export const CORK = { cx: 0, cy: 24, r: 14 };

export function glyph(skirt = '#c6f432', cork = '#ff6b5a', tilt = 35): string {
  return `<g transform="rotate(${tilt})">${FEATHERS.map((d) => `<path d="${d}" fill="${skirt}"/>`).join('')}`
    + `<circle cx="${CORK.cx}" cy="${CORK.cy}" r="${CORK.r}" fill="${cork}"/></g>`;
}

/** The app icon: the mark on night navy, nothing else. */
export function iconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#070d22"/>
  <g transform="translate(225 276) scale(3.6)">${glyph()}</g>
</svg>`;
}
