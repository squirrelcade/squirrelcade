import { answerKeys, baseTitle, consolesAgainst, findJapaneseTitles, japaneseConsoles, japaneseKey, matchKey, ownersAnswer, platformsIn, printedKey, regionalConsole, type IgdbGame, type JapaneseFound, type JapaneseIndex, type SpotMention, type SpotPage } from '@squirrelcade/core';
import { createHash } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Logger } from 'pino';
import type { Db } from './db/index.js';
import { igdbGames, japaneseTitles, japaneseTitleSync, otherReleases, platforms } from './db/schema.js';
import { APP_VERSION } from './env.js';
import type { FetchLike } from './igdb.js';
import { WIKIDATA_CONSOLES } from './wikidataConsoles.js';
import { readWikidataTitles } from './wikidataTitles.js';

/**
 * The release of MAME whose software lists are read. Pinned, so every install gets the same lists and a change in them
 * is looked at before it arrives: to move on, change this, and each server downloads them again.
 */
export const MAME_VERSION = 'mame0289';

/** Which question Wikidata was asked. Raise it when the question or its reading changes, and each server asks again. */
export const WIKIDATA_VERSION = '3';

/** Wikidata grows all the time, so a console's titles are asked for again after this long. */
const WIKIDATA_FRESH_MS = 30 * 86_400_000;

/** How the sources are put together. Raise it when that changes, and the pages are matched again. */
const MERGE_VERSION = 14;

/** The games of one console with their Japanese names, IGDB numbers and kinds, asked of Wikidata by the console's items there. */
const wikidataQuestion = (items: readonly string[]): string =>
  `SELECT ?g ?t ?n ?s ?k WHERE{VALUES ?p{${items.map((q) => `wd:${q}`).join(' ')}} ?g wdt:P400 ?p. ` +
  '{?g rdfs:label ?t}UNION{?g skos:altLabel ?t}UNION{?g wdt:P1476 ?t}UNION{?g wdt:P1705 ?t} FILTER(lang(?t) IN("ja","mul")) ' +
  'OPTIONAL{?g p:P5794 ?st. ?st ps:P5794 ?s. OPTIONAL{?st pq:P9043 ?n}} OPTIONAL{?g wdt:P31 ?k}}';

/** Wikidata turned the server away for now: the consoles left wait for the next run. */
class AskedToWait extends Error {}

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
  /** The Western version's day, when this console has no list of its own and the game comes from the Western console's. */
  westernDay?: string;
}

/** A Japanese title as text is searched for it (its key), with its Japanese game and that game's Western version. */
export interface JapaneseTitle {
  platformKey: string;
  key: string;
  title: string;
  japanese: TitledGame | null;
  western: TitledGame | null;
  /** Doubtful: a match is asked about, never linked by itself. */
  askOnly?: boolean;
}

/** A Japanese title whose game suits an issue. `ask` when that can't be told from the dates alone. */
export interface WindowTitle extends JapaneseTitle {
  ask: boolean;
  /** Consoles the title is also listed on, with no game known there that suits the issue. */
  untied?: string[];
}

/**
 * The Japanese titles to look for in an issue, by key: `japaneseIndex(found.keys())` finds them in its text. A title counts
 * when its Japanese game came out within the issue's dates (from spotWindow), and its Western version comes with it
 * whatever its date. When only the Western version has a date, a later one is asked about, since the Japanese game may
 * have come first; an earlier one is left out.
 *
 * Every title's key is there. One that leads to no game for this issue has an empty list, so a known sequel's name isn't
 * taken for the shorter title it starts with. The consoles a title is listed on without a known game go with its others,
 * as do those whose game has no date.
 */
export function japaneseTitlesIn(
  titles: readonly JapaneseTitle[],
  window: { from: string; to: string; keep: (platformKey: string) => boolean },
): Map<string, WindowTitle[]> {
  const found = new Map<string, WindowTitle[]>();
  const untied = new Map<string, Set<string>>();
  const unknownOn = (title: JapaneseTitle) => void untied.set(title.key, (untied.get(title.key) ?? new Set()).add(title.platformKey));
  for (const title of titles) {
    let fits = found.get(title.key);
    if (!fits) found.set(title.key, (fits = []));
    if (!title.japanese && !title.western) {
      unknownOn(title);
      continue;
    }
    if (!window.keep(title.platformKey)) continue;
    const japaneseDay = title.japanese?.day ?? null;
    const day = japaneseDay ?? title.japanese?.westernDay ?? title.western?.day ?? null;
    if (day === null) unknownOn(title);
    if (day === null || day < window.from) continue;
    const later = day > window.to;
    if (later && japaneseDay !== null) continue;
    // Several entries of a list, such as a reissue's, often lead to one game.
    const ask = later || !!title.askOnly;
    const same = fits.find(
      (f) => f.platformKey === title.platformKey && f.japanese?.igdbId === title.japanese?.igdbId && f.western?.igdbId === title.western?.igdbId,
    );
    if (!same) fits.push({ ...title, ask });
    else if (!ask) same.ask = false;
  }
  for (const [key, consoles] of untied) for (const fit of found.get(key)!) fit.untied = [...consoles];
  return found;
}

