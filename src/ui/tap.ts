/**
 * What a tapped button does in place of the browser's own highlight: its words dip and spring back.
 * A button without words does it with its icon.
 */

/** How long it takes, in milliseconds. */
const TAP = 180;
/** How long a button that leaves its page waits, so the words are seen to move first. */
export const TAP_LEAD = 110;

/** The words of a button. Loose text can't be moved by itself, so it gets a span of its own. */
function words(b: HTMLElement): Element[] {
  for (const n of [...b.childNodes]) {
    if (n.nodeType !== Node.TEXT_NODE || !n.textContent!.trim()) continue;
    const s = document.createElement('span');
    s.className = 'tap';
    n.replaceWith(s);
    s.append(n);
  }
  for (const what of [':scope > .tap', ':scope > b', ':scope > span', 'svg']) {
    const found = b.querySelectorAll(what);
    if (found.length) return [...found];
  }
  return [];
}

export function tapped(b: HTMLElement, calm: boolean) {
  for (const w of words(b)) {
    // Big words need less to be noticed.
    const big = parseFloat(getComputedStyle(w).fontSize) > 28;
    // `scale` adds to any transform the button already has, so nothing jumps.
    w.animate(calm ? { opacity: [1, 0.5, 1] } : { scale: big ? [1, 0.94, 1.02, 1] : [1, 0.86, 1.05, 1] }, { duration: TAP, easing: 'ease-out' });
  }
}

/** Listens last, after a button's own handler has written any new words. */
export function watchTaps(calm: () => boolean) {
  document.addEventListener('click', (e) => {
    const b = (e.target as Element).closest?.('button');
    if (b) tapped(b, calm());
  });
}
