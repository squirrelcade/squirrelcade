import type { MasterEntry, ScoredCandidate } from './wishlist.js';

/** Where a game you're after goes on the main list: one place (from and to the same), or anywhere in a range (D302). */
export interface WishPlace {
  from: number;
  to: number;
}

/**
 * Puts the placed games into the main list (D302). An exact place is that place; a range fills from its start, its
 * games in the order of their acorns, and goes on past its end when it's full. Two games wanting one place take it
 * and the next free one. A list too short for a place ends with it. The other games keep their order around them,
 * and the list keeps its size (the placed games always stay). Places are numbered again from 1.
 */
export function placeGames(list: MasterEntry[], placed: ScoredCandidate[], size: number): MasterEntry[] {
  if (placed.length === 0) return list;
  const byAcorns = (a: ScoredCandidate, b: ScoredCandidate) => b.score - a.score || a.title.localeCompare(b.title);
  const slots = new Map<number, ScoredCandidate>();
  const exact = placed.filter((c) => c.place!.from === c.place!.to).sort((a, b) => a.place!.from - b.place!.from || byAcorns(a, b));
  for (const c of exact) {
    let at = Math.max(1, c.place!.from);
    while (slots.has(at)) at++;
    slots.set(at, c);
  }
  // Each free place goes to the range that ends soonest among those it's in, so a narrow range isn't pushed out of its own.
  const waiting = placed.filter((c) => c.place!.from !== c.place!.to);
  let at = 1;
  while (waiting.length > 0) {
    const open = waiting.filter((c) => c.place!.from <= at).sort((a, b) => a.place!.to - b.place!.to || byAcorns(a, b));
    if (open.length === 0) {
      at = Math.min(...waiting.map((c) => c.place!.from));
      continue;
    }
    if (!slots.has(at)) {
      slots.set(at, open[0]!);
      waiting.splice(waiting.indexOf(open[0]!), 1);
    }
    at++;
  }
  const order = [...slots.entries()].sort((a, b) => a[0] - b[0]);
  const rest = list.slice(0, Math.max(0, size - placed.length));
  const out: MasterEntry[] = [];
  let next = 0;
  for (const [place, c] of order) {
    while (out.length < place - 1 && next < rest.length) out.push(rest[next++]!);
    out.push({ ...c, rank: 0, masterScore: c.score, consolePenalty: 0, franchisePenalty: 0 });
  }
  out.push(...rest.slice(next));
  return out.map((m, i) => ({ ...m, rank: i + 1 }));
}
