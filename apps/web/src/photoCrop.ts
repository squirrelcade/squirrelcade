/** A crop of a camera frame, in the frame's own pixels. */
export interface CropBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The shape of a wide photo (an open case, Inside): about a DVD case lying open. */
export const WIDE_SHAPE = 1.45;

/**
 * What of a camera frame a photo keeps (D259). A wide photo taken with the phone upright keeps a wide box across the
 * middle of the tall frame, so an open case is photographed without turning the phone; every other photo keeps the
 * whole frame (a phone already held sideways gives a wide frame as it is).
 */
export function cropBox(frameWidth: number, frameHeight: number, wide: boolean, shape = WIDE_SHAPE): CropBox {
  if (!wide || frameWidth <= 0 || frameHeight <= 0 || frameWidth >= frameHeight) return { x: 0, y: 0, width: frameWidth, height: frameHeight };
  const height = Math.min(frameHeight, Math.round(frameWidth / shape));
  return { x: 0, y: Math.round((frameHeight - height) / 2), width: frameWidth, height };
}

/**
 * A phone held upright whose camera gives a wide picture: the camera was opened with the phone held the other way and
 * kept, so its picture shows turned a quarter (D259). Only a phone (a laptop's camera is wide and its screen can be tall).
 */
export function pictureTurned(frameWidth: number, frameHeight: number, upright: boolean, phone: boolean): boolean {
  return phone && upright && frameWidth > 0 && frameWidth > frameHeight;
}

/** The photos a session still wants, as "Front, then Back and Disc". */
export function shotsLeft(slots: readonly string[]): string {
  if (slots.length <= 1) return slots[0] ?? '';
  return `${slots.slice(0, -1).join(', ')} and ${slots[slots.length - 1]}`;
}

/** Whether a photo is one of the wide ones (the settings' list, where {game} stands for the disc or cartridge). */
export function isWideSlot(slot: string, wideSlots: readonly string[], mediaName: string): boolean {
  const wanted = slot.trim().toLowerCase();
  return wideSlots.some((s) => s.replace(/\{game\}/gi, mediaName).trim().toLowerCase() === wanted);
}
