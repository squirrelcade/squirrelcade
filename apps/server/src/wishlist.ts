import {
  baseTitle,
  carryPreferences,
  consoleRegion,
  matchKey,
  toCsv,
  mergeDetails,
  normalizeTitle,
  oneVersionEach,
  collectionNameMatches,
  pcFamilyKey,
  waysToPlayText,
  evenPairsOf,
  releaseYear,
  romanNumerals,
  sameGameAcross,
  scoreCandidates,
  scoringConfig,
  SAME_GAME_AT,
  selectMaster,
  TitleMatcher,
  topByPlatform,
  gotyYear,
  type GameDetails,
  type GameOnConsole,
  type GotyWin,
  type IgdbGame,
  type WayToPlay,
  type MasterEntry,
  type ScoredCandidate,
  type SettingsValues,
  type VersionPrice,
  type ShapeSpec,
  type WishlistCandidate,
  type WishPlace,
  placeGames,
} from '@squirrelcade/core';
import { and, desc, eq, isNotNull, isNull, like, notInArray, notLike } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { shown } from './access.js';
import type { Logger } from 'pino';
import { gamesAfter, type AfterGame } from './after.js';
import type { CatalogService } from './catalogs.js';
import type { CollectionService } from './collection.js';
import type { Db } from './db/index.js';
import type { GotyIndex } from './goty.js';
import type { IgdbService, Reviews } from './igdb.js';
import { achievementProgress, catalogEntries, copies, digitalCopies, exclusions, gameDetails, igdbGames, myWishlist, ownerPreferences, ownershipMappings, platforms } from './db/schema.js';
import type { SettingsService } from './settings.js';
import { learnedPoints, learnTastesSteps, type LearnedTastes } from './tastes.js';

/** The computed wishlist: the master list, each console's list, and the platforms with candidates. */
export interface WishlistResult {
  generatedAt: string;
  master: MasterEntry[];
  byPlatform: Map<string, ScoredCandidate[]>;
  platforms: { key: string; name: string; candidates: number }[];
  counts: { candidates: number; scored: number; hidden: number };
  /** Every scored game by "platformKey|normalized title", with its main-wishlist rank if it has one. */
  index: Map<string, { score: number; priority: string; rank: number | null }>;
  /** Every scored game with its points, by "platformKey|normalized title" (the game drawer's explanation). */
  all: Map<string, ScoredCandidate>;
  /** Why a missing catalog game isn't on the wishlist, by "platformKey|normalized title" (snoozes aside). */
  offList: Map<string, string>;
  /** What the wishlist is (D217): Squirrelcade's ranked list, or the games the owner picked (master is then theirs). */
  source: 'suggested' | 'mine';
  /** With a wishlist the owner picks: the ranked list to pick from (each entry's rank its place there). */
  suggestions: MasterEntry[] | null;
}

/** What can be said about a game the owner is after (D302). */
export interface AfterChange {
  platformKey: string;
  title: string;
  place: WishPlace | null;
  contains: string[];
}

/** One game the owner put on My wishlist (D217). */
export interface MyWish {
  platformKey: string;
  platform: string;
  title: string;
  source: string;
  addedAt: string;
}

/** A console game the owner has digitally (D291). */
export interface DigitalCopy {
  platformKey: string;
  platform: string;
  title: string;
  noDisc: boolean;
  addedAt: string;
}

/**
 * The wishlist: scores every missing catalog game from its details and the settings, then picks the master list
 * and each console's list; cached until the collection, catalogs, details or settings change.
 */
/** What IGDB calls an expansion of another game (its parent). */
const EXPANSIONS = new Set(['Expansion', 'Standalone Expansion', 'DLC', 'DLC / Add-on']);

/** Whether IGDB calls it a collection, a remaster or a remake. */
const isPackaged = (g: IgdbGame | undefined): boolean => g?.gameType === 'Bundle' || g?.gameType === 'Remaster' || g?.gameType === 'Remake';
/** A title that may name a collection or a remaster. */
const PACKAGED = /collection|bundle|pack|remaster|trilogy|anthology|classics|anniversary|[+&]/i;
/** Brands a box leaves out of a name, or a list puts in front. */
const BRANDS = ['Disney', "Disney's", "Marvel's", "Tom Clancy's"];

/** What IGDB lists beside the games in a collection: not games of their own. */
const EXTRAS = new Set([...EXPANSIONS, 'Pack / Addon', 'Pack / Add-on', 'Pack', 'Update', 'Mod', 'Episode', 'Season']);

/** The game this is an edition, a port or an expanded version (a Director's Cut) of, or null (an expansion, a remaster or a remake is another game). */
const versionParent = (g: IgdbGame): number | null => g.versionOf ?? (g.gameType === 'Port' || g.gameType === 'Expanded Game' ? (g.parent ?? null) : null);

/** The facts of a game the owner may set for its acorns (the rest of GameDetails is IGDB's or worked out). */
const OWN_DETAIL_FIELDS = new Set(['genre', 'style', 'personalInterest', 'significance', 'marketUrgency', 'releaseClass', 'tieIn', 'japaneseDeveloped', 'offbeat', 'naPhysical', 'seriesRemaining', 'seriesCompletes', 'franchise', 'physicalProof', 'notes']);

/** What's worked out about a candidate that a mark on it doesn't change (see keptGames). */
interface KeptAboutGame {
  owned?: string[];
  onPc?: string[];
  playable?: WayToPlay[];
  inSets?: string[];
  awards?: string[];
}

export class WishlistService {
  private revision = 0;
  private cache: { key: string; result: WishlistResult } | null = null;
  private tasteCache: { key: string; tastes: LearnedTastes } | null = null;

  constructor(
    private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly catalogs: CatalogService,
    private readonly collection: CollectionService,
    private readonly log: Logger,
    private readonly igdb?: IgdbService,
  ) {}

  /** IGDB cover image id for a game, when IGDB data was downloaded. */
  coverOf(platformKey: string, title: string): string | null {
    return this.igdb?.coverOf(platformKey, title) ?? null;
  }

  /** IGDB's rating of a game, shown beside its acorns. */
  reviewsOf(platformKey: string, title: string): Reviews {
    return this.igdb?.reviewsOf(platformKey, title) ?? null;
  }

  /** The PC storefronts a title is owned in for good (set by the app once the PC library exists). */
  private pcOwnership: (title: string) => string[] = () => [];
  /** The owner's sets a game is in (set by the app once there are sets). */
  private setsOf: (platformKey: string, titles: string[]) => string[] = () => [];

  /** Where the wishlist learns which of the owner's sets a game is in (Sets). */
  setSets(lookup: (platformKey: string, titles: string[]) => string[]): void {
    this.setsOf = lookup;
    this.invalidate();
  }

  /** A shop's price of a game on one console, with the day it was read (GameFly's, set by the app once it exists). */
  private shopPrice: (platformKey: string, title: string) => (VersionPrice & { checkedAt: string }) | null = () => null;

  setShopPrices(lookup: (platformKey: string, title: string) => (VersionPrice & { checkedAt: string }) | null): void {
    this.shopPrice = lookup;
  }

  /** The consoles the owner has as hardware (set by the app once hardware is known; D301). */
  private hardwareOf: () => Set<string> = () => new Set();

  setHardware(lookup: () => Set<string>): void {
    this.hardwareOf = lookup;
    this.invalidate();
  }

  /** Each console's Top 100 places, and the game of the year winners (set by the app; D312). */
  private honors: { top100: (platformKey: string) => ((names: readonly string[]) => number | null) | null; goty: () => GotyIndex } | null = null;

  setHonors(honors: NonNullable<WishlistService['honors']>): void {
    this.honors = honors;
    this.invalidate();
  }

  /**
   * What a game won, for its acorns: a winner of the same name counts when this release is from around the award's year
   * (Settings > Catalogs > Cross-generation: released within), or is IGDB's same game as a console's release that is.
   * So 2018's God of War isn't 2005's, and a later port of a winner still counts.
   */
  private awardsOf(goty: GotyIndex, platformKey: string, title: string, altTitles: readonly string[], entryId: number, consoles: readonly string[]): string[] {
    const wins = goty.of([title, ...altTitles]);
    if (wins.length === 0) return [];
    const window = this.settings.get('catalogs.crossGenYears');
    const near = (year: number | null, win: GotyWin) => window <= 0 || year === null || Math.abs(year - gotyYear(win)) <= window;
    const here = this.igdb?.findByKey(platformKey, title);
    const year = this.across().entryYears.get(entryId) ?? releaseYear(here?.released);
    let elsewhere: (number | null)[] | null = null;
    const others = () =>
      (elsewhere ??= here
        ? consoles
            .filter((key) => key !== platformKey)
            .map((key) => this.igdb!.findByKey(key, title))
            .filter((x) => x?.id === here.id)
            .map((x) => releaseYear(x!.released))
            .filter((y) => y !== null)
        : []);
    return wins.filter((w) => near(year, w) || others().some((y) => near(y, w))).map((w) => `${w.award} ${w.year}`);
  }

  setPcOwnership(lookup: (title: string) => string[]): void {
    this.pcOwnership = lookup;
  }

  invalidate(): void {
    this.kept = null;
    this.rerank();
  }

  /** A mark on a game (a preference, a snooze, a place) ranks again, but changes nothing about what the owner has. */
  private rerank(): void {
    this.revision++;
    this.cache = null;
  }

  /**
   * What the owner has of each candidate elsewhere, the sets it's in and what it won, kept while the collection, the
   * catalogs, IGDB's data and the settings stay the same: ranking again after a mark only scores.
   */
  private kept: { key: string; games: Map<string, KeptAboutGame> } | null = null;
  private keptGames(): Map<string, KeptAboutGame> {
    const key = `${this.catalogs.stamp()}|${this.igdb?.stamp() ?? 0}`;
    if (this.kept?.key !== key) this.kept = { key, games: new Map() };
    return this.kept.games;
  }

  /**
   * What the collection says about the owner's tastes (see tastes.ts): learned again after a collection update or a
   * change to the catalogs or IGDB's data, and at most hourly as copies come one at a time (a copy bought barely moves
   * them, and learning them from the whole collection takes a second).
   */
  tastes(): LearnedTastes {
    const steps = this.tastesSteps();
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value;
  }

  /** The same in steps, for the background rebuild: requests get their turn between them. */
  private *tastesSteps(): Generator<void, LearnedTastes, void> {
    const months = this.settings.get('wishlist.learnMonths');
    const hour = Math.floor(Date.now() / 3_600_000);
    const key = `${this.catalogs.catalogStamp()}|${this.collection.updateRevision()}|${hour}|${this.igdb?.stamp() ?? 0}|${months}`;
    if (this.tasteCache?.key === key) return this.tasteCache.tastes;
    const tastes = yield* learnTastesSteps(this.db, this.collection, this.catalogs, this.igdb, months);
    this.tasteCache = { key, tastes };
    return tastes;
  }

