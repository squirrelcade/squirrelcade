import { barcodeForms, baseTitle, editionBase, findPlatforms, listingKind, normalizeTitle, KNOWN_PLATFORMS, markOrder, markSvg, matchKey, numbersDiffer, priceChartingUrl, readListing, surenessOf, type ListingFlag, type Sureness } from '@squirrelcade/core';
import { eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { AiToolError, type AiTools, type AiView } from './aiTools.js';
import { titleParts } from './dealLot.js';
import type { Db } from './db/index.js';
import { appState, barcodes, copies, platforms } from './db/schema.js';
import type { MarksService } from './marks.js';
import type { OnTheWay } from './orders.js';
import type { SettingsService } from './settings.js';
import type { WishlistService } from './wishlist.js';

/**
 * Deal check (D245): the titles on a store's page (sent by the browser extension when the owner presses its button),
 * each read into its game and console and answered from the collection: whether the owner has it, how sure that is
 * (green, yellow, red), its acorns when it's on the wishlist, what their copy is worth, and where to see its prices.
 * It reads only what it's sent; nothing is fetched from the store or from PriceCharting.
 */

/** At most this many listings in one check (a store's page of results). */
export const DEAL_CHECK_MAX = 50;

/** app_state key: the owner's corrections, by the listing's words (normalized). */
const CORRECTIONS = 'deal-check.corrections';

/**
 * What the owner said a listing is, from the extension's "Wrong game?" (2026-11-24): a game (its console and title as
 * Squirrelcade knows them), not a game at all, or a lot of several. Every later check of the same words uses it.
 */
export interface DealCheckCorrection {
  /** The listing's words as the store showed them. */
  listing: string;
  kind: 'game' | 'not-game' | 'lot';
  platformKey: string | null;
  title: string | null;
  /** What Squirrelcade had read it as before. */
  wasTitle: string | null;
  wasPlatformKey: string | null;
  at: string;
}

const correctionKey = (listing: string) => normalizeTitle(listing);

/** app_state key: the listings Deal check wasn't sure of (its grey badges), by the listing's words (normalized). */
const UNSURE = 'deal-check.unsure';
/** At most this many kept: the ones seen last. */
export const UNSURE_MAX = 500;

/**
 * A listing Deal check answered at medium or low (the owner's wish, 2026-11-24: "work on decreasing some of the
 * unknowns"): what the store said, what Squirrelcade read and answered, and what came close. Claude reviews them and
 * turns repeated misreadings into rules (T-597, T-592); nothing is kept about the owner beyond what the badge showed.
 */
export interface DealCheckUnsure {
  listing: string;
  /** The console the page named around it, when the title didn't. */
  hint: string | null;
  /** The store's address (its host). */
  store: string | null;
  title: string;
  platform: string | null;
  answer: DealCheckAnswer['answer'];
  sure: Sureness | 'unknown-title';
  why: string;
  match: { title: string; platform: string; confidence: number } | null;
  /** How many times it's been seen, first and last. */
  seen: number;
  first: string;
  last: string;
}

export interface DealCheckItem {
  /** The listing's title as the store shows it. */
  title: string;
  /** A console the page names around the listing, when the title doesn't. */
  platform?: string | null;
  /** A second reading the extension asks besides the first (a publisher left out): not logged as unsure. */
  second?: boolean;
  /** The barcode (UPC or EAN) the store's page gives for the listing, when it gives one. */
  upc?: string | null;
  /** Amazon's own number for the listing (its ASIN), on Amazon. */
  asin?: string | null;
}

export interface DealCheckAnswer {
  /** The listing's title as sent. */
  listing: string;
  /** The game's title read from it. */
  title: string;
  platformKey: string | null;
  platform: string | null;
  /** own: on this console (or anywhere, without one); elsewhere: on another console or PC; maybe: only near misses; need: not at all. */
  answer: 'own' | 'elsewhere' | 'maybe' | 'need';
  sure: Sureness;
  /** Why it's as sure as it is, for the dot's hover text. */
  why: string;
  /** The game of the owner's it matched (or came closest to), with the match's confidence (0 to 1). */
  match: { title: string; platform: string; confidence: number; gameId: string } | null;
  /** The other consoles (and PC) they have it on. */
  ownedOn: string[];
  /** What their copy on this console is worth (PriceCharting, their last export). */
  valueCents: number | null;
  /** Its place on the wishlist on this console (or its best, without one). */
  wishlist: { acorns: number; priority: string; rank: number | null; platform: string } | null;
  flags: ListingFlag[];
  priceChartingUrl: string;
  /** The chest: filled (yours on this console), coming (on its way to you: soft red), half (yours on another console or PC) or grey. */
  chest: 'own' | 'coming' | 'elsewhere' | 'none';
  /** The order it's on, when the game is on On the way on this console. */
  onTheWay: { store: string; orderDate: string | null; paidCents: number | null } | null;
  /** Every console the game came out on (and those you have it on), newest first, PC last: in color where it's yours. */
  marks: { key: string; name: string; owned: boolean; svg: string }[];
  /** The game to open in the drawer (its console and title as Squirrelcade knows them), when there's one. */
  drawer: { platformKey: string; title: string } | null;
  /** Where your preference for it is kept (PUT /api/v1/wishlist/preferences), and what it is: for a game you don't have there. */
  preference: { platformKey: string; title: string; value: string | null } | null;
  /** What you told Squirrelcade this listing is ("Wrong game?"), when you did. */
  corrected: { kind: DealCheckCorrection['kind']; platformKey: string | null; title: string | null } | null;
  /** When the listing isn't one game, by your correction or by its own words ("Funko Pop", "Lot of 5 games", "Strategy Guide"): not-game or lot. */
  kind: 'not-game' | 'lot' | null;
  /** Its title is a game Squirrelcade knows (IGDB's lists or a catalog), yours or not: a game you don't have stays sure. */
  known: boolean;
}

/** A deal check's answer: the listings', and the preferences you can give a game (with the acorns each adds). */
export interface DealCheckResponse {
  results: DealCheckAnswer[];
  preferences: { name: string; acorns: number | null }[];
}

/** The owner's view of the collection, without prices paid or notes (the page shows neither). */
const OWNER_VIEW: AiView = { paid: false, notes: false, pc: true, play: true, details: true };

type CheckResult = ReturnType<AiTools['check']>['results'][number];

export class DealCheckService {
  constructor(
    private readonly tools: AiTools,
    private readonly settings: SettingsService,
    private readonly wishlist?: WishlistService,
    private readonly marks?: MarksService,
    /** On the way's games, by "platform key|normalized title" (Store Mode's index). */
    private readonly coming?: () => Map<string, OnTheWay>,
    /** Where the owner's corrections are kept (none without it). */
    private readonly db?: Db,
  ) {}

  /** Every correction, newest first. */
  corrections(): DealCheckCorrection[] {
    return Object.values(this.correctionMap()).sort((a, b) => b.at.localeCompare(a.at));
  }

  /** Keeps what the owner said a listing is (replacing what they said before about the same words). */
  correct(c: Omit<DealCheckCorrection, 'at'>): DealCheckCorrection {
    const all = this.correctionMap();
    const saved: DealCheckCorrection = { ...c, at: new Date().toISOString() };
    all[correctionKey(c.listing)] = saved;
    this.saveCorrections(all);
    return saved;
  }

  /** Forgets a correction; false when there was none. */
  uncorrect(listing: string): boolean {
    const all = this.correctionMap();
    const key = correctionKey(listing);
    if (!(key in all)) return false;
    delete all[key];
    this.saveCorrections(all);
    return true;
  }

  private correctionMap(): Record<string, DealCheckCorrection> {
    if (!this.db) return {};
    const row = this.db.select().from(appState).where(eq(appState.key, CORRECTIONS)).get();
    return row ? (JSON.parse(row.value) as Record<string, DealCheckCorrection>) : {};
  }

  private saveCorrections(all: Record<string, DealCheckCorrection>): void {
    if (!this.db) throw new Error('Corrections need the database.');
    const value = JSON.stringify(all);
    this.db.insert(appState).values({ key: CORRECTIONS, value }).onConflictDoUpdate({ target: appState.key, set: { value } }).run();
  }

  /** The preferences a game can have, best first, with the acorns each adds (Do Not Recommend keeps it off the wishlist). */
  preferences(): DealCheckResponse['preferences'] {
    const points = this.settings.get('wishlist.preferencePoints') as Record<string, number>;
    return [
      ...Object.entries(points)
        .sort((a, b) => b[1] - a[1])
        .map(([name, acorns]) => ({ name, acorns })),
      { name: 'Do Not Recommend', acorns: null },
    ];
  }

  /** `log: false` answers without keeping anything in the unsure log (a page an assistant browses, not the owner). */
  async check(items: readonly DealCheckItem[], store: string | null = null, log = true): Promise<DealCheckAnswer[]> {
    const out = await this.answerAll(items);
    if (!log) return out;
    try {
      this.logUnsure(items, out, store);
    } catch {
      // The log is a help for later, never a reason for a check to fail.
    }
    return out;
  }

  /** The listings it wasn't sure of, seen last first. */
  unsure(limit = UNSURE_MAX): DealCheckUnsure[] {
    return Object.values(this.unsureMap())
      .sort((a, b) => b.last.localeCompare(a.last))
      .slice(0, limit);
  }

  /** Forgets one listing, or all of them (after a review). How many went. */
  clearUnsure(listing?: string): number {
    if (!this.db) return 0;
    const all = this.unsureMap();
    const before = Object.keys(all).length;
    if (listing === undefined) this.saveState(UNSURE, {});
    else {
      delete all[correctionKey(listing)];
      this.saveState(UNSURE, all);
    }
    return before - Object.keys(listing === undefined ? {} : all).length;
  }

  /**
   * Keeps each answer the badge shows grey: medium or low, or a title nothing of yours or of your wishlist knows (the
   * extension shows that one at medium). Not a correction you made, not a listing its own words say isn't one game
   * (a figure, a guide, a lot), not a second reading.
   */
  private logUnsure(items: readonly DealCheckItem[], answers: readonly DealCheckAnswer[], store: string | null): void {
    if (!this.db) return;
    const grey = answers
      .map((a, i) => ({ a, item: items[i]! }))
      .filter(({ a, item }) => !item.second && !a.corrected && !a.kind && (a.sure !== 'sure' || (a.answer === 'need' && !a.match && !a.wishlist && !a.known)));
    if (grey.length === 0) return;
    const all = this.unsureMap();
    const now = new Date().toISOString();
    for (const { a, item } of grey) {
      const key = correctionKey(item.title);
      const was = all[key];
      all[key] = {
        listing: item.title,
        hint: item.platform ?? null,
        store,
        title: a.title,
        platform: a.platform,
        answer: a.answer,
        sure: a.sure === 'sure' ? 'unknown-title' : a.sure,
        why: a.why,
        match: a.match ? { title: a.match.title, platform: a.match.platform, confidence: a.match.confidence } : null,
        seen: (was?.seen ?? 0) + 1,
        first: was?.first ?? now,
        last: now,
      };
    }
    // The ones seen last, at most UNSURE_MAX.
    const kept = Object.entries(all)
      .sort((x, y) => y[1].last.localeCompare(x[1].last))
      .slice(0, UNSURE_MAX);
    this.saveState(UNSURE, Object.fromEntries(kept));
  }

  private unsureMap(): Record<string, DealCheckUnsure> {
    if (!this.db) return {};
    const row = this.db.select().from(appState).where(eq(appState.key, UNSURE)).get();
    return row ? (JSON.parse(row.value) as Record<string, DealCheckUnsure>) : {};
  }

  private saveState(key: string, value: unknown): void {
    if (!this.db) return;
    const text = JSON.stringify(value);
    this.db.insert(appState).values({ key, value: text }).onConflictDoUpdate({ target: appState.key, set: { value: text } }).run();
  }

  private async answerAll(items: readonly DealCheckItem[]): Promise<DealCheckAnswer[]> {
    let answers = this.answer(items);
    if (!this.marks) return answers.map((a) => a.answer);
    answers = await this.twoGames(await this.strayNumber(items, await this.lots(items, answers)));
    // The consoles each game came out on, asked for all the listings at once.
    // Each listing's title, then the same game said another way (& or "and", no edition, no console words): the
    // first that IGDB or the collection knows names the game's consoles.
    const tries = answers.map((a) => markKeys(a.markTitle));
    const released = await this.marks.released([...new Set(tries.flat())]);
    const owned = this.marks.owned(true);
    const found = (keys: readonly string[]) => keys.find((k) => (released[k]?.length ?? 0) > 0 || (owned[k]?.length ?? 0) > 0);
    // A title none of those keys matches gets a second, looser search: the longest run of its words that names a game.
    const lost = answers.map((a, i) => (a.answer.kind || found(tries[i] ?? []) ? null : i)).filter((i): i is number => i !== null);
    const near = await this.marks.nearest(lost.map((i) => ({ title: answers[i]!.markTitle, platform: answers[i]!.answer.platformKey ?? null })));
    lost.forEach((i, j) => {
      const hit = near[j];
      if (hit) {
        released[hit.key] = hit.consoles;
        tries[i] = [hit.key];
      }
    });
    return answers.map((a, i) => {
      const keys = tries[i] ?? [];
      const key = found(keys) ?? keys[0] ?? '';
      const mine = new Set([...(owned[key] ?? []), ...(a.answer.answer === 'own' && a.answer.platformKey ? [a.answer.platformKey] : [])]);
      const all = markOrder([...(released[key] ?? []), ...mine, ...(a.answer.platformKey ? [a.answer.platformKey] : [])]);
      const nameOf = (k: string) => (k === 'pc' ? 'PC' : (KNOWN_PLATFORMS.find((p) => p.key === k)?.name ?? k));
      return { ...a.answer, known: (released[key]?.length ?? 0) > 0, marks: all.map((k) => ({ key: k, name: nameOf(k), owned: mine.has(k), svg: markSvg(k, nameOf(k), mine.has(k)) })) };
    });
  }

  /**
   * A title that names several games without saying it's a lot ("Grand Theft Auto III, Vice City, and San Andreas"):
   * one when IGDB lists every part as a game on the listing's console and no console has a game by the whole name
   * ("Shenmue I & II" is one game).
   */
  private async lots(items: readonly DealCheckItem[], answers: ReturnType<DealCheckService['answer']>): Promise<ReturnType<DealCheckService['answer']>> {
    if (!this.marks) return answers;
    const keyOf = (t: string) => matchKey(baseTitle(t));
    const open = answers.flatMap((a, i) => {
      if (a.locked || a.answer.kind || !a.answer.platformKey) return [];
      const { whole, parts } = titleParts(items[i]!.title);
      if (parts.length < 2) return [];
      return [{ i, console: a.answer.platformKey, whole: markKeys(whole), parts: parts.map((names) => names.map(keyOf).filter(Boolean)) }];
    });
    if (open.length === 0) return answers;
    const wholes = await this.marks.released([...new Set(open.flatMap((o) => o.whole))]);
    const listed = await this.marks.igdbReleased([...new Set(open.flatMap((o) => o.parts.flat()))]);
    const out = [...answers];
    for (const o of open) {
      if (o.whole.some((k) => wholes[k]?.length)) continue;
      const games = o.parts.map((keys) => keys.find((k) => listed[k]?.includes(o.console)));
      if (games.some((k) => !k) || new Set(games).size < 2) continue;
      const x = answers[o.i]!.answer;
      const known = KNOWN_PLATFORMS.find((p) => p.key === o.console) ?? null;
      const read = { title: x.title, platformKey: x.platformKey, flags: x.flags };
      out[o.i] = { answer: notOneGame(items[o.i]!.title, read, known, 'lot', null, 'read'), markTitle: x.title, locked: true };
    }
    return out;
  }

  /**
   * A number a seller added after the name ("X-Blades 2009", "Risen 1"): dropped when no console has a game by the
   * name with the number and this console has one without it. "F1 2010" and "Battlefield 1" are games, so they stay.
   */
  private async strayNumber(items: readonly DealCheckItem[], answers: ReturnType<DealCheckService['answer']>): Promise<ReturnType<DealCheckService['answer']>> {
    if (!this.marks) return answers;
    const keyOf = (t: string) => matchKey(baseTitle(t));
    const open = answers.flatMap((a, i) => {
      const x = a.answer;
      const bare = withoutLastNumber(x.title);
      return !a.locked && x.answer === 'need' && !x.wishlist && x.platformKey && bare ? [{ i, bare, full: keyOf(x.title), key: keyOf(bare), console: x.platformKey }] : [];
    });
    if (open.length === 0) return answers;
    const listed = await this.marks.igdbReleased([...new Set(open.flatMap((o) => [o.full, o.key]))]);
    const stray = open.filter((o) => o.key && !listed[o.full]?.length && listed[o.key]?.includes(o.console));
    if (stray.length === 0) return answers;
    const again = this.answer(stray.map((o) => items[o.i]!), new Map(stray.map((o) => [items[o.i]!, o.bare])));
    const out = [...answers];
    stray.forEach((o, j) => (out[o.i] = again[j]!));
    return out;
  }

  /**
   * A listing that came close to one of your games but is another game IGDB lists on the same console ("Mario Party
   * Jamboree" and your "Super Mario Party", "Wii Fit Plus" and your "Wii Fit"): one you need, for sure. Only IGDB's
   * lists count here, so another name for the same game ("Gran Turismo 3 A-Spec", a catalog's "Gran Turismo 3") stays
   * a maybe, and so does a listing whose words differ from yours only by a printing's label.
   *
   * The same goes across consoles when yours only adds a name in front and IGDB lists each on its own console and not
   * on the other's: "Spider-Man" on PS2 isn't your "Marvel's Spider-Man" on PS4.
   */
  private async twoGames(answers: ReturnType<DealCheckService['answer']>): Promise<ReturnType<DealCheckService['answer']>> {
    const open = answers.filter((a) => !a.locked && (a.answer.answer === 'maybe' || a.answer.answer === 'elsewhere') && a.answer.match && a.answer.platformKey);
    if (open.length === 0 || !this.marks) return answers;
    const keyOf = (t: string) => matchKey(baseTitle(t));
    const listed = await this.marks.igdbReleased([...new Set(open.flatMap((a) => [keyOf(a.answer.title), keyOf(a.answer.match!.title)]))]);
    return answers.map((a) => {
      if (!open.includes(a)) return a;
      const x = a.answer;
      const pk = x.platformKey!;
      const mine = x.match!;
      const k1 = keyOf(x.title);
      const k2 = keyOf(mine.title);
      if (!k1 || !k2 || k1 === k2 || labelOnly(x.title, mine.title, true)) return a;
      const known = KNOWN_PLATFORMS.find((p) => p.key === pk) ?? null;
      const on1 = listed[k1] ?? [];
      const on2 = listed[k2] ?? [];
      const other = KNOWN_PLATFORMS.find((p) => p.name === mine.platform) ?? null;
      const apart = !!other && other.key !== pk && k2.endsWith(k1) && on1.includes(pk) && !on1.includes(other.key) && on2.includes(other.key) && !on2.includes(pk);
      if (!apart && !(on1.includes(pk) && on2.includes(pk))) return a;
      const way = this.onTheWay(pk, [x.title]);
      const out: DealCheckAnswer = {
        ...x,
        answer: 'need',
        sure: 'sure',
        why: `Sure: ${x.title} and your ${mine.title} are two games${apart ? '' : ` on ${known?.name ?? x.platform ?? pk}`}.`,
        ownedOn: [],
        valueCents: null,
        wishlist: null,
        chest: way ? 'coming' : 'none',
        onTheWay: way,
        drawer: { platformKey: pk, title: x.title },
        preference: { platformKey: pk, title: x.title, value: this.wishlist?.preferenceOf(pk, x.title) ?? null },
      };
      return { answer: out, markTitle: x.title, locked: a.locked };
    });
  }

  private answer(items: readonly DealCheckItem[], named: ReadonlyMap<DealCheckItem, string> = new Map()): { answer: DealCheckAnswer; markTitle: string; locked: boolean }[] {
    const sureAt = this.settings.get('dealCheck.sureAt') / 100;
    const unsureAt = this.settings.get('dealCheck.unsureAt') / 100;
    const variantMaybe = this.settings.get('dealCheck.variantMaybe');
    const corrections = this.correctionMap();
    return items.map((item) => {
      const fix = corrections[correctionKey(item.title)] ?? null;
      const corrected = fix ? { kind: fix.kind, platformKey: fix.platformKey, title: fix.title } : null;
      const listing = readListing(item.title, KNOWN_PLATFORMS, item.platform);
      const first = { ...listing, title: named.get(item) ?? renameTitle(listing.title, listing.platformKey) };
      // Its barcode or ASIN is one of yours (a confirmed barcode, a copy's): that game, on that console, for sure.
      const coded = fix ? null : this.byCode(item);
      // You said which game it is: that game, on that console, whatever the words say.
      let read =
        fix?.kind === 'game' && fix.title
          ? { ...first, title: fix.title, platformKey: fix.platformKey ?? first.platformKey, platformFrom: 'title' as const }
          : coded
            ? { ...first, title: coded.title, platformKey: coded.platformKey ?? first.platformKey, platformFrom: 'title' as const }
            : first;
      const known = read.platformKey ? KNOWN_PLATFORMS.find((p) => p.key === read.platformKey) ?? null : null;
      if (fix && fix.kind !== 'game') return { answer: notOneGame(item.title, read, known, fix.kind, corrected, 'told'), markTitle: read.title, locked: true };
      let r = this.ask(read.title, known?.name ?? null);
      // Another name the game goes by ("Ryu ga Gotoku 3" is "Yakuza 3"): kept only when it finds your game better.
      const alias = fix || coded ? null : aliasTitle(read.title);
      if (alias) {
        const again = this.ask(alias, known?.name ?? null);
        if (bestOwned(again.result) > bestOwned(r.result)) {
          r = again;
          read = { ...read, title: alias };
        }
      }
      const result = r.result;
      const filtered = r.filtered;
      // Its own words say it isn't one game (a figure, a guide, a lot): unless it is, word for word, a game you have.
      const auto = fix || coded ? null : listingKind(item.title);
      if (auto && !result.matches.some((m) => m.held === 'owned' && sameWords(read.title, m.title))) {
        return { answer: notOneGame(item.title, read, known, auto, null, 'read'), markTitle: read.title, locked: true };
      }
      // A loose match where each title has a word the other lacks is a sibling game ("Mario Party Jamboree" for your
      // "Super Mario Party"), not this one.
      let owned = result.matches.filter((m) => m.held === 'owned' && (fix || m.confidence >= sureAt || !siblingOf(read.title, m.title)));
      const elsewhere = (result.elsewhere ?? []).filter((m) => m.held === 'owned');
      // A near miss with other numbers is another game of the series ("WWE 2K25" for "WWE 2K26"), not this one.
      let near = result.near_misses.find((m) => !numbersDiffer(read.title, m.title)) ?? null;
      if (!fix && near && siblingOf(read.title, near.title) && !subtitleOf(read.title, near.title) && !sameWords(read.title, near.title)) near = null;
      // The listing is the start of your game's name and the rest is only its subtitle or edition ("Tiger Woods PGA Tour
      // 12" for your "Tiger Woods PGA Tour 12: The Masters"), on this console: yours, pretty sure. "Halo" isn't "Halo 3".
      const stem = owned.length === 0 && filtered && near && near.held === 'owned' && (subtitleOf(read.title, near.title) || sameWords(read.title, near.title));
      if (stem && near) {
        owned = [near];
        near = null;
      }
      // A guess that names only part of the listing is another game, not this one: dropped unless it's sure.
      if (!fix && !coded) {
        if (!stem) owned = owned.filter((m) => m.confidence >= sureAt || !partOnly(read.title, m.title));
        if (near && partOnly(read.title, near.title)) near = null;
      }
      const top = result.matches[0] ?? null;
      const best = owned[0] ?? (top && (fix || coded || top.confidence >= sureAt || !partOnly(read.title, top.title)) ? top : null);
      // The listing names a variant ("[THQ Nordic Variant]") that none of your copies' titles carry: you own a version.
      const variant = !fix && !coded && owned.length > 0 && variantMaybe ? unmatchedVariant(item.title, owned.map((m) => m.title)) : null;
      if (variant) {
        near = owned[0]!;
        owned = [];
      }
      const answer: DealCheckAnswer['answer'] = owned.length > 0 ? 'own' : elsewhere.length > 0 ? 'elsewhere' : near ? 'maybe' : 'need';
      // Your game's own words, with only a label added or dropped ("Greatest Hits", "Day One Edition"), on this console.
      const labelled = owned.length > 0 && filtered && best !== null && labelOnly(read.title, best.title);
      const sure = fix || coded || labelled ? 'sure' : stem ? 'likely' : surenessOf({ owned: owned.length > 0, confidence: best?.confidence ?? null, nearMiss: near?.confidence ?? null, consoleKnown: filtered, sureAt, unsureAt });
      const shown = best ?? near ?? elsewhere[0] ?? null;
      const ownedOn = [...new Set([...owned, ...elsewhere].map((m) => m.platform).filter((p) => p !== known?.name))];
      const valueCents = owned.reduce<number | null>((n, m) => ('value_cents' in m && typeof m.value_cents === 'number' ? (n ?? 0) + m.value_cents : n), null);
      const wish = answer === 'own' ? null : this.wishOf(result, known);
      // The drawer opens your copy's game, or the wishlist's (its catalog title), or what the listing says.
      const consoleMatch = [...owned, ...elsewhere].find((m) => 'platform_key' in m && typeof m.platform_key === 'string') as { platform_key: string; title: string } | undefined;
      const drawer = consoleMatch
        ? { platformKey: consoleMatch.platform_key, title: consoleMatch.title }
        : wish && known
          ? { platformKey: known.key, title: wish.title }
          : known
            ? { platformKey: known.key, title: read.title }
            : null;
      const prefTitle = wish?.title ?? read.title;
      const preference = answer !== 'own' && known ? { platformKey: known.key, title: prefTitle, value: this.wishlist?.preferenceOf(known.key, prefTitle) ?? null } : null;
      // On its way to you: by the game the drawer opens, the wishlist's title or the listing's, on this console.
      const way = answer !== 'own' && known ? this.onTheWay(known.key, [drawer?.title, wish?.title, read.title]) : null;
      const chest: DealCheckAnswer['chest'] = answer === 'own' ? 'own' : way ? 'coming' : answer === 'elsewhere' ? 'elsewhere' : 'none';
      const out: DealCheckAnswer = {
        listing: item.title,
        title: read.title,
        platformKey: read.platformKey,
        platform: known?.name ?? null,
        answer,
        sure,
        why: variant && near ? `Not sure: you own a version of this, ${near.title} (${near.platform}), but the listing says [${variant}] and your copy doesn't record that variant.` : stem && best ? `Pretty sure: ${subtitleOf(read.title, best.title) ? `the listing is the start of your ${best.title} (${best.platform}), whose name goes on with its subtitle` : `the listing has the same words as your ${best.title} (${best.platform})`}.` : fix ? `You told Squirrelcade this is ${read.title}${known ? ` (${known.name})` : ''}; ${whyOf(answer, sure, best, near, read.platformFrom, filtered, ownedOn).replace(/^[^:]+: /, '')}` : coded ? `Sure: the listing's ${coded.via === 'asin' ? 'ASIN' : 'barcode'} is ${coded.from}, ${read.title}${known ? ` (${known.name})` : ''}; ${whyOf(answer, sure, best, near, read.platformFrom, filtered, ownedOn).replace(/^[^:]+: /, '')}` : whyOf(answer, sure, best, near, read.platformFrom, filtered, ownedOn),
        match: shown ? { title: shown.title, platform: shown.platform, confidence: shown.confidence, gameId: shown.game_id } : null,
        ownedOn,
        valueCents,
        wishlist: wish ? { acorns: wish.acorns, priority: wish.priority, rank: wish.rank, platform: wish.platform } : null,
        flags: read.flags,
        priceChartingUrl: priceChartingUrl(read.title, known?.name ?? ''),
        chest,
        marks: [],
        drawer,
        preference,
        onTheWay: way,
        corrected,
        kind: null,
        known: false,
      };
      return { answer: out, markTitle: shown?.title ?? read.title, locked: Boolean(fix || coded) };
    });
  }

  /**
   * The game a listing's ASIN or barcode names, when Squirrelcade knows that code: a copy's ASIN, a confirmed
   * barcode, or a copy's PriceCharting UPC. Null when it has no code, the code is unknown, or there's no database.
   */
  private byCode(item: DealCheckItem): { title: string; platformKey: string | null; via: 'barcode' | 'asin'; from: string } | null {
    if (!this.db || (!item.asin && !item.upc)) return null;
    const keyOf = (id: number | null): string | null =>
      id == null ? null : (this.db!.select({ key: platforms.key }).from(platforms).where(eq(platforms.id, id)).get()?.key ?? null);
    if (item.asin) {
      const row = this.db.select({ title: copies.title, platformId: copies.platformId }).from(copies).where(eq(copies.asin, item.asin)).get();
      if (row) return { title: row.title, platformKey: keyOf(row.platformId), via: 'asin', from: 'one of your copies' };
    }
    if (item.upc) {
      // A UPC that lost its leading zero (11 digits) is put back to 12.
      const forms = barcodeForms(item.upc.length === 11 ? `0${item.upc}` : item.upc);
      if (forms.length) {
        const known = this.db.select({ title: barcodes.title, platformId: barcodes.platformId }).from(barcodes).where(inArray(barcodes.code, forms)).get();
        if (known) return { title: known.title, platformKey: keyOf(known.platformId), via: 'barcode', from: 'a confirmed barcode' };
        const copy = this.db.select({ title: copies.title, platformId: copies.platformId }).from(copies).where(inArray(copies.pcUpc, forms)).get();
        if (copy) return { title: copy.title, platformKey: keyOf(copy.platformId), via: 'barcode', from: 'one of your copies' };
      }
    }
    return null;
  }

  /** check_ownership for one title, on its console when the collection has that console; else anywhere. */
  private ask(title: string, platform: string | null): { result: CheckResult; filtered: boolean } {
    if (platform) {
      try {
        return { result: this.tools.check({ titles: [title], platforms: [platform] }, OWNER_VIEW).results[0]!, filtered: true };
      } catch (e) {
        // A console with none of the owner's games: everything they have of it is "elsewhere", so ask without it.
        if (!(e instanceof AiToolError)) throw e;
        const result = this.tools.check({ titles: [title] }, OWNER_VIEW).results[0]!;
        return { result: { ...result, elsewhere: result.matches, matches: [] }, filtered: true };
      }
    }
    return { result: this.tools.check({ titles: [title] }, OWNER_VIEW).results[0]!, filtered: false };
  }

  private comingIndex: Map<string, OnTheWay> | null = null;
  private comingAt = 0;
  /** The order a game is on, on On the way (the index read at most once every 30 seconds). */
  private onTheWay(platformKey: string, titles: (string | null | undefined)[]): DealCheckAnswer['onTheWay'] {
    if (!this.coming) return null;
    if (!this.comingIndex || Date.now() - this.comingAt > 30_000) {
      this.comingIndex = this.coming();
      this.comingAt = Date.now();
    }
    for (const t of titles) {
      const hit = t ? this.comingIndex.get(`${platformKey}|${normalizeTitle(t)}`) : undefined;
      if (hit) return { store: hit.store, orderDate: hit.orderDate, paidCents: hit.paidCents };
    }
    return null;
  }

  /** The wishlist's place on the listing's console, or the best one without a console. */
  private wishOf(result: CheckResult, known: { key: string; name: string } | null): { acorns: number; priority: string; rank: number | null; platform: string; title: string } | null {
    const wishes = result.wishlist ?? [];
    const pick = known ? wishes.find((w) => findPlatforms(w.platform, [known]).length > 0) : wishes[0];
    return pick ? { acorns: pick.acorns, priority: pick.priority, rank: pick.rank ?? null, platform: pick.platform, title: pick.title } : null;
  }
}

/** Other names games go by in listings, and the name the collection uses (a Japanese title, a shortened collection name). */
const ALIASES: [RegExp, string][] = [
  [/\bryu ga gotoku\b/i, 'Yakuza'],
  [/\bdrag-?on dragoon\b/i, 'Drakengard'],
  [/\baliens? vs\.? predator\b/i, 'Aliens vs. Predator'],
  [/\bsly cooper collection\b/i, 'The Sly Collection'],
  [/\bkillzone trilogy\b(?! collection)/i, 'Killzone Trilogy Collection'],
  [/\bgod of war saga\b(?! dual pack)/i, 'God of War Saga Dual Pack'],
  [/^syberia$/i, 'Syberia Complete Collection'],
  [/\bjames bond 007\b/i, '007'],
  [/\bmag massive action game\b/i, 'MAG'],
  [/\buncharted:? legacy of thieves (?:remastered )?collection(?: remastered)?\b/i, 'Uncharted: Legacy of Thieves Collection'],
  [/\bfinal fantasy i-vi (?:pixel remaster )?collection\b/i, 'Final Fantasy I-VI Collection Pixel Remaster'],
  [/^skyrim legendary edition the elder scrolls v\b/i, 'The Elder Scrolls V: Skyrim Legendary Edition'],
  [/^(?:the )?shadow of mordor\b/i, 'Middle-earth: Shadow of Mordor'],
  [/^(?:the )?shadow of war\b/i, 'Middle-earth: Shadow of War'],
];

/** Names that always mean one game, whether it's yours or not: a short, misspelled or Japanese name for it. */
const RENAMES: [RegExp, string][] = [
  [/\bdr\.? blowhole returns\b(?![\s:–—-]*again)/i, 'Dr. Blowhole Returns Again'],
  [/\bthe science evil\b/i, 'The Science of Evil'],
  [/\bhell boy\b/i, 'Hellboy'],
  [/\bgundam musou\b/i, 'Dynasty Warriors: Gundam'],
  [/\bace combat 6:? kaihou e no senka\b/i, 'Ace Combat 6: Fires of Liberation'],
  [/^fantasy resonance\b/i, 'Final Fantasy Resonance'],
  [/^uncharted:? legacy of thieves (?:remastered|collection)\b.*$/i, 'Uncharted: Legacy of Thieves Collection'],
];

/** The game a listing's name means, when it's one of the names above (or "Super Mario" on the Nintendo 64). */
export function renameTitle(title: string, platformKey?: string | null): string {
  if (platformKey === 'nintendo-64' && /^super mario$/i.test(title.trim())) return 'Super Mario 64';
  let out = title;
  for (const [re, name] of RENAMES) out = out.replace(re, name);
  return out;
}

/** A title without the number at its end ("Risen 1" gives "Risen"), or null when it doesn't end in one. */
export function withoutLastNumber(title: string): string | null {
  const m = /^(.*[a-z].*?)[\s:–—-]+\d{1,4}$/i.exec(title.trim());
  return m ? m[1]!.trim() : null;
}

/** Words a seller adds that aren't part of a game's name, dropped when looking up which consoles it came out on. */
const MARK_EXTRA = /\b(?:hd remastered|remastered|remaster|hd collection|collection|enhanced editions?|enhanced ed|director['’]?s cut|game of the year(?: edition)?|goty(?: edition)?|collector['’]?s edition|collector edition|complete edition|definitive edition)\b/gi;

/**
 * The keys to look a listing's game up by, best first: its title (another name for it put in); without its edition ("Deus Ex: Human Revolution -
 * Director's Cut"); without the words sellers add ("Uncharted: Legacy of Thieves Remastered Collection"). The key
 * already reads "&" as "and".
 */
export function markKeys(title: string): string[] {
  const base = baseTitle(aliasTitle(title) ?? title);
  const bare = base.replace(MARK_EXTRA, ' ').replace(/\s+/g, ' ').replace(/\s*[:\-–—]\s*$/, '').trim();
  return [...new Set([base, editionBase(base), bare, editionBase(bare)].filter((f) => f.length >= 2).map((f) => matchKey(f)).filter(Boolean))];
}

/** The listing's title with another name for its game put in, or null when none applies. */
export function aliasTitle(title: string): string | null {
  let out = title;
  for (const [re, name] of ALIASES) out = out.replace(re, name);
  return out === title ? null : out;
}

/** The best confidence among the games you have that a check found (on this console first, then elsewhere). */
function bestOwned(result: CheckResult): number {
  const here = Math.max(0, ...result.matches.filter((m) => m.held === 'owned').map((m) => m.confidence));
  const there = Math.max(0, ...(result.elsewhere ?? []).filter((m) => m.held === 'owned').map((m) => m.confidence));
  return here > 0 ? 1 + here : there;
}

/**
 * True when a game's name covers only part of a listing: the listing is one or two words that start or sit inside a
 * longer name ("Killzone" for "Killzone Trilogy", "Game" for "3D Dot Game Heroes"), or the game shares under half the
 * listing's words ("Doom" for "Last Kids on Earth and the Staff of Doom", "Minecraft" for "Minecraft Story Mode").
 */
export function partOnly(listing: string, game: string): boolean {
  // Edition words ("[Platinum Hits]", "(Day One)") don't count, and words may be spelled together ("Spiderman").
  const base = (t: string) => baseTitle(t) || t;
  if (sameWords(listing, game) || sameWords(base(listing), base(game))) return false;
  const words = (t: string) => base(t).toLowerCase().replace(/['’]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((w) => w && !SMALL_WORDS.has(w));
  const mine = words(listing);
  const theirs = words(game);
  if (mine.length === 0) return false;
  const joined = theirs.join('');
  const shared = mine.filter((w) => theirs.includes(w) || (w.length > 2 && joined.includes(w))).length;
  return (mine.length <= 2 && theirs.length > mine.length && shared < theirs.length) || shared * 2 < mine.length;
}

/** Words that don't make one game's name another's ("Grand Theft Auto: Trilogy - The Definitive Edition" is your "Grand Theft Auto: The Trilogy [Definitive Edition]"). */
const SMALL_WORDS = new Set(['the', 'a', 'an', 'of', 'and']);

/** True when the two names have the same words, leaving out "the", "a", "of", "and" and punctuation (order aside). */
export function sameWords(listing: string, mine: string): boolean {
  const words = (t: string) => t.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((w) => w && !SMALL_WORDS.has(w)).sort().join(' ');
  const a = words(listing);
  return a.split(' ').length >= 2 && a === words(mine);
}

// Words that name a printing of the game, not another game: a launch or day-one copy, a foil cover, a re-release label.
const LABEL_PHRASES = /\b(?:game of the year|greatest hits|platinum hits|player'?s choice|nintendo selects|day one|gold edition|gold steelbook|textured foil)\b/g;
const LABEL_WORDS = new Set(['edition', 'standard', 'launch', 'deluxe', 'foil', 'goty', 'steelbook', 'hits', 'version']);

const VARIANT_TAG = /\b(?:variant|edition|version|release|cover|slipcover|limited|special|collector'?s?|anniversary|bundle)\b/i;
const PRINTING_TAG = /game of the year|goty|greatest hits|platinum|player'?s choice|nintendo selects|essentials|playstation hits|day one|launch|standard|deluxe|gold|steelbook|textured foil|pal|ntsc|us version|north america/i;

/**
 * A variant or edition the listing names in brackets ("[THQ Nordic Variant]") that none of your copies' titles carry, or
 * null. Common printing labels ("[Greatest Hits]") are the same game, so they never count.
 */
export function unmatchedVariant(listing: string, mine: readonly string[]): string | null {
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  for (const m of listing.matchAll(/\[([^\]]+)\]/g)) {
    const tag = m[1]!.trim();
    if (!VARIANT_TAG.test(tag) || PRINTING_TAG.test(tag)) continue;
    if (mine.some((t) => flat(t).includes(flat(tag)))) continue;
    return tag;
  }
  return null;
}

/** A title's words: lower case, no accents, "&" and "+" as words, small words and printing labels left out. */
function titleWords(t: string, plusIsWord = false): string[] {
  return t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    // A bracket names a printing ("[Launch Edition]", "[Textured Foil]", "[VGNY SOFT]"), not the game.
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\blegend of zelda\b/g, 'zelda')
    .replace(/\bmarvel'?s\b/g, 'marvel')
    .replace(/([a-z])-([a-z])/g, '$1$2')
    .replace(/'s\b/g, 's')
    .replace(LABEL_PHRASES, ' ')
    .replace(/&/g, ' and ')
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w && !SMALL_WORDS.has(w) && !LABEL_WORDS.has(w) && (plusIsWord || w !== 'plus'));
}

/**
 * True when the two titles differ only in a printing's label or word order ("Goldeneye 007", "007 GoldenEye"). With
 * plusIsWord, "Plus" counts as a word of the title (IGDB lists "Wii Fit Plus" apart from "Wii Fit").
 */
export function labelOnly(listing: string, mine: string, plusIsWord = false): boolean {
  const a = titleWords(listing, plusIsWord);
  const b = titleWords(mine, plusIsWord);
  return a.length >= 1 && a.sort().join(' ') === b.sort().join(' ');
}

/**
 * True when the listing names another game of the series than `mine`: it has a word of its own that isn't a label,
 * and `mine` has one too ("Mario Party Jamboree" and "Super Mario Party", "Mortal Kombat XL" and "Mortal Kombat X").
 * A short form of mine's words ("GTA" for Grand Theft Auto) isn't a word of its own.
 */
export function siblingOf(listing: string, mine: string): boolean {
  const a = titleWords(listing);
  const b = titleWords(mine);
  const initials = new Set<string>();
  for (let i = 0; i < b.length; i++) for (let j = i + 2; j <= b.length; j++) initials.add(b.slice(i, j).map((w) => w[0]).join(''));
  const near = (w: string, other: string[]) => other.some((o) => o === w || (w.length >= 4 && o.length >= 4 && (o.startsWith(w) || w.startsWith(o))));
  const own = a.filter((w) => !near(w, b) && !initials.has(w));
  const theirs = b.filter((w) => !near(w, a));
  return own.length > 0 && theirs.length > 0;
}

/** True when `mine` is `listing` and then only a subtitle or edition: after a colon, a dash or a bracket. */
export function subtitleOf(listing: string, mine: string): boolean {
  const a = listing.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (a.split(' ').length < 2) return false;
  const words = a.split(' ');
  // Walk mine's words alongside the listing's, then look at what comes right after the last one in mine's own text.
  // The words are only letters and digits, so they go into the pattern as they are.
  const re = new RegExp(`^[^a-z0-9]*${words.join('[^a-z0-9]+')}(?![a-z0-9])`, 'i');
  const m = re.exec(mine);
  if (!m) return false;
  const rest = mine.slice(m[0].length);
  return /^\s*(?::|[-–—]\s|\[|\()/.test(rest) && rest.replace(/[^a-z0-9]/gi, '').length > 0;
}

/** A listing that isn't one game, because you said so or its words say so: not a game at all (left out), or a lot (to look at yourself). */
function notOneGame(
  listing: string,
  read: { title: string; platformKey: string | null; flags: ListingFlag[] },
  known: { key: string; name: string } | null,
  kind: 'not-game' | 'lot',
  corrected: DealCheckAnswer['corrected'],
  by: 'told' | 'read',
): DealCheckAnswer {
  const who = by === 'told' ? 'You told Squirrelcade' : 'Squirrelcade reads';
  const lot = by === 'told' ? `${who} this is a lot of several games: look at which ones yourself.` : `${who} this as a lot of several games: look at which ones yourself.`;
  const notGame = by === 'told' ? `${who} this isn’t a game.` : `${who} this as something that isn’t a game (merchandise, an accessory or a guide).`;
  return {
    listing,
    title: read.title,
    platformKey: read.platformKey,
    platform: known?.name ?? null,
    answer: kind === 'lot' ? 'maybe' : 'need',
    sure: kind === 'lot' ? 'unsure' : 'sure',
    why: kind === 'lot' ? lot : notGame,
    match: null,
    ownedOn: [],
    valueCents: null,
    wishlist: null,
    flags: read.flags,
    priceChartingUrl: priceChartingUrl(read.title, known?.name ?? ''),
    chest: 'none',
    onTheWay: null,
    marks: [],
    drawer: null,
    preference: null,
    corrected,
    kind,
    known: false,
  };
}

function whyOf(
  answer: DealCheckAnswer['answer'],
  sure: Sureness,
  best: { title: string; platform: string; why: string; confidence: number } | null,
  near: { title: string; platform: string; why: string; confidence: number } | null,
  platformFrom: 'title' | 'hint' | null,
  filtered: boolean,
  ownedOn: string[],
): string {
  const lead = sure === 'sure' ? 'Sure' : sure === 'likely' ? 'Pretty sure' : 'Not sure';
  const parts: string[] = [];
  if (answer === 'own' && best) parts.push(`matched your ${best.title} (${best.platform}): ${best.why.toLowerCase()}`);
  else if (answer === 'elsewhere') parts.push(`you have it on ${ownedOn.join(', ')}, not this console`);
  else if (near) parts.push(`you have ${near.title} (${near.platform}), which is close: ${near.why.toLowerCase()}`);
  else parts.push('nothing of yours comes close');
  if (!filtered) parts.push('the listing names no console');
  else if (platformFrom === 'hint') parts.push('the console came from the page, not the title');
  return `${lead}: ${parts.join('; ')}.`;
}

function parseItems(body: unknown): DealCheckItem[] | null {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > DEAL_CHECK_MAX) return null;
  const out: DealCheckItem[] = [];
  for (const i of items as { title?: unknown; platform?: unknown; second?: unknown; upc?: unknown; asin?: unknown }[]) {
    if (!i || typeof i.title !== 'string' || !i.title.trim() || i.title.length > 400) return null;
    if (i.platform !== undefined && i.platform !== null && (typeof i.platform !== 'string' || i.platform.length > 100)) return null;
    // A code that isn't one (wrong length, letters in a barcode) is left out, never a reason to refuse the check.
    const upc = typeof i.upc === 'string' && /^\d{8,14}$/.test(i.upc.replace(/[\s-]/g, '')) ? i.upc.replace(/[\s-]/g, '') : null;
    const asin = typeof i.asin === 'string' && /^[A-Z0-9]{10}$/i.test(i.asin.trim()) ? i.asin.trim().toUpperCase() : null;
    out.push({ title: i.title.trim(), platform: (i.platform as string | null | undefined) ?? null, ...(i.second === true ? { second: true } : {}), ...(upc ? { upc } : {}), ...(asin ? { asin } : {}) });
  }
  return out;
}

export function registerDealCheckRoutes(app: FastifyInstance, deals: DealCheckService): void {
  app.post('/api/v1/deal-check', async (request, reply) => {
    const items = parseItems(request.body);
    if (!items) return reply.code(400).send({ error: `Send {"items": [{"title": "...", "platform": "..."}]}, 1 to ${DEAL_CHECK_MAX} of them.` });
    const store = (request.body as { store?: unknown }).store;
    const host = typeof store === 'string' && store.length <= 120 ? store : null;
    const nolog = (request.body as { nolog?: unknown }).nolog === true;
    const response: DealCheckResponse = { results: await deals.check(items, host, !nolog), preferences: deals.preferences() };
    return response;
  });

  app.get('/api/v1/deal-check/corrections', async () => ({ corrections: deals.corrections() }));

  app.get('/api/v1/deal-check/unsure', async (request) => {
    const limit = Number((request.query as { limit?: string }).limit);
    const list = deals.unsure(Number.isInteger(limit) && limit > 0 ? Math.min(limit, UNSURE_MAX) : UNSURE_MAX);
    return { count: list.length, unsure: list };
  });

  app.delete('/api/v1/deal-check/unsure', async (request) => {
    const listing = (request.query as { listing?: string }).listing;
    return { removed: deals.clearUnsure(listing || undefined) };
  });

  app.post('/api/v1/deal-check/corrections', async (request, reply) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);
    const listing = text(b.listing, 400);
    const kind = b.kind === 'game' || b.kind === 'not-game' || b.kind === 'lot' ? b.kind : null;
    const title = text(b.title, 300);
    const platformKey = text(b.platformKey, 60);
    if (!listing || !kind) return reply.code(400).send({ error: 'Send {"listing": "...", "kind": "game" | "not-game" | "lot"}, with "title" and "platformKey" for a game.' });
    if (kind === 'game' && !title) return reply.code(400).send({ error: 'Which game? Send its "title" (and "platformKey").' });
    if (platformKey && !KNOWN_PLATFORMS.some((p) => p.key === platformKey)) return reply.code(400).send({ error: `No console "${platformKey}".` });
    const correction = deals.correct({
      listing,
      kind,
      title: kind === 'game' ? title : null,
      platformKey: kind === 'game' ? platformKey : null,
      wasTitle: text(b.wasTitle, 300),
      wasPlatformKey: text(b.wasPlatformKey, 60),
    });
    return { correction };
  });

  app.delete('/api/v1/deal-check/corrections', async (request, reply) => {
    const listing = (request.query as { listing?: string }).listing;
    if (!listing) return reply.code(400).send({ error: 'Which listing? ?listing=...' });
    return deals.uncorrect(listing) ? { removed: true } : reply.code(404).send({ error: 'No correction for that listing.' });
  });
}
