/**
 * The fade from home into a page or a match. The screen melts into one colour, changes while it is covered,
 * and the new one comes up out of it, so nobody sees the 3D scenes swap or the first slow frame of a match.
 */

/** How long covering and uncovering take, in milliseconds. */
export const FADE_OUT = 170, FADE_IN = 300;

let running = false;
/** True from the first moment of covering until the new screen is clear. */
export const fading = () => running;

const painted = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

/** Covers the screen in `colour`, runs `swap`, then uncovers it. With `calm` it only swaps. */
export async function fade(colour: string, calm: boolean, swap: () => void) {
  if (running) return;
  if (calm) { swap(); return; }
  running = true;
  const veil = document.createElement('div');
  veil.id = 'fade';
  veil.style.background = colour;
  document.body.append(veil);
  try {
    await veil.animate({ opacity: [0, 1] }, { duration: FADE_OUT, easing: 'ease-in', fill: 'forwards' }).finished;
    swap();
    // The new scene is drawn once under cover before it shows.
    await painted();
    await veil.animate({ opacity: [1, 0] }, { duration: FADE_IN, easing: 'ease-out', fill: 'forwards' }).finished;
  } finally { veil.remove(); running = false; }
}