  /** The points lists learned from the collection, in the shapes the user gave those lists (Wishlist > Scoring). */
  learned(s: SettingsValues = this.settings.all() as SettingsValues) {
    const shapes = s['wishlist.pointShapes'];
    const shapeOf = (key: string, fallback: Omit<ShapeSpec, 'order'>) => {
      const spec = shapes[key];
      return spec ? { shape: spec.shape, top: spec.top, bottom: spec.bottom } : fallback;
    };
    return learnedPoints(
      this.tastes(),
      {
        platform: shapeOf('wishlist.platformPoints', { shape: 'logarithmic', top: 22, bottom: 8 }),
        genre: shapeOf('wishlist.genrePoints', { shape: 'linear', top: 22, bottom: 0 }),
      },
      s['wishlist.learnMinGames'],
    );
  }

  /** The owner's copies by title key, with their console and the year each came out there, for elsewhereOf. */
  private acrossCache: {
    key: string;
    byTitle: Map<string, { platformKey: string; platform: string; title: string; year: number | null }[]>;
    entryYears: Map<number, number | null>;
    /** Catalog games' years by their exact name (normalized), on any console. */
    namedYears: Map<string, number[]>;
  } | null = null;

  /** The catalog games' years, kept until a catalog changes: a copy added or changed doesn't touch them. */
  private entryYearsCache: { key: number | string; entryYears: Map<number, number | null>; namedYears: Map<string, number[]> } | null = null;

  private entryYearsIndex(): NonNullable<WishlistService['entryYearsCache']> {
    const key = this.catalogs.catalogStamp();
    if (this.entryYearsCache?.key === key) return this.entryYearsCache;
    const entryRows = this.db.select({ id: catalogEntries.id, title: catalogEntries.title, releaseDate: catalogEntries.releaseDate }).from(catalogEntries).all();
    const entryYears = new Map(entryRows.map((r) => [r.id, releaseYear(r.releaseDate)] as const));
    const namedYears = new Map<string, number[]>();
    for (const r of entryRows) {
      const y = releaseYear(r.releaseDate);
      if (y === null) continue;
      const k = normalizeTitle(r.title);
      const list = namedYears.get(k);
      if (!list) namedYears.set(k, [y]);
      else if (!list.includes(y)) list.push(y);
    }
    this.entryYearsCache = { key, entryYears, namedYears };
    return this.entryYearsCache;
  }

  private across(): NonNullable<WishlistService['acrossCache']> {
    const key = `${this.collection.revision()}|${this.catalogs.stamp()}`;
    if (this.acrossCache?.key === key) return this.acrossCache;
    const { entryYears, namedYears } = this.entryYearsIndex();
    // A copy's year is its catalog game's on that console (IGDB's, at the time of asking, when no catalog knows it).
    const ownedYear = new Map<string, number | null>();
    for (const p of this.catalogs.allMatches()) {
      for (const t of p.match.targets) {
        for (const m of t.matches) if (m.method !== 'crossgen') ownedYear.set(`${p.key}|${normalizeTitle(m.title)}`, entryYears.get(t.target.id) ?? null);
      }
    }
    const byTitle: NonNullable<WishlistService['acrossCache']>['byTitle'] = new Map();
    const rows = this.db
      .select({ title: copies.title, platformKey: platforms.key, platform: platforms.name })
      .from(copies)
      .innerJoin(platforms, eq(platforms.id, copies.platformId))
      .where(isNull(copies.goneAt))
      .all();
    // WR-038 penalizes only the same title (spelling differences aside): named editions such as
    // "Dredge: Deluxe Edition" are not treated as the same game across consoles.
    for (const r of rows) {
      const k = matchKey(baseTitle(r.title));
      const entry = { ...r, year: ownedYear.get(`${r.platformKey}|${normalizeTitle(r.title)}`) ?? null };
      const list = byTitle.get(k);
      if (list) list.push(entry);
      else byTitle.set(k, [entry]);
    }
    // A copy no catalog knows takes the year of a copy spelled the same on another console (an Xbox 360 copy beside the
    // PlayStation 3's).
    for (const list of byTitle.values()) {
      for (const c of list) {
        if (c.year !== null) continue;
        const spelled = normalizeTitle(baseTitle(c.title));
        c.year = list.find((o) => o.year !== null && normalizeTitle(baseTitle(o.title)) === spelled)?.year ?? null;
      }
    }
    this.acrossCache = { key, byTitle, entryYears, namedYears };
    return this.acrossCache;
  }

  /**
   * The other consoles the owner has this game on: the same title (spelling aside), and the same game by
   * sameGameAcross (R12: 2022's "Modern Warfare II" isn't 2009's "Modern Warfare 2"). `entryId` is the catalog
   * game asked about, for its year.
   */
  /** A copy as sameGameAcross sees it: its title, the year it came out on its console, IGDB's game. */
  copyOnConsole(platformKey: string, title: string): GameOnConsole {
    const k = matchKey(baseTitle(title));
    const own = this.across().byTitle.get(k)?.find((c) => c.platformKey === platformKey && c.title === title);
    const igdb = this.igdb?.findByKey(platformKey, title);
    return { title, year: own?.year ?? releaseYear(igdb?.released), igdbId: igdb?.id ?? null };
  }

  /**
   * Whether a title asked about (by Claude's check_ownership, with no console or year) is the owner's copy, when the two
   * read the same but spell the number differently: a catalog game named exactly as asked, from other years, is
   * another game (R12: "Call of Duty: Modern Warfare II", 2022, isn't the owner's 2009 "Modern Warfare 2").
   */
  askedIsCopy(asked: string, platformKey: string, copyTitle: string): boolean {
    if (romanNumerals(asked).join(',') === romanNumerals(copyTitle).join(',')) return true;
    const years = this.across().namedYears.get(normalizeTitle(asked));
    if (!years?.length) return true;
    const copy = this.copyOnConsole(platformKey, copyTitle);
    const window = this.settings.get('catalogs.crossGenYears');
    return years.some((year) => sameGameAcross({ title: asked, year }, { ...copy, igdbId: null }, window));
  }

  /** Whether a copy on another console is the same game as one asked about here (sameGameAcross, R12). */
  sameGameAs(here: { platformKey: string; title: string; entryId?: number }, there: { platformKey: string; title: string }): boolean {
    const { entryYears } = this.across();
    const igdb = this.igdb?.findByKey(here.platformKey, here.title);
    const a = { title: here.title, year: (here.entryId !== undefined ? entryYears.get(here.entryId) : null) ?? releaseYear(igdb?.released), igdbId: igdb?.id ?? null };
    return sameGameAcross(a, this.copyOnConsole(there.platformKey, there.title), this.settings.get('catalogs.crossGenYears'));
  }

  /**
   * What ways to play a game the owner has, kept until the copies or IGDB's lists change (1.5.1): the IGDB games their
   * copies are (by name, or for a collection or remaster by collectionNameMatches), the IGDB games of the consoles they
   * have by id, and their compilation mappings.
   */
  private waysCache: {
    key: string;
    ownedIds: Map<number, Set<string>>;
    byId: Map<number, IgdbGame>;
    ownedTitleOn: Map<string, Set<string>>;
    mapped: Map<string, string[]>;
    /** By IGDB game: its versions (editions and ports), and what it's a remaster or a remake of (D290). */
    related: Map<number, { versions: number[]; originals: number[]; remakeOriginals: number[] }>;
    /** By IGDB bundle: the games in it, without expansions and add-ons (D295). */
    contents: Map<number, number[]>;
  } | null = null;

  /**
   * The parts of waysIndex() that only IGDB's lists decide, kept while copies come and go: the consoles' games by id,
   * their packages, and the IGDB game each copy's title is (by console, then title).
   */
  private waysGames: {
    key: string;
    byId: Map<number, IgdbGame>;
    packages: Map<number, IgdbGame[]>;
    related: Map<number, { versions: number[]; originals: number[]; remakeOriginals: number[] }>;
    /** By IGDB bundle: the games in it, without expansions and add-ons (D295). */
    contents: Map<number, number[]>;
    /** By console and owned product: the IGDB game its catalog's match names. */
    linked: Map<string, IgdbGame>;
    found: Map<number, Map<string, IgdbGame | null>>;
  } | null = null;

  private waysIndex(): NonNullable<WishlistService['waysCache']> {
    const steps = this.waysSteps();
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value;
  }