/** A name with its sequel number, then a subtitle set apart from it ("ポピュラスII TRIALS OF THE OLYMPIAN GODS"). */
const NUMBERED_NAME = /^(.*[^\d\s.](?:\d{1,2}|(?<![A-Za-z])[IVX]+(?!-\S)))(?:\s+|\s*[~〜:\-–—―−「『(\[])(.*[\p{L}\p{N}].*)$/u;

/** Not a subtitle but another edition of the game: the name alone is the plain one's. */
const EDITION = /版|^\W*(?:vol|plus|special|best|dx|プラス|スペシャル|ベスト|デラックス|パック|エディション)|edition|エディション/iu;

/** A key whose number may not say which game of a series it is: a year ("'95"), two games in one ("1&2"), or a part's or a volume's number. */
const LOOSE_NUMBER = /(?:\d\.?|エピソド|シズン|episode|season|file|vol)\d$/u;

/**
 * Shorter spellings that magazines print of the listed titles: a numbered title without its subtitle. A spelling that is
 * itself a listed title, on any console, is never added. It can be linked only when it's long enough, leads to one game
 * and its number says which; otherwise it asks.
 */
export function otherSpellings(titles: readonly JapaneseTitle[]): JapaneseTitle[] {
  const listed = new Set(titles.map((t) => t.key));
  const found = new Map<string, { of: JapaneseTitle; title: string; sure: boolean }[]>();
  for (const of of titles) {
    const [, title, subtitle] = NUMBERED_NAME.exec(of.title.normalize('NFKC').trim()) ?? [];
    if (!title || !subtitle) continue;
    const key = japaneseKey(title);
    if (key.length < SHORTEST_SPELLING || listed.has(key)) continue;
    const spelled = { of, title, sure: !of.askOnly && key.length >= SHORT_KEY && !EDITION.test(subtitle) && !LOOSE_NUMBER.test(key) };
    const others = found.get(key);
    if (others) others.push(spelled);
    else found.set(key, [spelled]);
  }
  return [...found].flatMap(([key, spelled]) => {
    const games = new Set(spelled.map(({ of }) => of.japanese?.igdbId ?? of.western?.igdbId ?? of.key));
    const sure = spelled.every((s) => s.sure) && (games.size === 1 || new Set(spelled.map((s) => s.of.key)).size === 1);
    return spelled.map(({ of, title }) => ({ ...of, key, title, ...(sure ? {} : { askOnly: true }) }));
  });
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

/** Whether two titles' keys are too unlike to be spellings of one title: other numbers, or under 80% of their characters shared in order. */
function clearlyDiffer(a: string, b: string): boolean {
  if ((a.match(/\d+/g) ?? []).join() !== (b.match(/\d+/g) ?? []).join()) return true;
  let shared = new Array<number>(b.length + 1).fill(0);
  for (const char of a) {
    const next = [0];
    for (let i = 0; i < b.length; i++) next.push(char === b[i] ? shared[i]! + 1 : Math.max(shared[i + 1]!, next[i]!));
    shared = next;
  }
  return (2 * shared[b.length]!) / (a.length + b.length) < 0.8;
}

/** Whether a title has a number in it, in digits (full-width ones too) or Roman numerals. */
const numbered = (title: string) => /\d|(?<![A-Za-z])[IVX]+(?![A-Za-z])/.test(title.normalize('NFKC'));

/** A game's name as matchKey has it, but with a year at its end kept apart from a plain number: "2010" isn't a tenth game. */
const yearKey = (name: string) => matchKey(name.replace(/\b(?:19(?=[7-9]\d\b)|20(?=[0-3]\d\b))(?=\d\d\D*$)/, 'year'));

/** Whether a title's number is the short form of a year: "'98", "08", or one too high for a sequel. */
const printsYear = (title: string, number: string) =>
  /^(?:0|[7-9]\d)/.test(number) || (/^\d\d/.test(number) && new RegExp(`['’‘\`\u0301′]${number.slice(0, 2)}(?!\\d)`).test(title.normalize('NFKC')));

/** How each katakana sounds, a consonant and a vowel. */
const KANA_SOUNDS = new Map<string, string>();
for (const [consonant, kana, vowels] of [
  ['', 'アイウエオ'], ['k', 'カキクケコ'], ['g', 'ガギグゲゴ'], ['s', 'サシスセソ'], ['z', 'ザジズゼゾ'], ['t', 'タチツテト'], ['d', 'ダヂヅデド'],
  ['n', 'ナニヌネノ'], ['h', 'ハヒフヘホ'], ['b', 'バビブベボ'], ['p', 'パピプペポ'], ['m', 'マミムメモ'], ['y', 'ヤユヨ', 'auo'], ['r', 'ラリルレロ'],
  ['', 'ァィゥェォ'], ['y', 'ャュョ', 'auo'], ['f', 'フ', 'u'], ['b', 'ヴ', 'u'], ['w', 'ワ', 'a'], ['', 'ヲ', 'o'], ['n', 'ン', ' '],
] as const) {
  [...kana].forEach((char, i) => KANA_SOUNDS.set(char, `${consonant}${(vowels ?? 'aiueo')[i]}`.trim()));
}

/**
 * The consonants of a Japanese title sounded out, for comparing with latinSound: "ストリート" is "strt". Empty for a title
 * with kanji (it isn't a foreign name spelled out) or without kana.
 */
function japaneseSound(title: string): string {
  const kana = title.normalize('NFKC').replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96));
  if (/\p{Script=Han}/u.test(kana) || !/[ァ-ヴ]/.test(kana)) return '';
  return kana
    .replace(/[ァ-ヴ]/g, (c) => KANA_SOUNDS.get(c) ?? '')
    .replace(/ー/g, '').replace(/・/g, ' ')
    .toLowerCase()
    .replace(/n(?=[bpm])/g, 'm')
    .replace(/[aiueoywh'\W\d]/g, '')
    .replace(/(.)\1+/g, '$1');
}

/** The consonants of a Latin name as Japanese would sound them (l as r, v as b, no r before a consonant). Empty for a name in other letters. */
function latinSound(name: string): string {
  if (!/^[\x00-\u024f’–—]+$/.test(name)) return '';
  return name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(ii|iii|iv|vi|vii|viii|ix)\b/g, '')
    .replace(/[^a-z ]/g, '')
    .replace(/ph/g, 'f').replace(/tch|ch/g, 't').replace(/sh|th/g, 's').replace(/tion|sion/g, 'sn').replace(/ck/g, 'k')
    .replace(/dge|g(?=[eiy])|j/g, 'z').replace(/x/g, 'ks').replace(/qu|q/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k')
    .replace(/r(?![aeiouy])/g, '').replace(/l/g, 'r').replace(/v/g, 'b').replace(/n(?=[bpm])/g, 'm')
    .replace(/[aeiouywh ]/g, '')
    .replace(/(.)\1+/g, '$1');
}

/** The numbers in a title's or a name's key, in order. */
const numbersIn = (key: string) => (key.match(/\d+/g) ?? []).join('.');

/** Consonants that are easily taken for each other, and how far apart they count as (others: 1). */
const CLOSE_SOUNDS: Record<string, number> = { sz: 0.3, st: 0.5, dt: 0.5, dz: 0.5, fh: 0.3, mn: 0.4, bf: 0.5, gk: 0.5, bp: 0.5 };

/** What swapping one sound for another costs, by the two letters' character codes (sounds are plain ASCII): 0 for the same, 1 for nothing alike. */
const SWAP_COSTS = (() => {
  const costs = new Float64Array(128 * 128).fill(1);
  for (let code = 0; code < 128; code++) costs[code * 128 + code] = 0;
  for (const [pair, cost] of Object.entries(CLOSE_SOUNDS)) {
    const [a, b] = [pair.charCodeAt(0), pair.charCodeAt(1)];
    costs[a * 128 + b] = costs[b * 128 + a] = cost;
  }
  return costs;
})();

/**
 * Whether a Latin name sounds within SOUND_GAP of a Japanese title. An r only the name has counts less.
 * Runs for thousands of names a title, so it stops at the first row already too far: a row's lowest cost never falls.
 */
function soundsClose(japanese: string, latin: string): boolean {
  const longer = Math.max(japanese.length, latin.length);
  let costs = Array.from({ length: latin.length + 1 }, (_, i) => i);
  let next = new Array<number>(latin.length + 1).fill(0);
  for (let i = 1; i <= japanese.length; i++) {
    const row = japanese.charCodeAt(i - 1) * 128;
    let lowest = (next[0] = i);
    for (let j = 1; j <= latin.length; j++) {
      const code = latin.charCodeAt(j - 1);
      const cost = Math.min(costs[j]! + 1, next[j - 1]! + (code === 114 /* r */ ? 0.6 : 1), costs[j - 1]! + SWAP_COSTS[row + code]!);
      next[j] = cost;
      if (cost < lowest) lowest = cost;
    }
    if (lowest / longer >= SOUND_GAP) return false;
    [costs, next] = [next, costs];
  }
  return costs[latin.length]! / longer < SOUND_GAP;
}

/** Shorter sounds than this fit too many games to say anything. */
const SOUND_LENGTH = 5;
/** Another game's name this close to a title's sound makes the title ambiguous. */
const SOUND_GAP = 0.1;

/**
 * The games a Japanese title sounds like, by its spelling alone: those whose name has exactly its consonants and numbers
 * and, once there is one, any other that comes close. `sounds` has the console's names by their numbers.
 */
function gamesSounding(title: string, key: string, sounds: Map<string, Map<string, Set<number>>>): Set<number> {
  const sound = japaneseSound(title);
  const names = sound.length < SOUND_LENGTH ? undefined : sounds.get(numbersIn(key));
  const found = new Set(names?.get(sound));
  if (!names || found.size === 0) return found;
  for (const [name, ids] of names) {
    const longer = Math.max(name.length, sound.length);
    if (Math.abs(name.length - sound.length) > SOUND_GAP * longer || !soundsClose(sound, name)) continue;
    for (const id of ids) found.add(id);
  }
  return found;
}

/** One IGDB game and all its names. */
interface GameNames {
  igdbId: number;
  names: string[];
}

/** Games by each of their names, as `toKey` has it: a name shared by several leads to them all. */
function gamesByName(games: readonly GameNames[], toKey: (name: string) => string): Map<string, Set<number>> {
  const byName = new Map<string, Set<number>>();
  for (const { igdbId, names } of games) {
    for (const name of names) {
      const key = toKey(name);
      if (key) byName.set(key, (byName.get(key) ?? new Set()).add(igdbId));
    }
  }
  return byName;
}

/**
 * Games by how their names sound, under the numbers in them (see gamesSounding). Only the names with the numbers of one of
 * `titles`, since sounding out a name is slow and the others can't be what a title says.
 */
function gamesBySound(games: readonly GameNames[], titles: readonly { title: string; key: string }[]): Map<string, Map<string, Set<number>>> {
  const sounds = new Map<string, Map<string, Set<number>>>();
  for (const { title, key } of titles) {
    if (japaneseSound(title).length >= SOUND_LENGTH) sounds.set(numbersIn(key), new Map());
  }
  if (sounds.size === 0) return sounds;
  for (const { igdbId, names } of games) {
    for (const name of names) {
      const bySound = sounds.get(numbersIn(matchKey(name)));
      const sound = bySound ? latinSound(name) : '';
      if (bySound && sound.length >= SOUND_LENGTH - 1) bySound.set(sound, (bySound.get(sound) ?? new Set()).add(igdbId));
    }
  }
  return sounds;
}

type TitleRow = typeof japaneseTitles.$inferSelect;
/** A title being tied: its new ties, beside the ones in use until they're written. */
type TyingRow = TitleRow & { was: Pick<TitleRow, 'igdbId' | 'westernId' | 'relatedId' | 'askOnly'> };

/** Each series' Latin names (as matchKey has them, without the number) by its Japanese name, with the titles they came from. */
type SeriesNames = Map<string, Map<string, Set<string>>>;
type Tied = { tied: number; changed: number };

/** The Japanese titles of games, for finding them on Japanese magazines' pages: downloaded, read and stored. */
export class JapaneseTitleService {
  constructor(
    private readonly db: Db,
    private readonly log: Logger,
    private readonly fetchImpl: FetchLike = (url, init) => fetch(url, init),
    /** The network for Wikidata; null leaves Wikidata out. */
    private readonly wikidataFetch: FetchLike | null = (url, init) => fetch(url, init),
    /** The wait between two questions to Wikidata, which is shared by everyone. */
    private readonly pauseMs = 5_000,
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

  /** What the last download of a console's titles from one source left, if there was one. */
  private lastSync(source: string, platform: string) {
    return this.db
      .select()
      .from(japaneseTitleSync)
      .where(and(eq(japaneseTitleSync.source, source), eq(japaneseTitleSync.platform, platform)))
      .get();
  }

  /** Puts a console's new titles from one source in place of its old ones from there. One that was here keeps its ties until they're worked out again. */
  private store(source: string, platform: string, version: string, titles: readonly Omit<typeof japaneseTitles.$inferInsert, 'source' | 'platform'>[]): number {
    if (titles.length === 0) throw new Error('no Japanese titles in the download');
    const old = this.db.select().from(japaneseTitles).where(and(eq(japaneseTitles.source, source), eq(japaneseTitles.platform, platform))).all();
    const before = new Map(old.map((t) => [`${t.key}\n${t.family}`, t]));
    const rows = titles.map((t) => {
      const was = before.get(`${t.key}\n${t.family}`);
      return { ...t, source, platform, igdbId: was?.igdbId ?? null, westernId: was?.westernId ?? null, relatedId: was?.relatedId ?? null, askOnly: was?.askOnly ?? false };
    });
    const done = { syncedAt: new Date().toISOString(), version, titles: rows.length, error: null };
    this.db.transaction((tx) => {
      tx.delete(japaneseTitles).where(and(eq(japaneseTitles.source, source), eq(japaneseTitles.platform, platform))).run();
      for (let i = 0; i < rows.length; i += 200) tx.insert(japaneseTitles).values(rows.slice(i, i + 200)).run();
      tx.insert(japaneseTitleSync).values({ source, platform, ...done }).onConflictDoUpdate({ target: [japaneseTitleSync.source, japaneseTitleSync.platform], set: done }).run();
    });
    return rows.length;
  }

  /** Notes that a console's download failed. The version and the count stay those of the titles still here. */
  private noteFailure(source: string, platform: string, err: unknown): string {
    const wrong = { syncedAt: new Date().toISOString(), error: err instanceof Error ? err.message : String(err) };
    this.db.insert(japaneseTitleSync).values({ source, platform, version: null, titles: 0, ...wrong }).onConflictDoUpdate({ target: [japaneseTitleSync.source, japaneseTitleSync.platform], set: wrong }).run();
    return wrong.error;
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
      const last = this.lastSync('mame', platform);
      if (last && last.version === MAME_VERSION && last.error === null) continue;
      try {
        const count = this.store('mame', platform, MAME_VERSION, (await this.titlesOf(lists)).map((t) => ({ ...t, western: JSON.stringify(t.western) })));
        titles += count;
        loaded++;
        this.log.info({ context: 'japanese-titles', platform, titles: count }, `MAME's Japanese titles (${platform}) updated: ${count}`);
      } catch (err) {
        const wrong = this.noteFailure('mame', platform, err);
        failed.push(platform);
        this.log.warn({ context: 'japanese-titles', platform }, `MAME's Japanese titles (${platform}) failed: ${wrong}`);
      }
    }
    if (loaded === 0 && failed.length === 0) return null;
    const said = loaded > 0 ? [`${titles} Japanese titles on ${loaded} ${loaded === 1 ? 'console' : 'consoles'}`] : [];
    if (failed.length > 0) said.push(`failed, so their old titles stay: ${failed.join(', ')}`);
    return said.join('; ');
  }

  private async askWikidata(fetchImpl: FetchLike, items: readonly string[]): Promise<string> {
    const res = await fetchImpl(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(wikidataQuestion(items))}`, {
      signal: AbortSignal.timeout(120_000),
      headers: { 'User-Agent': 'game-title-check/1.0', Accept: 'application/sparql-results+json' },
    });
    if (res.status === 429 || res.status === 403) throw new AskedToWait(`Wikidata answered ${res.status}`);
    if (!res.ok) throw new Error(`Wikidata answered ${res.status}`);
    return res.text();
  }

  /**
   * Asks Wikidata for each console's titles that aren't here yet or are a month old, one console at a time with a pause
   * between. One that fails keeps its old titles and is tried again next time; when Wikidata turns the server away, the
   * rest wait for the next run. Returns what it did, or null when there was nothing to ask.
   */
  async syncWikidata(): Promise<string | null> {
    if (this.wikidataFetch === null) return null;
    let titles = 0;
    let loaded = 0;
    let asked = 0;
    let waiting = false;
    const failed: string[] = [];
    for (const { platform, items } of WIKIDATA_CONSOLES) {
      const last = this.lastSync('wikidata', platform);
      if (last && last.version === WIKIDATA_VERSION && last.error === null && Date.now() - Date.parse(last.syncedAt) < WIKIDATA_FRESH_MS) continue;
      if (asked++ > 0) await new Promise((done) => setTimeout(done, this.pauseMs));
      try {
        const found = readWikidataTitles(await this.askWikidata(this.wikidataFetch, items));
        const count = this.store('wikidata', platform, WIKIDATA_VERSION, found.map(({ key, title, latin, item, igdbId, series }) => ({ key, title, family: item, latin: latin[0] ?? '', western: JSON.stringify(latin), givenId: igdbId, series })));
        titles += count;
        loaded++;
        this.log.info({ context: 'japanese-titles', platform, titles: count }, `Wikidata's Japanese titles (${platform}) updated: ${count}`);
      } catch (err) {
        if (err instanceof AskedToWait) {
          waiting = true;
          this.log.warn({ context: 'japanese-titles', platform }, `Wikidata's Japanese titles stopped at ${platform}: ${err.message}`);
          break;
        }
        const wrong = this.noteFailure('wikidata', platform, err);
        failed.push(platform);
        this.log.warn({ context: 'japanese-titles', platform }, `Wikidata's Japanese titles (${platform}) failed: ${wrong}`);
      }
    }
    if (asked === 0) return null;
    const said = loaded > 0 ? [`${titles} Japanese titles from Wikidata on ${loaded} ${loaded === 1 ? 'console' : 'consoles'}`] : [];
    if (failed.length > 0) said.push(`Wikidata failed, so their old titles stay: ${failed.join(', ')}`);
    if (waiting) said.push('Wikidata asked to wait, so the rest are for the next run');
    return said.join('; ');
  }

  /**
   * The daily run: downloads the titles that are missing, then ties every console's titles again, since the games known
   * change between runs. Waiting requests get a turn between consoles; until a console is written, its old ties stay
   * in use. Returns what it did, or null when nothing changed.
   */
  async sync(): Promise<string | null> {
    const downloaded = [await this.syncMame(), await this.syncWikidata()].filter((said) => said !== null).join('; ') || null;
    const work = this.tying([...new Set([...MAME_LISTS, ...WIKIDATA_CONSOLES].map((c) => c.platform))]);
    let step = work.next();
    while (!step.done) {
      await new Promise((resolve) => setImmediate(resolve));
      step = work.next();
    }
    const { tied, changed } = step.value;
    if (changed === 0) return downloaded;
    const said = `Japanese titles that lead to a game: ${tied}`;
    return downloaded === null ? said : `${downloaded}; ${said}`;
  }

  /**
   * The console whose IGDB games stand for this one's: its own or, for a console sold under another name in the West
   * (the Famicom) that has no list of its own yet, the Western one's.
   */
  private listFor(platform: string): string {
    const base = regionalConsole(platform)?.base;
    if (!base) return platform;
    const listed = this.db.select({ igdbId: igdbGames.igdbId }).from(igdbGames).innerJoin(platforms, eq(platforms.id, igdbGames.platformId)).where(eq(platforms.key, platform)).limit(1).get()
      ?? this.db.select({ igdbId: otherReleases.igdbId }).from(otherReleases).where(eq(otherReleases.platform, platform)).limit(1).get();
    return listed ? platform : base;
  }

  /** The IGDB games of one console with all their names. Reading them is slow: do it once for all the ways they're looked up. */
  private namesOf(platform: string): GameNames[] {
    const list = this.listFor(platform);
    const listed = this.db.select({ igdbId: igdbGames.igdbId, data: igdbGames.data }).from(igdbGames).innerJoin(platforms, eq(platforms.id, igdbGames.platformId)).where(eq(platforms.key, list)).all();
    const others = this.db.select().from(otherReleases).where(eq(otherReleases.platform, list)).all();
    return [
      ...listed.map(({ igdbId, data }) => {
        const game = JSON.parse(data) as IgdbGame;
        return { igdbId, names: [game.name, ...game.altNames] };
      }),
      ...others.map(({ igdbId, title, names }) => ({ igdbId, names: [title, ...(JSON.parse(names) as string[])] })),
    ];
  }

  /** The IGDB numbers of one console's games. */
  private gameIds(platform: string): Set<number> {
    const list = this.listFor(platform);
    const listed = this.db.select({ igdbId: igdbGames.igdbId }).from(igdbGames).innerJoin(platforms, eq(platforms.id, igdbGames.platformId)).where(eq(platforms.key, list)).all();
    const others = this.db.select({ igdbId: otherReleases.igdbId }).from(otherReleases).where(eq(otherReleases.platform, list)).all();
    return new Set([...listed, ...others].map((g) => g.igdbId));
  }

  /** Ties one console's Japanese titles to its IGDB games. Returns how many lead to a game, and how many changed. */
  tie(platform: string): Tied {
    const work = this.tying([platform]);
    let step = work.next();
    while (!step.done) step = work.next();
    return step.value;
  }

  /**
   * Ties these consoles' titles, stopping after each console. All of it is worked out in memory first, every console by
   * its sources before any title follows another console's; then each console's changes are written at once.
   */
  private *tying(consoles: readonly string[]): Generator<void, Tied, void> {
    const all = new Map<string, TyingRow[]>();
    for (const platform of new Set([...this.consoles(), ...consoles])) {
      const rows = this.db.select().from(japaneseTitles).where(eq(japaneseTitles.platform, platform)).all();
      all.set(platform, rows.map((r) => ({ ...r, was: { igdbId: r.igdbId, westernId: r.westernId, relatedId: r.relatedId, askOnly: r.askOnly } })));
    }
    let tied = 0;
    for (const platform of consoles) {
      tied += this.tieBySources(platform, all.get(platform)!);
      yield;
    }
    const elsewhere = this.tiedBySources(all);
    const series = this.seriesNames(elsewhere);
    yield;
    for (const platform of consoles) {
      tied += this.tieRelated(platform, all.get(platform)!, elsewhere, series);
      yield;
    }
    let changed = 0;
    for (const platform of consoles) {
      const rows = all.get(platform)!.filter((r) => r.igdbId !== r.was.igdbId || r.westernId !== r.was.westernId || r.relatedId !== r.was.relatedId || r.askOnly !== r.was.askOnly);
      if (rows.length === 0) continue;
      changed += rows.length;
      this.db.transaction((tx) => {
        for (const { igdbId, westernId, relatedId, askOnly, key, source, family } of rows) {
          tx.update(japaneseTitles).set({ igdbId, westernId, relatedId, askOnly })
            .where(and(eq(japaneseTitles.platform, platform), eq(japaneseTitles.key, key), eq(japaneseTitles.source, source), eq(japaneseTitles.family, family))).run();
        }
      });
      yield;
    }
    return { tied, changed };
  }

  /**
   * What the sources say. MAME's titles go by their Latin titles; Wikidata's by the IGDB number it gives (one that isn't
   * among this console's games leads nowhere) or, without a number, by their Latin names. Names count only when they all
   * lead to one game; a title that no longer fits just one is untied. A console with no list of its own goes by its
   * Western console's (listFor). The Western version is tied by the names it had
   * there, among the games of the console as sold in the West. Returns how many lead to a game, the Western one aside.
   */
  private tieBySources(platform: string, rows: TyingRow[]): number {
    if (rows.length === 0) return 0;
    const ids = this.gameIds(platform);
    const byName = gamesByName(this.namesOf(platform), matchKey);
    const base = regionalConsole(platform)?.base;
    const westernGames = base ? gamesByName(this.namesOf(base), matchKey) : byName;
    // Several names often lead to one game; names that lead to different ones settle nothing.
    const only = (games: Map<string, Set<number>>, names: readonly string[]): number | null => {
      const fits = new Set(names.flatMap((name) => [...(games.get(matchKey(name)) ?? [])]));
      return fits.size === 1 ? [...fits][0]! : null;
    };
    let tied = 0;
    for (const row of rows) {
      const names = JSON.parse(row.western) as string[];
      // A series' title may be on any of its games, so its tie is only good enough to ask about.
      row.askOnly = row.series;
      if (row.source === 'mame') row.igdbId = only(byName, [row.latin]);
      else if (row.givenId !== null) row.igdbId = ids.has(row.givenId) ? row.givenId : null;
      else row.igdbId = only(byName, names);
      row.westernId = only(westernGames, names);
      if (row.igdbId !== null) tied++;
    }
    return tied;
  }

  /**
   * The titles neither source leads anywhere, by the Japanese title itself: IGDB has it among one game's other names, or
   * a source ties the same title on another console to a game that's out on this one too, or it's a numbered title in a
   * series known from its other titles, and a game here has the series' name and that number. Only a title without a Latin
   * name or an IGDB number, and only when all of that gives exactly one game. Kept apart from what the sources say, so it
   * never outranks them, and worked out anew each time, so it goes when what it came from does. Runs after both.
   *
   * A title none of that says anything about goes by its spelling: sounded out, it's exactly one game's name. Names that
   * sound alike aren't always one game, so that tie only asks. A tie from the rest only asks too when the spelling says
   * something and it's only other games.
   */
  private tieRelated(platform: string, rows: TyingRow[], elsewhere: Map<string, { platform: string; igdbId: number }[]>, series: SeriesNames): number {
    const known = new Set(rows.filter((r) => r.igdbId !== null || r.westernId !== null || r.givenId !== null || r.latin !== '').map((r) => r.key));
    if (rows.every((r) => known.has(r.key) && r.relatedId === null)) return 0;
    const all = this.namesOf(platform);
    const games = gamesByName(all, japaneseKey);
    const here = this.gameIds(platform);
    let byName: Map<string, Set<number>> | undefined;
    for (const key of new Set(rows.map((r) => r.key))) {
      if (known.has(key)) continue;
      for (const other of elsewhere.get(key) ?? []) {
        if (other.platform !== platform && here.has(other.igdbId)) games.set(key, (games.get(key) ?? new Set()).add(other.igdbId));
      }
      // Letters after the number (a "2G") have to be in the game's name too; Japanese words there settle nothing.
      const [, stem, rest] = /^(.*[^\d\0])(\d{1,2}[a-z]*)$/s.exec(key) ?? [];
      const named = series.get(stem ?? '');
      if (!named || rest === undefined) continue;
      const numbers = rows.some((r) => r.key === key && printsYear(r.title, rest)) ? [rest, `year${rest}`] : [rest];
      for (const [name, from] of named) {
        // A title doesn't vouch for itself: the series is known from another of its titles.
        if (from.size === 1 && from.has(key)) continue;
        byName ??= gamesByName(all, yearKey);
        for (const number of numbers) {
          for (const igdbId of byName.get(`${name}${number}`) ?? []) games.set(key, (games.get(key) ?? new Set()).add(igdbId));
        }
      }
    }
    for (const row of rows) row.relatedId = null;
    const open = rows.filter((r) => !known.has(r.key) && (games.get(r.key)?.size ?? 1) === 1);
    const sounds = gamesBySound(all, open);
    let tied = 0;
    for (const row of open) {
      const named = games.get(row.key);
      const sounding = gamesSounding(row.title, row.key, sounds);
      const fits = named ?? sounding;
      if (fits.size !== 1) continue;
      row.relatedId = [...fits][0]!;
      row.askOnly = row.series || !named || (sounding.size > 0 && !sounding.has(row.relatedId));
      tied++;
    }
    return tied;
  }

  /**
   * The games the sources tie titles to, by title. Never a related or an ask-only tie, so none is passed on, and never one
   * whose title has a number none of its own names has: that's a sequel's title on the first game's entry.
   */
  private tiedBySources(all: Map<string, TyingRow[]>): Map<string, { platform: string; igdbId: number }[]> {
    const byKey = new Map<string, { platform: string; igdbId: number }[]>();
    for (const [platform, rows] of all) {
      for (const { key, igdbId, title, latin, western, askOnly } of rows) {
        if (igdbId === null || askOnly) continue;
        const names = [latin, ...(JSON.parse(western) as string[])].filter((name) => name !== '');
        if (names.length > 0 && numbered(title) && !names.some(numbered)) continue;
        byKey.set(key, [...(byKey.get(key) ?? []), { platform, igdbId }]);
      }
    }
    return byKey;
  }

  /**
   * What each series is called in Latin letters, by its Japanese name: from the numbered titles the sources tie to a game
   * that has the same number at the end of one of its names. With the titles each name was learned from.
   */
  private seriesNames(bySources: Map<string, { igdbId: number }[]>): SeriesNames {
    const numberedTitles = [...bySources].flatMap(([key, ties]) => {
      const [, stem, number] = /^(.*[^\d\0])(\d{1,2})$/s.exec(key) ?? [];
      // A very short name is shared by too many games to stand for a series.
      return stem && number && stem.length >= 3 ? [{ key, stem, number, ids: new Set(ties.map((t) => t.igdbId)) }] : [];
    });
    const ids = [...new Set(numberedTitles.flatMap((t) => [...t.ids]))];
    const names = new Map<number, Set<string>>();
    const add = (igdbId: number, called: readonly string[]) => {
      const keys = names.get(igdbId) ?? new Set();
      for (const name of called) keys.add(matchKey(name));
      names.set(igdbId, keys);
    };
    for (const { igdbId, data } of this.db.select({ igdbId: igdbGames.igdbId, data: igdbGames.data }).from(igdbGames).where(inArray(igdbGames.igdbId, ids)).all()) {
      const game = JSON.parse(data) as IgdbGame;
      add(igdbId, [game.name, ...game.altNames]);
    }
    for (const { igdbId, title, names: others } of this.db.select().from(otherReleases).where(inArray(otherReleases.igdbId, ids)).all()) {
      add(igdbId, [title, ...(JSON.parse(others) as string[])]);
    }
    const series: SeriesNames = new Map();
    for (const { key, stem, number, ids: tied } of numberedTitles) {
      for (const name of [...tied].flatMap((id) => [...(names.get(id) ?? [])])) {
        const latin = name.slice(0, -number.length);
        if (name.startsWith('~') || !name.endsWith(number) || latin.length < 4 || /\d$/.test(latin)) continue;
        const called = series.get(stem) ?? new Map<string, Set<string>>();
        series.set(stem, called.set(latin, (called.get(latin) ?? new Set()).add(key)));
      }
    }
    return series;
  }

  /** Changes when a title is added or dropped, or tied to another game: what was looked through before is out of date. */
  version(): string {
    const rows = this.merged().map((r) => [r.platform, r.key, r.igdbId, r.westernId, ...(r.askOnly ? [true] : [])]);
    return createHash('sha256').update(JSON.stringify([MERGE_VERSION, rows])).digest('hex').slice(0, 16);
  }

  /**
   * The titles of both sources, the same title on the same console once for each game it may be. A game Wikidata
   * gives by its IGDB number wins, then what MAME's names were tied to, then what Wikidata's names were, then the
   * one game IGDB knows by the Japanese title. A title with no game stays, so a longer title isn't taken for a shorter one.
   * Where the two name different games, MAME wins if Wikidata's entry holds several games' titles: its one number can't be all of them.
   * A title with an ordinary tie leaves its ask-only ones out.
   */
  private merged(): MergedTitle[] {
    const severalGames = this.severalGames();
    return this.consoles().flatMap((platform) => this.mergedOn(platform, severalGames));
  }

  /** The consoles with a Japanese title. */
  private consoles(): string[] {
    return this.db.selectDistinct({ platform: japaneseTitles.platform }).from(japaneseTitles).orderBy(japaneseTitles.platform).all().map((r) => r.platform);
  }

  /** One console's part of merged(). */
  private mergedOn(platformKey: string, severalGames: (entry: string) => boolean): MergedTitle[] {
    const { platform, key, title, source, family, givenId, igdbId, westernId, relatedId, askOnly } = japaneseTitles;
    const rows = this.db.select({ platform, key, title, source, family, givenId, igdbId, westernId, relatedId, askOnly }).from(japaneseTitles).where(eq(platform, platformKey)).orderBy(key, source, family).all();
    const groups = new Map<string, typeof rows>();
    for (const row of rows) {
      const group = groups.get(row.key);
      if (group) group.push(row);
      else groups.set(row.key, [row]);
    }
    return [...groups.values()].flatMap((whole): MergedTitle[] => {
      // Left out rather than untied: an untied row would say the title may be a game that isn't known.
      const normal = whole.filter((r) => !r.askOnly);
      const group = normal.some((r) => (r.igdbId ?? r.westernId ?? r.relatedId) !== null) ? normal : whole;
      const mame = group.filter((r) => r.source === 'mame');
      const tied = group.filter((r) => r.source === 'wikidata' && r.igdbId !== null);
      const byMame = new Set<number | null>(mame.map((r) => r.igdbId).filter((id) => id !== null));
      const given = tied.filter((r) => r.givenId === r.igdbId);
      const numbered = given.filter((r) => !byMame.size || byMame.has(r.igdbId) || !severalGames(r.family));
      if (!numbered.length && byMame.size) {
        if (!given.length) return mame;
        // The Western version may be on a Wikidata row for MAME's game.
        return mame.map((row) => {
          const same = tied.filter((r) => r.igdbId === row.igdbId);
          const western = new Set([row, ...same].map((r) => r.westernId).filter((id) => id !== null));
          return { ...row, westernId: western.size === 1 ? [...western][0]! : null };
        });
      }
      const chosen = new Map((numbered.length ? numbered : tied).map((r) => [r.igdbId, r]));
      if (!chosen.size) {
        const untied = mame.length ? mame : group.slice(0, 1);
        const related = group.find((r) => r.relatedId !== null);
        return related ? [{ ...untied[0]!, igdbId: related.relatedId, askOnly: related.askOnly }] : untied;
      }
      // The Western version is Wikidata's and MAME's, unless they disagree. MAME's counts when it's clear which game it belongs to.
      return [...chosen.values()].map((row) => {
        const same = mame.filter((r) => r.igdbId === row.igdbId);
        const from = same.length ? same : chosen.size === 1 ? mame : [];
        const western = new Set([...tied.filter((r) => r.igdbId === row.igdbId), ...from].map((r) => r.westernId).filter((id) => id !== null));
        return { ...row, westernId: western.size === 1 ? [...western][0]! : null };
      });
    });
  }

  /**
   * Tells whether a Wikidata entry's titles, on all its consoles, are clearly not one game's. The titles are read once,
   * when first needed: make a new one for each run, so it never answers from titles that have since changed.
   */
  private severalGames(): (entry: string) => boolean {
    let titles: Map<string, Set<string>> | null = null;
    const known = new Map<string, boolean>();
    const read = () => {
      const { key, source, family } = japaneseTitles;
      const all = new Map<string, Set<string>>();
      for (const row of this.db.select({ key, family }).from(japaneseTitles).where(eq(source, 'wikidata')).all()) {
        const keys = all.get(row.family);
        if (keys) keys.add(row.key);
        else all.set(row.family, new Set([row.key]));
      }
      return all;
    };
    return (entry) => {
      let several = known.get(entry);
      if (several === undefined) {
        titles ??= read();
        const keys = [...(titles.get(entry) ?? [])];
        several = keys.some((a, i) => keys.slice(i + 1).some((b) => clearlyDiffer(a, b)));
        known.set(entry, several);
      }
      return several;
    };
  }

  /** Every Japanese title with the games it's tied to. Reads all those games: once for a run, not for each issue. */
  titles(): JapaneseTitle[] {
    const steps = this.titleSteps();
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value;
  }

  /**
   * titles(), giving way between steps so the server keeps answering. What else runs meanwhile may change a list, so
   * after any change to the database it starts over: the answer is never part old, part new. When changes keep coming, it
   * reads all of it in one go.
   */
  async titlesInSteps(breathe: () => Promise<void>): Promise<JapaneseTitle[]> {
    for (let tries = 0; tries < 3; tries++) {
      const before = this.changes();
      const steps = this.titleSteps();
      let step = steps.next();
      while (!step.done) {
        await breathe();
        if (this.changes() !== before) break;
        step = steps.next();
      }
      if (step.done) return step.value;
    }
    return this.titles();
  }

  /** Differs after any change to the database, by this connection or another. */
  private changes(): string {
    const row = this.db.get<{ own: number; others: number }>(sql`SELECT total_changes() AS own, data_version AS others FROM pragma_data_version`);
    return `${row.own}|${row.others}`;
  }

  /** The work of titles(), in short steps. */
  private *titleSteps(): Generator<void, JapaneseTitle[], void> {
    const merged: MergedTitle[] = [];
    const severalGames = this.severalGames();
    for (const platform of this.consoles()) {
      for (const title of this.mergedOn(platform, severalGames)) merged.push(title);
      yield;
    }
    const westernOn = (platform: string) => regionalConsole(platform)?.base ?? platform;
    const wanted = new Map<string, Set<number>>();
    const want = (platformKey: string, igdbId: number | null) => {
      if (igdbId !== null) wanted.set(platformKey, (wanted.get(platformKey) ?? new Set()).add(igdbId));
    };
    for (const { platform, igdbId, westernId } of merged) {
      want(platform, igdbId);
      want(westernOn(platform), westernId);
    }
    yield;
    const games = new Map<string, Map<number, TitledGame>>();
    for (const [platformKey, ids] of wanted) games.set(platformKey, yield* this.gamesByIds(platformKey, [...ids]));
    const listed = merged.map(({ platform, key, title, igdbId, westernId, askOnly }): JapaneseTitle => ({
      platformKey: platform,
      key,
      title,
      japanese: (igdbId !== null && games.get(platform)?.get(igdbId)) || null,
      western: (westernId !== null && games.get(westernOn(platform))?.get(westernId)) || null,
      ...(askOnly ? { askOnly } : {}),
    }));
    yield;
    return [...listed, ...otherSpellings(listed)];
  }

  /** These games of one console, by IGDB number, in short steps. The rest of its catalog isn't read. */
  private *gamesByIds(platformKey: string, ids: readonly number[]): Generator<void, Map<number, TitledGame>, void> {
    const list = this.listFor(platformKey);
    // The Western console's list has Western days.
    const dated = (day: string | null) => (list === platformKey || !day ? { day } : { day: null, westernDay: day });
    const games = new Map<number, TitledGame>();
    const listed = this.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, list)).get();
    // SQLite takes a limited number of values in one question.
    for (let i = 0; i < ids.length; i += 500) {
      if (i) yield;
      const some = ids.slice(i, i + 500);
      for (const { igdbId, title, day } of this.db.select().from(otherReleases).where(and(eq(otherReleases.platform, list), inArray(otherReleases.igdbId, some))).all()) {
        games.set(igdbId, { platformKey, igdbId, title, ...dated(day || null) });
      }
      if (!listed) continue;
      for (const { igdbId, data } of this.db.select().from(igdbGames).where(and(eq(igdbGames.platformId, listed.id), inArray(igdbGames.igdbId, some))).all()) {
        const game = JSON.parse(data) as IgdbGame;
        games.set(igdbId, { platformKey, igdbId, title: game.name, ...dated(game.released ?? null) });
      }
    }
    yield;
    return games;
  }
}

