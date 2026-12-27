import type { SettingsValues } from './settings.js';
import { waysToPlayText } from './waysToPlay.js';
import type { ScoredCandidate, ScoringConfig, WishlistCandidate } from './wishlist.js';

/**
 * What the owner has of a game already, and which console's version of it the main list shows (D290 to D294).
 */

/** The consoles a setting can treat as equals: the older one, then the newer (D294). */
export const EVEN_PAIRS = { playstation: ['playstation-4', 'playstation-5'], xbox: ['xbox-one', 'xbox-series-x'] } as const;

/** The pairs the settings treat as equals. */
export function evenPairsOf(s: Pick<SettingsValues, 'wishlist.evenPlayStation' | 'wishlist.evenXbox'>): (readonly [string, string])[] {
  return [...(s['wishlist.evenPlayStation'] ? [EVEN_PAIRS.playstation] : []), ...(s['wishlist.evenXbox'] ? [EVEN_PAIRS.xbox] : [])];
}

/**
 * The deductions for a game the owner has already: on another console, on PC, in another form, or digitally. Each
 * counts on its own (another form only when the game itself isn't owned), or only the largest does; and none on a
 * console with a completion campaign when that needs its own copy.
 */
export function alreadyHave(c: WishlistCandidate, config: ScoringConfig): { label: string; points: number }[] {
  if (config.campaignOwnCopy && config.campaignPlatforms.includes(c.platformKey)) return [];
  const elsewhere = c.ownedOn?.length ? [{ label: `Owned on ${c.ownedOn.join(', ')}`, points: config.ownedElsewherePoints }] : [];
  const pc = c.ownedOnPc?.length ? [{ label: `Owned on PC (${c.ownedOnPc.join(', ')})`, points: config.ownedOnPcPoints }] : [];
  const otherForm = c.playable?.length ? [{ label: waysToPlayText(c.playable), points: config.playablePoints }] : [];
  const digital = c.digitalOn?.length ? [{ label: `You have it digitally (${c.digitalOn.join(', ')})`, points: config.digitalPoints ?? 0 }] : [];
  if (config.ownedCount === 'largest') {
    const all = [...elsewhere, ...pc, ...otherForm, ...digital];
    return all.length === 0 ? [] : [all.reduce((a, b) => (b.points < a.points ? b : a))];
  }
  // A way to play it (a collection, a remaster) isn't taken off on top of owning the game elsewhere.
  return [...elsewhere, ...pc, ...(elsewhere.length + pc.length === 0 ? otherForm : []), ...digital];
}

/** A preference on one console's version of a game counts for its versions with none of their own (D293). */
export function carryPreferences(candidates: WishlistCandidate[], points: Record<string, number>): WishlistCandidate[] {
  const worth = new Map(Object.entries(points).map(([k, v]) => [k.trim().toLowerCase(), v]));
  const best = new Map<string, { preference: string; from: string; points: number }>();
  for (const c of candidates) {
    // A preference with no acorns of its own ("Do Not Recommend") keeps that one version off; it isn't carried.
    const p = c.preference ? worth.get(c.preference.trim().toLowerCase()) : undefined;
    if (!c.gameKey || p === undefined) continue;
    const b = best.get(c.gameKey);
    if (!b || p > b.points) best.set(c.gameKey, { preference: c.preference!, from: c.platformName, points: p });
  }
  if (best.size === 0) return candidates;
  return candidates.map((c) => {
    const b = c.gameKey && !c.preference ? best.get(c.gameKey) : undefined;
    return b ? { ...c, preference: b.preference, preferenceFrom: b.from } : c;
  });
}

/** A game's prices at one shop: new and used, in cents. */
export interface VersionPrice {
  newCents: number | null;
  usedCents: number | null;
}

/** Whether the older console's copy is cheaper by at least the gap, in the same condition (used first, then new). */
export function olderIsCheaper(older: VersionPrice | null, newer: VersionPrice | null, gapCents: number): boolean {
  if (!older || !newer) return false;
  for (const k of ['usedCents', 'newCents'] as const) {
    const a = older[k];
    const b = newer[k];
    if (a !== null && b !== null) return b - a >= gapCents && b > a;
  }
  return false;
}

/**
 * One version of each game for the main list (D293): the one with the most acorns (the earlier of two equals), and
 * within a pair of even consoles the newer, unless the older is cheaper by enough (D294). A version with a place of
 * its own (D302) always stands. `priceOf` gives a version's
 * price when it's known and recent.
 */
export function oneVersionEach(scored: ScoredCandidate[], config: ScoringConfig, priceOf: (c: ScoredCandidate) => VersionPrice | null = () => null): ScoredCandidate[] {
  if (!config.oneVersion && !config.evenPairs?.length) return scored;
  const groups = new Map<string, ScoredCandidate[]>();
  for (const c of scored) {
    if (!c.gameKey) continue;
    const g = groups.get(c.gameKey);
    if (g) g.push(c);
    else groups.set(c.gameKey, [c]);
  }
  const better = (a: ScoredCandidate, b: ScoredCandidate) => {
    if (a.score !== b.score) return a.score > b.score;
    for (let i = 0; i < Math.max(a.tie.length, b.tie.length); i++) if ((a.tie[i] ?? 0) !== (b.tie[i] ?? 0)) return (a.tie[i] ?? 0) > (b.tie[i] ?? 0);
    return false;
  };
  const top = (list: ScoredCandidate[]) => list.reduce((a, b) => (better(b, a) ? b : a));
  const dropped = new Set<ScoredCandidate>();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    // A version the owner gave a place (D302) is the one they want listed, whatever another's acorns or price.
    const placed = g.filter((c) => c.place);
    if (placed.length > 0) {
      const stand = config.oneVersion ? g : (config.evenPairs ?? []).filter((p) => placed.some((c) => p.includes(c.platformKey))).flatMap((p) => g.filter((c) => p.includes(c.platformKey)));
      for (const c of stand) if (!c.place) dropped.add(c);
      if (config.oneVersion) continue;
    }
    // Which of an even pair stands for both.
    const ofPair = (older: string, newer: string): { keep: ScoredCandidate; pair: ScoredCandidate[] } | null => {
      const o = g.filter((c) => c.platformKey === older);
      const n = g.filter((c) => c.platformKey === newer);
      if (o.length === 0 || n.length === 0) return null;
      const [a, b] = [top(o), top(n)];
      return { keep: olderIsCheaper(priceOf(a), priceOf(b), config.evenPriceGapCents ?? 0) ? a : b, pair: [...o, ...n] };
    };
    const pairs = (config.evenPairs ?? []).map(([older, newer]) => ofPair(older, newer)).filter((x) => x !== null);
    if (config.oneVersion) {
      const best = top(g);
      const keep = pairs.find((p) => p.pair.includes(best))?.keep ?? best;
      for (const c of g) if (c !== keep) dropped.add(c);
    } else {
      for (const p of pairs) if (!p.pair.some((c) => c.place)) for (const c of p.pair) if (c !== p.keep) dropped.add(c);
    }
  }
  return dropped.size === 0 ? scored : scored.filter((c) => !dropped.has(c));
}
