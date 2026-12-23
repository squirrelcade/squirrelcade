/**
 * The wider view for a wide photo (the inside of an open case): an open case is about twice as wide as a closed one, so
 * with the camera's normal view it only fits from twice as far away. Where the browser offers a zoom below the normal
 * one, the same running camera is asked for it, with nothing restarted; where it doesn't, the view stays as it is.
 * A disc's own photo gets the same view, so it's taken from about the cover's distance too.
 */

/** How much of the normal zoom a wide photo asks for: half, so an open case fits from about where its cover did. */
export const WIDE_VIEW = 0.5;

/** Whether a photo is of the disc itself, by its name ("Disc", "Disc front"): it gets the wider view, but isn't a wide photo. */
export function isDiscSlot(slot: string): boolean {
  return /\bdiscs?\b/i.test(slot);
}

/** What's used of a camera track (the zoom isn't in TypeScript's own types). */
export type ViewTrack = Pick<MediaStreamTrack, 'getCapabilities' | 'getSettings' | 'applyConstraints'>;

/** The zoom for a wide photo, or null when the camera has nothing wider than its normal view. */
export function wideZoom(normal: unknown, min: unknown): number | null {
  if (typeof normal !== 'number' || typeof min !== 'number' || !(normal > 0) || !(min > 0) || min >= normal) return null;
  return Math.max(min, normal * WIDE_VIEW);
}

/** Each camera's normal zoom, its wide one, and the one last asked for: a camera kept ready between uses stays known. */
const views = new WeakMap<ViewTrack, { normal: number; wide: number; now: number }>();

/** Asks a running camera for its wide or its normal view. Returns at once; a camera that can't, or won't, stays as it is. */
export function setCameraView(track: ViewTrack, wide: boolean): void {
  let view = views.get(track);
  if (!view) {
    // Never widened yet, so what it shows now is its normal view.
    if (!wide) return;
    const normal = (track.getSettings?.() as { zoom?: unknown } | undefined)?.zoom;
    const range = (track.getCapabilities?.() as { zoom?: { min?: unknown } } | undefined)?.zoom;
    const wider = wideZoom(normal, range?.min);
    if (wider === null) return;
    view = { normal: normal as number, wide: wider, now: normal as number };
    views.set(track, view);
  }
  const zoom = wide ? view.wide : view.normal;
  if (zoom === view.now) return;
  view.now = zoom;
  track.applyConstraints?.({ advanced: [{ zoom } as MediaTrackConstraintSet] })?.catch(() => undefined);
}
