/**
 * A photo of a stack of games that just came, matched to what's On the way and to the copies already on Intake. Every spine gets one answer,
 * in the order it stands in the stack: nothing is merged or left out, so the stack can be gone through
 * from top to bottom. A match is only settled when one entry fits; anything else is the owner's to say.
 */
import { regionalConsole } from './platforms.js';
import { ShelfMatcher, withoutEdition, type ShelfDoubt, type ShelfRead } from './shelf.js';
import { NEAR_MISS_AT, SAME_GAME_AT, TitleMatcher } from './titleMatch.js';

/** A copy that's in the collection already, still on Intake: a stack only opens it, and never adds it again. */
export interface StackCopy {
  id: number;
  key: string;
  /** Empty when its console isn't known. */
  platformKey: string;
  platform: string;
  title: string;
  completeness: string;
  /** Pictures still to take; 0 when it has them all, or needs none. */
  photosLeft: number;
}

/** An entry's id for a copy: below 0, so it's never the id of an entry On the way. */
export const stackCopyId = (copyId: number): number => -copyId;

/** One entry On the way, or a copy on Intake. */
export interface StackEntry {
  id: number;
  /** Set for a copy on Intake. */
  copy?: StackCopy;
  /** The game it is, when that's settled; else null, with the games it may be. */
  title: string | null;
  platformKey: string | null;
  maybe?: readonly { title: string; platformKey: string }[];
  /** The shop's own words for it. */
  listingTitle?: string | null;
  /** How many copies it holds (1 unless given); null when that isn't known, such as a lot. */
  quantity?: number | null;
  /** There's data for this game. */
  hasData: boolean;
  /** A copy of the game is in the collection already. */
  owned?: boolean;
}

/** One spine, as read. The console is given only when the spine or the owner says it. */
export interface StackSpine extends ShelfRead {
  platformKey?: string | null;
}

/**
 * - matched: one entry, for certain.
 * - ask: something fits, but the owner has to say (see `why`).
 * - no-data: it's this entry, but there's no data for the game.
 * - no-match: nothing On the way or on Intake fits.
 */
export type StackStatus = 'matched' | 'ask' | 'no-data' | 'no-match';

/**
 * Why it asks:
 * - title: the name read isn't close enough, or fits more than one game;
 * - game: the entry's own game isn't settled yet;
 * - console: the entry is for another console than the spine's;
 * - entries: more than one entry fits;
 * - copies: the stack holds more copies than the entry does.
 */
export type StackWhy = 'title' | 'game' | 'console' | 'entries' | 'copies';

export interface StackOption {
  entryId: number;
  /** Set when it's a copy on Intake, not an entry On the way. */
  copy?: StackCopy;
  /** The game's title, or the shop's words when no game is known. */
  title: string;
  platformKey: string | null;
  hasData: boolean;
  owned: boolean;
}

export interface StackResult {
  /** Its place in the stack, from 0 at the top. */
  place: number;
  read: string;
  status: StackStatus;
  /** The entry, when it's settled (matched, no-data). */
  entryId: number | null;
  why?: StackWhy;
  /** What exactly was doubtful about the name read. */
  doubt?: ShelfDoubt;
  /** The entries it is or may be, the likeliest first. */
  options: StackOption[];
  /** The collection already has a copy of one of them. */
  owned: boolean;
}

interface Named {
  entry: StackEntry;
  title: string;
  platformKey: string | null;
}

/** Letters and digits only, a space between words. */
const plain = (s: string) =>
  s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** A spine names the console, not its region: "PlayStation" stands on a Japanese PlayStation game's too. */
const sameConsole = (spine: string, entry: string) => entry === spine || regionalConsole(entry)?.base === spine;

export class StackMatcher {
  private readonly byTitle = new Map<string, Named[]>();
  private readonly nameless: { entry: StackEntry; words: string }[] = [];
  private readonly shelf: ShelfMatcher;
  private readonly titles: TitleMatcher<string>;

  constructor(entries: readonly StackEntry[]) {
    for (const entry of entries) {
      const games = entry.title ? [{ title: entry.title, platformKey: entry.platformKey }] : (entry.maybe ?? []);
      for (const g of games) {
        const key = plain(g.title) || g.title;
        const named = this.byTitle.get(key) ?? [];
        named.push({ entry, title: g.title, platformKey: g.platformKey });
        this.byTitle.set(key, named);
      }
      if (!games.length && entry.listingTitle) this.nameless.push({ entry, words: ` ${plain(entry.listingTitle)} ` });
    }
    const keys = [...this.byTitle.keys()];
    this.shelf = new ShelfMatcher(keys.map((key) => ({ key, title: this.byTitle.get(key)![0]!.title })));
    this.titles = new TitleMatcher(keys, (key) => [this.byTitle.get(key)![0]!.title]);
  }

  /** One answer for each spine, in the order given (the top of the stack first). */
  match(spines: readonly StackSpine[]): StackResult[] {
    const results = spines.map((spine, place) => this.one(spine, place));
    // More copies in the stack than one entry holds: which spine is the one ordered is the owner's to say.
    const taken = new Map<number, StackResult[]>();
    for (const r of results) if (r.entryId !== null) taken.set(r.entryId, [...(taken.get(r.entryId) ?? []), r]);
    for (const [id, rs] of taken) {
      const held = this.quantityOf(id);
      if (held === null || rs.length <= held) continue;
      for (const r of rs) Object.assign(r, { status: 'ask', why: 'copies', entryId: null });
    }
    return results;
  }

