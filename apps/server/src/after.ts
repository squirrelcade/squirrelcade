import { matchKey, normalizeTitle, SAME_GAME_AT, TitleMatcher, type CatalogMatch, type TargetResult, type WishPlace } from '@squirrelcade/core';
import type { CatalogService } from './catalogs.js';

/** A game the owner is after (D302), on any console. */
export interface AfterGame {
  id: number;
  platformId: number;
  platformKey: string;
  platform: string;
  title: string;
  place: WishPlace | null;
  /** The games on it, when it's a disc of several. */
  contains: string[];
  addedAt: string;
}

type ConsoleMatch = ReturnType<CatalogService['allMatches']>[number];

/** The consoles the wishlist goes through, with the games the owner is after among them. */
export interface GamesAfter {
  consoles: ConsoleMatch[];
  /** Consoles here only for a game the owner is after. */
  noCatalog: Set<string>;
  /** The games the owner is after; `uncounted` ones aren't among what's left of their console's catalog. */
  wanted: Map<TargetResult, { game: AfterGame; uncounted: boolean }>;
  /** Games on a disc the owner is after, with the disc's title. */
  onDisc: Map<TargetResult, string>;
  /** The key ("platformKey|normalized title") each one is scored under, by the key of its own title. */
  titleOf: Map<string, string>;
}

/** Which catalog game each title is, kept as long as the catalog's match is: reading a whole catalog's titles takes a while. */
const found = new WeakMap<CatalogMatch, { titles: Map<string, TargetResult | null>; exact: Map<string, TargetResult>; matcher?: TitleMatcher<TargetResult> }>();

function targetOf(match: CatalogMatch, title: string): TargetResult | null {
  let kept = found.get(match);
  if (!kept) {
    const exact = new Map<string, TargetResult>();
    for (const t of match.targets) if (!exact.has(matchKey(t.target.title))) exact.set(matchKey(t.target.title), t);
    found.set(match, (kept = { titles: new Map(), exact }));
  }
  let hit = kept.titles.get(title);
  if (hit === undefined) {
    hit = kept.exact.get(matchKey(title)) ?? null;
    if (!hit) {
      kept.matcher ??= new TitleMatcher(match.targets, (t) => [t.target.title, ...(t.target.altTitles ?? [])]);
      hit = kept.matcher.find(title, { min: SAME_GAME_AT, limit: 1 })[0]?.item ?? null;
    }
    kept.titles.set(title, hit);
  }
  return hit;
}

/**
 * Puts the games the owner is after among their consoles' games (D302): a catalog's own game when it has it (even one
 * it leaves out), one of its own when it doesn't, and a console of its own when that has no catalog. One the owner has
 * by now is left as it was. The games on a disc they're after, or have, aren't entries of their own.
 */
export function gamesAfter(consoles: ConsoleMatch[], games: AfterGame[], ownedHere: (platformKey: string, title: string) => string | null): GamesAfter {
  const out: GamesAfter = { consoles, noCatalog: new Set(), wanted: new Map(), onDisc: new Map(), titleOf: new Map() };
  if (games.length === 0) return out;
  out.consoles = [...consoles];
  const byConsole = new Map<string, AfterGame[]>();
  for (const g of games) byConsole.set(g.platformKey, [...(byConsole.get(g.platformKey) ?? []), g]);
  for (const [key, list] of byConsole) {
    const at = out.consoles.findIndex((c) => c.key === key);
    const real = at < 0 ? null : out.consoles[at]!;
    const swaps = new Map<TargetResult, TargetResult>();
    const added: TargetResult[] = [];
    for (const game of list) {
      const target = real && targetOf(real.match, game.title);
      if (target?.status === 'owned' || ownedHere(key, game.title)) continue;
      if (target && swaps.has(target)) continue;
      const entry: TargetResult = target
        ? { ...target, status: 'missing' }
        : { target: { id: -game.id, title: game.title, altTitles: [], status: 'optional' }, status: 'missing', matches: [], suggestions: [], rejected: [] };
      if (target) swaps.set(target, entry);
      else added.push(entry);
      out.wanted.set(entry, { game, uncounted: !target || (target.status !== 'missing' && target.status !== 'review') });
      out.titleOf.set(`${key}|${normalizeTitle(game.title)}`, `${key}|${normalizeTitle(entry.target.title)}`);
    }
    if (real) {
      for (const game of list) {
        for (const title of game.contains) {
          const target = targetOf(real.match, title);
          if (target && !swaps.has(target)) out.onDisc.set(target, game.title);
        }
      }
    }
    if (swaps.size === 0 && added.length === 0) continue;
    if (real) {
      out.consoles[at] = {
        platformId: real.platformId,
        key: real.key,
        name: real.name,
        match: { ...real.match, targets: [...real.match.targets.map((t) => swaps.get(t) ?? t), ...added] },
        get regionOf() {
          return real.regionOf;
        },
      };
    } else {
      out.noCatalog.add(key);
      const counts = { targets: 0, owned: 0, missing: 0, review: 0, excluded: 0, unconfirmed: 0, upcoming: 0, extra: 0 };
      out.consoles.push({ platformId: list[0]!.platformId, key, name: list[0]!.platform, match: { targets: added, unmatched: [], counts, percent: 0 }, regionOf: new Map() });
    }
  }
  return out;
}