/** A title as both sources have it together. */
type MergedTitle = Pick<typeof japaneseTitles.$inferSelect, 'platform' | 'key' | 'title' | 'igdbId' | 'westernId' | 'askOnly'>;

/** A Japanese title printed on a page, with the games it may be. */
export interface PrintedTitle extends JapaneseFound {
  page: number;
  /** The line of the page's text it's on, from 0. */
  line: number;
  games: WindowTitle[];
  /** When it's printed over several lines: those lines, the first included, their text as one, and whether they may not belong together. */
  over?: { lines: number[]; text: string; doubtful: boolean };
}

/**
 * The Japanese titles on a page, line by line; a known title with no game for this issue isn't among them. With
 * `overLines`, titles printed over several lines are among them too, and a title that is only a part of one isn't.
 */
export function japaneseTitlesOn(page: SpotPage, titles: ReadonlyMap<string, WindowTitle[]>, index: JapaneseIndex, { overLines = false } = {}): PrintedTitle[] {
  const over = overLines ? titlesOverLines(page, index) : [];
  const partOf = (f: JapaneseFound, line: number) => over.some((o) => !o.over.doubtful && titles.get(o.key)?.length && o.over.lines.includes(line) && o.key.includes(f.key));
  const onLines = page.text.split('\n').flatMap((text, line) =>
    findJapaneseTitles(text, index)
      .filter((f) => !partOf(f, line))
      .map((f) => ({ ...f, line })),
  );
  return [...onLines, ...over].flatMap((f) => {
    const games = titles.get(f.key) ?? [];
    return games.length ? [{ ...f, page: page.n, games }] : [];
  });
}