  /** The same in steps, for the background rebuild. */
  private *waysSteps(): Generator<void, NonNullable<WishlistService['waysCache']>, void> {
    const otherNames = this.settings.get('wishlist.matchOtherNames');
    const wholeContents = this.settings.get('wishlist.playableContents');
    const key = `${this.collection.revision()}|${this.igdb?.stamp() ?? 0}|${this.catalogs.stamp()}|${otherNames}|${wholeContents}`;
    if (this.waysCache?.key === key) return this.waysCache;
    const rows = this.db
      .select({ title: copies.title, productId: copies.productId, platformId: platforms.id, platformKey: platforms.key, platform: platforms.name })
      .from(copies)
      .innerJoin(platforms, eq(platforms.id, copies.platformId))
      .where(isNull(copies.goneAt))
      .all();
    const ownedIds = new Map<number, Set<string>>();
    const ownedTitleOn = new Map<string, Set<string>>();
    const igdb = this.igdb;
    // In the copies' order: a game on two consoles is the first one's.
    const pids = [...new Set(rows.map((r) => r.platformId))];
    const gamesKey = `${igdb?.stamp() ?? 0}|${this.settings.get('features.igdb')}|${wholeContents}|${pids.join(',')}`;
    let games = this.waysGames?.key === gamesKey ? this.waysGames : null;
    if (!games) {
      games = { key: gamesKey, byId: new Map(), packages: new Map(), related: new Map(), found: new Map(), linked: new Map(), contents: new Map() };
      for (const pid of pids) {
        const list = igdb?.games(pid) ?? [];
        for (const g of list) if (!games.byId.has(g.id)) games.byId.set(g.id, g);
        games.packages.set(pid, list.filter((g) => isPackaged(g)));
        games.found.set(pid, new Map());
        yield;
      }
      // A collection's games on consoles with nothing owned: one of those is missing, not unlisted (D295).
      if (wholeContents && igdb && this.settings.get('features.igdb')) {
        const others = this.db
          .select({ data: igdbGames.data })
          .from(igdbGames)
          .where(and(notInArray(igdbGames.platformId, pids), like(igdbGames.data, '%"bundles":[%'), notLike(igdbGames.data, '%"bundles":[]%')))
          .all();
        for (const { data } of others) {
          const g = JSON.parse(data) as IgdbGame;
          if (!games.byId.has(g.id)) games.byId.set(g.id, g);
        }
        yield;
      }
      const { related } = games;
      const of = (id: number) => {
        let r = related.get(id);
        if (!r) related.set(id, (r = { versions: [], originals: [], remakeOriginals: [] }));
        return r;
      };
      for (const g of games.byId.values()) {
        if (!EXTRAS.has(g.gameType ?? '')) for (const b of g.bundles ?? []) games.contents.set(b, [...(games.contents.get(b) ?? []), g.id]);
        const version = versionParent(g);
        if (version !== null) of(version).versions.push(g.id);
        for (const id of g.remasters ?? []) of(id).originals.push(g.id);
        for (const id of g.remakes ?? []) of(id).remakeOriginals.push(g.id);
        if (g.parent && g.gameType === 'Remaster' && !of(g.id).originals.includes(g.parent)) of(g.id).originals.push(g.parent);
        if (g.parent && g.gameType === 'Remake' && !of(g.id).remakeOriginals.includes(g.parent)) of(g.id).remakeOriginals.push(g.parent);
      }
      yield;
      this.waysGames = games;
    }
    const { byId, packages, related, found, linked, contents } = games;
    for (const [i, r] of rows.entries()) {
      if (i % 50 === 49) yield;
      const k = matchKey(baseTitle(r.title));
      ownedTitleOn.set(k, (ownedTitleOn.get(k) ?? new Set()).add(r.platform));
      if (!igdb) continue;
      const known = found.get(r.platformId)?.get(r.title);
      let g = known === undefined ? igdb.find(r.platformId, r.title) : (known ?? undefined);
      // A collection's or remaster's box rarely says its name as IGDB does ("Final Fantasy I-VI Collection Pixel Remaster").
      if (known === undefined && !isPackaged(g) && PACKAGED.test(r.title)) g = packages.get(r.platformId)?.find((x) => collectionNameMatches(r.title, [x.name, ...x.altNames])) ?? g;
      if (known === undefined) found.get(r.platformId)?.set(r.title, g ?? null);
      // A box named otherwise than IGDB's game ("Illusion Island") is the game its catalog matched it to (D295).
      if (!g && otherNames && r.productId) {
        const k = `${r.platformId}|${r.productId}`;
        g = linked.get(k);
        if (!g) {
          for (const t of this.catalogs.titlesOfOwned(r.platformKey, r.productId)) if ((g = igdb.find(r.platformId, t))) break;
          // A box can leave out the brand its game's name starts with.
          for (const brand of BRANDS) g ??= igdb.find(r.platformId, `${brand} ${r.title}`);
          if (g) linked.set(k, g);
        }
      }
      if (g) ownedIds.set(g.id, (ownedIds.get(g.id) ?? new Set()).add(r.platform));
    }
    const mapped = new Map<string, string[]>();
    for (const m of this.db.select({ owned: ownershipMappings.ownedTitle, satisfies: ownershipMappings.satisfiesTitle, counts: ownershipMappings.counts }).from(ownershipMappings).all()) {
      if (m.counts === 'no') continue;
      const k = matchKey(baseTitle(m.satisfies));
      mapped.set(k, [...new Set([...(mapped.get(k) ?? []), m.owned])]);
    }
    this.waysCache = { key, ownedIds, byId, ownedTitleOn, mapped, related, contents };
    return this.waysCache;
  }

  /**
   * The collections, remasters and remakes the owner has that a game can be played in, on any console or on PC (1.5.1):
   * IGDB's bundles of the game (and the bundles those are in), its remasters and remakes (Settings > Acorns ranking says
   * which count) and the bundles of those, and the owner's compilation mappings. PC counts what's owned for good.
   */
  /** The game an IGDB game is a version of, through its editions and ports (itself when it's none). */
  private rootOf(g: IgdbGame): number {
    const { byId } = this.waysIndex();
    let at: IgdbGame | undefined = g;
    let id = g.id;
    for (let hop = 0; at && hop < 5; hop++) {
      const up = versionParent(at);
      if (up === null || up === id) break;
      id = up;
      at = byId.get(up);
    }
    return id;
  }

  waysToPlay(platformKey: string, title: string): WayToPlay[] {
    const idx = this.waysIndex();
    const s = this.settings;
    const ways = new Map<string, WayToPlay>();
    const add = (kind: WayToPlay['kind'], name: string, on: string[]) => {
      if (on.length === 0 || !name) return;
      const k = `${kind}|${name}`;
      const w = ways.get(k);
      if (w) w.on = [...new Set([...w.on, ...on])];
      else ways.set(k, { kind, title: name, on: [...new Set(on)] });
    };
    // One PC game is named once: IGDB's editions of a collection ("Collector's Edition") are the same PC game.
    const pcNamed = new Set<string>();
    const onFor = (id: number, name: string | undefined) => {
      const on = [...(idx.ownedIds.get(id) ?? [])];
      if (name && !pcNamed.has(pcFamilyKey(name))) {
        const stores = this.pcOwnership(name);
        if (stores.length > 0) pcNamed.add(pcFamilyKey(name));
        for (const store of stores) on.push(`PC (${store})`);
      }
      return on;
    };
    // The shortest names first, so the collection itself is named rather than one of its editions.
    const byName = (ids: readonly number[]) => [...ids].sort((a, b) => (idx.byId.get(a)?.name.length ?? 999) - (idx.byId.get(b)?.name.length ?? 999));
    const exact = this.igdb?.findByKey(platformKey, title);
    // A collection's title rarely says its name as IGDB does, on the wishlist as on a box (D295).
    const g = exact ?? (s.get('wishlist.playableContents') || s.get('wishlist.playableEditions') ? this.packageNamed(platformKey, title) : undefined);
    if (g) {
      const via = (kind: WayToPlay['kind'], ids: readonly number[]) => {
        for (const id of ids) {
          const r = idx.byId.get(id);
          if (!r) continue;
          add(kind, r.name, onFor(id, r.name));
          // The collections it's in: a collection of collections (Legacy Collection 1 + 2), a remaster in a collection.
          for (const b of byName(r.bundles ?? [])) {
            const bundle = idx.byId.get(b);
            if (bundle) add(kind, kind === 'collection' ? bundle.name : `${r.name} in ${bundle.name}`, onFor(b, bundle.name));
          }
        }
      };
      const withVersions = (id: number) => [id, ...(idx.related.get(id)?.versions ?? [])];
      const root = this.rootOf(g);
      // With another edition counted, a collection or a remaster of any edition is one of the game (D295).
      const editions = s.get('wishlist.playableEditions') ? [...new Set([g.id, ...withVersions(root)])] : [g.id];
      const ofAll = (pick: (x: IgdbGame) => readonly number[] | undefined) => byName([...new Set(editions.flatMap((id) => pick(id === g.id ? g : (idx.byId.get(id) ?? g)) ?? []))]);
      via('collection', ofAll((x) => x.bundles));
      if (s.get('wishlist.playableRemasters')) via('remaster', ofAll((x) => x.remasters));
      if (s.get('wishlist.playableRemakes')) via('remake', ofAll((x) => x.remakes));
      // The other forms (D290). One the PC library reads as this same game is "owned on PC" already.
      const own = new Set([pcFamilyKey(title), pcFamilyKey(g.name)]);
      const form = (kind: WayToPlay['kind'], ids: readonly number[]) => {
        for (const id of byName([...new Set(ids)])) {
          const r = idx.byId.get(id);
          if (!r || id === g.id) continue;
          add(kind, r.name, own.has(pcFamilyKey(r.name)) ? [...(idx.ownedIds.get(id) ?? [])] : onFor(id, r.name));
        }
      };
      if (s.get('wishlist.playableEditions')) {
        form('edition', withVersions(root));
        // Found by a collection's words: the one the owner has is another edition of it.
        if (!exact) add('edition', g.name, [...(idx.ownedIds.get(g.id) ?? [])]);
      }
      if (s.get('wishlist.playableOriginals')) {
        const r = idx.related.get(g.id) ?? idx.related.get(root);
        form('original', (r?.originals ?? []).flatMap(withVersions));
        if (s.get('wishlist.playableRemakes')) form('original', (r?.remakeOriginals ?? []).flatMap(withVersions));
      }
      if (s.get('wishlist.playableExpansions') && g.parent && EXPANSIONS.has(g.gameType ?? '')) form('base', withVersions(g.parent));
      if (s.get('wishlist.playableContents')) {
        const { names, on } = this.contentsOwned(g, onFor);
        add('contents', names.join(', '), on);
      }
    }
    for (const owned of idx.mapped.get(matchKey(baseTitle(title))) ?? []) {
      const on = [...(idx.ownedTitleOn.get(matchKey(baseTitle(owned))) ?? [])];
      for (const store of this.pcOwnership(owned)) on.push(`PC (${store})`);
      add('collection', owned, on);
    }
    return [...ways.values()];
  }

