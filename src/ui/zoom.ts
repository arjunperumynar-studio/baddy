/** Camera zoom as a percentage: 100 is the default framing, higher is closer. */
export const ZOOM_MIN = 60, ZOOM_MAX = 160, ZOOM_STEP = 10, DEFAULT_ZOOM = 100;

/** Any stored or typed value as a valid zoom, on a step and in range. */
export function cleanZoom(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_ZOOM;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(v / ZOOM_STEP) * ZOOM_STEP));
}

/** The camera distance multiplier for a zoom percentage. */
export const zoomDistance = (pct: number) => 100 / pct;
