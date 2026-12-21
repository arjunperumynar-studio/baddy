import { CORK, FOLDS, PIVOT, SKIRT, SORBET } from './logo';

const r = (n: number) => Math.round(n * 10) / 10;

/**
 * The opening sequence on Sorbet ink: the pleated fan opens out from its pivot, the folds draw in,
 * the cork drops into place, the mark tips to its 35 degree lean, then "shuttl" rises underneath.
 * Tap anywhere to skip. Removes itself when done.
 */
export function playSplash(): void {
  const el = document.getElementById('splash');
  if (!el) return;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const theme = meta?.content;
  if (meta) meta.content = SORBET.ink;
  const folds = FOLDS.map(([x, y], i) =>
    `<line class="sp-fold" style="animation-delay:${560 + i * 55}ms" x1="0" y1="${PIVOT}" x2="${r(x)}" y2="${r(y)}" pathLength="1"/>`).join('');
  el.innerHTML = `<div class="sp-stage">
    <svg class="sp-mark" viewBox="-38 -46 86 86" role="img" aria-label="Shuttl">
      <g class="sp-tilt"><g class="sp-fan"><path d="${SKIRT}"/>${folds}<line class="sp-band" x1="-12" y1="12.5" x2="12" y2="12.5" pathLength="1"/></g>
      <circle class="sp-cork" cx="${CORK.cx}" cy="${CORK.cy}" r="${CORK.r}"/></g>
    </svg>
    <div class="sp-word">shuttl</div>
  </div>`;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) el.classList.add('reduce');
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    el.classList.add('out');
    if (meta && theme) meta.content = theme;
    setTimeout(() => el.remove(), 450);
  };
  el.addEventListener('pointerdown', finish);
  setTimeout(finish, reduce ? 700 : 2300);
}