  /** A console's collections and remasters, and the one a title names in other words. */
  private packageNames: { stamp: number; lists: Map<string, IgdbGame[]>; named: Map<string, IgdbGame | null> } | null = null;
  private packageNamed(platformKey: string, title: string): IgdbGame | undefined {
    if (!this.igdb || !PACKAGED.test(title)) return undefined;
    const stamp = this.igdb.stamp();
    if (this.packageNames?.stamp !== stamp) this.packageNames = { stamp, lists: new Map(), named: new Map() };
    const { lists, named } = this.packageNames;
    const k = `${platformKey}|${title}`;
    let g = named.get(k);
    if (g === undefined) {
      let list = lists.get(platformKey);
      if (!list) {
        const id = this.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, platformKey)).get()?.id;
        list = id === undefined ? [] : this.igdb.games(id).filter((x) => isPackaged(x));
        lists.set(platformKey, list);
      }
      const plain = title.replace(/[:\s-]*anniversary edition$/i, '');
      g = list.find((x) => collectionNameMatches(plain, [x.name, ...x.altNames])) ?? null;
      named.set(k, g);
    }
    return g ?? undefined;
  }

  /**
   * The games in a collection, when the owner has every one of them (two or more) in some form: the game or an edition
   * of it, its original or its remaster, or another collection it's in (D295). None when one is missing.
   */
  private contentsOwned(g: IgdbGame, onFor: (id: number, name: string | undefined) => string[]): { names: string[]; on: string[] } {
    const idx = this.waysIndex();
    const none = { names: [], on: [] };
    const root = this.rootOf(g);
    const inside = idx.contents.get(g.id) ?? idx.contents.get(root) ?? [];
    const games = new Map<number, IgdbGame>();
    for (const id of inside) {
      const x = idx.byId.get(id);
      // A season pass is IGDB's bundle too, with no games in it.
      if (!x || (x.gameType === 'Bundle' && versionParent(x) === null && !idx.contents.get(id)?.length)) continue;
      const base = this.rootOf(x);
      if (base !== root && !games.has(base)) games.set(base, idx.byId.get(base) ?? x);
    }
    if (games.size < 2) return none;
    const on = new Set<string>();
    for (const [base, x] of games) {
      const rel = idx.related.get(base);
      const originals = [...(rel?.originals ?? []), ...(rel?.remakeOriginals ?? [])].map((id) => (idx.byId.has(id) ? this.rootOf(idx.byId.get(id)!) : id));
      const bases = [...new Set([base, ...originals])];
      const forms = [...new Set(bases.flatMap((id) => [id, ...(idx.related.get(id)?.versions ?? [])]))];
      const all = new Set(forms.flatMap((id) => [id, ...(idx.byId.get(id)?.remasters ?? []), ...(idx.byId.get(id)?.bundles ?? [])]));
      let has = false;
      for (const id of all) {
        // The collection itself isn't a way to have its games.
        if (id === g.id || id === root) continue;
        for (const place of idx.ownedIds.get(id) ?? []) {
          on.add(place);
          has = true;
        }
      }
      if (!has) for (const place of new Set(bases.flatMap((id) => onFor(id, idx.byId.get(id)?.name)))) {
        on.add(place);
        has = true;
      }
      if (!has) return none;
      games.set(base, x);
    }
    return { names: [...games.values()].map((x) => x.name), on: [...on] };
  }

  elsewhereOf(platformKey: string, platformName: string, title: string, entryId?: number): string[] {
    const { byTitle, entryYears } = this.across();
    const list = byTitle.get(matchKey(baseTitle(title))) ?? [];
    const years = this.settings.get('catalogs.crossGenYears');
    let here: { title: string; year: number | null; igdbId: number | null } | null = null;
    const names = new Set<string>();
    for (const c of list) {
      if (c.platform === platformName || names.has(c.platform)) continue;
      if (!here) {
        const igdb = this.igdb?.findByKey(platformKey, title);
        here = { title, year: (entryId !== undefined ? entryYears.get(entryId) : null) ?? releaseYear(igdb?.released), igdbId: igdb?.id ?? null };
      }
      const igdb = this.igdb?.findByKey(c.platformKey, c.title);
      if (sameGameAcross(here, { title: c.title, year: c.year ?? releaseYear(igdb?.released), igdbId: igdb?.id ?? null }, years)) names.add(c.platform);
    }
    // The same game sold under another name there, by IGDB (D290).
    if (this.settings.get('wishlist.matchOtherNames')) {
      const g = this.igdb?.findByKey(platformKey, title);
      if (g) for (const p of this.waysIndex().ownedIds.get(g.id) ?? []) if (p !== platformName) names.add(p);
    }
    return [...names];
  }

  private cacheKey(): string {
    return `${this.catalogs.stamp()}|${this.revision}|${this.igdb?.stamp() ?? 0}`;
  }

  /**
   * The wishlist's stamp when it's worked out for what it depends on now (compute() then answers at once), null while
   * it needs working out again: Game of the Day keeps its pick until it changes (1.5.1).
   */
  workedOut(): string | null {
    const key = this.cacheKey();
    return this.cache?.key === key ? key : null;
  }

  /** The wishlist, worked out now if what it depends on changed (in one go: see rebuild for the background). */
  compute(): WishlistResult {
    const key = this.cacheKey();
    if (this.cache?.key === key) return this.cache.result;
    const steps = this.build(key, Date.now());
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value;
  }

  /**
   * The wishlist worked out in the background (1.4.0, D220: a rebuild in one go held the server 4.4 s after an
   * update): a console at a time, then the scoring and the lists, letting requests in between. Whatever asks for it
   * meanwhile gets it worked out at once (and this stops); until then the old one is kept.
   */
  rebuild(): Promise<void> {
    this.rebuilding ??= this.rebuildInSteps().finally(() => {
      this.rebuilding = null;
    });
    return this.rebuilding;
  }

  private rebuilding: Promise<void> | null = null;

  /** Starts over when something changes meanwhile, a few times at most: `compute()` then does what's left in one go. */
  private async rebuildInSteps(): Promise<void> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const key = this.cacheKey();
      if (this.cache?.key === key) return;
      const steps = this.build(key, Date.now());
      let step = steps.next();
      while (!step.done) {
        await new Promise((r) => setImmediate(r));
        if (this.cacheKey() !== key || this.cache?.key === key) break;
        step = steps.next();
      }
    }
  }

  /** The wishlist as it stands now, worked out in steps first when it has to be: what a request asks for. */
  async fresh(): Promise<WishlistResult> {
    await this.rebuild();
    return this.compute();
  }

  /** The games on My wishlist (D217), newest first. */
  mine(): MyWish[] {
    return this.db
      .select({ platformKey: platforms.key, platform: platforms.name, title: myWishlist.title, source: myWishlist.source, addedAt: myWishlist.addedAt })
      .from(myWishlist)
      .innerJoin(platforms, eq(platforms.id, myWishlist.platformId))
      .orderBy(desc(myWishlist.addedAt))
      .all();
  }

  /** Puts a game on My wishlist (from Suggestions, a game's page, Store Mode); false for an unknown console. */
  addMine(platformKey: string, title: string, source = 'suggestions'): boolean {
    const platform = this.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, platformKey)).get();
    const t = typeof title === 'string' ? title.trim().slice(0, 300) : '';
    if (!platform || !t) return false;
    const src = ['suggestions', 'game', 'store', 'friend', 'import'].includes(source) ? source : 'suggestions';
    this.db.insert(myWishlist).values({ platformId: platform.id, title: t, titleKey: normalizeTitle(t), source: src, addedAt: new Date().toISOString() }).onConflictDoNothing().run();
    this.invalidate();
    return true;
  }

  /** Takes a game off My wishlist. */
  removeMine(platformKey: string, title: string): boolean {
    const platform = this.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, platformKey)).get();
    if (!platform) return false;
    const removed = this.db.delete(myWishlist).where(and(eq(myWishlist.platformId, platform.id), eq(myWishlist.titleKey, normalizeTitle(title)))).run().changes > 0;
    if (removed) this.invalidate();
    return removed;
  }

  /** The games the owner is after (D302), newest first, with the copy they have of one they now own. */
  after(): (AfterGame & { owned: string | null })[] {
    const ownedHere = this.ownedHere();
    return this.afterRows().map((r) => ({ ...r, owned: ownedHere(r.platformKey, r.title) }));
  }

  /** The consoles of the games the owner is after. */
  afterConsoles(): string[] {
    return [...new Set(this.afterRows().map((r) => r.platformKey))];
  }

  private afterRows(): AfterGame[] {
    return this.db
      .select({
        id: myWishlist.id,
        platformId: platforms.id,
        platformKey: platforms.key,
        platform: platforms.name,
        title: myWishlist.title,
        placeFrom: myWishlist.placeFrom,
        placeTo: myWishlist.placeTo,
        contains: myWishlist.contains,
        addedAt: myWishlist.addedAt,
      })
      .from(myWishlist)
      .innerJoin(platforms, eq(platforms.id, myWishlist.platformId))
      .where(eq(myWishlist.after, true))
      .orderBy(desc(myWishlist.addedAt), desc(myWishlist.id))
      .all()
      .map(({ placeFrom, placeTo, contains, ...r }) => ({
        ...r,
        place: placeFrom === null ? null : { from: placeFrom, to: placeTo ?? placeFrom },
        contains: contains ? (JSON.parse(contains) as string[]) : [],
      }));
  }

  /** Says the owner is after a game (D302), on any console Squirrelcade knows, or changes its place or what's on it; false for an unknown console. */
  setAfter({ platformKey, title, place, contains }: AfterChange): boolean {
    const t = title.trim().slice(0, 300);
    const platform = t ? this.catalogs.platform(platformKey) : null;
    if (!platform) return false;
    const says = { after: true, placeFrom: place?.from ?? null, placeTo: place?.to ?? null, contains: contains.length > 0 ? JSON.stringify(contains) : null };
    this.db
      .insert(myWishlist)
      .values({ platformId: platform.id, title: t, titleKey: normalizeTitle(t), source: 'after', addedAt: new Date().toISOString(), ...says })
      .onConflictDoUpdate({ target: [myWishlist.platformId, myWishlist.titleKey], set: says })
      .run();
    this.rerank();
    return true;
  }

  /** The owner isn't after a game any more: it leaves the list, unless they put it on My wishlist some other way. */
  removeAfter(platformKey: string, title: string): boolean {
    const row = this.afterRows().find((r) => r.platformKey === platformKey && normalizeTitle(r.title) === normalizeTitle(title));
    if (!row) return false;
    const mine = this.db.select({ source: myWishlist.source }).from(myWishlist).where(eq(myWishlist.id, row.id)).get();
    if (mine?.source === 'after') this.db.delete(myWishlist).where(eq(myWishlist.id, row.id)).run();
    else this.db.update(myWishlist).set({ after: false, placeFrom: null, placeTo: null, contains: null }).where(eq(myWishlist.id, row.id)).run();
    this.rerank();
    return true;
  }

  private everyMissing: { result: WishlistResult; lists: Map<string, ScoredCandidate[]> } | null = null;

  /** Every missing game of a console, in its list's order, checked against your copies as the lists are; kept until the wishlist is worked out again. */
  allMissing(result: WishlistResult, platformKey: string): ScoredCandidate[] {
    if (this.everyMissing?.result !== result) this.everyMissing = { result, lists: new Map() };
    const kept = this.everyMissing.lists.get(platformKey);
    if (kept) return kept;
    const s = this.settings.all() as SettingsValues;
    const config = scoringConfig(s);
    if (Object.keys(config.platformPoints).length === 0) config.platformPoints = this.learned(s).platformPoints;
    const look = this.ownedHere();
    const own = [...result.all.values()].filter((c) => c.platformKey === platformKey);
    const list = (topByPlatform(own, config, 0).get(platformKey) ?? []).filter((c) => !look(c.platformKey, c.title));
    this.everyMissing.lists.set(platformKey, list);
    return list;
  }

  /**
   * Whether the owner has a game on this console after all (D217: a tester's owned games were suggested): a copy whose
   * title is the same game (spellings, editions and punctuation aside, at the confidence that counts as the same game),
   * even when the console's catalog didn't match it to its entry. The copy's title, or null.
   */
  private ownedHere(): (platformKey: string, title: string) => string | null {
    // Kept with its answers until the copies change: the lists shown are mostly the same from one rebuild to the next.
    return this.ownedAnswers().lookup;
  }

  /** The games found owned so far (by "platformKey|normalized title"), left out before the lists are picked. */
  private knownOwned(): Map<string, string> {
    return this.ownedAnswers().owned;
  }

  private ownedAnswers(): { revision: string; lookup: (platformKey: string, title: string) => string | null; owned: Map<string, string> } {
    const revision = this.collection.revision();
    if (this.ownedCache?.revision === revision) return this.ownedCache;
    const answers = new Map<string, string | null>();
    const owned = new Map<string, string>();
    const look = this.ownedLookup();
    const lookup = (platformKey: string, title: string) => {
      const k = `${platformKey}|${title}`;
      let a = answers.get(k);
      if (a === undefined) {
        answers.set(k, (a = look(platformKey, title)));
        if (a) owned.set(`${platformKey}|${normalizeTitle(title)}`, a);
      }
      return a;
    };
    this.ownedCache = { revision, lookup, owned };
    return this.ownedCache;
  }

  private ownedCache: { revision: string; lookup: (platformKey: string, title: string) => string | null; owned: Map<string, string> } | null = null;

  private ownedLookup(): (platformKey: string, title: string) => string | null {
    const rows = this.db
      .select({ title: copies.title, platformKey: platforms.key })
      .from(copies)
      .innerJoin(platforms, eq(platforms.id, copies.platformId))
      .where(isNull(copies.goneAt))
      .all();
    const exact = new Map<string, string>();
    const byPlatform = new Map<string, { title: string }[]>();
    for (const r of rows) {
      exact.set(`${r.platformKey}|${matchKey(baseTitle(r.title))}`, r.title);
      const list = byPlatform.get(r.platformKey);
      if (list) list.push({ title: r.title });
      else byPlatform.set(r.platformKey, [{ title: r.title }]);
    }
    const matchers = new Map<string, TitleMatcher<{ title: string }>>();
    return (platformKey, title) => {
      const hit = exact.get(`${platformKey}|${matchKey(baseTitle(title))}`);
      if (hit) return hit;
      const list = byPlatform.get(platformKey);
      if (!list) return null;
      let m = matchers.get(platformKey);
      if (!m) matchers.set(platformKey, (m = new TitleMatcher(list, (x) => [x.title])));
      return m.find(title, { min: SAME_GAME_AT, limit: 1 })[0]?.item.title ?? null;
    };
  }

  /**
   * Which game each title is, the same on every console (D293): IGDB's (an edition or a port is the game it's a version
   * of; a remaster or a remake is a game of its own), or a game with the same title that sameGameAcross agrees on.
   */
  private gameKeys(games: { platformKey: string; title: string; year: number | null }[]): string[] {
    const up: number[] = games.map((_, i) => i);
    const root = (i: number): number => {
      while (up[i] !== i) i = up[i] = up[up[i]!]!;
      return i;
    };
    const years = this.settings.get('catalogs.crossGenYears');
    const byIgdb = new Map<number, number>();
    const byTitle = new Map<string, { i: number; game: GameOnConsole }[]>();
    for (const [i, c] of games.entries()) {
      const g = this.igdb?.findByKey(c.platformKey, c.title);
      const id = g ? this.rootOf(g) : null;
      if (id !== null) {
        const first = byIgdb.get(id);
        if (first === undefined) byIgdb.set(id, i);
        else up[root(i)] = root(first);
      }
      const game: GameOnConsole = { title: c.title, year: c.year ?? releaseYear(g?.released), igdbId: id };
      const k = matchKey(baseTitle(c.title));
      const list = byTitle.get(k);
      if (!list) byTitle.set(k, [{ i, game }]);
      else {
        const same = list.find((o) => sameGameAcross(game, o.game, years));
        if (same) up[root(i)] = root(same.i);
        list.push({ i, game });
      }
    }
    return games.map((_, i) => String(root(i)));
  }

  /** The other half of an even pair (D294) for games on the wishlist, so a shop's prices are asked for both. */
  withEvenHalves(games: readonly { platformKey: string; title: string }[]): { platformKey: string; title: string }[] {
    const pairs = evenPairsOf(this.settings.all() as SettingsValues);
    if (pairs.length === 0) return [...games];
    const other = new Map(pairs.flatMap(([a, b]) => [[a, b], [b, a]] as [string, string][]));
    const all = this.compute().all;
    const byKey = new Map<string, ScoredCandidate[]>();
    for (const c of all.values()) if (c.gameKey) byKey.set(c.gameKey, [...(byKey.get(c.gameKey) ?? []), c]);
    return games.flatMap((g) => {
      const half = other.get(g.platformKey);
      const key = half ? all.get(`${g.platformKey}|${normalizeTitle(g.title)}`)?.gameKey : undefined;
      return [g, ...(key ? (byKey.get(key) ?? []).filter((c) => c.platformKey === half) : [])];
    });
  }

  private *build(key: string, t0: number): Generator<void, WishlistResult, void> {
    let busyMs = 0;
    let since = Date.now();
    function* pause(): Generator<void, void, void> {
      busyMs += Date.now() - since;
      yield;
      since = Date.now();
    }
    // Inside a long loop: a pause only once this step has taken a while.
    function* breathe(): Generator<void, void, void> {
      if (Date.now() - since > 25) yield* pause();
    }

    const s = this.settings.all() as SettingsValues;
    const config = scoringConfig(s);
    // Lists the user left empty are learned from the collection.
    const tasteSteps = this.tastesSteps();
    while (!tasteSteps.next().done) yield* breathe();
    const learned = this.learned(s);
    if (Object.keys(config.platformPoints).length === 0) config.platformPoints = learned.platformPoints;
    if (Object.keys(config.genrePoints).length === 0) config.genrePoints = learned.genrePoints;
    const homeRegion = s['general.homeRegion'];
    const today = new Date().toISOString().slice(0, 10);
    const details = new Map(this.db.select().from(gameDetails).all().map((d) => [`${d.platformId}|${d.titleKey}`, JSON.parse(d.details) as GameDetails & { marketValueCents?: number }]));
    const prefs = new Map(this.db.select().from(ownerPreferences).all().map((p) => [`${p.platformId}|${p.titleKey}`, p.preference]));
    const hidden = new Map<string, { action: string; until: string | null; belowCents: number | null }[]>();
    for (const e of this.db.select().from(exclusions).where(eq(exclusions.active, true)).all()) {
      if (e.action === 'exclude' || e.platformId === null) continue;
      const k = `${e.platformId}|${normalizeTitle(e.title)}`;
      hidden.set(k, [...(hidden.get(k) ?? []), e]);
    }
    const offList = new Map<string, string>();
    const playableAction = s['wishlist.playableAction'];
    const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: s['general.currency'] || 'USD' });
    const price = (cents: number) => money.format(cents / 100);

    let candidates: WishlistCandidate[] = [];
    const remaining = new Map<string, number>();
    const completion = new Map<string, number>();
    const platformRows: WishlistResult['platforms'] = [];
    let hiddenCount = 0;
    yield* pause();
    this.across();
    yield* pause();
    let waysReady = false;
    const kept = this.keptGames();
    const consoles = this.catalogs.allMatches().map((p) => p.key);
    // Console games the owner has digitally (D291); one with no disc there isn't something to buy.
    const digital = this.digital();
    const noDisc = new Set(digital.filter((d) => d.noDisc).map((d) => `${d.platformKey}|${normalizeTitle(d.title)}`));
    const campaign = new Set(config.campaignOwnCopy ? config.campaignPlatforms : []);
    const { entryYears } = this.across();
    const yearsOf: (number | null)[] = [];
    const watchedKeys = this.collection.watched();
    // The games the owner is after (D302) join their console's, catalog or not.
    const after = gamesAfter(this.catalogs.allMatches(), this.afterRows(), this.ownedHere());
    // The Top 100 and game of the year acorns (D312): only looked up when they give any, for the consoles collected for.
    const honorsOn = { top100: config.top100Points?.some((t) => t.points !== 0) ?? false, goty: Boolean(config.gotyPoints) };
    const collectingFor = new Set(s['wishlist.collectingFor'].length > 0 ? s['wishlist.collectingFor'] : Object.keys(learned.platformPoints));
    const goty = honorsOn.goty ? this.honors?.goty() : undefined;
    for (const p of after.consoles) {
      // A watched console isn't being completed (D301): no acorns for how near that is, and a limit of its own.
      const watched = watchedKeys.has(p.key);
      if (after.noCatalog.has(p.key)) yield* breathe();
      else if (watched) (config.platformCaps ??= {})[p.key] = s['wishlist.perWatchedMax'];
      else completion.set(p.key, p.match.percent);
      let count = 0;
      let platformCandidates = 0;
      const collected = collectingFor.has(p.key);
      const rankOf = collected && honorsOn.top100 ? this.honors?.top100(p.key) : null;
      for (const t of p.match.targets) {
        if (t.status !== 'missing' && t.status !== 'review') continue;
        yield* breathe();
        const k = `${p.platformId}|${normalizeTitle(t.target.title)}`;
        const wanted = after.wanted.get(t);
        const d = details.get(k);
        const rc = (d?.releaseClass ?? '').toLowerCase();
        const countsTowardCompletion = !['exclude', 'physical proof pending', 'physical homebrew / aftermarket'].includes(rc);
        if (countsTowardCompletion && !wanted?.uncounted) count++;
        // Only games that are clearly missing are recommended; review questions come first.
        if (t.status !== 'missing') continue;
        const disc = after.onDisc.get(t);
        if (disc) {
          offList.set(`${p.key}|${normalizeTitle(t.target.title)}`, `It's on "${disc}", which you're after or have, so it isn't on the wishlist by itself.`);
          continue;
        }
        const hides = hidden.get(k) ?? [];
        const isHidden = hides.some(
          (h) =>
            h.action === 'hide' ||
            (h.action === 'defer' && (h.until ?? '') >= today) ||
            (h.action === 'below-price' && (d?.marketValueCents === undefined || h.belowCents === null || d.marketValueCents > h.belowCents)),
        );
        if (isHidden) {
          hiddenCount++;
          const byHand = hides.find((h) => h.action === 'hide');
          const cap = hides.find((h) => h.action === 'below-price');
          if (byHand) offList.set(`${p.key}|${normalizeTitle(t.target.title)}`, 'Hidden from the wishlist by your list of exclusions.');
          else if (cap?.belowCents != null) {
            offList.set(
              `${p.key}|${normalizeTitle(t.target.title)}`,
              `On the wishlist only once it's worth ${price(cap.belowCents)} or less (${d?.marketValueCents !== undefined ? `now ${price(d.marketValueCents)}` : 'no price known'}).`,
            );
          }
          continue;
        }
        if (noDisc.has(`${p.key}|${normalizeTitle(t.target.title)}`)) {
          hiddenCount++;
          offList.set(`${p.key}|${normalizeTitle(t.target.title)}`, 'You have it digitally, and marked it as having no disc or cartridge.');
          continue;
        }
        if (!waysReady && s['wishlist.matchOtherNames']) {
          yield* this.waysSteps();
          waysReady = true;
        }
        // The title too: a game added by hand can take the id of one removed.
        const keptKey = `${p.key}|${t.target.id}|${t.target.title}`;
        const about: KeptAboutGame = kept.get(keptKey) ?? {};
        kept.set(keptKey, about);
        const owned = (about.owned ??= this.elsewhereOf(p.key, p.name, t.target.title, t.target.id));
        // A way to play it the owner has (a collection, a remaster: 1.5.1), unless Settings say it makes no difference.
        if (!waysReady && playableAction !== 'ignore') {
          yield* this.waysSteps();
          waysReady = true;
        }
        const playable = playableAction === 'ignore' ? [] : (about.playable ??= this.waysToPlay(p.key, t.target.title));
        if (playable.length > 0 && playableAction === 'off-list' && owned.length === 0 && !campaign.has(p.key) && !wanted) {
          hiddenCount++;
          offList.set(`${p.key}|${normalizeTitle(t.target.title)}`, `${waysToPlayText(playable)}, so it's left off the wishlist (Settings > Acorns ranking).`);
          continue;
        }
        // On another region's own console (the Super Famicom), that region's releases are the console's own, not imports.
        const ownRegion = consoleRegion(p.key, homeRegion);
        const altTitles = t.target.altTitles ?? [];
        const top100Rank = rankOf?.([t.target.title, ...altTitles]) ?? undefined;
        const gotyAwards = collected && goty ? (about.awards ??= this.awardsOf(goty, p.key, t.target.title, altTitles, t.target.id, consoles)) : [];
        candidates.push({
          platformKey: p.key,
          platformName: p.name,
          title: t.target.title,
          homeRegion: (p.regionOf.get(t.target.id) ?? ownRegion) === ownRegion,
          details: mergeDetails(d, this.igdb?.details(p.platformId, t.target.title)),
          ownedOn: owned,
          ownedOnPc: (about.onPc ??= this.pcOwnership(t.target.title)),
          ...(playable.length > 0 ? { playable } : {}),
          inSets: (about.inSets ??= this.setsOf(p.key, [t.target.title, ...altTitles])),
          ...(top100Rank !== undefined ? { top100Rank } : {}),
          ...(gotyAwards.length > 0 ? { gotyAwards } : {}),
          preference: prefs.get(k),
          ...(wanted ? { after: true, ...(wanted.game.place ? { place: wanted.game.place } : {}), ...(wanted.game.contains.length > 0 ? { contains: wanted.game.contains } : {}) } : {}),
        });
        yearsOf.push(entryYears.get(t.target.id) ?? null);
        platformCandidates++;
      }
      if (!watched && !after.noCatalog.has(p.key)) remaining.set(p.key, count);
      platformRows.push({ key: p.key, name: p.name, candidates: platformCandidates });
      yield* pause();
    }

    const tastes = this.tastes();
    yield* pause();
    // Which candidates are versions of one game, for the settings and marks that ask.
    if (config.oneVersion || config.evenPairs?.length || digital.length > 0) {
      yield* this.waysSteps();
      yield* pause();
      const keys = this.gameKeys([...digital.map((d) => ({ platformKey: d.platformKey, title: d.title, year: null })), ...candidates.map((c, i) => ({ platformKey: c.platformKey, title: c.title, year: yearsOf[i]! }))]);
      const digitalOn = new Map<string, string[]>();
      for (const [i, d] of digital.entries()) digitalOn.set(keys[i]!, [...new Set([...(digitalOn.get(keys[i]!) ?? []), d.platform])]);
      candidates = candidates.map((c, i) => {
        const gameKey = keys[digital.length + i]!;
        const on = digitalOn.get(gameKey);
        return { ...c, gameKey, ...(on ? { digitalOn: on } : {}) };
      });
      if (config.oneVersion) candidates = carryPreferences(candidates, config.preferencePoints);
      yield* pause();
    }
    const oldest = new Date(Date.now() - s['wishlist.evenPriceDays'] * 86_400_000).toISOString();
    const priceOf = (c: ScoredCandidate) => {
      const found = this.shopPrice(c.platformKey, c.title);
      return found && found.checkedAt >= oldest ? found : null;
    };
    const pickMaster = (list: ScoredCandidate[]) => selectMaster(oneVersionEach(list, config, priceOf), config);
    let scored = scoreCandidates(candidates, remaining, config, { ownedInSeries: tastes.series, ownedInAllSeries: tastes.allSeries, completion, ...(config.hardwarePoints ? { hardware: this.hardwareOf() } : {}) });
    yield* pause();
    // A game the owner has on the console isn't suggested, even when its catalog didn't see the copy (D217): the lists
    // shown are checked (every candidate would take seconds), and picked again without what's owned; what an earlier
    // rebuild found owned (the copies unchanged since) is left out before they're picked.
    const ownedHere = this.ownedHere();
    yield* pause();
    const owned = new Map(this.knownOwned());
    if (owned.size > 0) scored = scored.filter((c) => !owned.has(`${c.platformKey}|${normalizeTitle(c.title)}`));
    yield* pause();
    let master = pickMaster(scored);
    let byPlatform = topByPlatform(scored, config);
    yield* pause();
    const checked = new Set<string>(owned.keys());
    for (let round = 0; round < 4; round++) {
      let found = 0;
      for (const c of [...master, ...[...byPlatform.values()].flat()]) {
        const k = `${c.platformKey}|${normalizeTitle(c.title)}`;
        if (checked.has(k)) continue;
        checked.add(k);
        yield* breathe();
        const copy = ownedHere(c.platformKey, c.title);
        if (copy) {
          owned.set(k, copy);
          found++;
        }
      }
      if (found === 0) break;
      scored = scored.filter((c) => !owned.has(`${c.platformKey}|${normalizeTitle(c.title)}`));
      master = pickMaster(scored);
      byPlatform = topByPlatform(scored, config);
      yield* pause();
    }
    for (const [k, copy] of owned) offList.set(k, `You have it on this console ("${copy}"), so it isn't suggested.`);
    if (owned.size > 0) this.log.info({ context: 'wishlist', owned: owned.size }, `${owned.size} game${owned.size === 1 ? '' : 's'} the catalogs counted as missing ${owned.size === 1 ? 'is' : 'are'} yours by title, so ${owned.size === 1 ? "it isn't" : "they aren't"} suggested`);
    const all = new Map(scored.map((c) => [`${c.platformKey}|${normalizeTitle(c.title)}`, c]));
    // Candidates the rules left out: a preference that keeps a game off, or a release class that isn't a target.
    const scoredPreferences = new Set(Object.keys(config.preferencePoints).map((p) => normalizeTitle(p)));
    for (const c of candidates) {
      yield* breathe();
      const k = `${c.platformKey}|${normalizeTitle(c.title)}`;
      if (all.has(k) || owned.has(k)) continue;
      const rc = c.details?.releaseClass?.trim();
      offList.set(k, c.preference && !scoredPreferences.has(normalizeTitle(c.preference)) ? `Your preference "${c.preference}" keeps it off the wishlist.` : `Its release class (${rc || 'unknown'}) keeps it off the wishlist.`);
    }
    yield* pause();
    const index = new Map<string, { score: number; priority: string; rank: number | null }>();
    for (const c of scored) index.set(`${c.platformKey}|${normalizeTitle(c.title)}`, { score: c.score, priority: c.priority, rank: null });
    // A game's own score (0 to the top of the scale) and its place on the master list; the master list's score,
    // less its variety penalties, only orders that list (and can fall below 0).
    for (const m of master) index.set(`${m.platformKey}|${normalizeTitle(m.title)}`, { score: m.score, priority: m.priority, rank: m.rank });
    // My wishlist (D217): the games the owner picked, in their acorns' order (one not scored at the end), are the
    // wishlist; the ranked list stays as Suggestions. A game they now have on the console drops off.
    const source = s['wishlist.source'] === 'mine' ? 'mine' : 'suggested';
    let suggestions: MasterEntry[] | null = null;
    if (source === 'mine') {
      suggestions = master;
      for (const v of index.values()) v.rank = null;
      master = this.mine()
        .filter((w) => !ownedHere(w.platformKey, w.title))
        .map((w): MasterEntry => {
          const k = `${w.platformKey}|${normalizeTitle(w.title)}`;
          const c = all.get(k) ?? all.get(after.titleOf.get(k) ?? '');
          const base: ScoredCandidate = c ?? { platformKey: w.platformKey, platformName: w.platform, title: w.title, homeRegion: true, score: 0, priority: 'Low', components: [], flags: ['On your wishlist by hand'], franchise: '', tie: [] };
          return { ...base, rank: 0, masterScore: base.score, consolePenalty: 0, franchisePenalty: 0 };
        })
        .sort((a, b) => b.masterScore - a.masterScore || a.title.localeCompare(b.title))
        .map((m, i) => ({ ...m, rank: i + 1 }));
      master = placeGames(master.filter((m) => !m.place), master.filter((m) => m.place), master.length);
      for (const m of master) index.set(`${m.platformKey}|${normalizeTitle(m.title)}`, { score: m.score, priority: m.priority, rank: m.rank });
    }
    const result: WishlistResult = {
      generatedAt: new Date().toISOString(),
      master,
      index,
      byPlatform,
      all,
      offList,
      platforms: platformRows.sort((a, b) => a.name.localeCompare(b.name)),
      counts: { candidates: candidates.length, scored: scored.length, hidden: hiddenCount },
      source,
      suggestions,
    };
    busyMs += Date.now() - since;
    // Kept only while it's still the newest (a change while it was worked out in the background makes it old).
    if (this.cacheKey() === key) this.cache = { key, result };
    // A slow one is said in the log (2026-11-07: freezes the log couldn't explain), with how long it held the server.
    const ms = Date.now() - t0;
    if (busyMs >= 300) this.log.info({ context: 'wishlist', ms, busyMs }, `The wishlist was worked out again in ${busyMs} ms${ms > busyMs + 50 ? ` (in steps over ${ms} ms)` : ''}`);
    return result;
  }

  /** The console games the owner marked as ones they have digitally (D291), by title. */
  digital(): DigitalCopy[] {
    return this.db
      .select({ platformKey: platforms.key, platform: platforms.name, title: digitalCopies.title, noDisc: digitalCopies.noDisc, addedAt: digitalCopies.addedAt })
      .from(digitalCopies)
      .innerJoin(platforms, eq(platforms.id, digitalCopies.platformId))
      .orderBy(digitalCopies.titleKey)
      .all();
  }

  /** The mark on one game, or null. */
  digitalOf(platformKey: string, title: string): { noDisc: boolean } | null {
    const row = this.db
      .select({ noDisc: digitalCopies.noDisc })
      .from(digitalCopies)
      .innerJoin(platforms, eq(platforms.id, digitalCopies.platformId))
      .where(and(eq(platforms.key, platformKey), eq(digitalCopies.titleKey, normalizeTitle(title))))
      .get();
    return row ?? null;
  }

  /** Marks a console game as one the owner has digitally, or takes the mark off (have = false); false for an unknown console. */
  setDigital(platformKey: string, title: string, have: boolean, noDisc: boolean): boolean {
    const platform = this.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, platformKey)).get();
    const t = title.trim().slice(0, 300);
    if (!platform || !t) return false;
    const titleKey = normalizeTitle(t);
    if (!have) this.db.delete(digitalCopies).where(and(eq(digitalCopies.platformId, platform.id), eq(digitalCopies.titleKey, titleKey))).run();
    else {
      this.db
        .insert(digitalCopies)
        .values({ platformId: platform.id, title: t, titleKey, noDisc, addedAt: new Date().toISOString() })
        .onConflictDoUpdate({ target: [digitalCopies.platformId, digitalCopies.titleKey], set: { noDisc } })
        .run();
    }
    this.invalidate();
    return true;
  }

  /**
   * PlayStation games with trophies that are on the wishlist with no copy anywhere: probably digital ones, for the owner
   * to confirm (a rental or a sold disc leaves trophies too, so nothing is marked by itself).
   */
  digitalSuggestions(): { platformKey: string; platform: string; title: string; lastPlayedAt: string | null }[] {
    const marked = new Set(this.digital().map((d) => `${d.platformKey}|${normalizeTitle(d.title)}`));
    const all = this.compute().all;
    return this.db
      .select({ platformKey: achievementProgress.platformKey, titleKey: achievementProgress.titleKey, lastPlayedAt: achievementProgress.lastPlayedAt })
      .from(achievementProgress)
      .where(and(eq(achievementProgress.source, 'playstation'), isNotNull(achievementProgress.platformKey), isNotNull(achievementProgress.titleKey)))
      .all()
      .flatMap((r) => {
        const k = `${r.platformKey}|${r.titleKey}`;
        const c = all.get(k);
        return !c || marked.has(k) || c.ownedOn?.length || c.digitalOn?.length ? [] : [{ platformKey: c.platformKey, platform: c.platformName, title: c.title, lastPlayedAt: r.lastPlayedAt }];
      })
      .sort((a, b) => (b.lastPlayedAt ?? '').localeCompare(a.lastPlayedAt ?? ''));
  }

  /** Every preference you set, by "platform key|normalized title", for lists that show many games' (Coming soon, Past releases). */
  preferences(): Map<string, string> {
    return new Map(
      this.db
        .select({ key: platforms.key, titleKey: ownerPreferences.titleKey, preference: ownerPreferences.preference })
        .from(ownerPreferences)
        .innerJoin(platforms, eq(platforms.id, ownerPreferences.platformId))
        .all()
        .map((r) => [`${r.key}|${r.titleKey}`, r.preference]),
    );
  }

  /** Your preference for one game ("Must Have", "Do Not Recommend"...), or null. */
  preferenceOf(platformKey: string, title: string): string | null {
    const platform = this.db.select().from(platforms).where(eq(platforms.key, platformKey)).get();
    if (!platform) return null;
    return (
      this.db
        .select({ preference: ownerPreferences.preference })
        .from(ownerPreferences)
        .where(and(eq(ownerPreferences.platformId, platform.id), eq(ownerPreferences.titleKey, normalizeTitle(title))))
        .get()?.preference ?? null
    );
  }

  /** The facts the owner (or a spreadsheet they brought in) gave a game for its acorns (T-278). */
  ownDetails(platformKey: string, title: string): GameDetails | null {
    const platform = this.db.select().from(platforms).where(eq(platforms.key, platformKey)).get();
    if (!platform) return null;
    const row = this.db.select().from(gameDetails).where(and(eq(gameDetails.platformId, platform.id), eq(gameDetails.titleKey, normalizeTitle(title)))).get();
    return row ? (JSON.parse(row.details) as GameDetails) : {};
  }

  /**
   * Sets a game's facts for its acorns (1.5.0, T-278: your interest, its significance, market urgency, tie-in, offbeat,
   * release class, games left in its series): the fields given replace those kept, null removes one, others stay.
   */
  setOwnDetails(platformKey: string, title: string, change: Record<string, unknown>): GameDetails | null {
    const platform = this.db.select().from(platforms).where(eq(platforms.key, platformKey)).get();
    if (!platform) return null;
    const titleKey = normalizeTitle(title);
    const row = this.db.select().from(gameDetails).where(and(eq(gameDetails.platformId, platform.id), eq(gameDetails.titleKey, titleKey))).get();
    const kept = row ? (JSON.parse(row.details) as Record<string, unknown>) : {};
    for (const [k, v] of Object.entries(change)) {
      if (!OWN_DETAIL_FIELDS.has(k)) continue;
      if (v === null || v === '') delete kept[k];
      else if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) kept[k] = typeof v === 'string' ? v.slice(0, 500) : v;
    }
    const now = new Date().toISOString();
    if (row) this.db.update(gameDetails).set({ details: JSON.stringify(kept), source: 'user', updatedAt: now }).where(eq(gameDetails.id, row.id)).run();
    else this.db.insert(gameDetails).values({ platformId: platform.id, title, titleKey, details: JSON.stringify(kept), source: 'user', updatedAt: now }).run();
    this.invalidate();
    return kept as GameDetails;
  }

  setPreference(platformKey: string, title: string, preference: string | null, note: string | null): boolean {
    const platform = this.db.select().from(platforms).where(eq(platforms.key, platformKey)).get();
    if (!platform) return false;
    const titleKey = normalizeTitle(title);
    if (!preference || preference === 'No Adjustment') {
      this.db.delete(ownerPreferences).where(and(eq(ownerPreferences.platformId, platform.id), eq(ownerPreferences.titleKey, titleKey))).run();
    } else {
      const now = new Date().toISOString();
      this.db
        .insert(ownerPreferences)
        .values({ platformId: platform.id, title, titleKey, preference, note, updatedAt: now })
        .onConflictDoUpdate({ target: [ownerPreferences.platformId, ownerPreferences.titleKey], set: { preference, note, updatedAt: now } })
        .run();
    }
    this.rerank();
    this.log.info({ context: 'wishlist' }, `Preference for "${title}" on ${platform.name}: ${preference ?? 'none'}`);
    return true;
  }

  /**
   * Hides a game from the wishlist until a date, or with until = null wakes it up.
   * The user's own snoozes are deleted; any other record is switched off, so it stays.
   */
  snooze(platformKey: string, title: string, until: string | null): boolean {
    const platform = this.db.select().from(platforms).where(eq(platforms.key, platformKey)).get();
    if (!platform) return false;
    const titleKey = normalizeTitle(title);
    const current = this.db
      .select()
      .from(exclusions)
      .where(and(eq(exclusions.platformId, platform.id), eq(exclusions.action, 'defer'), eq(exclusions.active, true)))
      .all()
      .filter((e) => normalizeTitle(e.title) === titleKey);
    this.db.transaction((tx) => {
      for (const e of current) {
        if (e.source === 'user') tx.delete(exclusions).where(eq(exclusions.id, e.id)).run();
        else tx.update(exclusions).set({ active: false }).where(eq(exclusions.id, e.id)).run();
      }
      if (until) {
        tx.insert(exclusions).values({ platformId: platform.id, title, action: 'defer', until, reason: 'Snoozed on the wishlist page', active: true, source: 'user' }).run();
      }
    });
    this.rerank();
    this.log.info({ context: 'wishlist' }, until ? `Snoozed "${title}" on ${platform.name} until ${until}` : `Woke up "${title}" on ${platform.name}`);
    return true;
  }

  /** How many games added lately make a console one the owner collects now (Wishlist > Scoring). */
  minGames(): number {
    return this.settings.get('wishlist.learnMinGames');
  }

  /** Whether the user gave their own points lists (otherwise they are learned from the collection). */
  ownLists(): { platforms: boolean; genres: boolean } {
    return {
      platforms: Object.keys(this.settings.get('wishlist.platformPoints')).length > 0,
      genres: Object.keys(this.settings.get('wishlist.genrePoints')).length > 0,
    };
  }

  /** Games snoozed until a date that hasn't come yet. */
  snoozed(): { platformKey: string; platform: string; title: string; until: string }[] {
    const today = new Date().toISOString().slice(0, 10);
    return this.db
      .select({ platformKey: platforms.key, platform: platforms.name, title: exclusions.title, until: exclusions.until })
      .from(exclusions)
      .innerJoin(platforms, eq(platforms.id, exclusions.platformId))
      .where(and(eq(exclusions.action, 'defer'), eq(exclusions.active, true)))
      .all()
      .filter((e): e is typeof e & { until: string } => (e.until ?? '') >= today)
      .sort((a, b) => a.until.localeCompare(b.until) || a.title.localeCompare(b.title));
  }

}

