import { baseTitle, matchKey, nowInDates, regionalConsole, spotBeyondSteps, windowDaysFor, type SpotBeyond } from '@squirrelcade/core';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Logger } from 'pino';
import type { Db } from './db/index.js';
import type { HistoryService } from './history.js';
import type { IgdbService } from './igdb.js';
import type { RootsService } from './roots.js';
import type { IssueView, MagazineService } from './magazines.js';
import type { SettingsService } from './settings.js';

/** One game's release on one console, as the index keeps it. */
interface Release {
  igdbId: number;
  day: string;
  platformKey: string;
  platform: string;
  title: string;
  rating: number | null;
  count: number;
  coverId: string | null;
}

/** A game out in a window: its consoles there, the first day, and why it ranks where it does. */
export interface WindowGame {
  title: string;
  day: string;
  consoles: { key: string; name: string }[];
  rating: number | null;
  ratingCount: number;
  coverId: string | null;
  top100: boolean;
  /** Its reviews in the owner's magazines (D192). */
  reviews: { issueId: number; issue: string; page: number; score: string | null }[];
}

/** A window of days around a date: the games out then and the magazines on sale. */
export interface MediaWindow {
  date: string;
  label: string;
  from: string;
  to: string;
  games: WindowGame[];
  magazines: IssueView[];
}

/** The kinds of IGDB entries that count as a game's release (not its bundles, packs or updates). */
export const COUNTED = new Set(['Main Game', 'Remake', 'Remaster', 'Expanded Game', 'Standalone Expansion', 'Port']);

/** The kinds a magazine's page may name (D242): those, and the collections sold as a game of their own. */
export const SPOT_TYPES = new Set([...COUNTED, 'Bundle']);

/** How many people must have rated a game before an unknown one of the same name is taken for a copy of it (D321). */
const COPIED_RATINGS = 20;

/** A game a magazine's issue could be about: its console, title, release day and other names. */
export interface SpotRelease {
  platformKey: string;
  title: string;
  day: string;
  names: string[];
  /** How many people rated it on IGDB; only the consoles the owner tracks have it. */
  known?: number;
}

/** With the title's matching key, kept so it isn't worked out for every issue. */
type OtherSpot = SpotRelease & { key: string };

const shift = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Now in and the Time machine (D190, the owner: "I'll call this feature Now in"; "pick any date and... get a vibe of all
 * the media that's going on"): the games out and the magazines on sale in a window of days around a date. Two entries,
 * one engine: Now in goes back a decade at a time from today, the Time machine takes any date. Release days come from an
 * index of IGDB's lists, built once (and again when IGDB's lists change) and searched by day, never read per request.
 */
export class TimeMachineService {
  private index: { stamp: number; rows: Release[]; spot: SpotRelease[] } | null = null;
  private regions: { stamp: number; other: Map<SpotRelease, SpotRelease[]> } | null = null;
  private topIndex: { stamp: number; top: Set<string> } | null = null;
  private pc: { stamp: number; spot: SpotRelease[] } | null = null;
  private others: { stamp: number; spot: OtherSpot[] } | null = null;
  private known: { key: string; games: SpotBeyond } | null = null;

  constructor(private readonly d: { db: Db; settings: SettingsService; igdb: IgdbService; history: HistoryService; magazines: MagazineService; roots?: RootsService; log: Logger }) {}

