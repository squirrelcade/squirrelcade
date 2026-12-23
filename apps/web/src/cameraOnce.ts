/** Where the walk-through of a copy just added stands, for the camera opening by itself. */
export interface CameraMoment {
  /** The copy's key; '' while there's none. */
  key: string;
  /** Whether Squirrelcade's own camera can open here: the walk-through is on, and so is the camera. */
  ready: boolean;
  /** The photo the step asks for; undefined on a step without one. */
  slot: string | undefined;
  taken: boolean;
}

/**
 * Says when the camera opens by itself: at the first photo step of a copy just added, once per copy, so closing it or
 * going back and forward doesn't bring it up again. Returns the photo to open it on, or null.
 */
export function cameraOnce(): (now: CameraMoment) => string | null {
  let key = '';
  let opened = false;
  return (now) => {
    if (now.key !== key) {
      // The step can still be the previous copy's at this moment, so a new copy is only noted.
      key = now.key;
      opened = false;
      return null;
    }
    if (!key || opened || !now.ready || now.slot === undefined || now.taken) return null;
    opened = true;
    return now.slot;
  };
}
