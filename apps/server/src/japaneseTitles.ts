import { baseTitle, findJapaneseTitles, japaneseKey, matchKey, platformsIn, regionalConsole, type IgdbGame, type JapaneseFound, type JapaneseIndex, type SpotMention, type SpotPage } from '@squirrelcade/core';
import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { Logger } from 'pino';
import type { Db } from './db/index.js';
import { igdbGames, japaneseTitles, japaneseTitleSync, otherReleases, platforms } from './db/schema.js';
import { APP_VERSION } from './env.js';
import type { FetchLike } from './igdb.js';

/**
 * The release of MAME whose software lists are read. Pinned, so every install gets the same lists and a change in them
 * is looked at before it arrives: to move on, change this, and each server downloads them again.
 */
export const MAME_VERSION = 'mame0289';

/**
 * MAME's lists for each console with Japanese titles, by the console's key here, each console once. The Famicom's games are
 * in the NES's. Some consoles have several: the PC Engine's cards, its CDs and the SuperGrafx's cards; the Nintendo 64's
 * cartridges and its disks; the Neo Geo's cartridges and its CDs; the Neo Geo Pocket's games and the Color's.
 */
export const MAME_LISTS: readonly { platform: string; lists: readonly string[] }[] = [
  { platform: 'super-famicom', lists: ['snes'] },
  { platform: 'famicom', lists: ['nes'] },
  { platform: 'playstation', lists: ['psx'] },
  { platform: 'mega-drive-japan', lists: ['megadriv'] },
  { platform: 'pc-engine', lists: ['pce', 'pcecd', 'sgx'] },
  { platform: 'sega-master-system', lists: ['sms'] },
  { platform: 'sega-game-gear', lists: ['gamegear'] },
  { platform: 'sega-cd', lists: ['megacd'] },
  { platform: 'sega-32x', lists: ['32x'] },
  { platform: 'sega-saturn', lists: ['saturn'] },
  { platform: 'sega-dreamcast', lists: ['dc'] },
  { platform: 'famicom-disk-system', lists: ['famicom_flop'] },
  { platform: 'nintendo-64', lists: ['n64', 'n64dd'] },
  { platform: 'game-boy', lists: ['gameboy'] },
  { platform: 'game-boy-color', lists: ['gbcolor'] },
  { platform: 'game-boy-advance', lists: ['gba'] },
  { platform: 'virtual-boy', lists: ['vboy'] },
  { platform: 'neo-geo', lists: ['neogeo', 'neocd'] },
  { platform: 'neo-geo-pocket-color', lists: ['ngp', 'ngpc'] },
];

/** A game a Japanese title leads to, with the day it first came out on that console (YYYY-MM-DD; null when unknown). */
export interface TitledGame {
  platformKey: string;
  igdbId: number;
  title: string;
  day: string | null;
}

/** A Japanese title as text is searched for it (its key), with its Japanese game and that game's Western version. */
export interface JapaneseTitle {
  platformKey: string;
  key: string;
  title: string;
  japanese: TitledGame | null;
  western: TitledGame | null;
}

/** A Japanese title whose game suits an issue. `ask` when that can't be told from the dates alone. */
export interface WindowTitle extends JapaneseTitle {
  ask: boolean;
}

/**
 * The Japanese titles to look for in an issue, by key: `japaneseIndex(found.keys())` finds them in its text. A title counts
 * when its Japanese game came out within the issue's dates (from spotWindow), and its Western version comes with it
 * whatever its date. When only the Western version has a date, a later one is asked about, since the Japanese game may
 * have come first; an earlier one is left out.
 *
 * Every title's key is there. One that leads to no game for this issue has an empty list, so a known sequel's name isn't
 * taken for the shorter title it starts with.
 */
export function japaneseTitlesIn(
  titles: readonly JapaneseTitle[],
  window: { from: string; to: string; keep: (platformKey: string) => boolean },
): Map<string, WindowTitle[]> {
  const found = new Map<string, WindowTitle[]>();
  for (const title of titles) {
    let fits = found.get(title.key);
    if (!fits) found.set(title.key, (fits = []));
    if (!window.keep(title.platformKey)) continue;
    const japaneseDay = title.japanese?.day ?? null;
    const day = japaneseDay ?? title.western?.day ?? null;
    if (day === null || day < window.from) continue;
    const later = day > window.to;
    if (later && japaneseDay !== null) continue;
    // Several entries of a list, such as a reissue's, often lead to one game.
    const same = fits.some(
      (f) => f.platformKey === title.platformKey && f.japanese?.igdbId === title.japanese?.igdbId && f.western?.igdbId === title.western?.igdbId,
    );
    if (!same) fits.push({ ...title, ask: later });
  }
  return found;
}