/** A title is looked for over this many lines at most: a name, its second half and a subtitle. */
const MOST_LINES = 3;
/** Lines of one title may be this many of the smaller one's heights apart, but closer than one height to be sure of it. */
const APART_HEIGHTS = 2;
/** The smaller of two lines is at least this much of the other's height when they're surely one title. */
const SAME_SIZE = 2 / 3;

/** A lone Roman I, which is often a narrow II or III read wrong. */
const LONE_ONE = /(?<![A-Za-z0-9])I(?![A-Za-z0-9])/;

/** A line's key, also when it has only Latin letters: they may start a Japanese title ("With You" over "～みつめていたい～"). */
const partKey = (text: string) => japaneseKey(`${text}\n漢`).slice(0, -1);

const SHORT_STARTS = new WeakMap<JapaneseIndex, Map<string, string[]>>();

/** The known titles by their first two characters, for a line that is only those ("スター" over "ソルジャー"). Made once an index. */
function shortStarts(index: JapaneseIndex): Map<string, string[]> {
  let starts = SHORT_STARTS.get(index);
  if (!starts) {
    SHORT_STARTS.set(index, (starts = new Map()));
    for (const title of [...index.byStart.values()].flat()) {
      if (title.length < 4 || /^[\d.]+$/.test(title.slice(2))) continue;
      const list = starts.get(title.slice(0, 2));
      if (list) list.push(title);
      else starts.set(title.slice(0, 2), [title]);
    }
  }
  return starts;
}

