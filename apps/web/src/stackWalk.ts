import type { StackOption, StackResult } from '@squirrelcade/core';

/** A settled game of the stack, as it's taken in. */
export interface WalkGame {
  /** Its place in the stack, 0 at the top. It tells two copies on one entry apart. */
  place: number;
  entryId: number;
  title: string;
  platformKey: string | null;
  /** Without data, it's taken in by the name on its entry. */
  hasData: boolean;
  /** It's in the collection already, on Intake: only its pictures are taken, and nothing is added. */
  copy?: AddedCopy;
}

/** A copy as it was taken in, or as it was on Intake: enough to open its steps again. */
export interface AddedCopy {
  id: number;
  key: string;
  platformKey: string;
  platform: string;
  title: string;
  completeness: string;
  /** It was here before the stack: its steps never offer to take it out again. */
  already?: boolean;
}

/** Where the owner is in the stack: kept apart from the games, which a correction can change. */
export interface Walk {
  on: boolean;
  /** Places taken in, with the copy each became. They stay taken in through a stop and a new start. */
  done: ReadonlyMap<number, AddedCopy>;
  /** Places passed over. They're offered again once nothing else is left. */
  skipped: ReadonlySet<number>;
}

export interface WalkView {
  /** The game to take in now; null when the walk is off or at its end. */
  now: WalkGame | null;
  /** The one after it; null on the last. */
  next: WalkGame | null;
  /** "3 of 12", counted among the settled games; null without a game now. */
  position: string | null;
  /** Games not taken in yet, the skipped ones too. */
  left: number;
  /** Games from now to the end of the walk, without the skipped ones; 0 when it's off. */
  ahead: number;
}

export const NO_WALK: Walk = { on: false, done: new Map(), skipped: new Set() };

/** A copy on Intake with every picture it needs: nothing is left to do for it here. */
export const nothingLeft = (option: StackOption | undefined): boolean => option?.copy?.photosLeft === 0;

/** The settled games with something to do, from the top of the stack down. The others wait for the owner's answer. */
export function walkGames(results: readonly StackResult[]): WalkGame[] {
  return results
    .flatMap((r) => {
      if (r.entryId === null || (r.status !== 'matched' && r.status !== 'no-data')) return [];
      const entry = r.options.find((o) => o.entryId === r.entryId);
      if (nothingLeft(entry)) return [];
      const game = { place: r.place, entryId: r.entryId, title: entry?.title ?? r.read, platformKey: entry?.platformKey ?? null, hasData: r.status === 'matched' };
      if (!entry?.copy) return [game];
      const { photosLeft: _left, ...copy } = entry.copy;
      return [{ ...game, copy: { ...copy, already: true } }];
    })
    .sort((a, b) => a.place - b.place);
}

/** Starts, or carries on after a stop, at the first game not taken in or skipped; at the skipped ones when only those are left. */
export function startWalk(games: readonly WalkGame[], walk: Walk): Walk {
  const others = games.some((g) => !walk.done.has(g.place) && !walk.skipped.has(g.place));
  return { ...walk, on: true, skipped: others ? walk.skipped : new Set() };
}

/** The game at this place is taken in. Saying it twice changes nothing. */
export const walkDone = (walk: Walk, place: number, copy: AddedCopy): Walk => ({
  ...walk,
  done: new Map(walk.done).set(place, copy),
});

/** Passes over the game at this place; it stays where it is. */
export const walkSkip = (walk: Walk, place: number): Walk => ({ ...walk, skipped: new Set([...walk.skipped, place]) });

/** Ends the walk; what's taken in stays so. */
export const stopWalk = (walk: Walk): Walk => ({ ...walk, on: false });

export function walkView(games: readonly WalkGame[], walk: Walk): WalkView {
  const left = games.filter((g) => !walk.done.has(g.place));
  const ahead = walk.on ? left.filter((g) => !walk.skipped.has(g.place)) : [];
  const now = ahead[0] ?? null;
  return { now, next: ahead[1] ?? null, position: now && `${games.indexOf(now) + 1} of ${games.length}`, left: left.length, ahead: ahead.length };
}