  /** The release index: every IGDB game with a release day on a console Squirrelcade knows, by day. */
  private releases(): { rows: Release[]; spot: SpotRelease[] } {
    const stamp = this.d.igdb.stamp();
    if (this.index?.stamp === stamp) return this.index;
    const started = Date.now();
    // Only the few fields a window needs, read straight from each row's JSON (the whole lists aren't kept for this).
    const raw = this.d.db.all<{ id: number; key: string; name: string; title: string; day: string; rating: number | null; count: number | null; cover: string | null; type: string | null; alt: string | null }>(sql`
      SELECT g.igdb_id AS id, p.key AS key, p.name AS name, json_extract(g.data, '$.name') AS title, json_extract(g.data, '$.released') AS day,
        json_extract(g.data, '$.rating') AS rating, json_extract(g.data, '$.ratingCount') AS count, json_extract(g.data, '$.coverId') AS cover,
        json_extract(g.data, '$.gameType') AS type, json_extract(g.data, '$.altNames') AS alt
      FROM igdb_games g JOIN platforms p ON p.id = g.platform_id
      WHERE json_extract(g.data, '$.released') IS NOT NULL`);
    const rows = raw
      .filter((r) => r.type === null || COUNTED.has(r.type))
      .map((r) => ({ igdbId: r.id, day: r.day, platformKey: r.key, platform: r.name, title: r.title, rating: r.rating, count: r.count ?? 0, coverId: r.cover }))
      .sort((a, b) => a.day.localeCompare(b.day));
    // What a magazine's pages are checked for: collections too, each game with its other names, and no copies.
    const copies = this.copies();
    const spot = raw
      .filter((r) => r.title && !copies.has(`${r.key}|${r.id}`) && (r.type === null || SPOT_TYPES.has(r.type)))
      .map((r) => ({ platformKey: r.key, title: r.title, day: r.day, names: r.alt ? (JSON.parse(r.alt) as string[]) : [], ...(r.count ? { known: r.count } : {}) }))
      .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    this.index = { stamp, rows, spot };
    this.d.log.info({ context: 'history' }, `Now in's release index: ${rows.length} releases in ${Date.now() - started} ms`);
    return this.index;
  }

  /**
   * The pirate and fan-made copies among IGDB's games (D321), as "<console>|<IGDB id>": no magazine means the NES's
   * Street Fighter II. IGDB doesn't mark them, so it's what they lack: a game of its own that nobody rated, in no
   * series, with the name of a well-known game that is in one and shares no maker with it, and not in the console's own
   * list. A console without a list has none.
   */
  private copies(): Set<string> {
    const found = new Set<string>();
    const lone = this.d.db.all<{ id: number; key: string; title: string; makers: string }>(sql`
      SELECT g.igdb_id AS id, p.key AS key, json_extract(g.data, '$.name') AS title,
        json_array(json_extract(g.data, '$.developers'), json_extract(g.data, '$.publishers')) AS makers
      FROM igdb_games g JOIN platforms p ON p.id = g.platform_id
      WHERE coalesce(json_extract(g.data, '$.ratingCount'), 0) = 0 AND coalesce(json_extract(g.data, '$.gameType'), 'Main Game') = 'Main Game'
        AND json_extract(g.data, '$.franchise') IS NULL AND coalesce(json_array_length(g.data, '$.franchises'), 0) = 0
        AND json_extract(g.data, '$.parent') IS NULL AND json_extract(g.data, '$.versionOf') IS NULL`);
    if (lone.length === 0) return found;
    const makersOf = (json: string) => (JSON.parse(json) as (string[] | null)[]).flatMap((list) => list ?? []).map((name) => name.toLowerCase().split(/\s+/)[0]!);
    // The well-known games in a series, by name, with everyone who made them on any console.
    const known = new Map<string, Set<string>>();
    const rated = this.d.db.all<{ title: string; makers: string }>(sql`
      SELECT json_extract(g.data, '$.name') AS title, json_array(json_extract(g.data, '$.developers'), json_extract(g.data, '$.publishers')) AS makers
      FROM igdb_games g
      WHERE json_extract(g.data, '$.ratingCount') >= ${COPIED_RATINGS}
        AND (json_extract(g.data, '$.franchise') IS NOT NULL OR json_array_length(g.data, '$.franchises') > 0)`);
    for (const r of rated) {
      const key = matchKey(r.title);
      const makers = known.get(key) ?? new Set<string>();
      for (const maker of makersOf(r.makers)) makers.add(maker);
      known.set(key, makers);
    }
    const base = (key: string) => regionalConsole(key)?.base ?? key;
    const listed = new Set<string>();
    const lists = new Set<string>();
    for (const c of this.d.db.all<{ key: string; title: string; alt: string | null }>(sql`SELECT p.key AS key, c.title AS title, c.alt_titles AS alt FROM catalog_entries c JOIN platforms p ON p.id = c.platform_id`)) {
      lists.add(base(c.key));
      for (const title of [c.title, ...(c.alt ? (JSON.parse(c.alt) as string[]) : [])]) listed.add(`${base(c.key)}|${matchKey(title)}`);
    }
    for (const g of lone) {
      const key = g.title ? matchKey(g.title) : '';
      const makers = key ? known.get(key) : undefined;
      if (!makers || !lists.has(base(g.key)) || listed.has(`${base(g.key)}|${key}`)) continue;
      if (!makersOf(g.makers).some((maker) => makers.has(maker))) found.add(`${g.key}|${g.id}`);
    }
    return found;
  }