/** Whether a line may go on with the title that ends the line above it: null when it isn't right below, else how sure that is. */
function goesOnBelow(above: PageMention['box'], below: PageMention['box']): 'sure' | 'doubtful' | null {
  const [left, top, right, bottom] = above;
  const [l, t, r, b] = below;
  const heights = [bottom - top, b - t];
  // Only lines printed across: one printed downwards goes on beside it.
  if (right - left < heights[0]! || r - l < heights[1]!) return null;
  const height = Math.min(...heights);
  const gap = t - bottom;
  const over = Math.min(right, r) - Math.max(left, l);
  if (over <= 0 || gap >= height * APART_HEIGHTS || gap <= -height) return null;
  return gap < height && over > Math.min(right - left, r - l) / 2 && height >= Math.max(...heights) * SAME_SIZE ? 'sure' : 'doubtful';
}

/** A line this long, in characters of its key, that starts a title is hardly there by chance. */
const LONG_START = 7;

/**
 * The known titles printed over two or three lines, each line right below the one before: the first ends its line, and
 * the next lines go on with exactly the rest. One whose number was read as a lone I is doubtful, and so is one whose last
 * line runs on in the same word, found only when its first line is long. A rest that is only a number isn't enough: it may be a date or a price.
 */
function titlesOverLines(page: SpotPage, index: JapaneseIndex): (JapaneseFound & { line: number; over: NonNullable<PrintedTitle['over']> })[] {
  const lines = page.text.split('\n');
  const keys = lines.map(partKey);
  const all: ReturnType<typeof titlesOverLines> = [];

  const follow = (on: number[], title: string, rest: string, doubtful: boolean) => {
    keys.forEach((key, line) => {
      if (key.length < 2 || on.includes(line)) return;
      const whole = key.startsWith(rest);
      if (!whole && (on.length + 1 >= MOST_LINES || !rest.startsWith(key))) return;
      const next = goesOnBelow(lineBox(page, on.at(-1)!), lineBox(page, line));
      if (!next) return;
      const together = [...on, line];
      const unsure = doubtful || next === 'doubtful';
      if (!whole) return follow(together, title, rest.slice(key.length), unsure);
      const text = together.map((n) => lines[n]).join(' ');
      // Read as one line, so everything that keeps a title from being found there does here too.
      const found = findJapaneseTitles(text, index).find((f) => f.key === title && f.at < keys[on[0]!]!.length);
      const misread = title.endsWith('1') && LONE_ONE.test(lines[line]!.normalize('NFKC'));
      if (found) all.push({ ...found, line: on[0]!, over: { lines: together, text, doubtful: unsure || misread } });
      // Katakana runs on after its end ("...バトルポスター"): with a first line this long that is all its start, it's still worth asking.
      else if (keys[on[0]!]!.length >= LONG_START && title.startsWith(keys[on[0]!]!) && /^\p{Script=Katakana}/u.test(key.slice(rest.length))) {
        all.push({ key: title, at: 0, joined: true, line: on[0]!, over: { lines: together, text, doubtful: true } });
      }
    });
  };

  keys.forEach((key, line) => {
    if (key.length === 2) for (const title of shortStarts(index).get(key) ?? []) follow([line], title, title.slice(2), false);
    for (let at = 0; at + index.minLength <= key.length; at++) {
      const start = key.slice(at);
      for (const title of index.byStart.get(start.slice(0, index.minLength)) ?? []) {
        if (title.length <= start.length) break; // The longest come first.
        const rest = title.slice(start.length);
        if (title.startsWith(start) && !/^[\d.]*$/.test(rest) && rest.length > 1) follow([line], title, rest, false);
      }
    }
  });
  // "A B" isn't the title when "A B C" is.
  return all.filter((o) => !all.some((p) => p.key.length > o.key.length && p.key.startsWith(o.key) && o.over.lines.every((n) => p.over.lines.includes(n))));
}