const json = (c: ScoredCandidate, coverId: string | null, reviews: Reviews = null) => ({
  platformKey: c.platformKey,
  platform: c.platformName,
  title: c.title,
  score: c.score,
  priority: c.priority,
  components: c.components,
  flags: c.flags,
  franchise: c.franchise,
  preference: c.preference ?? null,
  ownedOn: c.ownedOn ?? [],
  after: c.after ?? false,
  place: c.place ?? null,
  contains: c.contains ?? [],
  coverId,
  reviews,
});

/** A request to be after a game, checked: what it says, or what's wrong with it. */
function afterChange(body: unknown): AfterChange | string {
  const b = (body ?? {}) as { platformKey?: unknown; title?: unknown; place?: unknown; contains?: unknown };
  if (typeof b.platformKey !== 'string' || typeof b.title !== 'string' || !b.title.trim()) return 'Say which game (its console and title).';
  let place: WishPlace | null = null;
  if (b.place !== undefined && b.place !== null) {
    const { from, to = from } = b.place as { from?: unknown; to?: unknown };
    const fits = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 1000;
    if (!fits(from) || !fits(to) || to < from) return 'A place is a whole number from 1 to 1000, or a range from a lower one to a higher one.';
    place = { from, to };
  }
  if (b.contains !== undefined && (!Array.isArray(b.contains) || b.contains.length > 200 || b.contains.some((t) => typeof t !== 'string'))) return 'The games on it are a list of titles.';
  const contains = [...new Set(((b.contains as string[] | undefined) ?? []).map((t) => t.trim().slice(0, 300)).filter(Boolean))];
  return { platformKey: b.platformKey, title: b.title, place, contains };
}