  /** The games with a Top 100 place, which lifts a game in its window. Apart from the releases: a guide or a magazine's page doesn't need it. */
  private topPlaces(): Set<string> {
    const stamp = this.d.igdb.stamp();
    if (this.topIndex?.stamp === stamp) return this.topIndex.top;
    const top = new Set<string>();
    try {
      for (const key of this.d.history.available().top100) {
        const view = this.d.history.top100View(key, { pc: false, romm: false });
        for (const r of view?.rows ?? []) top.add(`${key}|${matchKey(r.title)}`);
      }
    } catch (err) {
      this.d.log.debug({ context: 'history', err }, "The Top 100 lists couldn't be read for Now in");
    }
    this.topIndex = { stamp, top };
    return top;
  }

  /** The window around a date: the games out then, most important first, and the magazines on sale. */
  window(date: string, label: string): MediaWindow {
    const days = windowDaysFor(date, this.d.settings.get('roots.windowDays'), this.d.settings.get('roots.windowDaysByDecade'));
    const from = shift(date, -days);
    const to = shift(date, days);
    const { rows } = this.releases();
    const top = this.topPlaces();
    // The first release on or after the window's start, then on until its end.
    let lo = 0;
    let hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid]!.day < from) lo = mid + 1;
      else hi = mid;
    }
    const games = new Map<string, WindowGame & { score: number }>();
    for (let i = lo; i < rows.length && rows[i]!.day <= to; i++) {
      const r = rows[i]!;
      const k = matchKey(r.title);
      const inTop = top.has(`${r.platformKey}|${k}`);
      // How much a release matters: its rating, weighed by how many ratings it rests on, and a Top 100 place.
      const score = ((r.rating ?? 50) / 100) * Math.log10(r.count + 1) + (inTop ? 2 : 0);
      const g = games.get(k);
      if (!g) {
        games.set(k, { title: r.title, day: r.day, consoles: [{ key: r.platformKey, name: r.platform }], rating: r.rating, ratingCount: r.count, coverId: r.coverId, top100: inTop, reviews: [], score });
        continue;
      }
      if (!g.consoles.some((c) => c.key === r.platformKey)) g.consoles.push({ key: r.platformKey, name: r.platform });
      if (r.day < g.day) g.day = r.day;
      if (score > g.score) Object.assign(g, { score, rating: r.rating, ratingCount: r.count, coverId: g.coverId ?? r.coverId });
      g.top100 ||= inTop;
    }
    const shown = this.d.settings.get('roots.windowGames');
    const list = [...games.values()]
      .sort((a, b) => b.score - a.score || a.day.localeCompare(b.day))
      .slice(0, shown)
      .map(({ score: _score, ...g }) => g);
    // What the owner's magazines said of them (D192).
    const reviews = this.d.magazines.reviewsOf(list.map((g) => g.title));
    for (const g of list) g.reviews = reviews.get(matchKey(baseTitle(g.title))) ?? [];
    return { date, label, from, to, games: list, magazines: this.d.magazines.onSale(from, to) };
  }

  /** The games out between two days on the consoles chosen (D192: the games a magazine's issue could be about). */
  releasesBetween(from: string, to: string, keep: (platformKey: string) => boolean = (key) => key !== 'pc'): SpotRelease[] {
    const out = this.within(this.releases().spot, from, to).filter((r) => keep(r.platformKey));
    // A game out in these years in one region alone comes with its other region's release, whenever that was (D320).
    const regions = this.otherRegions();
    const here = new Set(out);
    for (const r of [...out]) for (const o of regions.get(r) ?? []) if (!here.has(o) && keep(o.platformKey)) out.push(o);
    if (this.d.settings.get('magazines.otherConsoles')) {
      const others = this.within(this.otherReleasesByDay(), from, to).filter((r) => keep(r.platformKey));
      // The same title on a console the owner tracks wins, and so does its other name.
      const tracked = others.length > 0 ? new Set(out.flatMap((r) => [r.title, ...r.names].map(matchKey))) : new Set<string>();
      for (const { key, ...r } of others) {
        if (!tracked.has(key)) out.push({ ...r, names: r.names.filter((n) => !tracked.has(matchKey(n))) });
      }
    }
    if (keep('pc')) for (const r of this.within(this.pcReleases(), from, to)) out.push(r);
    return out;
  }

  /** Each release's same game on its console's other regions (the Famicom's for the NES's, and back), worked out once. */
  private otherRegions(): Map<SpotRelease, SpotRelease[]> {
    const { spot } = this.releases();
    const stamp = this.index!.stamp;
    if (this.regions?.stamp === stamp) return this.regions.other;
    const baseOf = new Map([...new Set(spot.map((r) => r.platformKey))].map((key) => [key, regionalConsole(key)?.base ?? key]));
    const split = new Set([...baseOf].filter(([key, base]) => key !== base).map(([, base]) => base));
    const games = new Map<string, SpotRelease[]>();
    for (const r of spot) {
      const base = baseOf.get(r.platformKey)!;
      if (!split.has(base)) continue;
      const key = `${base}|${matchKey(r.title)}`;
      const same = games.get(key);
      if (same) same.push(r);
      else games.set(key, [r]);
    }
    // IGDB has no day for some: those are taken as out when their other region's was.
    const copies = this.copies();
    const undated = this.d.db.all<{ id: number; key: string; title: string; type: string | null; alt: string | null }>(sql`
      SELECT g.igdb_id AS id, p.key AS key, json_extract(g.data, '$.name') AS title, json_extract(g.data, '$.gameType') AS type, json_extract(g.data, '$.altNames') AS alt
      FROM igdb_games g JOIN platforms p ON p.id = g.platform_id
      WHERE json_extract(g.data, '$.released') IS NULL`);
    for (const r of undated) {
      const base = regionalConsole(r.key)?.base ?? r.key;
      if (!r.title || !split.has(base) || copies.has(`${r.key}|${r.id}`) || (r.type !== null && !SPOT_TYPES.has(r.type))) continue;
      const same = games.get(`${base}|${matchKey(r.title)}`);
      if (same && !same.some((o) => o.platformKey === r.key)) same.push({ platformKey: r.key, title: r.title, day: same[0]!.day, names: r.alt ? (JSON.parse(r.alt) as string[]) : [] });
    }
    const other = new Map<SpotRelease, SpotRelease[]>();
    for (const same of games.values()) {
      if (same.length < 2) continue;
      for (const r of same) other.set(r, same.filter((o) => o.platformKey !== r.platformKey));
    }
    this.regions = { stamp, other };
    return other;
  }

  /**
   * The well-known games of every year (magazines.wellKnown), for the ones an issue names from outside its own years.
   * Made when issues are looked through, a step at a time (breathe lets the server answer others), and kept until
   * IGDB's lists or the settings change; undefined when it's off.
   */
  async wellKnown(breathe: () => Promise<void> = async () => undefined): Promise<SpotBeyond | undefined> {
    const from = this.d.settings.get('magazines.wellKnown');
    if (from === 0) return undefined;
    const key = JSON.stringify([this.d.igdb.stamp(), from, this.d.settings.get('magazines.otherConsoles')]);
    if (this.known?.key === key) return this.known.games;
    const steps = spotBeyondSteps(this.releasesBetween('0000-01-01', '9999-12-31', () => true), from);
    let step = steps.next();
    while (!step.done) {
      await breathe();
      step = steps.next();
    }
    this.known = { key, games: step.value };
    return step.value;
  }

  /** Whether IGDB's PC games are here to look for. */
  hasPc(): boolean {
    return this.d.db.get(sql`SELECT 1 FROM pc_releases LIMIT 1`) !== undefined;
  }

  /** Whether games of consoles the owner doesn't track are here to look for, and wanted. */
  hasOthers(): boolean {
    return this.d.settings.get('magazines.otherConsoles') && this.d.db.get(sql`SELECT 1 FROM other_releases LIMIT 1`) !== undefined;
  }

  /** The untracked consoles' games by day, kept out of every other list. */
  private otherReleasesByDay(): OtherSpot[] {
    const stamp = this.d.igdb.stamp();
    if (this.others?.stamp !== stamp) {
      const listed = new Set(this.d.igdb.otherConsoles().map((c) => c.key));
      const raw = this.d.db.all<{ platform: string; title: string; names: string; day: string; type: string | null }>(sql`SELECT platform, title, names, day, type FROM other_releases ORDER BY day`);
      const spot = raw
        .filter((r) => listed.has(r.platform) && (r.type === null || SPOT_TYPES.has(r.type)))
        .map((r) => ({ platformKey: r.platform, title: r.title, day: r.day, names: JSON.parse(r.names) as string[], key: matchKey(r.title) }));
      this.others = { stamp, spot };
    }
    return this.others.spot;
  }

  /** The PC games by day, read the first time a PC magazine's pages are checked and never for anything else. */
  private pcReleases(): SpotRelease[] {
    const stamp = this.d.igdb.stamp();
    if (this.pc?.stamp !== stamp) {
      const raw = this.d.db.all<{ title: string; names: string; day: string; type: string | null }>(sql`SELECT title, names, day, type FROM pc_releases ORDER BY day`);
      const spot = raw
        .filter((r) => r.type === null || SPOT_TYPES.has(r.type))
        .map((r) => ({ platformKey: 'pc', title: r.title, day: r.day, names: JSON.parse(r.names) as string[] }));
      this.pc = { stamp, spot };
    }
    return this.pc.spot;
  }

  /** The releases of a window of days, from a list in order of day. */
  private within<T extends SpotRelease>(rows: T[], from: string, to: string): T[] {
    let lo = 0;
    let hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid]!.day < from) lo = mid + 1;
      else hi = mid;
    }
    let end = lo;
    while (end < rows.length && rows[end]!.day <= to) end++;
    return rows.slice(lo, end);
  }

  /** The index built ahead of the first visit (it reads every IGDB list once). */
  warm(): void {
    this.releases();
    this.topPlaces();
  }

  /** The games that came out on a day of the year, any year (On this day, D194), or in a month (This month in history). */
  onThisDay(monthDay: string, limit = 12): (WindowGame & { year: number })[] {
    const { rows } = this.releases();
    const top = this.topPlaces();
    const games = new Map<string, WindowGame & { year: number; score: number }>();
    for (const r of rows) {
      if (r.day.slice(5, 5 + monthDay.length) !== monthDay) continue;
      const k = `${r.day.slice(0, 4)}|${matchKey(r.title)}`;
      const inTop = top.has(`${r.platformKey}|${matchKey(r.title)}`);
      const score = ((r.rating ?? 50) / 100) * Math.log10(r.count + 1) + (inTop ? 2 : 0);
      const g = games.get(k);
      if (g) {
        if (!g.consoles.some((c) => c.key === r.platformKey)) g.consoles.push({ key: r.platformKey, name: r.platform });
        if (score > g.score) Object.assign(g, { score, rating: r.rating, ratingCount: r.count });
        continue;
      }
      games.set(k, { title: r.title, day: r.day, year: Number(r.day.slice(0, 4)), consoles: [{ key: r.platformKey, name: r.platform }], rating: r.rating, ratingCount: r.count, coverId: r.coverId, top100: inTop, reviews: [], score });
    }
    return [...games.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .sort((a, b) => a.day.localeCompare(b.day))
      .map(({ score: _s, ...g }) => g);
  }

  /**
   * A game's releases beyond its first (D194, its timeline strip completed): the same game on the other consoles IGDB
   * lists, and its remakes and remasters, each with its day.
   */
  releasesOf(platformKey: string, title: string): { day: string; platform: string; title: string; kind: 'release' | 'remake' | 'remaster' }[] {
    const { rows } = this.releases();
    const game = this.d.igdb.findByKey(platformKey, title);
    const key = matchKey(game?.name ?? title);
    const remakes = new Set(game?.remakes ?? []);
    const remasters = new Set(game?.remasters ?? []);
    const out: { day: string; platform: string; title: string; kind: 'release' | 'remake' | 'remaster' }[] = [];
    for (const r of rows) {
      const kind = remakes.has(r.igdbId) ? 'remake' : remasters.has(r.igdbId) ? 'remaster' : matchKey(r.title) === key ? 'release' : null;
      if (kind) out.push({ day: r.day, platform: r.platform, title: r.title, kind });
    }
    return out;
  }

  /**
   * A game's line of its time for Store Mode (D194): the day it came out, a review of its time from its Wikipedia
   * reading as stored (nothing is fetched), and its review in the owner's magazines.
   */
  era(platformKey: string, title: string): { released: string | null; review: { outlet: string; score: string } | null; magazine: { issueId: number; issue: string; page: number; score: string | null } | null } {
    const reading = this.d.roots?.readingOf(platformKey, title)?.reading ?? null;
    const released = this.d.igdb.findByKey(platformKey, title)?.released ?? reading?.firstRelease ?? null;
    const row = reading?.reviews.find((r) => !r.aggregate && r.table !== 'later' && r.scores.length > 0) ?? null;
    const magazine = this.d.magazines.reviewsOf([title]).get(matchKey(baseTitle(title)))?.[0] ?? null;
    return { released, review: row ? { outlet: row.outlet, score: row.scores[0]!.score } : null, magazine };
  }

  /** Now in: today's day and month, a decade back at a time. */
  nowIn(today: string): MediaWindow[] {
    return nowInDates(today, this.d.settings.get('roots.nowInDecades')).map((d) => this.window(d.date, d.label));
  }
}