  private quantityOf(id: number): number | null {
    for (const named of this.byTitle.values()) for (const n of named) if (n.entry.id === id) return n.entry.quantity === undefined ? 1 : n.entry.quantity;
    const entry = this.nameless.find((n) => n.entry.id === id)?.entry;
    return entry?.quantity === undefined ? 1 : entry.quantity;
  }

  private one(spine: StackSpine, place: number): StackResult {
    const base = { place, read: spine.text, entryId: null };
    const name = this.name(spine);
    const listed = this.listed(spine);
    // An entry with no known game counts too, beside a sure title (it may be the same game) or a doubtful one.
    let fits: Named[] = [...(name.sure ? [] : listed), ...name.keys.flatMap((k) => this.byTitle.get(k)!), ...(name.sure ? listed : [])];
    const sure = name.sure || (!name.keys.length && this.wholeName(spine, listed));
    if (!fits.length) return { ...base, status: 'no-match', options: [], owned: false };

    let otherConsole = false;
    if (spine.platformKey) {
      const here = fits.filter((f) => f.platformKey === null || sameConsole(spine.platformKey!, f.platformKey));
      if (here.length) fits = here;
      else otherConsole = true;
    }
    const options = fits.map((f) => ({ entryId: f.entry.id, ...(f.entry.copy ? { copy: f.entry.copy } : {}), title: f.title, platformKey: f.platformKey, hasData: f.entry.hasData, owned: !!f.entry.owned }));
    const found = { ...base, options, owned: options.some((o) => o.owned) };
    const ask = (why: StackWhy): StackResult => ({ ...found, status: 'ask', why, ...(why === 'title' && name.doubt ? { doubt: name.doubt } : {}) });
    if (!sure) return ask('title');
    if (otherConsole) return ask('console');
    if (new Set(fits.map((f) => f.entry.id)).size > 1) return ask('entries');
    const { entry } = fits[0]!;
    if (!entry.title && entry.maybe?.length) return ask('game');
    return { ...found, status: entry.hasData ? 'matched' : 'no-data', entryId: entry.id };
  }

  /** The titles a spine reads as, and whether that's certain. */
  private name(spine: StackSpine): { keys: string[]; sure: boolean; doubt?: ShelfDoubt } {
    // A faint read is never certain, even when it happens to spell a title.
    const clear = spine.score >= 0.5;
    const exact = plain(spine.text);
    if (exact && this.byTitle.has(exact)) return { keys: [exact], sure: clear };
    const { sure, unsure } = this.shelf.match([spine]);
    if (sure.length === 1 && this.seriesOnly(exact, sure[0]!.key)) return { keys: [sure[0]!.key], sure: false, doubt: 'cut-off' };
    if (sure.length) return { keys: sure.map((m) => m.key), sure: sure.length === 1 };
    const found = this.titles.find(spine.text, { min: NEAR_MISS_AT, limit: 5 });
    if (unsure.length) {
      const keys = new Set([...unsure.flatMap((m) => (m.otherKey ? [m.key, m.otherKey] : [m.key])), ...found.map((f) => f.item)]);
      return { keys: [...keys], sure: false, doubt: unsure[0]!.doubt };
    }
    const same = found.filter((f) => f.match.confidence >= SAME_GAME_AT);
    if (same.length === 1) return { keys: [same[0]!.item], sure: clear && !this.seriesOnly(exact, same[0]!.item) };
    if (found.length) return { keys: found.map((f) => f.item), sure: false };
    // Part of a longer title ("Family Game Night" of "Hasbro Family Game Night 3"): worth asking about.
    const part = exact.includes(' ') ? [...this.byTitle.keys()].filter((k) => ` ${k} `.includes(` ${exact} `)) : [];
    return { keys: part, sure: false };
  }

  /**
   * One of the two names is only the series ("Ratchet & Clank") and the other goes on to a subtitle ("Ratchet &
   * Clank: Rift Apart"). A stack often holds several games of a series, so that isn't certain. A numbered
   * game is ("Uncharted 4", without "A Thief's End"), and so is one that only adds its edition.
   */
  private seriesOnly(read: string, key: string): boolean {
    const [a, b] = [plain(withoutEdition(read)), plain(withoutEdition(this.byTitle.get(key)![0]!.title))];
    const [short, long] = a.length < b.length ? [a, b] : [b, a];
    return long.startsWith(`${short} `) && !/ (\d+|[ivx]+)$/.test(short);
  }

  /** Entries with no known game whose shop's words hold the whole name read. */
  private listed(spine: StackSpine): Named[] {
    const words = plain(spine.text);
    if (words.length < 3) return [];
    return this.nameless
      .filter((n) => n.words.includes(` ${words} `))
      .map(({ entry }) => ({ entry, title: entry.listingTitle!, platformKey: entry.platformKey }));
  }

  /**
   * The name read is surely the game in those shop's words: a clear read of two words or more, with no number
   * right after it there ("Mega Man" isn't "Mega Man 10").
   */
  private wholeName(spine: StackSpine, listed: readonly Named[]): boolean {
    const words = plain(spine.text);
    if (spine.score < 0.5 || !words.includes(' ')) return false;
    return listed.every((n) => !/^(\d+|[ivx]+) /.test(` ${plain(n.title)} `.split(` ${words} `)[1]!));
  }
}