/** What's stored of a game found on a page. */
export type PageMention = Omit<SpotMention, 'evidence' | 'on'> & {
  /** The keys of the words it was found by, those shown first: what the owner's answer is kept under. */
  keys?: string[];
};

/** How sure a Japanese title is: one game and no doubt about the words, or anything less. */
const SURE = 0.95;
const UNSURE = 0.7;
/** A key shorter than this is often an everyday word: sure only in title quotes or alone on its line. */
const SHORT_KEY = 6;
/** A title of one word shorter than this, as it's listed, is taken for the ordinary word, unless it's printed as a title. */
const WORD_LENGTH = 7;
/** A single word is linked from running text only when its key is at least this long: shorter ones are names and words too often. */
const LONG_WORD = 7;
/** One word in one script, with nothing in it that sets a title apart: "ハイブリッド", "いっき". */
const ONE_WORD = /^(?:[\p{Script=Katakana}ー]+|\p{Script=Hiragana}+|\p{Script=Han}+)$/u;
/** Consoles whose games a magazine also calls by the console they plug into: a Disk System game "for the Famicom". */
const PLUGS_INTO: Record<string, string> = { 'famicom-disk-system': 'nintendo-entertainment-system', 'sega-cd': 'sega-genesis', 'sega-32x': 'sega-genesis' };
/** A shorter spelling of a title has at least this many characters in its key. */
const SHORTEST_SPELLING = 4;