export function registerTimeMachineRoutes(app: FastifyInstance, tm: TimeMachineService, today: () => string): void {
  app.get('/api/v1/history/now-in', async () => ({ today: today(), windows: tm.nowIn(today()) }));
  // On this day and This month in history (D194).
  app.get('/api/v1/history/on-this-day', async (request) => {
    const q = request.query as { month?: string };
    const day = today();
    return q.month === '1' ? { today: day, month: true, games: tm.onThisDay(day.slice(5, 7), 10) } : { today: day, month: false, games: tm.onThisDay(day.slice(5)) };
  });
  // A game's line of its time, for Store Mode (D194).
  app.get('/api/v1/game/era', async (request, reply) => {
    const { platform, title } = request.query as { platform?: string; title?: string };
    if (!platform || !title?.trim()) return reply.code(400).send({ error: 'invalid', message: 'Give a platform key and a title.' });
    return tm.era(platform, title.trim());
  });
  // A game's re-releases, remakes and remasters, for its timeline strip (D194).
  app.get('/api/v1/game/releases', async (request, reply) => {
    const { platform, title } = request.query as { platform?: string; title?: string };
    if (!platform || !title?.trim()) return reply.code(400).send({ error: 'invalid', message: 'Give a platform key and a title.' });
    return { releases: tm.releasesOf(platform, title.trim()) };
  });
  app.get('/api/v1/history/day', async (request, reply) => {
    const date = String((request.query as { date?: unknown }).date ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return reply.code(400).send({ error: 'invalid', message: 'Give a date as YYYY-MM-DD.' });
    return tm.window(date, date);
  });
}