/** A Japanese title from a list, before it's stored. */
export interface MameTitle {
  key: string;
  /** As printed, in Japanese script. */
  title: string;
  /** In Latin letters, without its region ("Dai-3-ji Super Robot Taisen"). */
  latin: string;
  /** The game's name in the list, shared by its versions: two games with one title stay apart by it. */
  family: string;
  /** The names it was sold under in the West, from any of its versions in the list. */
  western: string[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function unescapeXml(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, dec?: string, hex?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? all;
    const code = dec ? Number(dec) : parseInt(hex!, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

/** Without the notes in brackets at its end: "(Japan, rev. A)", "(Box)". */
const withoutNotes = (text: string): string => text.replace(/(?:\s*\([^()]*\))+\s*$/, '').trim();

/** The Latin title of an entry sold under several, as "Gyromite (Europe, USA) ~ Gyro (Japan)": Japan's when it's marked. */
function latinTitle(description: string): string {
  const parts = description.split(' ~ ');
  return withoutNotes(parts.find((p) => /\([^()]*\bJapan\b/.test(p)) ?? parts[0]!);
}

const WESTERN = /\([^()]*\b(?:USA|Europe|Germany|France|Spain|Italy|Netherlands|Sweden|Australia|Brazil|World)\b/;
const COPIED = /\([^()]*\b(?:pirate|hacked|cracked)\b/i;

/** The titles an entry was sold under in the West; none for an unofficial copy, whose names are made up. */
function westernTitles(description: string): string[] {
  if (COPIED.test(description)) return [];
  return description
    .split(' ~ ')
    .filter((p) => WESTERN.test(p))
    .map(withoutNotes)
    .filter(Boolean);
}

/**
 * The Japanese titles in one of MAME's software lists (XML), each once per game: a game's versions mostly repeat its
 * title. An entry gives its title in Japanese script as an "alt_title"; those in Latin letters are left out. Throws when
 * the text isn't a software list, so an error page never passes for an empty one.
 */
export function readMameList(xml: string): MameTitle[] {
  // Comments hold whole entries that aren't part of the list.
  const text = xml.replace(/<!--[\s\S]*?-->/g, '');
  if (!/<softwarelist\s/.test(text) || !/<\/softwarelist>\s*$/.test(text)) throw new Error("this isn't a whole MAME software list");
  const found = new Map<string, Omit<MameTitle, 'western'>>();
  // Gathered from every version, as the Western one can come before or after the Japanese one.
  const western = new Map<string, Set<string>>();
  for (const [, attributes, body] of text.matchAll(/<software\s([^>]*)>([\s\S]*?)<\/software>/g)) {
    const family = /\bcloneof="([^"]*)"/.exec(attributes!)?.[1] ?? /\bname="([^"]*)"/.exec(attributes!)?.[1];
    if (!family) continue;
    const description = unescapeXml(/<description>([\s\S]*?)<\/description>/.exec(body!)?.[1] ?? '');
    const latin = latinTitle(description);
    for (const name of westernTitles(description)) western.set(family, (western.get(family) ?? new Set()).add(name));
    for (const [, value] of body!.matchAll(/<info\s+name="alt_title"\s+value="([^"]*)"/g)) {
      // "アフターバーナー ~ After Burner (Box)": the box's other title, in Latin letters, gives no key.
      for (const part of unescapeXml(value!).split(' ~ ')) {
        const title = withoutNotes(part);
        const key = japaneseKey(title);
        const id = `${family}\n${key}`;
        if (key && !found.has(id)) found.set(id, { key, title, latin, family });
      }
    }
  }
  return [...found.values()].map((t) => ({ ...t, western: [...(western.get(t.family) ?? [])] }));
}

/** The Japanese titles of games, for finding them on Japanese magazines' pages: downloaded, read and stored. */
export class JapaneseTitleService {
  constructor(
    private readonly db: Db,
    private readonly log: Logger,
    private readonly fetchImpl: FetchLike = (url, init) => fetch(url, init),
  ) {}

  private async download(list: string): Promise<string> {
    const res = await this.fetchImpl(`https://raw.githubusercontent.com/mamedev/mame/${MAME_VERSION}/hash/${list}.xml`, {
      signal: AbortSignal.timeout(120_000),
      headers: { 'User-Agent': `Squirrelcade/${APP_VERSION} (+https://github.com/squirrelcade/squirrelcade; self-hosted game collection app)` },
    });
    if (!res.ok) throw new Error(`the download answered ${res.status}`);
    return res.text();
  }

  /** One console's titles from all its lists. A title that a later list has again under the same short name counts once. */
  private async titlesOf(lists: readonly string[]): Promise<ReturnType<typeof readMameList>> {
    const titles = new Map<string, ReturnType<typeof readMameList>[number]>();
    for (const list of lists) {
      for (const title of readMameList(await this.download(list))) {
        const id = `${title.key}\n${title.family}`;
        if (!titles.has(id)) titles.set(id, title);
      }
    }
    return [...titles.values()];
  }

  /**
   * Downloads MAME's lists for each console whose titles aren't here in this version yet. A console with a list that fails
   * keeps its old titles as they were and is tried again next time. Returns what it did, or null when all were already here.
   */
  async syncMame(): Promise<string | null> {
    let titles = 0;
    let loaded = 0;
    const failed: string[] = [];
    for (const { platform, lists } of MAME_LISTS) {
      const at = and(eq(japaneseTitleSync.source, 'mame'), eq(japaneseTitleSync.platform, platform));
      const last = this.db.select().from(japaneseTitleSync).where(at).get();
      if (last && last.version === MAME_VERSION && last.error === null) continue;
      try {
        const rows = (await this.titlesOf(lists)).map((t) => ({ ...t, western: JSON.stringify(t.western), source: 'mame', platform }));
        if (rows.length === 0) throw new Error('no Japanese titles in the download');
        const done = { syncedAt: new Date().toISOString(), version: MAME_VERSION, titles: rows.length, error: null };
        this.db.transaction((tx) => {
          tx.delete(japaneseTitles).where(and(eq(japaneseTitles.source, 'mame'), eq(japaneseTitles.platform, platform))).run();
          for (let i = 0; i < rows.length; i += 200) tx.insert(japaneseTitles).values(rows.slice(i, i + 200)).run();
          tx.insert(japaneseTitleSync).values({ source: 'mame', platform, ...done }).onConflictDoUpdate({ target: [japaneseTitleSync.source, japaneseTitleSync.platform], set: done }).run();
        });
        titles += rows.length;
        loaded++;
        this.log.info({ context: 'japanese-titles', platform, titles: rows.length }, `MAME's Japanese titles (${platform}) updated: ${rows.length}`);
      } catch (err) {
        // The version and the count stay those of the titles still here.
        const wrong = { syncedAt: new Date().toISOString(), error: err instanceof Error ? err.message : String(err) };
        this.db.insert(japaneseTitleSync).values({ source: 'mame', platform, version: null, titles: 0, ...wrong }).onConflictDoUpdate({ target: [japaneseTitleSync.source, japaneseTitleSync.platform], set: wrong }).run();
        failed.push(platform);
        this.log.warn({ context: 'japanese-titles', platform }, `MAME's Japanese titles (${platform}) failed: ${wrong.error}`);
      }
    }
    if (loaded === 0 && failed.length === 0) return null;
    const said = loaded > 0 ? [`${titles} Japanese titles on ${loaded} ${loaded === 1 ? 'console' : 'consoles'}`] : [];
    if (failed.length > 0) said.push(`failed, so their old titles stay: ${failed.join(', ')}`);
    return said.join('; ');
  }

  /**
   * The daily run: downloads the lists that are missing, then ties every console's titles again, since the games known
   * change between runs. Returns what it did, or null when nothing changed.
   */
  async sync(): Promise<string | null> {
    const downloaded = await this.syncMame();
    let tied = 0;
    let changed = 0;
    for (const { platform } of MAME_LISTS) {
      const done = this.tie(platform);
      tied += done.tied;
      changed += done.changed;
    }
    if (changed === 0) return downloaded;
    const said = `Japanese titles that lead to a game: ${tied}`;
    return downloaded === null ? said : `${downloaded}; ${said}`;
  }

  /** The IGDB games of one console by each of their names, as matchKey has it: a name shared by several leads to them all. */
  private gamesByName(platform: string): Map<string, Set<number>> {
    const games = new Map<string, Set<number>>();
    const add = (igdbId: number, names: readonly string[]) => {
      for (const name of names) {
        const key = matchKey(name);
        if (key) games.set(key, (games.get(key) ?? new Set()).add(igdbId));
      }
    };
    const listed = this.db.select({ igdbId: igdbGames.igdbId, data: igdbGames.data }).from(igdbGames).innerJoin(platforms, eq(platforms.id, igdbGames.platformId)).where(eq(platforms.key, platform)).all();
    for (const { igdbId, data } of listed) {
      const game = JSON.parse(data) as IgdbGame;
      add(igdbId, [game.name, ...game.altNames]);
    }
    for (const { igdbId, title, names } of this.db.select().from(otherReleases).where(eq(otherReleases.platform, platform)).all()) {
      add(igdbId, [title, ...(JSON.parse(names) as string[])]);
    }
    return games;
  }

  /**
   * Ties one console's Japanese titles to its IGDB games by their Latin titles. One counts only when exactly one game has
   * that name; a title that no longer fits just one is untied. Its Western version is tied the same way, by the names it
   * had there, among the games of the console as sold in the West. Returns how many lead to a game by their Latin title,
   * and how many changed in either.
   */
  tie(platform: string): { tied: number; changed: number } {
    const rows = this.db.select().from(japaneseTitles).where(eq(japaneseTitles.platform, platform)).all();
    if (rows.length === 0) return { tied: 0, changed: 0 };
    const games = this.gamesByName(platform);
    const base = regionalConsole(platform)?.base;
    const westernGames = base ? this.gamesByName(base) : games;
    let tied = 0;
    let changed = 0;
    this.db.transaction((tx) => {
      for (const row of rows) {
        const fits = [...(games.get(matchKey(row.latin)) ?? [])];
        const igdbId = fits.length === 1 ? fits[0]! : null;
        if (igdbId !== null) tied++;
        // Several names often lead to one game; names that lead to different ones settle nothing.
        const westernFits = new Set((JSON.parse(row.western) as string[]).flatMap((name) => [...(westernGames.get(matchKey(name)) ?? [])]));
        const westernId = westernFits.size === 1 ? [...westernFits][0]! : null;
        if (igdbId === row.igdbId && westernId === row.westernId) continue;
        changed++;
        tx.update(japaneseTitles)
          .set({ igdbId, westernId })
          .where(and(eq(japaneseTitles.platform, platform), eq(japaneseTitles.key, row.key), eq(japaneseTitles.source, row.source), eq(japaneseTitles.family, row.family)))
          .run();
      }
    });
    return { tied, changed };
  }

  /** Changes when a title is added or dropped, or tied to another game: what was looked through before is out of date. */
  version(): string {
    const { platform, key, igdbId, westernId } = japaneseTitles;
    const rows = this.db.select({ platform, key, igdbId, westernId }).from(japaneseTitles).orderBy(platform, key, igdbId, westernId).all();
    return createHash('sha256').update(JSON.stringify(rows.map((r) => [r.platform, r.key, r.igdbId, r.westernId]))).digest('hex').slice(0, 16);
  }

  /** Every Japanese title with the games it's tied to. Reads whole catalogs: once for a run, not for each issue. */
  titles(): JapaneseTitle[] {
    const loaded = new Map<string, Map<number, TitledGame>>();
    const gamesOf = (platformKey: string): Map<number, TitledGame> => {
      let games = loaded.get(platformKey);
      if (games) return games;
      loaded.set(platformKey, (games = new Map()));
      for (const { igdbId, title, day } of this.db.select().from(otherReleases).where(eq(otherReleases.platform, platformKey)).all()) {
        games.set(igdbId, { platformKey, igdbId, title, day: day || null });
      }
      const listed = this.db.select({ igdbId: igdbGames.igdbId, data: igdbGames.data }).from(igdbGames).innerJoin(platforms, eq(platforms.id, igdbGames.platformId)).where(eq(platforms.key, platformKey)).all();
      for (const { igdbId, data } of listed) {
        const game = JSON.parse(data) as IgdbGame;
        games.set(igdbId, { platformKey, igdbId, title: game.name, day: game.released ?? null });
      }
      return games;
    };
    return this.db.select().from(japaneseTitles).all().map(({ platform, key, title, igdbId, westernId }) => ({
      platformKey: platform,
      key,
      title,
      japanese: (igdbId !== null && gamesOf(platform).get(igdbId)) || null,
      western: (westernId !== null && gamesOf(regionalConsole(platform)?.base ?? platform).get(westernId)) || null,
    }));
  }
}

/** A Japanese title printed on a page, with the games it may be. */
export interface PrintedTitle extends JapaneseFound {
  page: number;
  /** The line of the page's text it's on, from 0. */
  line: number;
  games: WindowTitle[];
}

/** The Japanese titles on a page, line by line; a known title with no game for this issue isn't among them. */
export function japaneseTitlesOn(page: { n: number; text: string }, titles: ReadonlyMap<string, WindowTitle[]>, index: JapaneseIndex): PrintedTitle[] {
  return page.text.split('\n').flatMap((text, line) =>
    findJapaneseTitles(text, index).flatMap((f) => {
      const games = titles.get(f.key) ?? [];
      return games.length ? [{ ...f, page: page.n, line, games }] : [];
    }),
  );
}

/** What's stored of a game found on a page. */
export type PageMention = Omit<SpotMention, 'evidence' | 'on'>;

/** How sure a Japanese title is: one game and no doubt about the words, or anything less. */
const SURE = 0.95;
const UNSURE = 0.7;
/** A key shorter than this is often an everyday word: sure only in title quotes or alone on its line. */
const SHORT_KEY = 6;

/** The box around a line of a page's text, from its words; around the whole page when they don't match up. */
function lineBox(page: SpotPage, line: number): PageMention['box'] {
  const solid = (text: string) => text.replace(/\s+/g, '');
  const lines = page.text.split('\n').map(solid);
  const words = page.words.map((w) => ({ text: solid(w.text), box: w.box }));
  const all = words.map((w) => w.text).join('');
  const wanted = lines[line]!;
  // A second read adds words out of the lines' order, so the line is looked for when it isn't where it should be.
  const before = lines.slice(0, line).join('').length;
  const start = all.startsWith(wanted, before) ? before : all.indexOf(wanted);
  let at = 0;
  const on = words.filter((w) => {
    const from = at;
    at += w.text.length;
    return start >= 0 && from < start + wanted.length && at > start;
  });
  const boxes = (on.length ? on : words).map((w) => w.box);
  if (!boxes.length) return [0, 0, 0, 0];
  const side = (n: number, pick: (...of: number[]) => number) => pick(...boxes.map((b) => b[n]!));
  return [side(0, Math.min), side(1, Math.min), side(2, Math.max), side(3, Math.max)];
}

/**
 * The games a page's Japanese titles stand for, linked or asked about: the Japanese console's version, and the
 * Western one too when it goes by another name. A title that may be several games is settled by the consoles the page
 * names, or else asked about. The owner's rules come first, as for every other title.
 */
export function japaneseMentions(page: SpotPage, printed: readonly PrintedTitle[], { magazine, linkAt, askAt, rules }: { magazine: string; linkAt: number; askAt: number; rules: ReadonlyMap<string, string> }): PageMention[] {
  const found = new Map<string, PageMention>();
  const consoles = platformsIn(page.text.replace(/\n+/g, ', '));
  const lines = page.text.split('\n');
  for (const p of printed) {
    const rule = rules.get(`${p.key}|${magazine}`) ?? rules.get(`${p.key}|*`);
    if (rule === 'not') continue;
    const versions = (g: WindowTitle) => [g.japanese, g.western].filter((v) => v !== null);
    const id = (v: { platformKey: string; title: string }) => `${v.platformKey}|${v.title}`;
    const chosen = rule?.startsWith('game:') ? rule.slice('game:'.length) : null;
    const refused = rule?.startsWith('notgame:') ? rule.slice('notgame:'.length) : null;

    let games: { platformKey: string; title: string }[];
    let confidence: number;
    if (chosen) {
      const own = p.games.find((g) => versions(g).some((v) => id(v) === chosen));
      const bar = chosen.indexOf('|');
      games = own ? versions(own) : [{ platformKey: chosen.slice(0, bar), title: chosen.slice(bar + 1) }];
      confidence = 1;
    } else {
      const named = p.games.filter((g) => [g, ...versions(g)].some((v) => consoles.includes(v.platformKey)));
      const may = p.games.length > 1 && named.length === 1 ? named : p.games;
      const line = lines[p.line]!;
      const clear = p.key.length >= SHORT_KEY || japaneseKey(line) === p.key || [...line.matchAll(/[『「]([^』」]+)[』」]/g)].some((m) => japaneseKey(m[1]!) === p.key);
      games = may.flatMap(versions).filter((v) => id(v) !== refused);
      confidence = may.length === 1 && !may[0]!.ask && !p.joined && clear ? SURE : UNSURE;
    }
    if (confidence < askAt) continue;

    const state = confidence >= linkAt && confidence >= SURE ? 'linked' : 'suggested';
    const box = lineBox(page, p.line);
    for (const { platformKey, title } of games) {
      const key = matchKey(baseTitle(title));
      const had = found.get(key);
      if (had && (had.state === 'linked' || state === 'suggested')) continue;
      found.set(key, { page: page.n, platformKey, title, printed: p.games[0]!.title, confidence, box, state, kind: null, score: null, consoles });
    }
  }
  return [...found.values()];
}