/** The wishlist: the master list, each console's list, CSV downloads, and the user's per-game preferences and snoozes. */
export function registerWishlistRoutes(app: FastifyInstance, wishlist: WishlistService, notes: () => Map<string, string> = () => new Map()): void {
  app.get('/api/v1/wishlist', async () => {
    const r = await wishlist.fresh();
    return {
      generatedAt: r.generatedAt,
      counts: r.counts,
      platforms: r.platforms,
      snoozed: wishlist.snoozed(),
      master: r.master.map((m) => ({ ...json(m, wishlist.coverOf(m.platformKey, m.title), wishlist.reviewsOf(m.platformKey, m.title)), rank: m.rank, masterScore: m.masterScore, consolePenalty: m.consolePenalty, franchisePenalty: m.franchisePenalty })),
      // What the wishlist is (D217): with one the owner picks, master is My wishlist and suggestions the ranked list.
      source: r.source,
      suggestions:
        r.suggestions?.map((m) => ({ ...json(m, wishlist.coverOf(m.platformKey, m.title), wishlist.reviewsOf(m.platformKey, m.title)), rank: m.rank, masterScore: m.masterScore, consolePenalty: m.consolePenalty, franchisePenalty: m.franchisePenalty })) ?? null,
    };
  });

  // A game's facts for its acorns (T-278), the owner's own.
  app.get('/api/v1/wishlist/details', async (request, reply) => {
    const q = request.query as { platform?: string; title?: string };
    if (!q.platform || !q.title) return reply.code(400).send({ error: 'invalid', message: 'Say which game (its console and title).' });
    const details = wishlist.ownDetails(q.platform, q.title);
    return details ? { details } : reply.code(404).send({ error: 'not-found', message: 'No such console.' });
  });
  app.put('/api/v1/wishlist/details', async (request, reply) => {
    const b = (request.body ?? {}) as { platformKey?: unknown; title?: unknown; details?: unknown };
    if (typeof b.platformKey !== 'string' || typeof b.title !== 'string' || !b.details || typeof b.details !== 'object') return reply.code(400).send({ error: 'invalid', message: 'Say which game and what to set.' });
    const details = wishlist.setOwnDetails(b.platformKey, b.title, b.details as Record<string, unknown>);
    return details ? { details } : reply.code(404).send({ error: 'not-found', message: 'No such console.' });
  });

  // Console games the owner has digitally (D291), and PlayStation games with trophies that may be.
  app.get('/api/v1/wishlist/digital', async () => {
    await wishlist.fresh();
    return { games: wishlist.digital(), suggestions: wishlist.digitalSuggestions() };
  });
  app.put('/api/v1/wishlist/digital', async (request, reply) => {
    const b = (request.body ?? {}) as { platformKey?: unknown; title?: unknown; have?: unknown; noDisc?: unknown };
    if (typeof b.platformKey !== 'string' || typeof b.title !== 'string' || !b.title.trim() || typeof b.have !== 'boolean') {
      return reply.code(400).send({ error: 'invalid', message: 'Send platformKey, title and have (true or false).' });
    }
    if (!wishlist.setDigital(b.platformKey, b.title, b.have, b.noDisc === true)) return reply.code(404).send({ error: 'not-found', message: 'No such console.' });
    return { ok: true };
  });

  // My wishlist (D217): the games the owner picked themselves (used as the wishlist when Settings say so).
  app.get('/api/v1/wishlist/mine', async () => ({ games: wishlist.mine() }));
  app.post('/api/v1/wishlist/mine', async (request, reply) => {
    const b = (request.body ?? {}) as { platformKey?: unknown; title?: unknown; source?: unknown };
    if (typeof b.platformKey !== 'string' || typeof b.title !== 'string' || !b.title.trim()) return reply.code(400).send({ error: 'invalid', message: 'Say which game (its console and title).' });
    if (!wishlist.addMine(b.platformKey, b.title, typeof b.source === 'string' ? b.source : undefined)) return reply.code(404).send({ error: 'not-found', message: 'No such console.' });
    return reply.code(201).send({ added: true });
  });
  app.delete('/api/v1/wishlist/mine', async (request, reply) => {
    const q = request.query as { platform?: string; title?: string };
    if (!q.platform || !q.title) return reply.code(400).send({ error: 'invalid', message: 'Say which game (its console and title).' });
    return { removed: wishlist.removeMine(q.platform, q.title) };
  });

  // Games you're after (D302): on the ranked list by hand, on any console, with a place of their own if the owner says so.
  app.get('/api/v1/wishlist/after', async () => ({ games: wishlist.after().map(({ id: _id, platformId: _platformId, ...g }) => g) }));
  app.post('/api/v1/wishlist/after', async (request, reply) => {
    const change = afterChange(request.body);
    if (typeof change === 'string') return reply.code(400).send({ error: 'invalid', message: change });
    if (!wishlist.setAfter(change)) return reply.code(404).send({ error: 'not-found', message: 'No such console.' });
    return reply.code(201).send({ added: true });
  });
  app.delete('/api/v1/wishlist/after', async (request, reply) => {
    const q = request.query as { platform?: string; title?: string };
    if (!q.platform || !q.title) return reply.code(400).send({ error: 'invalid', message: 'Say which game (its console and title).' });
    return { removed: wishlist.removeAfter(q.platform, q.title) };
  });

  // What the collection says about the owner's tastes, and the points lists learned from it.
  app.get('/api/v1/wishlist/tastes', async () => {
    const tastes = wishlist.tastes();
    const learned = wishlist.learned();
    const own = wishlist.ownLists();
    return {
      months: tastes.months,
      minGames: wishlist.minGames(),
      platforms: tastes.platforms.map((p) => ({ ...p, points: learned.platformPoints[p.key] ?? null })),
      genres: tastes.genres.map((g) => ({ ...g, points: learned.genrePoints[g.name] ?? null })),
      series: [...tastes.series.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([name, owned]) => ({ name, owned })),
      learning: { platforms: !own.platforms, genres: !own.genres },
    };
  });

  /** A console's list; ?all=true gives every missing game, past the length of the list (Settings > Acorns ranking). */
  app.get('/api/v1/wishlist/platforms/:key', async (request, reply) => {
    const { key } = request.params as { key: string };
    const r = await wishlist.fresh();
    const platform = r.platforms.find((p) => p.key === key);
    if (!platform) return reply.code(404).send({ error: 'not-found', message: 'No wishlist for that platform.' });
    const all = (request.query as { all?: string }).all === 'true';
    return { platform, entries: (all ? wishlist.allMissing(r, key) : (r.byPlatform.get(key) ?? [])).map((c) => json(c, wishlist.coverOf(c.platformKey, c.title), wishlist.reviewsOf(c.platformKey, c.title))) };
  });

  /** The wishlist as a spreadsheet: ?list=top (default) or ?list=platforms, with your note on each game. */
  app.get('/api/v1/wishlist/export', async (request, reply) => {
    const r = await wishlist.fresh();
    const perPlatform = (request.query as { list?: string }).list === 'platforms';
    const index = shown(request).notes ? notes() : new Map<string, string>();
    const noteOf = (platformKey: string, title: string) => index.get(`${platformKey}|${normalizeTitle(title)}`) ?? '';
    const rows: (string | number | null)[][] = perPlatform
      ? [
          ['Platform', 'Place', 'Title', 'Acorns', 'Priority', 'Your preference', 'Owned on', 'Your note'],
          ...r.platforms.flatMap((p) =>
            (r.byPlatform.get(p.key) ?? []).map((c, i) => [p.name, i + 1, c.title, c.score, c.priority, c.preference ?? '', (c.ownedOn ?? []).join('; '), noteOf(c.platformKey, c.title)]),
          ),
        ]
      : [
          ['Rank', 'Title', 'Platform', 'Acorns', 'Base acorns', 'Priority', 'Your preference', 'Owned on', 'Series', 'Your note'],
          ...r.master.map((m) => [m.rank, m.title, m.platformName, m.masterScore, m.score, m.priority, m.preference ?? '', (m.ownedOn ?? []).join('; '), m.franchise ?? '', noteOf(m.platformKey, m.title)]),
        ];
    const date = new Date().toISOString().slice(0, 10);
    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="squirrelcade-wishlist-${perPlatform ? 'by-platform-' : ''}${date}.csv"`)
      .send(toCsv(rows));
  });

  app.put('/api/v1/wishlist/snooze', async (request, reply) => {
    const b = request.body as { platformKey?: unknown; title?: unknown; until?: unknown } | null;
    const until = b?.until ?? null;
    if (typeof b?.platformKey !== 'string' || typeof b.title !== 'string' || (until !== null && (typeof until !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(until)))) {
      return reply.code(400).send({ error: 'invalid', message: 'Send platformKey, title and until (YYYY-MM-DD, or null to wake it up).' });
    }
    if (until !== null && until <= new Date().toISOString().slice(0, 10)) {
      return reply.code(400).send({ error: 'invalid', message: 'Pick a date after today.' });
    }
    if (!wishlist.snooze(b.platformKey, b.title, until as string | null)) return reply.code(404).send({ error: 'not-found', message: 'No such platform.' });
    return { ok: true };
  });

  app.put('/api/v1/wishlist/preferences', async (request, reply) => {
    const b = request.body as { platformKey?: unknown; title?: unknown; preference?: unknown; note?: unknown } | null;
    if (typeof b?.platformKey !== 'string' || typeof b.title !== 'string' || (b.preference !== null && typeof b.preference !== 'string')) {
      return reply.code(400).send({ error: 'invalid', message: 'Send platformKey, title and preference (or null).' });
    }
    if (!wishlist.setPreference(b.platformKey, b.title, b.preference as string | null, typeof b.note === 'string' ? b.note : null)) {
      return reply.code(404).send({ error: 'not-found', message: 'No such platform.' });
    }
    return { ok: true };
  });
}
