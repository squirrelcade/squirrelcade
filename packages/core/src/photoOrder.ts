import { matchKey } from './text.js';

/**
 * The order of a photo session's shots (D265).
 *
 * "game": every photo of one copy, then the next copy's. "side": the same kind of photo across every copy
 * before the next kind (all the fronts, then all the backs), which is quicker with a stack of games on a table.
 * Side by side goes by a photo's place in its copy's own list, not its name, so a loose game's "Disc front"
 * is taken with the others' "Box front".
 */
export type PhotoSessionOrder = 'game' | 'side';

export interface SessionShot {
  /** The copy's key. */
  copy: string;
  slot: string;
}

export interface SessionShotCopy {
  key: string;
  /** Every standard photo of this copy, in order. */
  slots: readonly string[];
  /** The ones still to take; the others are left out but keep their place. */
  missing?: readonly string[];
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export function sessionShots(copies: readonly SessionShotCopy[], order: PhotoSessionOrder): SessionShot[] {
  const wanted = (copy: SessionShotCopy, slot: string): boolean =>
    copy.missing === undefined || copy.missing.some((m) => same(m, slot));
  const shots: SessionShot[] = [];
  if (order === 'side') {
    const longest = copies.reduce((n, c) => Math.max(n, c.slots.length), 0);
    for (let place = 0; place < longest; place++) {
      for (const copy of copies) {
        const slot = copy.slots[place];
        if (slot !== undefined && wanted(copy, slot)) shots.push({ copy: copy.key, slot });
      }
    }
    return shots;
  }
  for (const copy of copies) {
    for (const slot of copy.slots) if (wanted(copy, slot)) shots.push({ copy: copy.key, slot });
  }
  return shots;
}

/** Where a shot stands: "Game 4 of 12, photo 2 of 4", counted over the copies and each copy's own shots. */
export function shotPlace(
  shots: readonly SessionShot[],
  index: number,
): { game: number; games: number; photo: number; photos: number } | null {
  const shot = shots[index];
  if (!shot) return null;
  const order: string[] = [];
  for (const s of shots) if (!order.includes(s.copy)) order.push(s.copy);
  const own = shots.map((s, i) => ({ s, i })).filter((x) => x.s.copy === shot.copy);
  return {
    game: order.indexOf(shot.copy) + 1,
    games: order.length,
    photo: own.findIndex((x) => x.i === index) + 1,
    photos: own.length,
  };
}

/** The shot before this one, for Back: the previous photo, or the last photo of the game before. Null at the start. */
export function shotBefore(shots: readonly SessionShot[], index: number): SessionShot | null {
  return index > 0 ? (shots[index - 1] ?? null) : null;
}

/**
 * Which copy in a session a scanned barcode belongs to: the copy with the same
 * console and title first, then a title alone when only one copy has it.
 */
export function copyForBarcode(
  copies: readonly { key: string; title: string; platformKey: string | null }[],
  results: readonly { platformKey: string; title: string }[],
): string | null {
  for (const r of results) {
    const title = matchKey(r.title);
    const exact = copies.find((c) => c.platformKey === r.platformKey && matchKey(c.title) === title);
    if (exact) return exact.key;
  }
  for (const r of results) {
    const title = matchKey(r.title);
    const same = copies.filter((c) => matchKey(c.title) === title);
    if (same.length === 1) return same[0]!.key;
  }
  return null;
}

/**
 * The name a photo outside a copy's list gets: what was typed, tidied and kept
 * short, or `fallback` when nothing was; numbered ("Extra 2") when the copy
 * already has a photo by that name.
 */
export function extraPhotoName(slots: readonly string[], typed: string, fallback = 'Extra'): string {
  const base = typed.replace(/\s+/g, ' ').trim().slice(0, 40).trim() || fallback;
  const have = new Set(slots.map((s) => s.trim().toLowerCase()));
  if (!have.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const name = `${base} ${n}`;
    if (!have.has(name.toLowerCase())) return name;
  }
}