/** The box around a title: its line's, or its lines' together. */
function titleBox(page: SpotPage, { line, over }: PrintedTitle): PageMention['box'] {
  const boxes = (over?.lines ?? [line]).map((n) => lineBox(page, n));
  return [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
}

/** What a page's titles are all measured against, worked out once a page: a full page has dozens of titles and hundreds of lines. */
interface PageLines {
  /** Its lines without their spaces, and how many characters come before each. */
  solid: { text: string; before: number }[];
  words: { text: string; box: PageMention['box'] }[];
  /** All the words' text as one. */
  all: string;
  boxes: Map<number, PageMention['box']>;
  /** The lines that name consoles, with those (as their base). */
  consoles: { line: number; keys: string[] }[] | null;
}

const PAGE_LINES = new WeakMap<SpotPage, PageLines>();

function pageLines(page: SpotPage): PageLines {
  let made = PAGE_LINES.get(page);
  if (!made) {
    const solid = (text: string) => text.replace(/\s+/g, '');
    let before = 0;
    const lines = page.text.split('\n').map((line) => {
      const text = solid(line);
      before += text.length;
      return { text, before: before - text.length };
    });
    const words = page.words.map((w) => ({ text: solid(w.text), box: w.box }));
    made = { solid: lines, words, all: words.map((w) => w.text).join(''), boxes: new Map(), consoles: null };
    PAGE_LINES.set(page, made);
  }
  return made;
}

/** The consoles each line of a page names. */
function consoleLines(page: SpotPage): { line: number; keys: string[] }[] {
  return (pageLines(page).consoles ??= page.text.split('\n').flatMap((text, line) => {
    const keys = [...platformsIn(text), ...japaneseConsoles(text)].map(baseConsole);
    return keys.length ? [{ line, keys }] : [];
  }));
}

/** The box around a line of a page's text, from its words; around the whole page when they don't match up. */
function lineBox(page: SpotPage, line: number): PageMention['box'] {
  const { boxes } = pageLines(page);
  let box = boxes.get(line);
  if (!box) boxes.set(line, (box = measureLine(pageLines(page), line)));
  return box;
}

function measureLine({ solid, words, all }: PageLines, line: number): PageMention['box'] {
  const { text: wanted, before } = solid[line]!;
  // A second read adds words out of the lines' order, so the line is looked for when it isn't where it should be.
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
 * Whether a title is only the start of a longer known one, printed over two lines: it ends its line, and the line
 * right below it goes on with the rest. A rest that is only a number isn't enough: it may be a date or a price.
 */
function startsLonger(page: SpotPage, printed: PrintedTitle, keys: () => readonly string[], index: JapaneseIndex): boolean {
  const rests = (index.byStart.get(printed.key.slice(0, index.minLength)) ?? [])
    .filter((k) => k.length > printed.key.length && k.startsWith(printed.key))
    .map((k) => k.slice(printed.key.length))
    .filter((rest) => !/^[\d.]+$/.test(rest));
  if (!rests.length || printed.at + printed.key.length !== keys()[printed.line]!.length) return false;

  const lines = page.text.split('\n');
  return keys().some((key, line) => {
    if (line === printed.line || !rests.some((rest) => key.startsWith(rest))) return false;
    const whole = findJapaneseTitles(`${lines[printed.line]} ${lines[line]}`, index);
    if (!whole.some((f) => f.at === printed.at && f.key.length > printed.key.length)) return false;
    const [left, top, right, bottom] = lineBox(page, printed.line);
    const [nextLeft, nextTop, nextRight, nextBottom] = lineBox(page, line);
    const height = Math.min(bottom - top, nextBottom - nextTop);
    const over = Math.min(right, nextRight) - Math.max(left, nextLeft);
    return Math.abs(nextTop - bottom) < height && over > Math.min(right - left, nextRight - nextLeft) / 2;
  });
}

/** The console a key is a version of, so the Super Famicom and the Super Nintendo count as one. */
const baseConsole = (key: string) => regionalConsole(key)?.base ?? key;

/** A console is a title's own only when it's printed within this many of the title's heights, and any other is at least twice as far. */
const NEAR_HEIGHTS = 3;

/** A title's height, or its width when it's printed downwards. */
function titleHeight(page: SpotPage, line: number): number {
  const [left, top, right, bottom] = lineBox(page, line);
  return Math.max(1, Math.min(right - left, bottom - top));
}

/** How far from a title each console the page names is printed, at its nearest. */
function consoleGaps(page: SpotPage, title: PrintedTitle): Map<string, number> {
  const [left, top, right, bottom] = titleBox(page, title);
  const gaps = new Map<string, number>();
  for (const { line, keys } of consoleLines(page)) {
    const [l, t, r, b] = lineBox(page, line);
    const gap = Math.hypot(Math.max(0, l - right, left - r), Math.max(0, t - bottom, top - b));
    for (const k of keys) gaps.set(k, Math.min(gap, gaps.get(k) ?? Infinity));
  }
  return gaps;
}

/**
 * The one of a game's versions whose console is printed nearest its title. Null when that isn't clear: another
 * console, whether the game is on it or not, is printed about as near.
 */
function nearestVersion(page: SpotPage, title: PrintedTitle, may: readonly WindowTitle[]): WindowTitle | null {
  const height = titleHeight(page, title.line);
  const gaps = consoleGaps(page, title);
  const [first, second] = [...gaps].sort((a, b) => a[1] - b[1]);
  if (!first || first[1] > height * NEAR_HEIGHTS || (second && second[1] < 2 * Math.max(first[1], height / 2))) return null;
  const own = may.filter((g) => baseConsole(g.platformKey) === first[0]);
  return own.length === 1 ? own[0]! : null;
}

/**
 * The versions whose console is printed nearest the title, near enough to be its own: more than one when they're as
 * near, none when they're all too far to tell. When the page names just one of their consoles, it's that, however far.
 */
function printedVersions(page: SpotPage, title: PrintedTitle, may: readonly WindowTitle[]): readonly WindowTitle[] {
  const gaps = consoleGaps(page, title);
  const gap = (g: WindowTitle) => gaps.get(baseConsole(g.platformKey)) ?? Infinity;
  const printed = may.filter((g) => gap(g) < Infinity);
  if (new Set(printed.map((g) => baseConsole(g.platformKey))).size < 2) return printed.length ? printed : may;
  const nearest = Math.min(...printed.map(gap));
  return nearest > titleHeight(page, title.line) * NEAR_HEIGHTS ? [] : printed.filter((g) => gap(g) === nearest);
}

/** Where a printed title starts and ends in its line as printed, or null when it can't be told. */
function titleSpan(line: string, p: PrintedTitle): { start: number; end: number } | null {
  const rest = japaneseKey(line).slice(p.at);
  let start = line.length - 1;
  while (start >= 0 && japaneseKey(line.slice(start)) !== rest) start--;
  if (start < 0) return null;
  // Cut inside a Roman numeral, the key is long enough but wrong: "IV" reads 1 at its "I", then 4.
  const upTo = japaneseKey(line).slice(0, p.at + p.key.length);
  let long = 0;
  for (let end = start + 1; end <= line.length; end++) {
    const key = japaneseKey(line.slice(0, end));
    if (key === upTo) return { start, end };
    if (!long && key.length >= upTo.length) long = end;
  }
  return { start, end: long || line.length };
}

/** More of a title: a plus, Latin letters, a number that isn't a count or a date, or a dash or colon with a subtitle after it. */
const MORE_TITLE = /^ ?(?:\+|\p{Script=Latin}|\d+(?![\d月日年円点位人本枚万億/.])|[~〜:\-–—―] ?(?!発売|\d+[\d月日年円点位人本枚万億/.])[\p{L}\p{N}])/u;

/** Whether a title's line goes straight on with more of a title ("ゼクスPlus"), which makes it another game's; a console after it doesn't. */
function goesOn(line: string, p: PrintedTitle): boolean {
  const span = titleSpan(line, p);
  if (!span) return false;
  const after = line.slice(span.end).normalize('NFKC');
  return MORE_TITLE.test(after) && !consolesAgainst('', after).length && !consolesAgainst('', after.trimStart()).length;
}

/** The consoles printed directly against a title on its own line, and whether other writing than theirs runs into it. */
function consolesOnTitle(line: string, p: PrintedTitle, index: JapaneseIndex): { own: string[]; joined: boolean } {
  const span = titleSpan(line, p);
  if (!span) return { own: [], joined: p.joined };
  const { start, end } = span;
  const [before, after] = [line.slice(0, start), line.slice(end)];
  const own = consolesAgainst(before, after);
  // Read again without the console's side, so its own writing ("GC版") doesn't count as running into the title.
  const headed = consolesAgainst(before, '').length > 0;
  const alone = line.slice(headed ? start : 0, consolesAgainst('', after).length ? end : undefined);
  const again = own.length ? findJapaneseTitles(alone, index).find((f) => f.key === p.key && f.at === (headed ? 0 : p.at)) : undefined;
  return { own, joined: again ? again.joined : p.joined };
}

/** Whether a title is a single word, which may be printed for what it says. */
function singleWord(p: PrintedTitle): boolean {
  return p.games.every((g) => ONE_WORD.test(g.title.normalize('NFKC').trim()));
}

/** Whether a title is printed inside a longer name or word: katakana on its other side of a middle dot, or a small kana after it. */
function insideLonger(line: string, p: PrintedTitle): boolean {
  const span = titleSpan(line, p);
  if (!span) return true;
  return /\p{Script=Katakana}ー?[・･]$/u.test(line.slice(0, span.start)) || /^(?:[・･]\p{Script=Katakana}|[ぁぃぅぇぉっゃゅょァィゥェォッャュョ])/u.test(line.slice(span.end));
}

/** A release list's day or mark, before the title it's about. */
const LIST_START = /^\s*(?:\d{1,2}日)?\s*\p{S}?\s*$/u;
/** A maker's name in angle brackets, straight after a title or its edition in round ones; the first is often read as "く". */
const LIST_MAKER = /^\s*(?:[(（][^()（）]*[)）]\s*)?[<＜〈く][^<>＜＞〈〉]+[>＞〉]/u;

/** Whether a title is an entry of a release list: it starts its line, and its maker's name follows in angle brackets. */
function listed(line: string, p: PrintedTitle): boolean {
  const span = titleSpan(line, p);
  return !!span && LIST_START.test(line.slice(0, span.start)) && LIST_MAKER.test(line.slice(span.end));
}

/** Whether a console the title's game is on is printed close enough to the title to be about it. */
function nearItsConsole(page: SpotPage, p: PrintedTitle): boolean {
  const gaps = consoleGaps(page, p);
  const near = titleHeight(page, p.line) * NEAR_HEIGHTS;
  return p.games.some((g) => [g, g.japanese, g.western].some((v) => v && (gaps.get(baseConsole(v.platformKey)) ?? Infinity) <= near));
}

const COMPLETE_EDITION = japaneseKey('完全版');

/** Whether a title names a complete edition (完全版) that is a game of its own, apart from the one it was made from. */
function ownEdition({ key, japanese, western }: JapaneseTitle): boolean {
  return key.includes(COMPLETE_EDITION) && !!japanese?.igdbId && !!western?.igdbId && japanese.igdbId !== western.igdbId;
}

/**
 * The games a page's Japanese titles stand for, linked or asked about: the Japanese console's version, and the
 * Western one too when it goes by another name, unless the title names a complete edition that's its own game. A title that may be several games is settled by the consoles the page
 * names, or else asked about. When it's one game (by IGDB's number) that came out on several of them, it's linked to
 * the version whose console is printed nearest, or to each when two are as near, but only when that's close to the
 * title: with all of them far from it, it's asked about. When the page names consoles
 * and the title has no game on any of them, it's asked about too: the page may mean a game we don't know. So is one
 * also listed on a console the page names with no game known there, unless its own console is printed nearest. One that only
 * starts a longer title is left out, and one whose line goes straight on with more of a title ("ゼクスPlus") is asked
 * about. A single word is also printed for what it says, or as part of a longer name: unless it stands alone, in title
 * quotes or against a console, a short one is asked about only near its console or as a release list's entry, a longer one is asked about, and a
 * part of a longer name is left out. A title the page's console has only from the West, that Japan had on the add-on
 * for it, is asked about. One printed over several lines is asked about when they may not belong together. A console printed directly against the title ("GCバイオハザード4") counts instead of
 * the page's, and settles it even between different games. The owner's rules come first, as for every other title.
 */
export function japaneseMentions(page: SpotPage, printed: readonly PrintedTitle[], { index, magazine, linkAt, askAt, rules }: { index: JapaneseIndex; magazine: string; linkAt: number; askAt: number; rules: ReadonlyMap<string, string> }): PageMention[] {
  const found = new Map<string, PageMention>();
  const consoles = [...platformsIn(page.text.replace(/\n+/g, ', ')), ...japaneseConsoles(page.text)];
  const lines = page.text.split('\n');
  let lineKeys: string[] | undefined;
  const keys = () => (lineKeys ??= lines.map((l) => japaneseKey(l)));
  for (const p of printed) {
    const { not, game: chosen, refused } = ownersAnswer(rules, magazine, [p.key]);
    if (not) continue;
    const versions = (g: WindowTitle) => [g.japanese, g.western].filter((v) => v !== null);
    const id = (v: { platformKey: string; title: string }) => `${v.platformKey}|${v.title}`;

    let games: { platformKey: string; title: string }[];
    let confidence: number;
    if (chosen) {
      const own = p.games.find((g) => versions(g).some((v) => id(v) === chosen));
      const bar = chosen.indexOf('|');
      games = own ? versions(own).filter((v) => id(v) === chosen || !refused.has(id(v))) : [{ platformKey: chosen.slice(0, bar), title: chosen.slice(bar + 1) }];
      confidence = 1;
    } else {
      if (!p.over && startsLonger(page, p, keys, index)) continue;
      const line = p.over?.text ?? lines[p.line]!;
      const { own, joined } = consoles.length ? consolesOnTitle(line, p, index) : { own: [], joined: p.joined };
      const on = own.length ? own : consoles;
      const named = p.games.filter((g) => [g, ...versions(g)].some((v) => on.includes(v.platformKey)));
      const number = named[0]?.japanese?.igdbId;
      const oneGame = named.length > 1 && !!number && named.every((g) => g.japanese?.igdbId === number);
      const nearest = oneGame && !own.length ? nearestVersion(page, p, named) : null;
      // Known on the page's console only in the West, while Japan had it on the one that plugs into it: which is meant isn't clear.
      const plugged = named.some((g) => g.japanese) ? [] : p.games.filter((g) => g.japanese && !named.includes(g) && named.some((n) => baseConsole(n.platformKey) === PLUGS_INTO[g.platformKey]));
      const settled = nearest ? [nearest] : oneGame && !own.length ? printedVersions(page, p, named) : named;
      const unsettled = settled.length === 0 && named.length > 0;
      const may = plugged.length ? [...plugged, ...named] : (oneGame || named.length === 1) && !unsettled ? settled : oneGame ? named : p.games;
      const elsewhere = on.length > 0 && named.length === 0;
      const known = named.flatMap((g) => [g, ...versions(g)]).map((v) => baseConsole(v.platformKey));
      const untied = (p.games[0]?.untied ?? []).map(baseConsole).some((k) => !known.includes(k) && on.some((c) => baseConsole(c) === k));
      const unknown = untied && !nearestVersion(page, p, named);
      const asTitle = japaneseKey(line) === p.key || [...line.matchAll(/[『「]([^』」]+)[』」]/g)].some((m) => japaneseKey(m[1]!) === p.key);
      const word = !asTitle && !own.length && singleWord(p);
      const short = p.games.every((g) => g.title.normalize('NFKC').trim().length < WORD_LENGTH);
      if (word && (insideLonger(line, p) || (short && !listed(line, p) && !nearItsConsole(page, p)))) continue;
      const clear = asTitle || p.key.length >= (word ? LONG_WORD : SHORT_KEY);
      games = may.flatMap((g) => {
        const left = versions(g).filter((v) => !refused.has(id(v)));
        return left.length === 2 && ownEdition(g) ? [g.japanese!] : left;
      });
      confidence = (may.length === 1 || oneGame) && !unsettled && !plugged.length && !may.some((g) => g.ask) && !joined && !elsewhere && !unknown && !p.over?.doubtful && clear && !goesOn(line, p) ? SURE : UNSURE;
    }
    if (confidence < askAt) continue;

    const state = confidence >= linkAt && confidence >= SURE ? 'linked' : 'suggested';
    const box = titleBox(page, p);
    for (const { platformKey, title } of games) {
      const key = matchKey(baseTitle(title));
      const had = found.get(key);
      if (had && (had.state === 'linked' || state === 'suggested')) continue;
      found.set(key, { page: page.n, platformKey, title, printed: p.games[0]!.title, confidence, box, state, kind: null, score: null, consoles, keys: [p.key] });
    }
  }
  return [...found.values()];
}

/**
 * One page's games from the English and the Japanese matching together. A game only one of them found stays as it is.
 * When both found it on the same console, the surer result is kept, with the review the English one goes with. When they
 * disagree about the console, it's a question. The owner's own answer about the printed words stands either way, and
 * one still to come is about the words both found.
 */
export function mergeMentions(english: readonly PageMention[], japanese: readonly PageMention[], { magazine, rules }: { magazine: string; rules: ReadonlyMap<string, string> }): PageMention[] {
  const answered = (keys: readonly string[]) => ownersAnswer(rules, magazine, keys).game !== null;
  const key = (m: PageMention) => matchKey(baseTitle(m.title));
  const others = new Map(japanese.map((m) => [key(m), m]));
  const met = new Set<string>();
  const merged = english.map((found) => {
    const other = others.get(key(found));
    if (!other) return found;
    met.add(key(found));
    const own = printedKey(found.printed);
    const theirs = other.keys ?? [japaneseKey(other.printed)];
    const e = { ...found, keys: [own, ...theirs] };
    const j = { ...other, keys: [...theirs, own] };
    if (answered(answerKeys(e.printed))) return e;
    const review = { kind: e.kind, score: e.score };
    if (answered(theirs)) return { ...j, ...review };
    const surer = e.state !== 'linked' && j.state === 'linked' ? { ...j, ...review } : e;
    if (e.platformKey === j.platformKey) return surer;
    return { ...surer, state: 'suggested' as const, confidence: Math.min(surer.confidence, UNSURE) };
  });
  return [...merged, ...japanese.filter((m) => !met.has(key(m)))];
}
