/** The app icon: a lime shuttle diving across a navy court. */
export function iconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#070d22"/>
  <path d="M96 400 L416 400 L360 150 L152 150 Z" fill="#14306b"/>
  <path d="M96 400 L416 400 L360 150 L152 150 Z M256 150 L256 400 M124 275 L388 275" fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round"/>
  <g transform="translate(300 190) rotate(40)">
    <path d="M-62 -150 L62 -150 L22 -10 L-22 -10 Z" fill="#c6f432"/>
    <path d="M-31 -150 L-11 -10 M0 -150 L0 -10 M31 -150 L11 -10" stroke="#070d22" stroke-width="7"/>
    <circle cx="0" cy="12" r="34" fill="#ff6b5a"/>
  </g>
</svg>`;
}
