import { baseTitle, japaneseIndex, japaneseKey, citationMonth, citedIssueNumber, coversPc, matchKey, printedKey, READING_VERSION, readingMentions, titlesRead, SPOT_VERSION, spotIndex, spotIssueSteps, spotWindow, withBeyond, type SpotBeyond, type SpotCandidate, type SpotPage, coverLeadFor, guessDates, magazineGaps, magazineOf, neverPrinted, printedPage, type MissingIssue, type MissingMonth, type NumberJump, issueFromFileName, issueLabel, pageNames, parseComicInfo, mergeSecondRead, parseHocr, searchText, secondReadPage, skippedName, wordsFromLines, writeHocr, type IssueInfo, type IssueToDate, type PageWord } from '@squirrelcade/core';
import Database from 'better-sqlite3';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, type Dirent } from 'node:fs';
import { mkdir, open, readdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { basename, join, relative } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { isViewer } from './access.js';
import type { Logger } from 'pino';
import sharp from 'sharp';
import type { Env } from './env.js';
import { japaneseMentions, japaneseTitlesIn, japaneseTitlesOn, mergeMentions, type JapaneseTitle, type PageMention } from './japaneseTitles.js';
import { asReadPage, PAGE_READER_LIMIT_MS, readerAnswers, readJapanesePage, type ReadPage } from './pageReader.js';
import { keepReading, parseReadings, READINGS_MAX_BYTES, READINGS_SCHEMA, readingsOf, readingStamps } from './readings.js';
import type { SettingsService } from './settings.js';
import type { GuideGame } from '@squirrelcade/core';
import { GUIDE_SCHEMA, isGuidesFolder, linkGuides, scanGuides } from './strategyGuides.js';
import { ZipFileWriter } from './zip.js';

/**
 * Leaves (D177, docs/design/magazines-build.md): the owner's magazine scans, read from a folder (read only, never
 * changed). Everything Squirrelcade learns from them (the issues, their pages' text and word boxes, the search index)
 * is kept in a database of its own, magazines.db in the config folder: what Squirrelcade reads from the scans can be
 * rebuilt, but the owner's own curation in it (issue dates, page offsets, owner mentions, rules, answers) cannot, so
 * backups carry this file too. Reading the library opens a CBZ only for its table of contents and its small ComicInfo.xml, and only when
 * the file changed; a page is read from its CBZ when it's shown. A file whose pages are other pictures than before
 * (another scan under the same name, told by pagesFingerprint) loses what was read from the old ones and is read again.
 */

/** Kana or kanji: a page without any has no Japanese titles to look for. */
const JAPANESE_TEXT = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;

/** A file or folder the magazines folder's permissions keep Squirrelcade out of (D196). */
export function isLocked(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === 'EACCES' || code === 'EPERM' || /EACCES|EPERM|permission denied/i.test(err instanceof Error ? err.message : String(err));
}

const lockedHelp = "Squirrelcade's account needs permission to read the magazines folder and its files: Help > Magazines says how.";

/** What a scan says when the magazines folder itself can't be opened (D196). */
function lockedMessage(root: string, err: unknown): string {
  return isLocked(err)
    ? `Squirrelcade can't open the magazines folder (${root}): its permissions keep Squirrelcade out. ${lockedHelp}`
    : `The magazines folder (${root}) couldn't be read: ${err instanceof Error ? err.message : String(err)}`;
}

/** The night's reading in a line (D196): what was read, and apart from it what failed and what couldn't be opened. */
export function nightMessage(read: number, pages: number, failed: number, unopened: number, stoppedLocked = false): string {
  const n = (x: number) => x.toLocaleString('en-US');
  const parts = [`${n(read)} ${read === 1 ? 'issue' : 'issues'} read (${n(pages)} pages)`];
  if (failed > 0) parts.push(`${n(failed)} couldn't be read`);
  if (unopened > 0) parts.push(`${n(unopened)} couldn't be opened (their permissions)`);
  return `${parts.join(', ')}${stoppedLocked ? '; stopped: the magazines folder looks locked' : ''}`;
}

/** What a night's second reads did (D244): issues done, pages read again, words added, words read otherwise, pages that couldn't be read. */
export interface SecondRead {
  issues: number;
  pages: number;
  words: number;
  otherwise: number;
  failed: number;
}

/** The night's second reads in a line. */
export function secondMessage(s: SecondRead): string {
  const n = (x: number) => x.toLocaleString('en-US');
  return `${n(s.issues)} ${s.issues === 1 ? 'issue' : 'issues'} read a second time (${n(s.pages)} ${s.pages === 1 ? 'page' : 'pages'}, ${n(s.words)} ${s.words === 1 ? 'word' : 'words'} more${s.otherwise > 0 ? `, ${n(s.otherwise)} read another way` : ''})${s.failed > 0 ? `, ${n(s.failed)} ${s.failed === 1 ? "page couldn't" : "pages couldn't"} be read again` : ''}`;
}

/** What a night's reading again with the Japanese reader did: issues whose new text is in place, and their pages. */
interface JapaneseReread {
  issues: number;
  pages: number;
}

/** An issue's magazine with its language: the owner's choice, and what the language check found. */
const LANGUAGE_JOINS = `JOIN magazines m ON m.id = i.magazine_id
         LEFT JOIN magazine_languages l ON l.magazine = m.name
         LEFT JOIN magazine_language_checks c ON c.magazine = m.name`;

/** Whether the magazine is known to be Japanese (one not checked yet isn't). The owner's choice wins. */
const KNOWN_JAPANESE = `(COALESCE(l.language, 'auto') = 'ja' OR (COALESCE(l.language, 'auto') = 'auto' AND COALESCE(c.result, '') = 'japanese'))`;

/** An issue's pages left to read: a new reading that stopped partway keeps the pages it has (new_pages). */
const PAGES_LEFT = `MAX(i.pages - (SELECT COUNT(*) FROM new_pages n WHERE n.issue_id = i.id AND n.state IS NOT NULL), 0)`;

/** The night's issues read again with the Japanese reader, in a line. */
export function rereadMessage(r: JapaneseReread): string {
  const n = (x: number) => x.toLocaleString('en-US');
  return `${n(r.issues)} ${r.issues === 1 ? 'issue' : 'issues'} read again with the Japanese reader (${n(r.pages)} ${r.pages === 1 ? 'page' : 'pages'})`;
}

/** A magazines' text export (D209): its manifest's format name. */
const TEXT_FORMAT = 'squirrelcade-magazine-text';
/** An export's file name in config/exports. */
const TEXT_EXPORT = /^magazine-text-[\d-]+(?:-new)?\.zip$/;

/** What an export or an import of the text did. */
export interface TextJobResult {
  file: string;
  issues: number;
  pages: number;
  filled: number;
  skipped: number;
  unmatched: number;
  rules: number;
}

/** The text's export or import running now, or the last one. */
export interface TextJob {
  kind: 'export' | 'import';
  state: 'running' | 'done' | 'failed';
  progress: string;
  startedAt: string;
  result: TextJobResult | null;
  error: string | null;
}

/** An issue here, as a file from elsewhere is matched to it. */
interface LocalIssue {
  id: number;
  path: string;
  folder: string;
  number: string | null;
  volume: string | null;
  year: number | null;
  month: number | null;
  pages: number;
  text_state: string;
}

/** What bringing in a file of readers' answers did (D315). */
export interface ReadingsImported {
  issues: number;
  pages: number;
  names: number;
  /** Issues whose answers were here already. */
  same: number;
  /** Issues without a date yet: their games are found once they have one. */
  undated: number;
  notFound: string[];
  /** Issues whose file here has other pages, so the answers would land on the wrong ones. */
  otherPages: string[];
}

export interface ReaderView {
  reader: string;
  issues: number;
  pages: number;
  names: number;
  at: string;
  linked: number;
  asked: number;
}

/** An export's manifest: each issue's file, its magazine's folder and its numbering, for a friend's install to find it. */
interface TextManifest {
  format: string;
  version: number;
  exportedAt: string;
  since: string | null;
  issues: { path: string; size: number; folder: string; magazine: string; number: string | null; volume: string | null; year: number | null; month: number | null; pages: number; dir: string; read: number }[];
}

/** One file in a zip, as its table of contents gives it. */
interface ZipItem {
  name: string;
  method: number;
  /** The file's CRC-32, as the table of contents gives it. */
  crc: number;
  compressed: number;
  size: number;
  offset: number;
}

/** A RAR archive (a CBR) whose name says it's a zip. */
export class RarNamedCbz extends Error {
  constructor() {
    super('a CBR (RAR) named .cbz');
  }
}

/** A zip's table of contents, read from its end (the whole file is never read). */
export async function zipContents(path: string): Promise<ZipItem[]> {
  const fh = await open(path, 'r');
  try {
    const { size } = await fh.stat();
    const tail = Math.min(size, 65_557);
    const buf = Buffer.alloc(tail);
    await fh.read(buf, 0, tail, size - tail);
    let end = -1;
    for (let i = tail - 22; i >= 0; i--) {
      if (buf.readUInt32LE(i) === 0x06054b50) {
        end = i;
        break;
      }
    }
    if (end < 0) {
      const start = Buffer.alloc(4);
      await fh.read(start, 0, 4, 0);
      if (start.toString('latin1') === 'Rar!') throw new RarNamedCbz();
      throw new Error('not a zip (no table of contents)');
    }
    let count = buf.readUInt16LE(end + 10);
    let cdSize = buf.readUInt32LE(end + 12);
    let cdOffset = buf.readUInt32LE(end + 16);
    // A zip over 4 GB keeps them in its zip64 record.
    if (cdOffset === 0xffffffff || count === 0xffff) {
      const loc = end - 20;
      if (loc < 0 || buf.readUInt32LE(loc) !== 0x07064b50) throw new Error('a zip64 file without its locator');
      const rec = Buffer.alloc(56);
      await fh.read(rec, 0, 56, Number(buf.readBigUInt64LE(loc + 8)));
      count = Number(rec.readBigUInt64LE(32));
      cdSize = Number(rec.readBigUInt64LE(40));
      cdOffset = Number(rec.readBigUInt64LE(48));
    }
    if (cdSize > MAX_ZIP_CONTENTS || cdOffset + cdSize > size) throw new Error("a zip whose table of contents doesn't fit in it");
    const cd = Buffer.alloc(cdSize);
    await fh.read(cd, 0, cdSize, cdOffset);
    const items: ZipItem[] = [];
    let p = 0;
    for (let i = 0; i < count && p + 46 <= cd.length; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) break;
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      let compressed = cd.readUInt32LE(p + 20);
      let size = cd.readUInt32LE(p + 24);
      let offset = cd.readUInt32LE(p + 42);
      // Sizes and offset past 4 GB are in the zip64 extra field, in that order, the ones that overflowed.
      if (compressed === 0xffffffff || size === 0xffffffff || offset === 0xffffffff) {
        let e = p + 46 + nameLen;
        const stop = e + extraLen;
        while (e + 4 <= stop) {
          const id = cd.readUInt16LE(e);
          const len = cd.readUInt16LE(e + 2);
          if (id === 0x0001) {
            let q = e + 4;
            if (size === 0xffffffff) (size = Number(cd.readBigUInt64LE(q))), (q += 8);
            if (compressed === 0xffffffff) (compressed = Number(cd.readBigUInt64LE(q))), (q += 8);
            if (offset === 0xffffffff) offset = Number(cd.readBigUInt64LE(q));
          }
          e += 4 + len;
        }
      }
      items.push({ name: cd.toString('utf8', p + 46, p + 46 + nameLen), method: cd.readUInt16LE(p + 10), crc: cd.readUInt32LE(p + 16), compressed, size, offset });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return items;
  } finally {
    await fh.close();
  }
}

/** The biggest table of contents and the biggest file inside a zip that are read: past these, the file is damaged or made to fill the memory. */
const MAX_ZIP_CONTENTS = 256 * 1024 * 1024;
const MAX_ZIP_FILE = 256 * 1024 * 1024;

/** One file of a zip, read from where its table of contents says it is. */
export async function zipRead(path: string, item: ZipItem): Promise<Buffer> {
  const fh = await open(path, 'r');
  try {
    if (item.compressed > MAX_ZIP_FILE || item.size > MAX_ZIP_FILE || item.offset + item.compressed > (await fh.stat()).size) throw new Error(`${item.name}: too big, or not all there`);
    const head = Buffer.alloc(30);
    await fh.read(head, 0, 30, item.offset);
    if (head.readUInt32LE(0) !== 0x04034b50) throw new Error(`${item.name}: not where the zip says`);
    const start = item.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    const data = Buffer.alloc(item.compressed);
    await fh.read(data, 0, item.compressed, start);
    if (item.method === 0) return data;
    if (item.method === 8) return inflateRawSync(data, { maxOutputLength: MAX_ZIP_FILE });
    throw new Error(`${item.name}: packed a way Squirrelcade can't read (method ${item.method})`);
  } finally {
    await fh.close();
  }
}

/**
 * What a CBZ's pages are, from its table of contents alone (D243): each page's CRC-32 and size, in page order. The same
 * pictures give the same fingerprint however the file is dated, packed or tagged (a library copied to another disk, a
 * ComicInfo.xml written into it, pages renamed in the same order); another scan of the issue never does.
 */
export function pagesFingerprint(items: readonly ZipItem[]): string {
  const byName = new Map<string, ZipItem>();
  for (const i of items) if (!byName.has(i.name)) byName.set(i.name, i);
  const hash = createHash('sha1');
  for (const name of pageNames(items.map((i) => i.name))) {
    const page = byName.get(name)!;
    hash.update(`${page.crc}:${page.size};`);
  }
  return hash.digest('hex');
}

/** A reader's game (D315) that the owner confirms is the owner's from then on. */
const OWNERS_NOW = "source = CASE source WHEN 'read' THEN 'owner' ELSE source END";

/** The widths a page is made at for screens (D182): a step up from what's asked, so few are made and kept. */
const PAGE_WIDTHS = [240, 480, 800, 1200, 1600, 2400, 3200, 4000];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS magazines (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, folder TEXT NOT NULL, publisher TEXT);
CREATE TABLE IF NOT EXISTS issues (
  id INTEGER PRIMARY KEY, magazine_id INTEGER NOT NULL, path TEXT NOT NULL UNIQUE, file_size INTEGER NOT NULL, file_mtime INTEGER NOT NULL,
  number TEXT, volume TEXT, year INTEGER, month INTEGER, title TEXT, pages INTEGER NOT NULL DEFAULT 0, named_by TEXT NOT NULL,
  owner_year INTEGER, owner_month INTEGER, text_state TEXT NOT NULL DEFAULT 'none', problem TEXT, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS issues_magazine ON issues(magazine_id);
CREATE TABLE IF NOT EXISTS pages (issue_id INTEGER NOT NULL, n INTEGER NOT NULL, text TEXT NOT NULL, words TEXT NOT NULL, width INTEGER, height INTEGER, source TEXT NOT NULL, PRIMARY KEY (issue_id, n));
CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(text, issue_id UNINDEXED, n UNINDEXED, tokenize = 'unicode61 remove_diacritics 2');
CREATE TABLE IF NOT EXISTS page_search (issue_id INTEGER NOT NULL, n INTEGER NOT NULL, row INTEGER NOT NULL, PRIMARY KEY (issue_id, n)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mentions (
  id INTEGER PRIMARY KEY, issue_id INTEGER NOT NULL, page INTEGER NOT NULL, platform_key TEXT, title TEXT NOT NULL, title_key TEXT NOT NULL,
  printed TEXT, kind TEXT, score TEXT, source TEXT NOT NULL, confidence REAL, state TEXT NOT NULL, box TEXT, created_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS mentions_one ON mentions(issue_id, page, title_key, source);
CREATE INDEX IF NOT EXISTS mentions_title ON mentions(title_key);
CREATE TABLE IF NOT EXISTS mention_rules (printed_key TEXT NOT NULL, magazine TEXT NOT NULL, answer TEXT NOT NULL, PRIMARY KEY (printed_key, magazine));
CREATE TABLE IF NOT EXISTS gap_answers (magazine TEXT NOT NULL, key TEXT NOT NULL, answer TEXT NOT NULL, PRIMARY KEY (magazine, key));
CREATE TABLE IF NOT EXISTS magazine_languages (magazine TEXT NOT NULL PRIMARY KEY, language TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS magazine_language_checks (magazine TEXT NOT NULL PRIMARY KEY, result TEXT NOT NULL, ask INTEGER NOT NULL DEFAULT 0, checked_at TEXT NOT NULL);
-- New text waiting for the rest of its issue: the issue's own text and search stay as they are meanwhile. No state yet: only failed tries, and
-- downs, the times the reader went down with the page in hand.
CREATE TABLE IF NOT EXISTS new_pages (
  issue_id INTEGER NOT NULL, n INTEGER NOT NULL, text TEXT NOT NULL DEFAULT '', state TEXT, tries INTEGER NOT NULL DEFAULT 0,
  downs INTEGER NOT NULL DEFAULT 0, lines TEXT, width INTEGER, height INTEGER,
  file_size INTEGER NOT NULL, file_mtime INTEGER NOT NULL, PRIMARY KEY (issue_id, n)
) WITHOUT ROWID;
`;

/** A game on a magazine's page (D191): from a review's citation, the page's text, a reader's answer (D315), or the owner's own mark. */
export interface MentionView {
  id: number;
  issueId: number;
  issue: string;
  magazine: string;
  page: number;
  version: number;
  platformKey: string | null;
  title: string;
  /** The words on the page (or the citation's outlet) it was found by. */
  printed: string | null;
  /** review, preview, feature... when known. */
  kind: string | null;
  score: string | null;
  source: 'citation' | 'ocr' | 'owner' | 'read';
  /** Whose answer about the page gave it (D315), when it wasn't the page's own words. */
  reader: string | null;
  /** linked (it's this game), or suggested (to answer on Review > Magazines). */
  state: 'linked' | 'suggested';
  confidence: number | null;
  /** Where it is on the page, in the scan's pixels (from the text's word boxes, or the owner's box). */
  box: [number, number, number, number] | null;
  /**
   * The consoles the page names ("PS2", "Nintendo 64"), worked out once when its games are found (item 11 of the owner's
   * 1.3 list): the chest fills when you have the game on one of them it came out on, else on the mention's console.
   */
  consoles: string[];
}

interface MentionRow {
  id: number;
  issue_id: number;
  page: number;
  platform_key: string | null;
  title: string;
  title_key: string;
  printed: string | null;
  kind: string | null;
  score: string | null;
  source: string;
  confidence: number | null;
  state: string;
  box: string | null;
  consoles?: string | null;
  reader?: string | null;
  issue_pages: number;
  version: number;
  magazine: string;
}

/** The language a magazine is printed in, as the owner set it; 'auto' (nothing stored) leaves it to Squirrelcade. */
export const MAGAZINE_LANGUAGES = ['auto', 'en', 'ja'] as const;
export type MagazineLanguage = (typeof MAGAZINE_LANGUAGES)[number];

/**
 * Whether a magazine is Japanese, from the text the Japanese reader found on a few of its inside pages. Kana tells:
 * Japanese pages are full of it, and other languages have none (kanji alone could be Chinese). Each page is judged by
 * itself, so one full-page Japanese ad can't outweigh the English pages around it:
 * - Japanese: at least two pages are, and none is clearly something else.
 * - Not Japanese: at least two pages clearly aren't (a few Japanese titles on a page don't make it Japanese).
 * - Unclear: anything else, such as pages with hardly any text.
 * On trial pages, kana was 49% to 76% of the letters in Japanese magazines and 0% in English ones, so the limits
 * leave a wide band in between.
 */
export type JapaneseVerdict = 'japanese' | 'not-japanese' | 'unclear';
const PAGE_MIN_LETTERS = 100;
const JAPANESE_KANA_SHARE = 0.3;
const OTHER_KANA_SHARE = 0.1;
export function judgeJapanese(pages: readonly string[]): JapaneseVerdict {
  let japanese = 0;
  let other = 0;
  for (const text of pages) {
    const letters = text.match(/\p{L}/gu)?.length ?? 0;
    if (letters < PAGE_MIN_LETTERS) continue;
    const share = (text.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu)?.length ?? 0) / letters;
    if (share >= JAPANESE_KANA_SHARE) japanese++;
    else if (share < OTHER_KANA_SHARE) other++;
  }
  if (other >= 2) return 'not-japanese';
  return japanese >= 2 && other === 0 ? 'japanese' : 'unclear';
}

/** The three pages (from 1) to judge an issue by: about a quarter, half and three quarters in, never a cover, always the same ones. None for an issue too short to have three. */
export function pagesToJudge(pages: number): number[] {
  return pages < 5 ? [] : [1, 2, 3].map((k) => 1 + Math.round(((pages - 1) * k) / 4));
}

/** A magazine, as Leaves lists it. */
export interface MagazineView {
  id: number;
  name: string;
  publisher: string | null;
  issues: number;
  from: number | null;
  to: number | null;
  /** The issue whose cover stands for it (the first). */
  coverIssue: number | null;
  withText: number;
  language: MagazineLanguage;
  /** The check couldn't tell its language and nobody has chosen it, so Leaves asks (only with a Japanese reader set up). */
  askLanguage: boolean;
}

/** What Settings > Magazines says of the Japanese reader. */
export interface JapaneseReaderView {
  /** Whether it's up now. */
  answers: boolean;
  /** It was down earlier in the reading hours now running, so it's left alone until the next night. */
  restsTonight: boolean;
  /** What waits for it, in the magazines known to be Japanese: their first reads, and the older text to read again. */
  first: { issues: number; pages: number };
  again: { issues: number; pages: number };
  /** The hours all that takes; null until its speed is known. */
  hours: number | null;
  /** Magazines whose language is still to be checked: more may wait once it is. */
  unchecked: number;
}

/** An issue, as a magazine's page lists it. */
export interface IssueView {
  id: number;
  magazineId: number;
  magazine: string;
  label: string;
  number: string | null;
  volume: string | null;
  year: number | null;
  month: number | null;
  title: string | null;
  pages: number;
  /** No date: on Name these, for the owner to give one. */
  needsDate: boolean;
  /** A date nobody gave (D181): from the magazine index, or worked out from its number; null otherwise. */
  dateFrom: 'index' | 'numbering' | null;
  /** The file's page of printed page 1 less one, when the owner set it (D191). */
  pageOffset: number | null;
  text: 'none' | 'hocr' | 'ocr' | 'failed';
  problem: string | null;
  version: number;
}

/** A print magazine your games' review tables cite (D221; RootsService.citedMagazines), kept for What's missing. */
export interface CitedWork {
  name: string;
  games: number;
  otherLanguage: number;
  examples: string[];
  issues: Record<string, number>;
}

/** A magazine's missing issues (D221), as What's missing shows them. */
export interface MissingView {
  id: number;
  name: string;
  /** The issues you have. */
  issues: number;
  first: { number: number; volume: number | null } | null;
  last: { number: number; volume: number | null } | null;
  unnumbered: number;
  byVolume: boolean;
  /** The run's first and last issue, as the owner named them. */
  runFirst: number | null;
  runLast: number | null;
  /** Each with how many of your games it reviews (Wikipedia's citations), when known. */
  missing: (MissingIssue & { cited: number })[];
  jumps: NumberJump[];
  months: (MissingMonth & { cited: number })[];
  /** The owner's answers on its gaps (not, none, missing), to take one back. */
  answers: { key: string; answer: string }[];
  /** The numbers or months it never printed, from the magazine index ("#81", "v6#1", "1982-01"): not counted. */
  neverPrinted: string[];
}

/** A magazine you don't have that your games' reviews are in (D221). */
export interface SuggestedMagazine {
  name: string;
  games: number;
  examples: string[];
}

/** A place to look for an issue (Settings > Magazines > Where to look for an issue): its name and address, with {q}... */
export interface FindLink {
  name: string;
  url: string;
}

/** A name to compare magazines by: lower case, letters and digits, no "the" or "magazine". */
const magazineKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^the /, '')
    .replace(/ magazine$/, '')
    .trim();

/** A search's answer: a page, with the words found marked (between [ and ]). */
export interface PageHit {
  issueId: number;
  label: string;
  page: number;
  snippet: string;
}

/**
 * Reads one page with Tesseract: its hOCR (the image's bytes in), for the night's reading. "sparse" is the second
 * read's way (D244): every bit of text it can find, with no layout analysis.
 */
export type PageReader = (image: Buffer, threads: number, mode?: 'sparse') => Promise<string>;

/** What a page's reading says when Tesseract was ended from outside (out of memory) or crashed, which its layout analysis does on some pages. */
const TESSERACT_KILLED = 'Tesseract stopped (null)';

/** Tesseract, at the lowest priority ("nice"), the page on its standard input, its hOCR out. */
export const tesseract: PageReader = (image, threads, mode) =>
  new Promise((resolve, reject) => {
    const child = spawn('nice', ['-n', '19', 'tesseract', 'stdin', 'stdout', '-l', 'eng', ...(mode === 'sparse' ? ['--psm', '11'] : []), 'hocr'], { env: { ...process.env, OMP_THREAD_LIMIT: String(threads) }, windowsHide: true });
    const out: Buffer[] = [];
    child.stdout.on('data', (d: Buffer) => out.push(d));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out).toString('utf8')) : reject(new Error(`Tesseract stopped (${code})`))));
    child.stdin.end(image);
  });

/** How many times a page may take too long before it counts as unreadable. */
const NEW_PAGE_TRIES = 3;
/** How often a page being read is checked against the settings and the reading hours. */
const STOP_CHECK_MS = 1000;

/** A page's text to keep, with its words' boxes; from the Japanese reader, with its lines instead (`read`), and no words. */
interface PageToKeep {
  n: number;
  text: string;
  words: PageWord[];
  read?: ReadPage;
}

/** An exported page: from its lines when the export has them (`json`) and they make sense, otherwise from its hOCR. */
function exportedPage(n: number, hocr: string, json: string | null): PageToKeep {
  const read = json === null ? null : asReadPage(json);
  return read ? { n, text: read.text, words: [], read } : { n, ...parseHocr(hocr) };
}

/** A stored page's words: as they were read, or made from its lines where the reader gave only those. */
export function wordsOf(page: { words: string; lines: string | null }): PageWord[] {
  const words = JSON.parse(page.words) as PageWord[];
  return words.length || !page.lines ? words : wordsFromLines(JSON.parse(page.lines) as Parameters<typeof wordsFromLines>[0]);
}

/** A page to read again, and the size and time of the file it's in. */
export interface NewPage {
  issueId: number;
  n: number;
  size: number;
  mtime: number;
}

interface PagePicture {
  data: Buffer;
  type: string;
}

/** A strategy guide as the pages show it; version changes with its file, so a browser never keeps an old page. */
export interface GuideView {
  id: number;
  title: string;
  publisher: string | null;
  year: number | null;
  consoles: string[];
  pages: number;
  problem: string | null;
  version: number;
}
type GuideRow = Omit<GuideView, 'consoles'> & { consoles: string };
const GUIDE_FIELDS = 'g.id, g.title, g.publisher, g.year, g.consoles, g.pages, g.problem, g.file_mtime AS version';
const guideView = (row: GuideRow): GuideView => ({ ...row, consoles: JSON.parse(row.consoles) as string[] });

/** Which guides the Guides list shows: unmatched ones have no game, no suggestion, and aren't a general book. */
export const GUIDE_SHOWS = ['all', 'unmatched', 'suggested', 'general'] as const;
export type GuideShow = (typeof GUIDE_SHOWS)[number];
/** A guide in the Guides list, with its games: 'linked' ones, and 'suggested' ones waiting for the owner. */
export interface ListedGuide extends GuideView {
  general: boolean;
  games: { title: string; source: 'name' | 'owner'; state: 'linked' | 'suggested' }[];
}
export interface GuideList {
  guides: ListedGuide[];
  /** How many the search finds under what's shown, before the page is cut. */
  total: number;
  /** How many the search finds under each filter. */
  counts: Record<GuideShow, number>;
}
const GUIDE_IN: Record<GuideShow, (guide: ListedGuide) => boolean> = {
  all: () => true,
  unmatched: (guide) => !guide.general && guide.games.length === 0,
  suggested: (guide) => guide.games.some((x) => x.state === 'suggested'),
  general: (guide) => guide.general,
};
const plainText = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export class MagazineService {
  private db: Database.Database | null = null;
  /** Until when the page reader may still be on a page that was dropped partway. */
  private readerBusyUntil = 0;
  /** How long to wait for a Japanese reader that's gone: it restarts now and then, which takes seconds. */
  readerGapMs = 60_000;
  /** How long a run leaves a Japanese reader that didn't answer alone, before it's tried again. */
  readerRetryMs = 30 * 60_000;
  /** searchMapped's answer once it's yes (it never goes back). */
  private mapped = false;
  /** The table of contents of the CBZs read lately (a page turned reads only its picture). */
  private contents = new Map<string, { mtime: number; pages: ZipItem[] }>();

  /** The games a strategy guide can be about (setGuideGames). */
  private guideGames: () => Iterable<GuideGame> = () => [];

  constructor(
    private readonly settings: SettingsService,
    private readonly env: Env,
    private readonly log: Logger,
    private readonly readPage: PageReader = tesseract,
  ) {}

  /** Where the scan finds the games its guides can be about; without it, guides keep the links they have. */
  setGuideGames(games: () => Iterable<GuideGame>): void {
    this.guideGames = games;
  }

  enabled(): boolean {
    return this.settings.get('features.magazines') === true;
  }

  /** The magazines folder: the setting, else /magazines in Docker. */
  folder(): string | null {
    return this.settings.get('magazines.folder') || (this.env.inDocker ? '/magazines' : null);
  }

  private textFolder(): string | null {
    const f = this.folder();
    return this.settings.get('magazines.textFolder') || (f ? join(f, '_derived') : null);
  }

  /** Leaves' own database, opened the first time it's needed. */
  private store(): Database.Database {
    if (!this.db) {
      this.db = new Database(join(this.env.configDir, 'magazines.db'));
      this.db.pragma('journal_mode = WAL');
      this.db.exec(SCHEMA);
      this.db.exec(GUIDE_SCHEMA);
      this.db.exec(READINGS_SCHEMA);
      const guideColumns = (this.db.prepare('PRAGMA table_info(guides)').all() as { name: string }[]).map((c) => c.name);
      if (!guideColumns.includes('owner_general')) this.db.exec('ALTER TABLE guides ADD COLUMN owner_general INTEGER');
      // D181: where a date nobody gave came from (the magazine index, or the issue's number); null for a file's own.
      const columns = (this.db.prepare('PRAGMA table_info(issues)').all() as { name: string }[]).map((c) => c.name);
      if (!columns.includes('date_from')) this.db.exec('ALTER TABLE issues ADD COLUMN date_from TEXT');
      // D191: the file's page of printed page 1 less one (covers, inserts), set once by the owner ("this is page 28").
      if (!columns.includes('page_offset')) this.db.exec('ALTER TABLE issues ADD COLUMN page_offset INTEGER');
      // D209: when an issue's text was read or brought in, for an export of only what's new since the last.
      if (!columns.includes('text_at')) this.db.exec('ALTER TABLE issues ADD COLUMN text_at TEXT');
      // D243: the fingerprint of the file's pages (pagesFingerprint), to tell another scan under the same name.
      if (!columns.includes('fingerprint')) this.db.exec('ALTER TABLE issues ADD COLUMN fingerprint TEXT');
      // D244: when an issue's thin pages were read a second time (null: not yet, or its text is new).
      if (!columns.includes('second_at')) this.db.exec('ALTER TABLE issues ADD COLUMN second_at TEXT');
      if (!columns.includes('japanese_at')) this.db.exec('ALTER TABLE issues ADD COLUMN japanese_at TEXT');
      // The consoles a mention's page names (item 11 of the owner's 1.3 list), for the chest on its game.
      if (!(this.db.prepare('PRAGMA table_info(mentions)').all() as { name: string }[]).some((c) => c.name === 'consoles')) this.db.exec('ALTER TABLE mentions ADD COLUMN consoles TEXT');
      // The keys of the words a game was found by, for the owner's answer about it (null: found before this was kept).
      if (!(this.db.prepare('PRAGMA table_info(mentions)').all() as { name: string }[]).some((c) => c.name === 'rule_keys')) this.db.exec('ALTER TABLE mentions ADD COLUMN rule_keys TEXT');
      if (!(this.db.prepare('PRAGMA table_info(mentions)').all() as { name: string }[]).some((c) => c.name === 'reader')) this.db.exec('ALTER TABLE mentions ADD COLUMN reader TEXT');
      // Where each line is on the page, when the reader gives lines and not words.
      if (!(this.db.prepare('PRAGMA table_info(pages)').all() as { name: string }[]).some((c) => c.name === 'lines')) this.db.exec('ALTER TABLE pages ADD COLUMN lines TEXT');
    }
    return this.db;
  }

  close(): void {
    this.db?.close();
    this.db = null;
    this.mapped = false;
  }

  /**
   * The task: the magazines folder read (a folder for each magazine, an issue a CBZ), each changed file's table of
   * contents and ComicInfo.xml read, gone files forgotten, then the text that came with the scans brought in.
   */
  async scan(progress: (line: string) => void = () => undefined): Promise<string | { message: string; warning: true }> {
    if (!this.enabled()) return 'Leaves is off';
    const root = this.folder();
    if (!root || !existsSync(root)) return `The magazines folder${root ? ` (${root})` : ''} can't be found: name it on Settings > Magazines, or mount it at /magazines.`;
    const db = this.store();
    // D244: the pages read by an earlier version are tied to their rows in the search first (once), so that what
    // follows takes an issue's rows out without reading the whole search table.
    await this.mapSearch();
    const skip = this.settings.get('magazines.skip');
    const seen = new Set<string>();
    let added = 0;
    let changed = 0;
    let replaced = 0;
    let failed = 0;
    let locked = 0;
    type Known = { id: number; path: string; size: number; mtime: number; pages: number; fingerprint: string | null };
    const known = new Map((db.prepare('SELECT id, path, file_size AS size, file_mtime AS mtime, pages, fingerprint FROM issues').all() as Known[]).map((r) => [r.path, r]));
    const fingerprinted = db.prepare('UPDATE issues SET fingerprint = ? WHERE id = ?');
    // D196: a folder Squirrelcade can't enter is said plainly (the task fails, so System > Status shows it), and
    // what was read of it before is kept.
    let entries: Dirent[];
    try {
      entries = await readdir(root, { withFileTypes: true });
    } catch (err) {
      throw new Error(lockedMessage(root, err));
    }
    // The strategy guides' folder isn't a magazine: read on its own below, and left alone when guides are off.
    const guidesFolder = this.settings.get('magazines.guidesFolder');
    for (const dir of entries.filter((d) => d.isDirectory() && !skippedName(d.name, skip) && !isGuidesFolder(d.name, guidesFolder))) {
      progress(dir.name);
      // A folder or file that can't be read (its permissions) is said in the log and passed over: the rest is read,
      // and what was read of it before is kept.
      let files: Dirent[];
      try {
        files = await readdir(join(root, dir.name), { withFileTypes: true });
      } catch (err) {
        if (isLocked(err)) locked++;
        else failed++;
        this.log.warn({ context: 'magazines' }, `${dir.name} couldn't be read: ${err instanceof Error ? err.message : String(err)}`);
        for (const p of known.keys()) if (p.startsWith(`${dir.name}/`)) seen.add(p);
        continue;
      }
      for (const file of files.filter((f) => f.isFile() && /\.cbz$/i.test(f.name) && !skippedName(f.name, skip))) {
        const path = join(root, dir.name, file.name);
        const rel = relative(root, path).replace(/\\/g, '/');
        seen.add(rel);
        try {
          const st = await stat(path);
          const mtime = Math.round(st.mtimeMs);
          const was = known.get(rel);
          if (was && was.size === st.size && was.mtime === mtime) {
            // Read by a version that kept no fingerprint (before D243): taken once, from the table of contents, and
            // its text left as it is. A file that can't be opened now waits for the next read.
            if (was.fingerprint === null) {
              try {
                fingerprinted.run(pagesFingerprint(await zipContents(path)), was.id);
              } catch {
                // Tried again at the next read.
              }
            }
            continue;
          }
          const items = await zipContents(path);
          const info = items.find((i) => /(^|\/)comicinfo\.xml$/i.test(i.name));
          const fromInfo = info ? parseComicInfo((await zipRead(path, info)).toString('utf8')) : null;
          const fromName = issueFromFileName(file.name);
          const issue: IssueInfo = fromInfo?.magazine ? { ...fromName, ...Object.fromEntries(Object.entries(fromInfo).filter(([, v]) => v !== null)) } : fromName;
          const pages = pageNames(items.map((i) => i.name)).length;
          const fingerprint = pagesFingerprint(items);
          // D243: a known file with other pages than before is another scan under the same name. Told by its pages'
          // fingerprint; for an issue that has none yet, by its size or its number of pages. A new date alone (a
          // library copied to another disk) or the same pages packed or tagged again is the same scan: its text stays.
          const otherPages = was !== undefined && (was.fingerprint !== null ? was.fingerprint !== fingerprint : was.size !== st.size || was.pages !== pages);
          db.transaction(() => {
            this.saveIssue(rel, dir.name, issue, pages, st.size, mtime, fromInfo?.magazine ? 'comicinfo' : 'filename', fingerprint);
            if (was && otherPages) this.unread(was.id, pages, was.pages === pages);
          })();
          if (was && otherPages) {
            replaced++;
            this.log.info({ context: 'magazines' }, `${rel} has other pages than before (${was.pages} then, ${pages} now): its text and the games found in it are dropped, and it's back in line to be read`);
          }
          if (was) changed++;
          else added++;
        } catch (err) {
          if (isLocked(err)) locked++;
          else failed++;
          this.log.warn({ context: 'magazines' }, `${rel} couldn't be read: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
    // Files gone from the folder: their issues, and their text, forgotten.
    const gone = [...known.keys()].filter((p) => !seen.has(p));
    for (const p of gone) this.forget(p);
    this.clearOrphans();
    const guides = this.settings.get('magazines.guides')
      ? await scanGuides({ db, root, folders: entries.filter((d) => d.isDirectory() && isGuidesFolder(d.name, guidesFolder)).map((d) => d.name), skip, log: this.log, progress, games: this.guideGames, suggest: this.settings.get('magazines.guidesSuggest') })
      : null;
    const dated = this.fillDates();
    const requeued = this.requeueUnlocked();
    const text = await this.importText(progress);
    // D209: a friend's text export left in the text folder is read once (by its name, size and date).
    let shared = 0;
    const base = this.textFolder();
    if (base && existsSync(base)) {
      for (const name of (await readdir(base)).filter((n) => /\.zip$/i.test(n))) {
        const st = await stat(join(base, name));
        const key = `textzip:${name}|${st.size}|${Math.round(st.mtimeMs)}`;
        if (this.stateOf(key)) continue;
        try {
          shared += (await this.importTextZip(join(base, name), { rules: false }, progress)).filled;
        } catch (err) {
          this.log.warn({ context: 'magazines' }, `${name} in the text folder couldn't be read: ${err instanceof Error ? err.message : String(err)}`);
        }
        this.setState(key, new Date().toISOString());
      }
    }
    const issues = (db.prepare('SELECT COUNT(*) AS n FROM issues').get() as { n: number }).n;
    const message = `${issues} issues${added > 0 ? `, ${added} new` : ''}${changed > 0 ? `, ${changed} changed` : ''}${replaced > 0 ? ` (${replaced} with other pages, to be read again)` : ''}${gone.length > 0 ? `, ${gone.length} gone` : ''}${failed > 0 ? `, ${failed} couldn't be read` : ''}${locked > 0 ? `, ${locked} couldn't be opened (their permissions: Help > Magazines)` : ''}${requeued > 0 ? `; ${requeued} back in line for their text` : ''}${dated > 0 ? `; ${dated} dated by the magazine index` : ''}${text > 0 ? `; text brought in for ${text}` : ''}${shared > 0 ? `; a friend's text for ${shared}` : ''}${guides?.message ? `; ${guides.message}` : ''}`;
    return locked > 0 || failed > 0 || guides?.warning ? { message, warning: true } : message;
  }

  /**
   * D196: the issues the night's reading marked failed because their file couldn't be opened (the folder locked by
   * its permissions) go back in line once it can be read, and so do those an earlier version gave up on because of one
   * page that Tesseract stopped on. How many did.
   */
  requeueUnlocked(): number {
    const root = this.folder();
    if (!root) return 0;
    const db = this.store();
    const rows = db.prepare("SELECT id, path FROM issues WHERE text_state = 'failed' AND (problem LIKE 'EACCES%' OR problem LIKE 'EPERM%' OR problem LIKE '%permission denied%' OR problem = ? OR problem LIKE 'Page % takes more memory to read than there is')").all(TESSERACT_KILLED) as { id: number; path: string }[];
    let n = 0;
    const back = db.prepare("UPDATE issues SET text_state = 'none', problem = NULL WHERE id = ?");
    for (const r of rows) {
      try {
        accessSync(join(root, r.path), constants.R_OK);
        back.run(r.id);
        n++;
      } catch {
        // Still locked: it waits for the next look.
      }
    }
    return n;
  }

  private saveIssue(path: string, folder: string, info: IssueInfo, pages: number, size: number, mtime: number, namedBy: string, fingerprint: string): void {
    const db = this.store();
    const name = info.magazine ?? folder;
    db.prepare('INSERT INTO magazines (name, folder, publisher) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET publisher = COALESCE(excluded.publisher, publisher)').run(name, folder, info.publisher);
    const magazine = (db.prepare('SELECT id FROM magazines WHERE name = ?').get(name) as { id: number }).id;
    db.prepare(
      `INSERT INTO issues (magazine_id, path, file_size, file_mtime, number, volume, year, month, title, pages, named_by, updated_at, fingerprint) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(path) DO UPDATE SET magazine_id = excluded.magazine_id, file_size = excluded.file_size, file_mtime = excluded.file_mtime, number = excluded.number, volume = excluded.volume,
         year = excluded.year, month = excluded.month, date_from = NULL, title = excluded.title, pages = excluded.pages, named_by = excluded.named_by, problem = NULL, updated_at = excluded.updated_at,
         fingerprint = excluded.fingerprint`,
    ).run(magazine, path, size, mtime, info.number, info.volume, info.year, info.month, info.title, pages, namedBy, new Date().toISOString(), fingerprint);
    this.contents.delete(path);
  }

  /**
   * An issue's page text and its rows in the search. The search's table has no index by issue (asking it for an
   * issue's rows reads the whole table, which held the server for up to half a minute on a big library): each page's
   * row is kept by its number instead (page_search, D244: a small table of its own, so filling it in never rewrites a
   * page's words), and the rows are taken out by it. Only a page read before that was kept, and not yet tied to its
   * row by mapSearch, still takes the slow way.
   */
  private dropText(issueId: number): void {
    const db = this.store();
    if (!db.prepare('SELECT 1 FROM pages WHERE issue_id = ? LIMIT 1').get(issueId)) return;
    const untied =
      !this.searchMapped() &&
      db.prepare("SELECT 1 FROM pages p WHERE p.issue_id = ? AND trim(p.text) <> '' AND NOT EXISTS (SELECT 1 FROM page_search s WHERE s.issue_id = p.issue_id AND s.n = p.n) LIMIT 1").get(issueId);
    if (untied) db.prepare('DELETE FROM pages_fts WHERE issue_id = ?').run(issueId);
    else db.prepare('DELETE FROM pages_fts WHERE rowid IN (SELECT row FROM page_search WHERE issue_id = ?)').run(issueId);
    db.prepare('DELETE FROM page_search WHERE issue_id = ?').run(issueId);
    db.prepare('DELETE FROM pages WHERE issue_id = ?').run(issueId);
  }

  /** Whether every page read before page_search was kept has been tied to its row in the search (mapSearch). */
  private searchMapped(): boolean {
    this.mapped ||= this.readState('searchMapped') === '1';
    return this.mapped;
  }

  /**
   * Ties the pages read before D244 to their rows in the search, once: the search's rows are read through from the
   * first to the last, a few hundred at a time with requests let in between, and each row's number is kept for its
   * page. They are read from the search's own table of rows (pages_fts_content: its id is the row's number, c1 and c2
   * the issue and the page), which is found by row number at once; asked for a range of rows, the search itself reads
   * from its first row every time (measured: the last rows of 60,000 took 150 times as long as the first). A row whose page is gone (an issue forgotten before its rows were) is taken out on the way. It picks
   * up where it stopped. How many rows it tied.
   */
  async mapSearch(): Promise<number> {
    if (this.searchMapped()) return 0;
    const db = this.store();
    const rows = db.prepare('SELECT id, c1 AS issue, c2 AS n FROM pages_fts_content WHERE id > ? ORDER BY id LIMIT 300');
    const there = db.prepare('SELECT 1 FROM pages WHERE issue_id = ? AND n = ?');
    const tie = db.prepare('INSERT OR REPLACE INTO page_search (issue_id, n, row) VALUES (?, ?, ?)');
    const gone = db.prepare('DELETE FROM pages_fts WHERE rowid = ?');
    let from = Number(this.readState('searchMappedTo') ?? 0);
    let tied = 0;
    for (;;) {
      const some = rows.all(from) as { id: number; issue: number; n: number }[];
      if (some.length === 0) break;
      from = some.at(-1)!.id;
      db.transaction(() => {
        for (const r of some) {
          if (there.get(r.issue, r.n)) {
            tie.run(r.issue, r.n, r.id);
            tied++;
          } else gone.run(r.id);
        }
        this.writeState('searchMappedTo', String(from));
      })();
      await new Promise((resolve) => setImmediate(resolve));
    }
    this.writeState('searchMapped', '1');
    this.mapped = true;
    if (tied > 0) this.log.info({ context: 'magazines' }, `${tied} pages tied to their rows in the search`);
    return tied;
  }

  /**
   * A known issue whose file holds other pages now (D243): what was read from the old ones goes, and it's back in line
   * for its text.
   * - Its page text, its rows in the search and the games found in that text (answered ones too: an answer lives on as
   *   a rule for those words, applied when the new text is looked through) are dropped, with the mark that it was
   *   looked through.
   * - The owner's own marks stay, on the page and in the box they were given (they can't be made again; Not on this
   *   page, on the game's card, takes one off), but for a mark on a page past the new last one.
   * - The printed page offset stays when the file has as many pages as before, and is forgotten when it hasn't: a
   *   wrong one would open every cited review at the wrong page, an unknown one asks once.
   * - Cited reviews are left to seedCitations, which makes them all again each day.
   * - A reader's answers (D315) were about the old scan's pages, so they go, with the games they gave.
   */
  private unread(issueId: number, pages: number, samePageCount: boolean): void {
    const db = this.store();
    this.dropText(issueId);
    db.prepare("DELETE FROM mentions WHERE issue_id = ? AND (source IN ('ocr', 'read') OR (source = 'owner' AND page > ?))").run(issueId, pages);
    db.prepare('DELETE FROM readings WHERE issue_id = ?').run(issueId);
    db.prepare('DELETE FROM state WHERE key = ?').run(`spotted:${issueId}`);
    db.prepare('DELETE FROM new_pages WHERE issue_id = ?').run(issueId);
    db.prepare(`UPDATE issues SET text_state = 'none', text_at = NULL, second_at = NULL, japanese_at = NULL${samePageCount ? '' : ', page_offset = NULL'} WHERE id = ?`).run(issueId);
  }

  /**
   * The next page of an issue whose new text isn't held yet, with the file's size and time to save it under; null when
   * every page is read or unreadable (or there's no such issue). New text from a file that has changed since goes first.
   */
  nextNewPage(issueId: number, after = 0): NewPage | null {
    const db = this.store();
    const issue = db.prepare('SELECT pages, file_size AS size, file_mtime AS mtime FROM issues WHERE id = ?').get(issueId) as { pages: number; size: number; mtime: number } | undefined;
    if (!issue) return null;
    db.prepare('DELETE FROM new_pages WHERE issue_id = ? AND (file_size <> ? OR file_mtime <> ?)').run(issueId, issue.size, issue.mtime);
    const held = new Set(db.prepare('SELECT n FROM new_pages WHERE issue_id = ? AND state IS NOT NULL').pluck().all(issueId) as number[]);
    for (let n = after + 1; n <= issue.pages; n++) if (!held.has(n)) return { issueId, n, size: issue.size, mtime: issue.mtime };
    return null;
  }

  /** Holds a page's new text ('' when it has none) with its lines' places and the picture's size, or null when it can't be read. False when the issue's file has changed since. */
  saveNewPage(page: NewPage, read: ReadPage | null): boolean {
    const saved = this.store()
      .prepare(
        `INSERT INTO new_pages (issue_id, n, text, state, lines, width, height, file_size, file_mtime)
         SELECT id, @n, @text, @state, @lines, @width, @height, file_size, file_mtime FROM issues WHERE id = @issueId AND file_size = @size AND file_mtime = @mtime
         ON CONFLICT (issue_id, n) DO UPDATE SET text = excluded.text, state = excluded.state, lines = excluded.lines, width = excluded.width, height = excluded.height, file_size = excluded.file_size, file_mtime = excluded.file_mtime`,
      )
      .run({
        ...page,
        text: read?.text ?? '',
        state: read ? 'read' : 'unreadable',
        lines: read ? JSON.stringify(read.lines) : null,
        width: read?.width ?? null,
        height: read?.height ?? null,
      });
    return saved.changes > 0;
  }

  /**
   * Counts a page the reader failed on or took too long over while it was up (readerAnswers); after NEW_PAGE_TRIES
   * it's unreadable, so one page can't hold up its issue for good. 'downs' counts apart, by the same
   * limit, for the page in hand when the reader went down. False when the issue's file has changed since.
   */
  failedNewPage(page: NewPage, count: 'tries' | 'downs' = 'tries'): boolean {
    const counted = this.store()
      .prepare(
        `INSERT INTO new_pages (issue_id, n, ${count}, file_size, file_mtime)
         SELECT id, @n, 1, file_size, file_mtime FROM issues WHERE id = @issueId AND file_size = @size AND file_mtime = @mtime
         ON CONFLICT (issue_id, n) DO UPDATE SET ${count} = ${count} + 1, state = CASE WHEN ${count} + 1 >= @most THEN 'unreadable' END WHERE state IS NULL`,
      )
      .run({ ...page, most: NEW_PAGE_TRIES });
    return counted.changes > 0;
  }

  /**
   * Puts an issue's new text in place of the old, once every page is read or unreadable. All of it in one step, so
   * a stop leaves all the old text or all the new. The owner's marks and answers stay; the games found in the old
   * text go, and the issue is looked through again. A page that couldn't be read keeps its old text. When none could,
   * nothing changes and the new pages stay held, so the issue isn't read over and over (a changed file starts it again).
   * On a library not yet mapped, run mapSearch first: taking the old text out of the search is slow without it.
   */
  swapNewText(issueId: number): 'swapped' | 'unreadable' | 'not yet' {
    const db = this.store();
    return db.transaction(() => {
      if (!db.prepare('SELECT 1 FROM issues WHERE id = ? AND pages > 0').get(issueId) || this.nextNewPage(issueId)) return 'not yet';
      const fresh = db
        .prepare('SELECT h.n, h.text, h.state, h.lines, h.width, h.height FROM new_pages h JOIN issues i ON i.id = h.issue_id WHERE h.issue_id = ? AND h.n <= i.pages ORDER BY h.n')
        .all(issueId) as { n: number; text: string; state: 'read' | 'unreadable'; lines: string | null; width: number | null; height: number | null }[];
      if (!fresh.some((p) => p.state === 'read')) return 'unreadable';
      type Old = { n: number; text: string; words: string; lines: string | null; width: number | null; height: number | null; source: string };
      const old = new Map(
        (
          db
            .prepare("SELECT n, text, words, lines, width, height, source FROM pages WHERE issue_id = @issueId AND n IN (SELECT n FROM new_pages WHERE issue_id = @issueId AND state = 'unreadable')")
            .all({ issueId }) as Old[]
        ).map((p) => [p.n, p]),
      );
      this.dropText(issueId);
      const page = db.prepare('INSERT INTO pages (issue_id, n, text, words, lines, width, height, source) VALUES (@issueId, @n, @text, @words, @lines, @width, @height, @source)');
      const search = db.prepare('INSERT INTO pages_fts (text, issue_id, n) VALUES (?, ?, ?)');
      const tie = db.prepare('INSERT OR REPLACE INTO page_search (issue_id, n, row) VALUES (?, ?, ?)');
      for (const p of fresh) {
        const put = old.get(p.n) ?? { n: p.n, text: p.text, words: '[]', lines: p.lines, width: p.width, height: p.height, source: 'ocr' };
        page.run({ issueId, ...put });
        if (put.text.trim()) tie.run(issueId, p.n, Number(search.run(put.text, issueId, p.n).lastInsertRowid));
      }
      const now = new Date().toISOString();
      db.prepare("UPDATE issues SET text_state = 'ocr', text_at = ?, japanese_at = ?, problem = NULL WHERE id = ?").run(now, now, issueId);
      db.prepare("DELETE FROM mentions WHERE issue_id = ? AND source = 'ocr'").run(issueId);
      db.prepare('DELETE FROM state WHERE key IN (?, ?)').run(`spotted:${issueId}`, `japanese:${issueId}`);
      db.prepare('DELETE FROM new_pages WHERE issue_id = ?').run(issueId);
      return 'swapped';
    })();
  }

  /**
   * The dates nobody gave (D181): from the magazine index, or an issue's number between dated ones, worked out again
   * each time (an owner's date or a file's always wins). How many issues it dated.
   */
  fillDates(): number {
    const db = this.store();
    const fills = db.transaction(() => {
      db.prepare('UPDATE issues SET year = NULL, month = NULL, date_from = NULL WHERE date_from IS NOT NULL').run();
      const rows = db
        .prepare('SELECT i.id, m.name AS magazine, i.number, i.volume, COALESCE(i.owner_year, i.year) AS year, CASE WHEN i.owner_year IS NOT NULL THEN i.owner_month ELSE i.month END AS month FROM issues i JOIN magazines m ON m.id = i.magazine_id')
        .all() as IssueToDate[];
      const guessed = guessDates(rows);
      const set = db.prepare('UPDATE issues SET year = ?, month = ?, date_from = ? WHERE id = ?');
      for (const g of guessed) set.run(g.year, g.month, g.from, g.id);
      return guessed.length;
    })();
    return fills;
  }

  /** A file gone from the folder: its issue, its text, every game on its pages and the mark that it was looked through. */
  private forget(path: string): void {
    const db = this.store();
    const row = db.prepare('SELECT id FROM issues WHERE path = ?').get(path) as { id: number } | undefined;
    if (!row) return;
    db.transaction(() => {
      this.dropText(row.id);
      db.prepare('DELETE FROM mentions WHERE issue_id = ?').run(row.id);
      db.prepare('DELETE FROM state WHERE key = ?').run(`spotted:${row.id}`);
      db.prepare('DELETE FROM new_pages WHERE issue_id = ?').run(row.id);
      db.prepare('DELETE FROM readings WHERE issue_id = ?').run(row.id);
      db.prepare('DELETE FROM issues WHERE id = ?').run(row.id);
    })();
  }

  /**
   * The games and looked-through marks of issues that are gone (D243): forgetting an issue left them behind before,
   * unseen, and a new issue given a gone one's number would have taken them for its own. Cleared at each read of the
   * folder, by walking the mentions' index an issue at a time (a few milliseconds when there's nothing to clear).
   * How many games went.
   */
  private clearOrphans(): number {
    const db = this.store();
    const next = db.prepare('SELECT issue_id AS id FROM mentions WHERE issue_id > ? ORDER BY issue_id LIMIT 1');
    const here = db.prepare('SELECT 1 FROM issues WHERE id = ?');
    const drop = db.prepare('DELETE FROM mentions WHERE issue_id = ?');
    const cleared = db.transaction(() => {
      let n = 0;
      for (let row = next.get(0) as { id: number } | undefined; row; row = next.get(row.id) as { id: number } | undefined) {
        if (!here.get(row.id)) n += drop.run(row.id).changes;
      }
      db.prepare("DELETE FROM state WHERE key >= 'spotted:' AND key < 'spotted;' AND CAST(substr(key, 9) AS INTEGER) NOT IN (SELECT id FROM issues)").run();
      db.prepare("DELETE FROM state WHERE key >= 'japanese:' AND key < 'japanese;' AND CAST(substr(key, 10) AS INTEGER) NOT IN (SELECT id FROM issues)").run();
      db.prepare('DELETE FROM new_pages WHERE issue_id NOT IN (SELECT id FROM issues)').run();
      db.prepare('DELETE FROM readings WHERE issue_id NOT IN (SELECT id FROM issues)').run();
      return n;
    })();
    if (cleared > 0) this.log.info({ context: 'magazines' }, `${cleared} games found in issues that are gone were cleared`);
    return cleared;
  }

  /**
   * The text that came with the scans (Tesseract's hOCR, <text folder>/<magazine folder>/ocr/<issue>/001.hocr...),
   * brought in for issues without text: the issue a folder is is the number at the end of its name ("NP-010" is #10).
   * How many issues got text.
   */
  async importText(progress: (line: string) => void = () => undefined): Promise<number> {
    const base = this.textFolder();
    if (!base || !existsSync(base)) return 0;
    const db = this.store();
    let done = 0;
    for (const m of db.prepare('SELECT id, name, folder FROM magazines').all() as { id: number; name: string; folder: string }[]) {
      const dir = join(base, m.folder, 'ocr');
      if (!existsSync(dir)) continue;
      for (const sub of (await readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory())) {
        const num = /(\d+)\s*$/.exec(sub.name)?.[1];
        if (!num) continue;
        const issue = db.prepare("SELECT id FROM issues WHERE magazine_id = ? AND CAST(number AS INTEGER) = ? AND text_state = 'none'").get(m.id, Number(num)) as { id: number } | undefined;
        if (!issue) continue;
        progress(`${m.name} ${sub.name}`);
        const names = await readdir(join(dir, sub.name));
        const files = names.filter((f) => /^\d+\.hocr$/i.test(f)).sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));
        const pages: PageToKeep[] = [];
        for (const f of files) {
          const lines = f.replace(/\.hocr$/i, '.json');
          const json = names.includes(lines) ? await readFile(join(dir, sub.name, lines), 'utf8') : null;
          pages.push(exportedPage(Number.parseInt(f, 10), await readFile(join(dir, sub.name, f), 'utf8'), json));
        }
        if (pages.length === 0) continue;
        await this.savePages(issue.id, pages, 'hocr');
        done++;
      }
    }
    return done;
  }

  /**
   * An issue's pages kept, with their words' boxes and the search index: a few pages at a time with requests let in
   * between (1.4.0, D220: a big issue's tens of MB in one transaction held the server for seconds while the night
   * reader ran). The issue counts as read only once all its pages are in, and as read with the Japanese reader when any
   * of them were.
   */
  private async savePages(issueId: number, pages: PageToKeep[], source: 'hocr' | 'ocr'): Promise<void> {
    const db = this.store();
    // What was kept of it before goes first (nothing, for an issue read for the first time: the search isn't touched).
    db.transaction(() => this.dropText(issueId))();
    const page = db.prepare('INSERT INTO pages (issue_id, n, text, words, lines, width, height, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    const fts = db.prepare('INSERT INTO pages_fts (text, issue_id, n) VALUES (?, ?, ?)');
    const tie = db.prepare('INSERT OR REPLACE INTO page_search (issue_id, n, row) VALUES (?, ?, ?)');
    const some = db.transaction((list: PageToKeep[]) => {
      for (const p of list) {
        page.run(issueId, p.n, p.text, JSON.stringify(p.words), p.read ? JSON.stringify(p.read.lines) : null, p.read?.width ?? null, p.read?.height ?? null, source);
        // Its row in the search, and the row's number kept for the page (a page with no text has none).
        if (p.text.trim()) tie.run(issueId, p.n, Number(fts.run(p.text, issueId, p.n).lastInsertRowid));
      }
    });
    let at = 0;
    while (at < pages.length) {
      // As many pages as fit in about 40 ms, at least one.
      const started = Date.now();
      do some(pages.slice(at, ++at));
      while (at < pages.length && Date.now() - started < 40);
      await new Promise((resolve) => setImmediate(resolve));
    }
    const now = new Date().toISOString();
    const japanese = pages.some((p) => p.read);
    // Pages held from a reading that stopped halfway aren't needed once the whole issue is in.
    if (japanese) db.prepare('DELETE FROM new_pages WHERE issue_id = ?').run(issueId);
    db.prepare('UPDATE issues SET text_state = ?, text_at = ?, japanese_at = ? WHERE id = ?').run(source, now, japanese ? now : null, issueId);
  }

  /**
   * Reads an issue's remaining pages with the Japanese reader, one at a time, into the held text.
   * Once every page is read or unreadable, the new text goes in place of the old ('swapped'). If no
   * page could be read the old text stays ('unreadable'), and later calls send nothing.
   * Before each page it checks that reading is still on, inside the reading hours (`force` ignores those)
   * and has a reader's address. If not, 'stopped': what's read so far is kept, so a later call carries on.
   * The page in hand is dropped too, within about a second of any of those changing: it isn't counted
   * as a try, and a later call reads it.
   * A page the reader fails on or takes too long over counts as one failed try and the next page is
   * read: 'pages left' means some are still to try again. 'no answer' (it's up, but busy) stops without
   * counting anything.
   * A reader that's gone gets `readerGapMs` to come back, each time. If it does, the page it had is sent
   * once more, and counts only if that fails too. If it doesn't, 'reader down', which counts only against
   * the page in hand when it went down, and nothing when it was down already. 'changed' means the file was replaced meanwhile: the next call starts
   * it over. A file that can't be opened throws. A swapped issue is done: another call would read
   * all of it again, so the caller mustn't pick it.
   */
  async readNewPages(
    issueId: number,
    force = false,
    limitMs = PAGE_READER_LIMIT_MS,
  ): Promise<'swapped' | 'unreadable' | 'pages left' | 'stopped' | 'reader down' | 'no answer' | 'no picture' | 'changed'> {
    let after = 0;
    // A page dropped partway may still be in the reader's hands, just like a slow one.
    let lastWasSlow = Date.now() < this.readerBusyUntil;
    /** The reader that answered; another address is asked first too. */
    let up = '';
    /** The page sent a second time because the reader went away with it. */
    let again = 0;
    for (;;) {
      const page = this.nextNewPage(issueId, after);
      if (!page) {
        if (this.nextNewPage(issueId)) return 'pages left';
        await this.mapSearch();
        const put = this.swapNewText(issueId);
        return put === 'not yet' ? 'changed' : put;
      }
      const address = this.settings.get('magazines.japaneseReader');
      const goOn = () =>
        this.enabled() &&
        this.settings.get('magazines.ocr') &&
        this.settings.get('magazines.japaneseReader') === address &&
        (force || this.inReadingHours());
      if (!address || !goOn()) return 'stopped';
      const answers = (atMost = 10_000) => readerAnswers(address, { limitMs: Math.min(limitMs, atMost) });
      // Asked before the first page, so a reader that's still down never counts against the page it's sent.
      if (up !== address && !(await answers())) {
        const back = await this.waitForReader(answers, goOn);
        if (back !== 'up') return back;
      }
      up = address;
      const picture = await this.originalPage(issueId, page.n);
      if (!picture) return 'no picture';
      // Getting the picture, or asking the reader, can take a while.
      if (!goOn()) return 'stopped';
      const stop = new AbortController();
      const watch = setInterval(() => {
        if (!goOn()) stop.abort();
      }, STOP_CHECK_MS);
      watch.unref();
      let read: Awaited<ReturnType<typeof readJapanesePage>>;
      try {
        read = await readJapanesePage(address, picture.data, { limitMs, stop: stop.signal });
      } finally {
        clearInterval(watch);
      }
      if (read === 'busy') return 'no answer';
      if (read === 'too slow' || read === 'lost' || read === 'not available') {
        if (stop.signal.aborted || !goOn()) {
          // Dropped on purpose, so it says nothing about the page.
          this.readerBusyUntil = Date.now() + limitMs;
          return 'stopped';
        }
        const there = await answers();
        if (!there || read === 'lost') {
          const back = there ? 'up' : await this.waitForReader(answers, goOn);
          if (back === 'stopped') return back;
          if (back === 'up' && again !== page.n) {
            // It may only have restarted, so the page gets another go before it's blamed.
            again = page.n;
            lastWasSlow = false;
            continue;
          }
          // It was up when this page was sent. After a slow page it may have been that one, so neither is blamed.
          if (!lastWasSlow && !this.failedNewPage(page, 'downs')) return 'changed';
          if (back !== 'up') return back;
          lastWasSlow = false;
          after = page.n;
          continue;
        }
        // The reader finishes a page it has begun, so the one after a slow page may only have been
        // waiting behind it. That one isn't counted, or a good page could end up unreadable.
        if (!lastWasSlow && !this.failedNewPage(page)) return 'changed';
        lastWasSlow = read === 'too slow';
        after = page.n;
        continue;
      }
      lastWasSlow = false;
      this.readerBusyUntil = 0;
      if (!this.saveNewPage(page, read === 'unreadable' ? null : read)) return 'changed';
    }
  }

  /** Asks a reader that's gone about once a second until it's back, `goOn` says to stop, or `readerGapMs` is over. */
  private async waitForReader(
    answers: (atMost: number) => Promise<boolean>,
    goOn: () => boolean,
  ): Promise<'up' | 'reader down' | 'stopped'> {
    const end = performance.now() + this.readerGapMs;
    for (;;) {
      if (!goOn()) return 'stopped';
      const left = end - performance.now();
      if (left <= 0) return 'reader down';
      await new Promise<void>((done) => void setTimeout(done, Math.min(left, STOP_CHECK_MS)).unref());
      if (!goOn()) return 'stopped';
      // The last ask still gets a second, so a reader that's just back isn't missed.
      // Whole milliseconds: AbortSignal.timeout refuses a fraction, which would look like no answer.
      if (await answers(Math.min(10_000, Math.max(1000, Math.ceil(end - performance.now()))))) return 'up';
    }
  }

  /**
   * Read these issues in turn with the Japanese reader. When it's down, that's all for the night: nothing is marked
   * failed, and later calls leave the reader alone until the next night (kept over a restart). A read the owner asks
   * for (`force`) tries anyway, and so does a newly chosen reader.
   */
  async readNewIssues(ids: number[], force = false, limitMs = PAGE_READER_LIMIT_MS): Promise<'done' | 'stopped' | 'reader down' | 'no answer'> {
    if (!force && this.readerStopped()) return 'reader down';
    for (const id of ids) {
      const result = await this.readNewPages(id, force, limitMs);
      if (result === 'reader down') {
        // Outside the hours (a read the owner asked for), tonight's reading still gets its own try.
        const end = this.readingHoursEnd();
        if (end) this.writeState('readerStopped', `${end} ${this.settings.get('magazines.japaneseReader')}`);
        return result;
      }
      if (result === 'stopped' || result === 'no answer') return result;
      if (result === 'swapped' && this.readState('readerStopped')) this.writeState('readerStopped', '');
    }
    return 'done';
  }

  /** Whether the chosen reader was down earlier in tonight's reading hours. */
  private readerStopped(): boolean {
    const [, until, address] = /^(\d+) (.*)$/.exec(this.readState('readerStopped') ?? '') ?? [];
    return Date.now() < Number(until ?? 0) && address === this.settings.get('magazines.japaneseReader');
  }

  /** Whether now is in the reading hours ("01-06": 1 AM to 6 AM, in the owner's time zone). */
  private inReadingHours(now = new Date()): boolean {
    return this.readingHoursEnd(now) !== null;
  }

  /** When the reading hours now running end (midnight for "0-24"), or null outside them. */
  private readingHoursEnd(now = new Date()): number | null {
    const m = /^(\d{1,2})\s*-\s*(\d{1,2})$/.exec(this.settings.get('magazines.ocrHours').trim());
    if (!m) return null;
    const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: 'numeric', hourCycle: 'h23', timeZone: this.settings.get('general.timeZone') || undefined }).format(now);
    const [hour, minute] = clock.split(':').map(Number) as [number, number];
    const [from, to] = [Number(m[1]), Number(m[2])];
    if (!(from <= to ? hour >= from && hour < to : hour >= from || hour < to)) return null;
    return now.getTime() + ((to > hour ? to : to + 24) - hour) * 3_600_000 - minute * 60_000;
  }

  /**
   * The night's reading: the issues without text, newest added first, page by page with Tesseract at the lowest priority, until the
   * reading hours end. After its first issue it says how long the rest will take (with a Japanese reader, after the first
   * issue of each kind).
   * Japanese issues go to the Japanese reader when one is set up, and those read before it was are read again after the rest.
   */
  async readText(progress: (line: string) => void = () => undefined, force = false): Promise<string | { message: string; warning: true }> {
    if (!this.enabled() || !this.settings.get('magazines.ocr')) return 'Reading the magazines is off';
    await this.mapSearch();
    if (!force && !this.inReadingHours()) return 'Outside the reading hours';
    const root = this.folder();
    if (!root || !existsSync(root)) return "The magazines folder can't be found";
    const db = this.store();
    const threads = this.settings.get('magazines.ocrThreads');
    // T-176: several pages at once, each by its own Tesseract (one rarely uses more than two cores).
    const atOnce = Math.max(1, this.settings.get('magazines.ocrPages'));
    this.requeueUnlocked();
    let read = 0;
    let failed = 0;
    let unopened = 0;
    let lockedInARow = 0;
    let pagesRead = 0;
    let unread = 0;
    let japaneseRead = 0;
    let stoppedLocked = false;
    const started = Date.now();
    // With a Japanese reader set up, Japanese issues go to it. Those it can't read now are set aside, and the rest are read as usual.
    const japaneseReader = Boolean(this.settings.get('magazines.japaneseReader'));
    const run: { tried: Set<number>; readerOut: boolean; noChecks?: boolean } = { tried: new Set<number>(), readerOut: japaneseReader && !force && this.readerStopped() };
    let outSince: number | null = null;
    const aside = new Set<number>();
    const stoppedAt = Number(this.readState('readerStoppedAt') || 0) || null;
    const nextIssue = () =>
      (japaneseReader
        ? db.prepare("SELECT id, path FROM issues WHERE text_state = 'none' AND id NOT IN (SELECT value FROM json_each(?)) ORDER BY id = ?, id DESC LIMIT 1").get(JSON.stringify([...aside]), Number(this.readState('readerStoppedAt') || 0))
        : db.prepare("SELECT id, path FROM issues WHERE text_state = 'none' ORDER BY id DESC LIMIT 1").get()) as { id: number; path: string } | undefined;
    for (;;) {
      if (!force && !this.inReadingHours()) break;
      // A reader set up or taken away meanwhile: the next run, minutes later, starts with it. Reading day and night, this one may last for weeks.
      if (!force && Boolean(this.settings.get('magazines.japaneseReader')) !== japaneseReader) break;
      // A reader that didn't answer is tried again after a while, also for a run that lasts for days.
      if (run.readerOut || run.noChecks) {
        outSince ??= Date.now();
        if (!force && Date.now() - outSince >= this.readerRetryMs) {
          outSince = null;
          run.noChecks = false;
          run.tried.clear();
          run.readerOut = this.readerStopped();
          if (!run.readerOut) aside.clear();
        }
      }
      const issue = nextIssue();
      if (!issue) break;
      const path = join(root, issue.path);
      let began = started;
      try {
        if (japaneseReader && (await this.readerFor(issue.id, run)) === 'japanese') {
          const clock = this.japaneseClock(issue.id);
          const ended = run.readerOut ? 'reader down' : await this.readNewIssues([issue.id], force);
          const now = db.prepare('SELECT text_state AS state, (SELECT COUNT(*) FROM pages WHERE issue_id = issues.id) AS pages FROM issues WHERE id = ?').get(issue.id) as { state: string; pages: number } | undefined;
          if (now && now.state !== 'none') {
            read++;
            japaneseRead++;
            pagesRead += now.pages;
            lockedInARow = 0;
            if (japaneseRead === 1) {
              clock();
              this.estimateBoth(aside);
            }
            this.writeState('readerStoppedAt', '');
            if (force) break;
            continue;
          }
          // The first issue it stopped at goes last next time, so one bad issue can't use up every night.
          if (!run.readerOut && (ended === 'reader down' || ended === 'no answer')) {
            run.readerOut = true;
            this.writeState('readerStoppedAt', String(issue.id));
          }
          aside.add(issue.id);
          continue;
        }
        // The estimate is for the issues read here, so the Japanese reader's time stays out of it.
        if (japaneseReader) began = Date.now();
        const names = await this.pageItems(path);
        const pages: { n: number; text: string; words: PageWord[] }[] = new Array(names.length);
        let next = 0;
        let done = 0;
        let broken: unknown = null;
        const killed: number[] = [];
        const readOne = async (i: number, mode?: 'sparse') => {
          const hocr = await this.readPage(await zipRead(path, names[i]!), threads, mode);
          pages[i] = { n: i + 1, ...parseHocr(hocr) };
          done++;
          pagesRead++;
          progress(`${basename(issue.path)}: page ${done} of ${names.length}`);
        };
        const worker = async () => {
          // A page that fails stops the others taking new pages; they finish the one they're on.
          for (let i = next++; i < names.length && broken === null; i = next++) {
            try {
              await readOne(i);
            } catch (err) {
              if (err instanceof Error && err.message === TESSERACT_KILLED) killed.push(i);
              else broken ??= err;
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(atOnce, Math.max(1, names.length)) }, worker));
        if (broken !== null) throw broken;
        // A page Tesseract stopped on is read again by itself (it may have run out of memory beside others), then without
        // the layout analysis (which crashes on some pages). One that can't be read even so stays without text, and the
        // issue keeps its other pages.
        let without = 0;
        const stopped = (err: unknown): false => {
          if (err instanceof Error && err.message === TESSERACT_KILLED) return false;
          throw err;
        };
        for (const i of killed) {
          if (await readOne(i).then(() => true, stopped)) continue;
          if (await readOne(i, 'sparse').then(() => true, stopped)) continue;
          pages[i] = { n: i + 1, text: '', words: [] };
          without++;
        }
        if (without > 0 && without === names.length) throw new Error('None of its pages could be read');
        await this.savePages(issue.id, pages, 'ocr');
        unread += without;
        read++;
        lockedInARow = 0;
      } catch (err) {
        db.prepare("UPDATE issues SET text_state = 'failed', problem = ? WHERE id = ?").run(err instanceof Error ? err.message.slice(0, 300) : String(err), issue.id);
        // D196: a file the folder's permissions keep out isn't a bad scan: it's counted apart, goes back in line once
        // it can be opened, and a run of them stops the night (the whole folder is locked).
        if (isLocked(err)) {
          unopened++;
          if (++lockedInARow >= 10) {
            stoppedLocked = true;
            break;
          }
        } else {
          failed++;
          lockedInARow = 0;
        }
      }
      if (read - japaneseRead + failed === 1 && unopened === 0 && japaneseReader) {
        this.writeState('englishIssueSeconds', String(Math.max(1, Date.now() - began) / 1000));
        this.estimateBoth(aside);
      } else if (read - japaneseRead + failed === 1 && unopened === 0) {
        const left = this.firstReadsLeft(aside);
        const hours = ((Date.now() - began) / 3_600_000) * left;
        this.writeState('ocrEstimate', JSON.stringify({ at: new Date().toISOString(), perIssueSeconds: Math.round((Date.now() - began) / 1000), issuesLeft: left, hoursLeft: Math.round(hours) }));
      }
      if (force) break;
    }
    // With every issue read once, the Japanese ones read before there was a Japanese reader are read again with it, and
    // then (D244) the issues read get the second read of their thin pages. A forced read does one thing: an issue's
    // first read when one waits, else one of these.
    const firsts = read + failed + unopened;
    const reread =
      japaneseReader && !stoppedLocked && !(force && firsts > 0) && this.firstReadsLeft(aside) === 0
        ? await this.rereadJapanese(progress, force, aside, run, stoppedAt)
        : { issues: 0, pages: 0 };
    const rereadLine = reread.issues > 0 ? rereadMessage(reread) : null;
    const second =
      this.settings.get('magazines.secondRead') && !stoppedLocked && !(force && firsts + reread.issues > 0) && this.firstReadsLeft(aside) === 0
        ? await this.secondRead(root, threads, atOnce, progress, force, aside)
        : null;
    const again = second && second.issues > 0 ? secondMessage(second) : null;
    // What the Japanese reader didn't get to: issues it couldn't read now, and Japanese ones to read again. A forced read
    // does one thing, so it says only that, unless it found nothing to do.
    const toWait = japaneseReader ? aside.size + this.japaneseLeft().issues : 0;
    const waiting = toWait > 0 ? `${toWait.toLocaleString('en-US')} ${toWait === 1 ? 'issue waits' : 'issues wait'} for the Japanese reader` : null;
    if (firsts === 0) {
      const later = [rereadLine, again].filter((part) => part !== null);
      if (waiting && (!force || later.length === 0)) later.push(waiting);
      return later.join('; ') || 'Nothing left to read';
    }
    const noText = unread > 0 ? `${unread.toLocaleString('en-US')} ${unread === 1 ? 'page' : 'pages'} couldn't be read` : null;
    const message = [nightMessage(read, pagesRead, failed, unopened, stoppedLocked), noText, rereadLine, again, force ? null : waiting].filter((part) => part !== null).join('; ');
    // Nothing read and files that couldn't be opened: the run failed, so System > Status shows it in red.
    if (read === 0 && unopened > 0) throw new Error(`${message} ${lockedHelp}`);
    return failed > 0 || unopened > 0 ? { message, warning: true } : message;
  }

  /**
   * The next issue whose text is to be read again with the Japanese reader: it has text, but not from that reader
   * (japanese_at says when it was), and its magazine is Japanese. The owner's choice of language wins; without one it's
   * what the language check found, and a magazine not checked yet counts too, so that it gets its check. Newest first,
   * and the issue the reader last stopped at comes last, so that one bad issue can't hold up the others. Issues in
   * `skip` are left out.
   */
  nextJapaneseReread(skip: Set<number>, stoppedAt: number | null = null): number | null {
    const row = this.store()
      .prepare(
        `SELECT i.id FROM issues i ${LANGUAGE_JOINS}
         WHERE i.text_state IN ('ocr', 'hocr') AND i.japanese_at IS NULL
           AND i.id NOT IN (SELECT value FROM json_each(?))
           AND (l.language = 'ja' OR (COALESCE(l.language, 'auto') = 'auto' AND COALESCE(c.result, 'japanese') = 'japanese'))
         ORDER BY i.id IS ?, i.id DESC LIMIT 1`,
      )
      .get(JSON.stringify([...skip]), stoppedAt) as { id: number } | undefined;
    return row?.id ?? null;
  }

  /**
   * Japanese issues that already have text, read again with the Japanese reader. Each keeps its old text, still searched,
   * until its new text is whole; the pages read so far are kept over a stop. An issue is done once (japanese_at), also
   * when the reader could make out none of its pages: then its old text stays. One whose file can't be opened waits for
   * another night. When the reader goes away that's all for the night, and the next one starts with another issue
   * (`stoppedAt`, the one it last stopped at, goes last).
   */
  private async rereadJapanese(
    progress: (line: string) => void,
    force: boolean,
    aside: Set<number>,
    run: { tried: Set<number>; readerOut: boolean; noChecks?: boolean },
    stoppedAt: number | null,
  ): Promise<JapaneseReread> {
    const db = this.store();
    const out: JapaneseReread = { issues: 0, pages: 0 };
    const skip = new Set<number>();
    let lockedInARow = 0;
    while (!run.readerOut && (force || this.inReadingHours())) {
      // An issue that came in meanwhile is read for the first time before any more of these.
      if (this.firstReadsLeft(aside) > 0) break;
      const id = this.nextJapaneseReread(skip, stoppedAt);
      if (id === null) break;
      skip.add(id);
      try {
        if ((await this.readerFor(id, run)) !== 'japanese') {
          // Not Japanese, or not known tonight: the same goes for the magazine's other issues.
          const others = db.prepare('SELECT id FROM issues WHERE magazine_id = (SELECT magazine_id FROM issues WHERE id = ?)').pluck().all(id) as number[];
          for (const other of others) skip.add(other);
          continue;
        }
        if (run.readerOut) break;
        const path = db.prepare('SELECT path FROM issues WHERE id = ?').pluck().get(id) as string | undefined;
        if (path) progress(`${basename(path)}: reading again with the Japanese reader`);
        const clock = this.japaneseClock(id);
        const ended = await this.readNewIssues([id], force);
        lockedInARow = 0;
        if (ended === 'reader down' || ended === 'no answer') {
          run.readerOut = true;
          this.writeState('readerStoppedAt', String(id));
          break;
        }
        if (ended === 'stopped') break;
        const now = db.prepare('SELECT japanese_at AS at, (SELECT COUNT(*) FROM pages WHERE issue_id = issues.id) AS pages FROM issues WHERE id = ?').get(id) as
          | { at: string | null; pages: number }
          | undefined;
        if (now?.at) {
          out.issues++;
          out.pages += now.pages;
          if (out.issues === 1) clock();
          if (force) break;
        } else if (now) this.keepOldText(id);
        if (id === stoppedAt) this.writeState('readerStoppedAt', '');
      } catch (err) {
        // The old text stays. A run of files the folder's permissions keep out means the whole folder is locked.
        if (isLocked(err) && ++lockedInARow >= 10) break;
      }
    }
    return out;
  }

  /** An issue whose every page the Japanese reader tried and couldn't read keeps the text it has, and isn't tried again. */
  private keepOldText(issueId: number): void {
    const db = this.store();
    db.transaction(() => {
      const held = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(state = 'read'), 0) AS good FROM new_pages WHERE issue_id = ?").get(issueId) as { n: number; good: number };
      if (held.n === 0 || held.good > 0 || this.nextNewPage(issueId)) return;
      db.prepare('UPDATE issues SET japanese_at = ? WHERE id = ?').run(new Date().toISOString(), issueId);
      db.prepare('DELETE FROM new_pages WHERE issue_id = ?').run(issueId);
    })();
  }

  /** Times an issue the Japanese reader is about to read: call what it gives once it's read, to keep the seconds a page takes. */
  private japaneseClock(issueId: number): () => void {
    // Pages kept from a reading that stopped halfway aren't read now.
    const held = this.store().prepare('SELECT COUNT(*) FROM new_pages WHERE issue_id = ? AND state IS NOT NULL').pluck().get(issueId) as number;
    const began = Date.now();
    return () => {
      const pages = (this.store().prepare('SELECT COUNT(*) FROM pages WHERE issue_id = ?').pluck().get(issueId) as number) - held;
      if (pages > 0) this.writeState('japanesePageSeconds', String(Math.max(1, Date.now() - began) / 1000 / pages));
    };
  }

  /**
   * How long the first reads left will take with a Japanese reader set up: the Japanese issues by their pages at that
   * reader's speed, the others at Tesseract's. Until that reader's speed is known, the issues set aside for it, and those
   * of magazines known to be Japanese, are left out. Nothing is said while the others' speed is still to be seen.
   */
  private estimateBoth(aside: Set<number>): void {
    const left = this.store()
      .prepare(
        `SELECT COALESCE(SUM(japanese), 0) AS japanese, COALESCE(SUM(CASE WHEN japanese THEN pages END), 0) AS pages, COALESCE(SUM(NOT japanese), 0) AS others FROM (
           SELECT ${PAGES_LEFT} AS pages, (${KNOWN_JAPANESE} OR i.id IN (SELECT value FROM json_each(?))) AS japanese FROM issues i ${LANGUAGE_JOINS} WHERE i.text_state = 'none')`,
      )
      .get(JSON.stringify([...aside])) as { japanese: number; pages: number; others: number };
    const page = Number(this.readState('japanesePageSeconds') || 0);
    const issue = Number(this.readState('englishIssueSeconds') || 0);
    if (left.others > 0 && !issue) return;
    const issuesLeft = left.others + (page ? left.japanese : 0);
    const seconds = left.others * issue + left.pages * page;
    this.writeState('ocrEstimate', JSON.stringify({ at: new Date().toISOString(), perIssueSeconds: Math.round(issuesLeft > 0 ? seconds / issuesLeft : issue), issuesLeft, hoursLeft: Math.round(seconds / 3600) }));
  }

  /** The Japanese issues with text from before there was a Japanese reader, waiting to be read again with it. */
  private japaneseLeft(): { issues: number; pages: number } {
    return this.store()
      .prepare(`SELECT COUNT(*) AS issues, COALESCE(SUM(${PAGES_LEFT}), 0) AS pages FROM issues i ${LANGUAGE_JOINS} WHERE i.text_state IN ('ocr', 'hocr') AND i.japanese_at IS NULL AND ${KNOWN_JAPANESE}`)
      .get() as { issues: number; pages: number };
  }

  /** The Japanese reader, asked now whether it's up, and what waits for it; null when none is set up or the reading is off. */
  async japaneseReader({ limitMs = 3000 }: { limitMs?: number } = {}): Promise<JapaneseReaderView | null> {
    const address = this.settings.get('magazines.japaneseReader');
    if (!this.enabled() || !this.settings.get('magazines.ocr') || !address) return null;
    const answers = await readerAnswers(address, { limitMs });
    const db = this.store();
    const first = db.prepare(`SELECT COUNT(*) AS issues, COALESCE(SUM(${PAGES_LEFT}), 0) AS pages FROM issues i ${LANGUAGE_JOINS} WHERE i.text_state = 'none' AND ${KNOWN_JAPANESE}`).get() as {
      issues: number;
      pages: number;
    };
    const again = this.japaneseLeft();
    // One with only issues too short to judge (pagesToJudge) is never checked.
    const unchecked = (
      db
        .prepare(`SELECT m.id, MAX(i.pages) AS pages FROM issues i ${LANGUAGE_JOINS} WHERE COALESCE(l.language, 'auto') = 'auto' AND c.checked_at IS NULL GROUP BY m.id`)
        .all() as { pages: number }[]
    ).filter((m) => pagesToJudge(m.pages).length > 0).length;
    const page = Number(this.readState('japanesePageSeconds') || 0);
    return { answers, restsTonight: this.readerStopped(), first, again, hours: page ? Math.ceil(((first.pages + again.pages) * page) / 3600) : null, unchecked };
  }

  /** Issues still waiting for their first read, without the ones set aside for the Japanese reader tonight. */
  private firstReadsLeft(aside: Set<number>): number {
    const row = this.store().prepare("SELECT COUNT(*) AS n FROM issues WHERE text_state = 'none' AND id NOT IN (SELECT value FROM json_each(?))");
    return (row.get(JSON.stringify([...aside])) as { n: number }).n;
  }

  /**
   * The second read (D244): the thin pages, the contents pages and the reviews' pages of the issues already read
   * (secondReadPage), read again with Tesseract's sparse mode, and what it finds that the first read didn't added to
   * the page's words and text (mergeSecondRead; nothing the first read gave is changed). Newest issue first, in the
   * reading hours, as many pages at once as the first read. An issue is done once: its second_at says when, and a
   * replaced scan clears it. One read with the Japanese reader has none: this one would read Latin letters into its
   * Japanese. An issue that gained words is looked through for its games again (its mark that it was
   * goes). A page that can't be read is left as it was; a file that can't be opened waits for another night.
   */
  private async secondRead(root: string, threads: number, atOnce: number, progress: (line: string) => void, force: boolean, aside: Set<number>): Promise<SecondRead> {
    const db = this.store();
    const thinUnder = this.settings.get('magazines.secondReadWords');
    const out: SecondRead = { issues: 0, pages: 0, words: 0, otherwise: 0, failed: 0 };
    const unopened: number[] = [];
    const pageNow = db.prepare('SELECT p.text, (SELECT s.row FROM page_search s WHERE s.issue_id = p.issue_id AND s.n = p.n) AS row FROM pages p WHERE p.issue_id = ? AND p.n = ?');
    const change = db.prepare('UPDATE pages SET text = ?, words = ? WHERE issue_id = ? AND n = ?');
    const dropRow = db.prepare('DELETE FROM pages_fts WHERE rowid = ?');
    const addRow = db.prepare('INSERT INTO pages_fts (text, issue_id, n) VALUES (?, ?, ?)');
    const tie = db.prepare('INSERT OR REPLACE INTO page_search (issue_id, n, row) VALUES (?, ?, ?)');
    const untie = db.prepare('DELETE FROM page_search WHERE issue_id = ? AND n = ?');
    // A page's new words and text kept, and its row in the search made again (by the row's number: no reading of the
    // whole search table).
    const keep = db.transaction((issueId: number, n: number, page: { words: PageWord[]; text: string }) => {
      const was = pageNow.get(issueId, n) as { text: string; row: number | null } | undefined;
      if (!was) return;
      // A row not yet tied to its page (mapSearch didn't finish) is left as it is: the search has the first read's words.
      const untied = was.row === null && was.text.trim() !== '' && !this.searchMapped();
      if (!untied) {
        if (was.row !== null) dropRow.run(was.row);
        const kept = searchText(page);
        if (kept.trim()) tie.run(issueId, n, Number(addRow.run(kept, issueId, n).lastInsertRowid));
        else untie.run(issueId, n);
      }
      change.run(page.text, JSON.stringify(page.words), issueId, n);
    });
    for (;;) {
      if (!force && !this.inReadingHours()) break;
      // An issue that came in meanwhile is read for the first time before any more second reads.
      if (this.firstReadsLeft(aside) > 0) break;
      const issue = db
        .prepare(`SELECT id, path FROM issues WHERE text_state IN ('ocr', 'hocr') AND second_at IS NULL AND japanese_at IS NULL${unopened.length > 0 ? ` AND id NOT IN (${unopened.join(', ')})` : ''} ORDER BY id DESC LIMIT 1`)
        .get() as { id: number; path: string } | undefined;
      if (!issue) break;
      const path = join(root, issue.path);
      let added = 0;
      let otherwise = 0;
      let failed = 0;
      let crashed = 0;
      let chosen: { n: number; text: string; words: string }[] = [];
      try {
        const names = await this.pageItems(path);
        chosen = (db.prepare('SELECT n, text, words FROM pages WHERE issue_id = ? ORDER BY n').all(issue.id) as { n: number; text: string; words: string }[]).filter(
          (p) => p.n <= names.length && secondReadPage(p.n, p.text, thinUnder),
        );
        let next = 0;
        let done = 0;
        const worker = async () => {
          for (let i = next++; i < chosen.length; i = next++) {
            const p = chosen[i]!;
            try {
              const hocr = await this.readPage(await zipRead(path, names[p.n - 1]!), threads, 'sparse');
              const merged = mergeSecondRead({ words: JSON.parse(p.words) as PageWord[], text: p.text }, hocr);
              if (merged.added + merged.otherwise > 0) {
                keep(issue.id, p.n, merged);
                added += merged.added;
                otherwise += merged.otherwise;
              }
            } catch (err) {
              // A page Tesseract stops on would stop it another night too, so the issue doesn't wait for it.
              if (err instanceof Error && err.message === TESSERACT_KILLED) crashed++;
              else failed++;
            }
            done++;
            progress(`${basename(issue.path)}: second read, page ${done} of ${chosen.length}`);
          }
        };
        await Promise.all(Array.from({ length: Math.min(atOnce, Math.max(1, chosen.length)) }, worker));
      } catch {
        failed = Math.max(1, chosen.length);
      }
      // Not one page could be read (the file can't be opened, or the reader is broken): it waits for another night,
      // and ten such in a row end this one.
      if (failed > 0 && failed >= chosen.length) {
        unopened.push(issue.id);
        if (unopened.length >= 10 || force) break;
        continue;
      }
      const now = new Date().toISOString();
      db.transaction(() => {
        db.prepare(`UPDATE issues SET second_at = ?${added + otherwise > 0 ? ', text_at = ?' : ''} WHERE id = ?`).run(...(added + otherwise > 0 ? [now, now, issue.id] : [now, issue.id]));
        if (added + otherwise > 0) db.prepare('DELETE FROM state WHERE key = ?').run(`spotted:${issue.id}`);
      })();
      out.issues++;
      out.pages += chosen.length - failed - crashed;
      out.words += added;
      out.otherwise += otherwise;
      out.failed += failed + crashed;
      if (force) break;
    }
    return out;
  }

  private writeState(key: string, value: string): void {
    this.store().prepare('INSERT INTO state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  private readState(key: string): string | null {
    return (this.store().prepare('SELECT value FROM state WHERE key = ?').get(key) as { value: string } | undefined)?.value ?? null;
  }

  /** A CBZ's pages, in order, from its table of contents (kept while the file stays the same). */
  private async pageItems(path: string): Promise<ZipItem[]> {
    const st = await stat(path);
    const kept = this.contents.get(path);
    if (kept && kept.mtime === st.mtimeMs) return kept.pages;
    const items = await zipContents(path);
    const order = pageNames(items.map((i) => i.name));
    const pages = order.map((n) => items.find((i) => i.name === n)!);
    if (this.contents.size > 200) this.contents.clear();
    this.contents.set(path, { mtime: st.mtimeMs, pages });
    return pages;
  }


  // ---------------------------------------------------------------------------------------------------------------
  // Sharing the read text (D209): a friend with the same scans takes it instead of reading it again (an older NAS
  // without AVX2 reads a page in minutes). Only the magazines' text goes: no collection, nothing of the owner's own.

  private textJob: TextJob | null = null;

  /** Where the text's exports are written (and a friend's upload waits while it's read): config/exports. */
  exportsFolder(): string {
    return join(this.env.configDir, 'exports');
  }

  /** The exports made, newest first, and what the share is doing now. */
  textShare(): { job: TextJob | null; exports: { name: string; bytes: number; at: string }[]; lastExportAt: string | null } {
    const dir = this.exportsFolder();
    const exports = existsSync(dir)
      ? readdirSync(dir)
          .filter((n) => TEXT_EXPORT.test(n))
          .map((name) => {
            const st = statSync(join(dir, name));
            return { name, bytes: st.size, at: st.mtime.toISOString() };
          })
          .sort((a, b) => b.at.localeCompare(a.at))
      : [];
    return { job: this.textJob, exports, lastExportAt: this.enabled() ? this.readState('textExportedAt') : null };
  }

  /** Starts an export (all the text, only what was read since the last export, or since a day): false while one runs. */
  startTextExport(since: 'all' | 'last' | string): boolean {
    if (this.textJob?.state === 'running') return false;
    const job: TextJob = { kind: 'export', state: 'running', progress: 'Starting', startedAt: new Date().toISOString(), result: null, error: null };
    this.textJob = job;
    void this.exportText(since, (line) => (job.progress = line))
      .then((result) => Object.assign(job, { state: 'done', progress: '', result }))
      .catch((err: unknown) => Object.assign(job, { state: 'failed', error: err instanceof Error ? err.message : String(err) }));
    return true;
  }

  /**
   * Writes the text as Tesseract's hOCR, a file a page, in the layout the text folder is read in, with a manifest. A page
   * from the Japanese reader has its lines in a .json file beside it too; versions that don't know those read the hOCR.
   */
  async exportText(since: 'all' | 'last' | string, progress: (line: string) => void = () => undefined): Promise<TextJobResult> {
    const db = this.store();
    const started = new Date();
    const last = since === 'last' ? this.readState('textExportedAt') : null;
    const from = since === 'last' ? last : since === 'all' ? null : since;
    type Row = { id: number; path: string; folder: string; magazine: string; number: string | null; volume: string | null; year: number | null; month: number | null; pages: number; file_size: number; text_at: string | null };
    const rows = (
      db
        .prepare(
          `SELECT i.id, i.path, m.folder, m.name AS magazine, i.number, i.volume, COALESCE(i.owner_year, i.year) AS year, CASE WHEN i.owner_year IS NOT NULL THEN i.owner_month ELSE i.month END AS month, i.pages, i.file_size, i.text_at
           FROM issues i JOIN magazines m ON m.id = i.magazine_id WHERE i.text_state IN ('hocr', 'ocr') ORDER BY m.folder, i.path`,
        )
        .all() as Row[]
    ).filter((r) => !from || (r.text_at !== null && (since === 'last' ? r.text_at > from : r.text_at >= from)));
    mkdirSync(this.exportsFolder(), { recursive: true });
    const stamp = started.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
    let name = `magazine-text-${stamp}${from ? '-new' : ''}.zip`;
    // Two exports in the same second keep both.
    for (let i = 2; existsSync(join(this.exportsFolder(), name)); i++) name = `magazine-text-${stamp}-${i}${from ? '-new' : ''}.zip`;
    const part = join(this.exportsFolder(), `${name}.part`);
    const zip = await ZipFileWriter.create(part, started);
    const manifest: TextManifest = { format: TEXT_FORMAT, version: 1, exportedAt: started.toISOString(), since: from, issues: [] };
    let pages = 0;
    let since50 = Date.now();
    try {
      for (const [k, r] of rows.entries()) {
        progress(`${r.magazine}: ${basename(r.path)} (${k + 1} of ${rows.length})`);
        // The issue's folder ends with its number, as the text folder's own reading (importText) expects.
        const num = r.number && /^\d+$/.test(r.number.trim()) ? ` - ${Number(r.number)}` : '';
        const dir = `${basename(r.path).replace(/\.cbz$/i, '').replace(/[\\/:*?"<>|]+/g, '_').replace(/[\s.]+$/, '')}${num}`;
        const issuePages = db.prepare('SELECT n, text, words, lines, width, height FROM pages WHERE issue_id = ? ORDER BY n').all(r.id) as {
          n: number;
          text: string;
          words: string;
          lines: string | null;
          width: number | null;
          height: number | null;
        }[];
        for (const p of issuePages) {
          const file = `${r.folder}/ocr/${dir}/${String(p.n).padStart(3, '0')}`;
          await zip.add(`${file}.hocr`, Buffer.from(writeHocr(wordsOf(p), p.text), 'utf8'));
          if (p.lines !== null) await zip.add(`${file}.json`, Buffer.from(`{"width":${p.width},"height":${p.height},"lines":${p.lines}}`, 'utf8'));
          pages++;
          if (Date.now() - since50 > 50) {
            await new Promise((resolve) => setImmediate(resolve));
            since50 = Date.now();
          }
        }
        manifest.issues.push({ path: r.path, size: r.file_size, folder: r.folder, magazine: r.magazine, number: r.number, volume: r.volume, year: r.year, month: r.month, pages: r.pages, dir, read: issuePages.length });
      }
      // The answers about which game a page's words mean, for a friend who wants them too (off when importing, to start).
      const rules = db.prepare('SELECT printed_key, magazine, answer FROM mention_rules').all();
      await zip.add('rules.json', Buffer.from(JSON.stringify(rules), 'utf8'));
      await zip.add('manifest.json', Buffer.from(JSON.stringify(manifest, null, 1), 'utf8'));
      await zip.close();
      renameSync(part, join(this.exportsFolder(), name));
    } catch (err) {
      await zip.abort();
      rmSync(part, { force: true });
      throw err;
    }
    this.writeState('textExportedAt', started.toISOString());
    // The three newest exports are kept (each can be hundreds of megabytes).
    for (const old of this.textShare().exports.slice(3)) rmSync(join(this.exportsFolder(), old.name), { force: true });
    this.log.info({ context: 'magazines' }, `The magazines' text exported: ${rows.length} issues, ${pages} pages (${name})`);
    return { file: name, issues: rows.length, pages, filled: 0, skipped: 0, unmatched: 0, rules: 0 };
  }

  /** Starts reading a friend's text from a zip saved here (deleted afterwards when `removeAfter`): false while a job runs. */
  startTextImport(path: string, opts: { rules: boolean; removeAfter: boolean }, done: () => void = () => undefined): boolean {
    if (this.textJob?.state === 'running') return false;
    const job: TextJob = { kind: 'import', state: 'running', progress: 'Starting', startedAt: new Date().toISOString(), result: null, error: null };
    this.textJob = job;
    void this.importTextZip(path, opts, (line) => (job.progress = line))
      .then((result) => {
        Object.assign(job, { state: 'done', progress: '', result });
        done();
      })
      .catch((err: unknown) => Object.assign(job, { state: 'failed', error: err instanceof Error ? err.message : String(err) }))
      .finally(() => {
        if (opts.removeAfter) rmSync(path, { force: true });
      });
    return true;
  }

  /**
   * Finds the issue here that a file from elsewhere means: by its path, else by its magazine's folder and its number
   * and volume, else (no number) its year and month. Undefined when there's none, or more than one.
   */
  private issueFinder(): (m: { path: string; folder: string; number: string | null; volume: string | null; year: number | null; month: number | null }) => LocalIssue | undefined {
    const locals = this.store()
      .prepare(
        `SELECT i.id, i.path, m.folder, i.number, i.volume, COALESCE(i.owner_year, i.year) AS year, CASE WHEN i.owner_year IS NOT NULL THEN i.owner_month ELSE i.month END AS month, i.pages, i.text_state
         FROM issues i JOIN magazines m ON m.id = i.magazine_id`,
      )
      .all() as LocalIssue[];
    const byPath = new Map(locals.map((l) => [l.path, l]));
    const sameNum = (a: string | null, b: string | null) => (a ?? '').trim().replace(/^0+(?=\d)/, '').toLowerCase() === (b ?? '').trim().replace(/^0+(?=\d)/, '').toLowerCase();
    return (m) => {
      const same = byPath.get(m.path);
      if (same) return same;
      const sameMagazine = locals.filter((l) => l.folder === m.folder);
      const found = m.number
        ? sameMagazine.filter((l) => sameNum(l.number, m.number) && sameNum(l.volume, m.volume))
        : sameMagazine.filter((l) => !l.number && l.year === m.year && l.month === m.month && m.year !== null && sameNum(l.volume, m.volume));
      return found.length === 1 ? found[0] : undefined;
    };
  }

  /**
   * Readers' answers about pages (D315), from a file: kept for the issues found here with the same number of pages
   * (when the file says it), then turned into links by the next look through (spotGames). A page answered again by
   * the same reader takes the new answer; the same file twice changes nothing.
   */
  async importReadings(json: string): Promise<ReadingsImported> {
    const files = parseReadings(json);
    const db = this.store();
    const find = this.issueFinder();
    const done: ReadingsImported = { issues: 0, pages: 0, names: 0, same: 0, undated: 0, notFound: [], otherPages: [] };
    for (const f of files) {
      for (const i of f.issues) {
        const local = find(i);
        if (!local) done.notFound.push(i.path);
        else if ((i.pageCount !== null && i.pageCount !== local.pages) || i.pages.some((p) => p.page > local.pages)) done.otherPages.push(i.path);
        else if (!keepReading(db, local.id, f.reader, i.pages)) done.same++;
        else {
          done.issues++;
          done.pages += i.pages.length;
          done.names += i.pages.reduce((n, p) => n + p.games.length, 0);
          if (local.year === null) done.undated++;
        }
        await new Promise((resolve) => setImmediate(resolve));
      }
    }
    this.log.info({ context: 'magazines' }, `Answers about magazines' pages read: ${done.issues} issues, ${done.pages} pages, ${done.names} names; ${done.same} the same as before, ${done.notFound.length} not found here, ${done.otherPages.length} with other pages`);
    return done;
  }

  /** The readers whose answers are kept, and what they gave: issues, pages and names read, games linked and to answer. */
  readers(): ReaderView[] {
    const db = this.store();
    const games = new Map((db.prepare("SELECT reader, SUM(state = 'linked') AS linked, SUM(state = 'suggested') AS asked FROM mentions WHERE source = 'read' GROUP BY reader").all() as { reader: string; linked: number; asked: number }[]).map((r) => [r.reader, r]));
    return (db.prepare('SELECT reader, COUNT(*) AS issues, SUM(pages) AS pages, SUM(names) AS names, MAX(read_at) AS at FROM readings GROUP BY reader ORDER BY reader COLLATE NOCASE').all() as Omit<ReaderView, 'linked' | 'asked'>[]).map((r) => ({
      ...r,
      linked: games.get(r.reader)?.linked ?? 0,
      asked: games.get(r.reader)?.asked ?? 0,
    }));
  }

  /**
   * A reader's answers taken out again, of every issue or one, with the games they gave. The owner's own answers about
   * those games stay (answer makes such a game the owner's). What the pages' words gave before comes back at the next
   * look through. How many issues had them.
   */
  removeReadings(reader: string, issueId: number | null = null): number {
    const db = this.store();
    return db.transaction(() => {
      const of = issueId === null ? '' : ' AND issue_id = ?';
      const args = issueId === null ? [reader] : [reader, issueId];
      db.prepare(`DELETE FROM mentions WHERE source = 'read' AND reader = ?${of}`).run(...args);
      return db.prepare(`DELETE FROM readings WHERE reader = ?${of}`).run(...args).changes;
    })();
  }

  /**
   * A friend's text into the issues that have none (never over text already read): each issue found by its path, else
   * by its magazine's folder and its number and volume, else (no number) its year and month, with the same number of
   * pages. Their answers about the pages' games come too only with `rules`.
   */
  async importTextZip(path: string, opts: { rules: boolean }, progress: (line: string) => void = () => undefined): Promise<TextJobResult> {
    const db = this.store();
    const items = await zipContents(path);
    const manifestItem = items.find((i) => i.name === 'manifest.json');
    if (!manifestItem) throw new Error("This zip isn't a Squirrelcade magazines' text export (it has no manifest.json).");
    const manifest = JSON.parse((await zipRead(path, manifestItem)).toString('utf8')) as TextManifest;
    if (manifest.format !== TEXT_FORMAT) throw new Error("This zip isn't a Squirrelcade magazines' text export.");
    const byDir = new Map<string, ZipItem[]>();
    for (const item of items) {
      const m = /^(.+)\/ocr\/([^/]+)\/(\d+)\.hocr$/i.exec(item.name);
      if (!m) continue;
      const key = `${m[1]}/${m[2]}`;
      byDir.set(key, [...(byDir.get(key) ?? []), item]);
    }
    const byName = new Map(items.map((i) => [i.name, i]));
    const find = this.issueFinder();
    let filled = 0;
    let skipped = 0;
    let unmatched = 0;
    let since50 = Date.now();
    for (const [k, m] of manifest.issues.entries()) {
      progress(`${m.magazine}: ${basename(m.path)} (${k + 1} of ${manifest.issues.length})`);
      const local = find(m);
      const files = (byDir.get(`${m.folder}/${m.dir}`) ?? []).sort((a, b) => Number.parseInt(basename(a.name), 10) - Number.parseInt(basename(b.name), 10));
      if (!local || local.pages !== m.pages || files.length === 0) {
        unmatched++;
        continue;
      }
      if (local.text_state !== 'none' && local.text_state !== 'failed') {
        skipped++;
        continue;
      }
      const pages: PageToKeep[] = [];
      for (const f of files) {
        const lines = byName.get(f.name.replace(/\.hocr$/i, '.json'));
        const json = lines ? (await zipRead(path, lines)).toString('utf8') : null;
        pages.push(exportedPage(Number.parseInt(basename(f.name), 10), (await zipRead(path, f)).toString('utf8'), json));
        if (Date.now() - since50 > 50) {
          await new Promise((resolve) => setImmediate(resolve));
          since50 = Date.now();
        }
      }
      await this.savePages(local.id, pages, 'hocr');
      local.text_state = 'hocr';
      filled++;
    }
    let rules = 0;
    const rulesItem = items.find((i) => i.name === 'rules.json');
    if (opts.rules && rulesItem) {
      const add = db.prepare('INSERT OR IGNORE INTO mention_rules (printed_key, magazine, answer) VALUES (?, ?, ?)');
      for (const r of JSON.parse((await zipRead(path, rulesItem)).toString('utf8')) as { printed_key: string; magazine: string; answer: string }[]) {
        if (typeof r.printed_key === 'string' && typeof r.magazine === 'string' && typeof r.answer === 'string') rules += add.run(r.printed_key, r.magazine, r.answer).changes;
      }
      if (rules > 0) this.setState('rules', String(Number(this.rulesVersion()) + 1));
    }
    this.log.info({ context: 'magazines' }, `A friend's text read: ${filled} issues filled, ${skipped} had text already, ${unmatched} not found here${rules > 0 ? `, ${rules} answers` : ''}`);
    return { file: basename(path), issues: manifest.issues.length, pages: 0, filled, skipped, unmatched, rules };
  }

  // What the pages read.

  magazines(): MagazineView[] {
    if (!this.enabled()) return [];
    const reader = Boolean(this.settings.get('magazines.ocr') && this.settings.get('magazines.japaneseReader'));
    return (
      this.store()
        .prepare(
          `SELECT m.id, m.name, m.publisher, COUNT(i.id) AS issues, MIN(COALESCE(i.owner_year, i.year)) AS "from", MAX(COALESCE(i.owner_year, i.year)) AS "to",
             SUM(i.text_state IN ('hocr', 'ocr')) AS withText,
             (SELECT i2.id FROM issues i2 WHERE i2.magazine_id = m.id ORDER BY COALESCE(i2.owner_year, i2.year, 9999), COALESCE(i2.owner_month, i2.month, 0), CAST(i2.number AS INTEGER) LIMIT 1) AS coverIssue,
             COALESCE((SELECT l.language FROM magazine_languages l WHERE l.magazine = m.name), 'auto') AS language,
             (NOT EXISTS (SELECT 1 FROM magazine_languages l WHERE l.magazine = m.name) AND EXISTS (SELECT 1 FROM magazine_language_checks c WHERE c.magazine = m.name AND c.ask = 1)) AS ask
           FROM magazines m JOIN issues i ON i.magazine_id = m.id GROUP BY m.id ORDER BY m.name COLLATE NOCASE`,
        )
        .all() as (Omit<MagazineView, 'askLanguage'> & { ask: number })[]
    ).map(({ ask, ...m }) => ({ ...m, askLanguage: reader && ask === 1 }));
  }

  private view(r: { id: number; magazine_id: number; magazine: string; number: string | null; volume: string | null; year: number | null; month: number | null; owner_year: number | null; owner_month: number | null; date_from: string | null; title: string | null; pages: number; text_state: string; problem: string | null; file_mtime: number }): IssueView {
    const year = r.owner_year ?? r.year;
    const month = r.owner_month ?? r.month;
    return {
      id: r.id,
      magazineId: r.magazine_id,
      magazine: r.magazine,
      label: issueLabel({ magazine: r.magazine, number: r.number, volume: r.volume, year, month }),
      number: r.number,
      volume: r.volume,
      year,
      month,
      title: r.title,
      pages: r.pages,
      needsDate: year === null,
      dateFrom: r.owner_year !== null ? null : (r.date_from as IssueView['dateFrom']),
      pageOffset: (r as { page_offset?: number | null }).page_offset ?? null,
      text: r.text_state as IssueView['text'],
      problem: r.problem,
      version: r.file_mtime,
    };
  }

  private readonly issueQuery = 'SELECT i.*, m.name AS magazine FROM issues i JOIN magazines m ON m.id = i.magazine_id';

  /** Every dated issue's magazine, with the days a game in it can come out (see spotWindow). */
  private *issueWindows() {
    const makers = this.settings.get('magazines.makers');
    const years = this.settings.get('magazines.spotYears');
    const older = this.settings.get('magazines.spotYearsOlder');
    const rows = this.store().prepare(`${this.issueQuery} WHERE COALESCE(i.owner_year, i.year) IS NOT NULL`).all() as Parameters<MagazineService['view']>[0][];
    for (const i of rows) {
      const month = (i.owner_year !== null ? i.owner_month : i.month) ?? 6;
      yield { magazine: i.magazine, window: spotWindow({ magazine: i.magazine, year: i.owner_year ?? i.year!, month }, years, makers, older) };
    }
  }

  /** The last day a PC game can come out and still be in an issue here; null when no dated issue is of a magazine that covers PC. */
  pcThrough(): string | null {
    if (!this.enabled()) return null;
    const makers = this.settings.get('magazines.makers');
    let last: string | null = null;
    for (const { magazine, window } of this.issueWindows()) {
      if (coversPc(magazine, makers) && (last === null || window.to > last)) last = window.to;
    }
    return last;
  }

  /** The first and last days a game on one of these consoles can come out and still be in an issue here; null when no dated issue covers any of them. */
  consoleSpan(consoles: string[]): { from: string; to: string } | null {
    if (!this.enabled()) return null;
    let from: string | null = null;
    let to: string | null = null;
    for (const { window } of this.issueWindows()) {
      if (!consoles.some((key) => window.keep(key))) continue;
      if (from === null || window.from < from) from = window.from;
      if (to === null || window.to > to) to = window.to;
    }
    return from !== null && to !== null ? { from, to } : null;
  }

  issues(magazineId: number): IssueView[] {
    if (!this.enabled()) return [];
    return (this.store().prepare(`${this.issueQuery} WHERE i.magazine_id = ? ORDER BY COALESCE(i.owner_year, i.year, 9999), COALESCE(i.owner_month, i.month, 0), CAST(i.volume AS INTEGER), CAST(i.number AS INTEGER)`).all(magazineId) as Parameters<MagazineService['view']>[0][]).map((r) => this.view(r));
  }

  issue(id: number): IssueView | null {
    if (!this.enabled()) return null;
    const r = this.store().prepare(`${this.issueQuery} WHERE i.id = ?`).get(id) as Parameters<MagazineService['view']>[0] | undefined;
    return r ? this.view(r) : null;
  }

  /** Name these: the issues without a date, to give one. */
  undated(): IssueView[] {
    if (!this.enabled()) return [];
    return (this.store().prepare(`${this.issueQuery} WHERE COALESCE(i.owner_year, i.year) IS NULL ORDER BY m.name, CAST(i.volume AS INTEGER), CAST(i.number AS INTEGER)`).all() as Parameters<MagazineService['view']>[0][]).map((r) => this.view(r));
  }

  /**
   * The issues on sale in a window of days (D190: Now in and the Time machine): the month an issue was on the
   * newsstand is its cover's month less the magazine's lead (a setting), and it counts when that month overlaps.
   */
  onSale(from: string, to: string): IssueView[] {
    if (!this.enabled()) return [];
    const usual = this.settings.get('magazines.coverLeadMonths');
    const own = this.settings.get('magazines.coverLead');
    const rows = this.store()
      .prepare(`${this.issueQuery} WHERE COALESCE(i.owner_year, i.year) IS NOT NULL AND COALESCE(i.owner_month, i.month) IS NOT NULL`)
      .all() as Parameters<MagazineService['view']>[0][];
    const out: IssueView[] = [];
    for (const r of rows) {
      const year = r.owner_year ?? r.year!;
      const month = (r.owner_year !== null ? r.owner_month : r.month)!;
      const t = year * 12 + (month - 1) - coverLeadFor(r.magazine, usual, own);
      const first = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`;
      const last = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-31`;
      if (first <= to && last >= from) out.push(this.view(r));
    }
    return out.sort((a, b) => a.magazine.localeCompare(b.magazine) || (a.year ?? 0) - (b.year ?? 0) || (a.month ?? 0) - (b.month ?? 0));
  }

  /**
   * A review's citation found in the owner's magazines (D191): the magazine its work names, the issue its number or
   * month gives, and the file's page for the printed page it cites (the issue's offset, once the owner set it, else
   * the printed page itself). Null when the owner hasn't that issue.
   */
  findScan(c: { work: string | null; date: string | null; issue: string | null; page: string | null }): { issueId: number; page: number; label: string; offsetKnown: boolean } | null {
    if (!this.enabled() || !c.work) return null;
    const db = this.store();
    const names = (db.prepare('SELECT name FROM magazines').all() as { name: string }[]).map((r) => r.name);
    const name = magazineOf(c.work, names);
    if (!name) return null;
    type Row = Parameters<MagazineService['view']>[0] & { page_offset: number | null };
    const issues = db.prepare(`${this.issueQuery} WHERE m.name = ?`).all(name) as Row[];
    const n = citedIssueNumber(c.issue);
    const when = citationMonth(c.date);
    // A number can be the one within a volume (EGM's "vol. 7, no. 6" is #59), so an issue from another time isn't it.
    const farOff = (i: Row): boolean => {
      const year = i.owner_year ?? i.year;
      const month = i.owner_year !== null ? i.owner_month : i.month;
      if (!when || year === null) return false;
      if (!when.month || month === null) return Math.abs(year - when.year) > 1;
      return Math.abs(year * 12 + month - (when.year * 12 + when.month)) > 2;
    };
    const byNumber = n !== null ? issues.filter((i) => Number(i.number) === n && !farOff(i)) : [];
    const byMonth = when?.month ? issues.filter((i) => (i.owner_year ?? i.year) === when.year && (i.owner_year !== null ? i.owner_month : i.month) === when.month) : [];
    // An issue number and the month agreeing is surest; a number alone is ambiguous across volumes (GameFan's).
    const issue = byNumber.find((i) => byMonth.includes(i)) ?? (byNumber.length === 1 ? byNumber[0] : undefined) ?? (byMonth.length === 1 ? byMonth[0] : undefined);
    if (!issue) return null;
    const printed = printedPage(c.page);
    const page = Math.min(Math.max(1, (printed ?? 1) + (issue.page_offset ?? 0)), Math.max(1, issue.pages));
    return { issueId: issue.id, page, label: this.view(issue).label, offsetKnown: issue.page_offset !== null };
  }

  /**
   * In the magazines, seeded from Wikipedia's citations (D191): each printed review of a game Roots has read, found in
   * the owner's issues, kept as a mention of the game on its page (linked: the citation says so). Made again each time
   * (an offset set since moves its page); the owner's own marks and answers are never touched.
   */
  seedCitations(reviews: readonly { platformKey: string; title: string; outlet: string; score: string; work: string | null; date: string | null; issue: string | null; page: string | null }[]): number {
    if (!this.enabled()) return 0;
    const db = this.store();
    const now = new Date().toISOString();
    return db.transaction(() => {
      db.prepare("DELETE FROM mentions WHERE source = 'citation'").run();
      const add = db.prepare(
        "INSERT OR IGNORE INTO mentions (issue_id, page, platform_key, title, title_key, printed, kind, score, source, confidence, state, created_at) VALUES (?, ?, ?, ?, ?, ?, 'review', ?, 'citation', 1, 'linked', ?)",
      );
      let n = 0;
      for (const r of reviews) {
        const scan = this.findScan(r);
        if (!scan) continue;
        n += add.run(scan.issueId, scan.page, r.platformKey, r.title, matchKey(baseTitle(r.title)), r.outlet, r.score || null, now).changes;
      }
      return n;
    })();
  }

  /** A game's strategy guides, by its title (so a game the owner doesn't have shows them too): the linked ones, never a maybe. */
  guidesOf(title: string): GuideView[] {
    if (!this.guidesOn()) return [];
    const rows = this.store()
      .prepare(`SELECT ${GUIDE_FIELDS} FROM guide_games gg JOIN guides g ON g.id = gg.guide_id WHERE gg.title_key = ? AND gg.state = 'linked' ORDER BY g.year IS NULL, g.year, g.title, g.id`)
      .all(matchKey(baseTitle(title))) as GuideRow[];
    return rows.map(guideView);
  }

  /** One strategy guide, for the reader. */
  guide(id: number): GuideView | null {
    if (!this.guidesOn()) return null;
    const row = this.store().prepare(`SELECT ${GUIDE_FIELDS} FROM guides g WHERE g.id = ?`).get(id) as GuideRow | undefined;
    return row ? guideView(row) : null;
  }

  /** A guide's page (n from 1), like an issue's: its files in the cache start with g, so the two never mix. */
  async guidePage(id: number, n: number, want = 0): Promise<PagePicture | null> {
    if (!this.guidesOn()) return null;
    const row = this.store().prepare('SELECT path, file_mtime AS version, problem FROM guides WHERE id = ?').get(id) as { path: string; version: number; problem: string | null } | undefined;
    return row && !row.problem ? this.sizedPage(`g${id}-${row.version}`, row.path, n, want) : null;
  }

  /** The guides with their games, by title; without `suggestions` (a viewer), only the linked games. */
  private listedGuides(suggestions: boolean, id?: number): ListedGuide[] {
    const db = this.store();
    const games = new Map<number, ListedGuide['games']>();
    for (const { guideId, ...game } of db
      .prepare("SELECT guide_id AS guideId, title, source, state FROM guide_games WHERE (state = 'linked' OR (state = 'suggested' AND ?)) AND (? IS NULL OR guide_id = ?) ORDER BY state, title")
      .all(suggestions ? 1 : 0, id ?? null, id ?? null) as (ListedGuide['games'][number] & { guideId: number })[])
      games.set(guideId, [...(games.get(guideId) ?? []), game]);
    const rows = db
      .prepare(`SELECT ${GUIDE_FIELDS}, coalesce(g.owner_general, g.general) AS general FROM guides g WHERE ? IS NULL OR g.id = ? ORDER BY g.title COLLATE NOCASE, g.year, g.id`)
      .all(id ?? null, id ?? null) as (GuideRow & { general: number })[];
    return rows.map((row) => ({ ...guideView(row), general: row.general === 1, games: games.get(row.id) ?? [] }));
  }

  /** The Guides list: every word of the search is in a guide's title, its publisher, its year or its games' titles. */
  guideList(o: { q?: string; show?: GuideShow; offset?: number; limit?: number; suggestions: boolean }): GuideList | null {
    if (!this.guidesOn()) return null;
    const words = plainText(o.q ?? '').split(/\s+/).filter(Boolean);
    const found = this.listedGuides(o.suggestions).filter((guide) => {
      if (words.length === 0) return true;
      const text = plainText([guide.title, guide.publisher, guide.year, ...guide.games.map((x) => x.title)].filter((x) => x !== null).join(' '));
      return words.every((w) => text.includes(w));
    });
    const counts = Object.fromEntries(GUIDE_SHOWS.map((show) => [show, found.filter(GUIDE_IN[show]).length])) as Record<GuideShow, number>;
    const show = o.show ?? 'all';
    const from = o.offset ?? 0;
    return { guides: found.filter(GUIDE_IN[show]).slice(from, from + (o.limit ?? 60)), total: counts[show], counts };
  }

  /**
   * The owner's answer about a guide and a game, which no rescan changes: 'linked' confirms a suggestion or picks any
   * other game, 'refused' says no to a suggestion or takes a link away. Null when the guide, or the game to refuse, isn't there.
   */
  answerGuide(id: number, title: string, answer: 'linked' | 'refused'): ListedGuide | null {
    if (!this.guidesOn()) return null;
    const db = this.store();
    const key = matchKey(baseTitle(title));
    const done = db.transaction(() => {
      if (!db.prepare('SELECT 1 FROM guides WHERE id = ?').get(id)) return false;
      if (answer === 'refused') return db.prepare("UPDATE guide_games SET source = 'owner', state = 'refused' WHERE guide_id = ? AND title_key = ?").run(id, key).changes > 0;
      db.prepare(
        `INSERT INTO guide_games (guide_id, title_key, title, source, state) VALUES (?, ?, ?, 'owner', 'linked')
         ON CONFLICT (guide_id, title_key) DO UPDATE SET source = 'owner', state = 'linked'`,
      ).run(id, key, title);
      // A guide with a game the owner picked waits for no other (as a scan does it), and isn't a general book.
      db.prepare("DELETE FROM guide_games WHERE guide_id = ? AND source = 'name' AND state = 'suggested'").run(id);
      db.prepare('UPDATE guides SET owner_general = 0 WHERE id = ? AND coalesce(owner_general, general) = 1').run(id);
      return true;
    })();
    return done ? this.listedGuides(true, id)[0]! : null;
  }

  /** Marks a guide as a general book, which has no games (the owner's noes stay), or as not one, which looks its name up again. */
  async setGuideGeneral(id: number, general: boolean): Promise<ListedGuide | null> {
    if (!this.guidesOn()) return null;
    const db = this.store();
    const known = db.transaction(() => {
      if (db.prepare('UPDATE guides SET owner_general = ? WHERE id = ?').run(general ? 1 : 0, id).changes === 0) return false;
      if (general) db.prepare("DELETE FROM guide_games WHERE guide_id = ? AND state <> 'refused'").run(id);
      return true;
    })();
    if (!known) return null;
    if (!general) await linkGuides(db, this.guideGames, this.settings.get('magazines.guidesSuggest'), id);
    return this.listedGuides(true, id)[0] ?? null;
  }

  private guidesOn(): boolean {
    return this.enabled() && this.settings.get('magazines.guides');
  }

  /** A game's mentions in the owner's magazines (D191), newest issue last: all of them, or the ones of one state, or the first few. */
  mentionsOf(title: string, only: { state?: 'linked' | 'suggested'; limit?: number } = {}): { total: number; mentions: MentionView[] } {
    if (!this.enabled()) return { total: 0, mentions: [] };
    const rows = this.store()
      .prepare(
        `SELECT mn.*, i.pages AS issue_pages, i.file_mtime AS version, mg.name AS magazine FROM mentions mn JOIN issues i ON i.id = mn.issue_id JOIN magazines mg ON mg.id = i.magazine_id
         WHERE mn.title_key = ? AND mn.state IN (?, ?) ORDER BY COALESCE(i.owner_year, i.year, 9999), COALESCE(i.owner_month, i.month, 0), mn.page`,
      )
      .all(matchKey(baseTitle(title)), only.state ?? 'linked', only.state ?? 'suggested') as MentionRow[];
    return { total: rows.length, mentions: this.mentionViews(only.limit ? rows.slice(0, only.limit) : rows) };
  }

  /** Games' reviews in the owner's magazines, by title key (D192: Now in and the Time machine show them), at most three each. */
  reviewsOf(titles: readonly string[]): Map<string, { issueId: number; issue: string; page: number; score: string | null }[]> {
    const out = new Map<string, { issueId: number; issue: string; page: number; score: string | null }[]>();
    if (!this.enabled() || titles.length === 0) return out;
    const keys = [...new Set(titles.map((t) => matchKey(baseTitle(t))))];
    const rows = this.store()
      .prepare(`SELECT title_key, issue_id, page, score FROM mentions WHERE state = 'linked' AND (kind = 'review' OR source = 'citation') AND title_key IN (${keys.map(() => '?').join(',')}) ORDER BY issue_id, page`)
      .all(...keys) as { title_key: string; issue_id: number; page: number; score: string | null }[];
    for (const r of rows) {
      const list = out.get(r.title_key) ?? [];
      if (list.length >= 3) continue;
      list.push({ issueId: r.issue_id, issue: this.issue(r.issue_id)?.label ?? '', page: r.page, score: r.score });
      out.set(r.title_key, list);
    }
    return out;
  }

  /** The games an issue mentions, by page (D191). */
  gamesOn(issueId: number): MentionView[] {
    if (!this.enabled()) return [];
    const rows = this.store()
      .prepare(
        `SELECT mn.*, i.pages AS issue_pages, i.file_mtime AS version, mg.name AS magazine FROM mentions mn JOIN issues i ON i.id = mn.issue_id JOIN magazines mg ON mg.id = i.magazine_id
         WHERE mn.issue_id = ? AND mn.state IN ('linked', 'suggested') ORDER BY mn.page, mn.title`,
      )
      .all(issueId) as MentionRow[];
    return this.mentionViews(rows);
  }

  private mentionViews(rows: MentionRow[]): MentionView[] {
    const labels = new Map<number, string>();
    return rows.map((r) => {
      if (!labels.has(r.issue_id)) labels.set(r.issue_id, this.issue(r.issue_id)?.label ?? r.magazine);
      return {
        id: r.id,
        issueId: r.issue_id,
        issue: labels.get(r.issue_id)!,
        magazine: r.magazine,
        page: r.page,
        version: r.version,
        platformKey: r.platform_key,
        title: r.title,
        printed: r.printed,
        kind: r.kind,
        score: r.score,
        source: r.source as MentionView['source'],
        reader: r.reader ?? null,
        state: r.state as MentionView['state'],
        confidence: r.confidence,
        box: r.box ? (JSON.parse(r.box) as [number, number, number, number]) : null,
        consoles: r.consoles ? (JSON.parse(r.consoles) as string[]) : [],
      };
    });
  }

  /**
   * The games on the pages with text (D192): each page's words checked for the titles its issue could be about, the
   * owner's rules applied, a game linked at Link games found at, asked about from Ask me about games found at, a
   * review's scores read by the magazine's layout. An issue is spotted again when its text or these settings change,
   * and a PC magazine's when IGDB's PC games arrive (pcListed).
   *
   * Given the Japanese titles, pages with Japanese text are checked for those too. They're asked for once, and only
   * when such a page turns up. A game the page's other words already gave stays as those had it. An issue with
   * Japanese text is spotted again when the titles arrive or change (their version); the others aren't.
   *
   * Given the well-known games of other years, an issue is checked for those too, but not one read as Japanese.
   *
   * Readers' answers about an issue's pages (D315) come last, and add the games the words didn't give or weren't sure
   * of. Only the issues that have answers are spotted again when those or their settings change.
   */
  async spotGames(candidatesFor: (issue: { magazine: string; year: number; month: number | null }) => SpotCandidate[], progress: (line: string) => void = () => undefined, pcListed = false, othersListed = false, japaneseTitles?: { version: string; titles: (breathe: () => Promise<void>) => JapaneseTitle[] | Promise<JapaneseTitle[]> }, wellKnown?: (breathe: () => Promise<void>) => Promise<SpotBeyond | undefined>): Promise<string> {
    if (!this.enabled()) return 'Leaves is off';
    const db = this.store();
    const linkAt = this.settings.get('magazines.linkAt');
    const askAt = this.settings.get('magazines.askAt');
    const sig = JSON.stringify([SPOT_VERSION, linkAt, askAt, this.settings.get('magazines.spotYears'), this.settings.get('magazines.makers'), this.rulesVersion(), this.settings.get('magazines.spotYearsOlder'), this.settings.get('magazines.wellKnown')]);
    const makers = this.settings.get('magazines.makers');
    // A magazine for every console is checked for the well-known PC games as well, once they're here.
    const beyondPc = wellKnown !== undefined && this.settings.get('magazines.wellKnown') > 0;
    const listNames = this.settings.get('magazines.listNames');
    const stamps = readingStamps(db);
    const readMark = (id: number) => (stamps.has(id) ? `|read:${READING_VERSION}:${listNames}${stamps.get(id)}` : '');
    const sameGame = (title: string) => matchKey(baseTitle(title));
    const mark = (i: { id: number; magazine: string; file_mtime: unknown }) =>
      `${sig}${pcListed && (beyondPc || coversPc(i.magazine, makers)) ? '|pc' : ''}${othersListed ? '|others' : ''}${japaneseTitles && this.hasJapanese(i.id) ? `|ja:${japaneseTitles.version}` : ''}${readMark(i.id)}|${i.file_mtime}`;
    type Row = Parameters<MagazineService['view']>[0];
    const rules = this.rules();
    const add = db.prepare(
      "INSERT OR REPLACE INTO mentions (issue_id, page, platform_key, title, title_key, printed, kind, score, source, confidence, state, box, created_at, consoles, rule_keys, reader) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    let linked = 0;
    let asked = 0;
    const unknown = new Set<string>();
    // The server keeps answering while it looks (It stays snappy): it gives way between pages, at most ~50 ms at a time.
    let since = Date.now();
    const breathe = async () => {
      if (Date.now() - since < 50) return;
      await new Promise((resolve) => setImmediate(resolve));
      since = Date.now();
    };
    const issues: Row[] = [];
    for (const i of db.prepare(`${this.issueQuery} WHERE (i.text_state IN ('hocr', 'ocr') OR i.id IN (SELECT issue_id FROM readings)) AND COALESCE(i.owner_year, i.year) IS NOT NULL`).all() as Row[]) {
      if (this.stateOf(`spotted:${i.id}`) !== mark(i)) issues.push(i);
      await breathe();
    }
    // Which region's version of a game a magazine means is its language's to say (D320).
    const isJapanese = db.prepare(`SELECT 1 FROM issues i ${LANGUAGE_JOINS} WHERE i.id = ? AND ${KNOWN_JAPANESE}`).pluck();
    // Issues of the same magazine and month share their candidates, made ready once.
    const indexes = new Map<string, ReturnType<typeof spotIndex>>();
    const beyondIndexes = new Map<string, ReturnType<typeof spotIndex>>();
    let japanese: JapaneseTitle[] | undefined;
    const japaneseIndexes = new Map<string, { titles: ReturnType<typeof japaneseTitlesIn>; index: ReturnType<typeof japaneseIndex> }>();
    for (const [k, i] of issues.entries()) {
      progress(`${this.view(i).label} (${k + 1} of ${issues.length})`);
      const year = i.owner_year ?? i.year!;
      const month = (i.owner_year !== null ? i.owner_month : i.month) ?? 6;
      const coverDay = `${year}-${String(month).padStart(2, '0')}-01`;
      const inJapanese = isJapanese.get(i.id) !== undefined;
      const windowKey = `${i.magazine}|${coverDay}|${inJapanese}`;
      let index = indexes.get(windowKey);
      if (!index) {
        if (indexes.size > 24) indexes.clear();
        const { near } = spotWindow({ magazine: i.magazine, year, month }, this.settings.get('magazines.spotYears'), this.settings.get('magazines.makers'), this.settings.get('magazines.spotYearsOlder'));
        index = spotIndex(candidatesFor({ magazine: i.magazine, year, month }), coverDay, near, inJapanese);
        indexes.set(windowKey, index);
        await breathe();
      }
      const pages = db.prepare('SELECT n, text, words, lines FROM pages WHERE issue_id = ?').all(i.id) as { n: number; text: string; words: string; lines: string | null }[];
      // Its pages' words made ready a page at a time, then the issue looked through whole: what one page says of a
      // game settles another page's maybe (D242).
      const ready: SpotPage[] = [];
      for (const p of pages) {
        ready.push({ n: p.n, text: p.text, words: wordsOf(p) });
        await breathe();
      }
      const cited = new Set((db.prepare("SELECT title_key FROM mentions WHERE issue_id = ? AND source = 'citation'").all(i.id) as { title_key: string }[]).map((r) => r.title_key));
      // Only the Japanese reader keeps where its lines are.
      const placed = new Set(pages.filter((p) => p.lines !== null).map((p) => p.n));
      const readAsJapanese = placed.size > 0;
      let looked = index;
      if (!readAsJapanese && beyondPc) {
        let more = beyondIndexes.get(windowKey);
        if (!more) {
          if (beyondIndexes.size > 24) beyondIndexes.clear();
          const { keep } = spotWindow({ magazine: i.magazine, year, month }, this.settings.get('magazines.spotYears'), makers, this.settings.get('magazines.spotYearsOlder'), pcListed);
          const games = await wellKnown!(breathe);
          // A magazine for every console writes of PC games too.
          more = games ? withBeyond(index, games, coverDay, (key) => keep(key) || (key === 'pc' && keep('any'))) : index;
          beyondIndexes.set(windowKey, more);
        }
        looked = more;
      }
      const steps = spotIssueSteps(ready, looked, { magazine: i.magazine, coverDay, linkAt, askAt, rules, cited, japanese: readAsJapanese });
      let step = steps.next();
      while (!step.done) {
        await breathe();
        step = steps.next();
      }
      let found: PageMention[] = [...step.value];
      await breathe();
      for (const p of japaneseTitles ? ready : []) {
        if (!JAPANESE_TEXT.test(p.text)) continue;
        let known = japaneseIndexes.get(windowKey);
        if (!known) {
          if (japaneseIndexes.size > 24) japaneseIndexes.clear();
          japanese ??= await japaneseTitles!.titles(breathe);
          const window = spotWindow({ magazine: i.magazine, year, month }, this.settings.get('magazines.spotYears'), makers, this.settings.get('magazines.spotYearsOlder'), pcListed);
          const titles = japaneseTitlesIn(japanese, window);
          known = { titles, index: japaneseIndex(titles.keys()) };
          japaneseIndexes.set(windowKey, known);
        }
        const more = japaneseMentions(p, japaneseTitlesOn(p, known.titles, known.index, { overLines: placed.has(p.n) }), { index: known.index, magazine: i.magazine, linkAt, askAt, rules });
        found = [...found.filter((x) => x.page !== p.n), ...mergeMentions(found.filter((x) => x.page === p.n), more, { magazine: i.magazine, rules })];
        await breathe();
      }
      const read: (Omit<PageMention, 'box'> & { box: PageMention['box'] | null; reader: string })[] = [];
      if (stamps.has(i.id)) {
        const byPage = readingsOf(db, i.id);
        const whole = titlesRead([...byPage.values()].flat(), looked, sameGame);
        for (const x of step.value) if (x.state === 'linked' && x.evidence.as === 'title') whole.add(sameGame(x.title));
        for (const [n, readings] of byPage) {
          const page = ready.find((p) => p.n === n) ?? { n, text: '', words: [] };
          const here = found.filter((x) => x.page === n);
          const more = readingMentions(page, readings, here, looked, { magazine: i.magazine, coverDay, linkAt, askAt, rules, listNames, whole, sameGame });
          for (const u of more.unknown) unknown.add(u);
          const settled = here.filter((x) => (more.replaces as unknown[]).includes(x));
          found = found.filter((x) => !settled.includes(x));
          for (const m of more.add) {
            const was = settled.find((x) => sameGame(x.title) === sameGame(m.title));
            read.push({ ...m, page: n, kind: was?.kind ?? null, score: was?.score ?? null });
          }
          await breathe();
        }
      }
      const now = new Date().toISOString();
      db.transaction(() => {
        db.prepare("DELETE FROM mentions WHERE issue_id = ? AND source IN ('ocr', 'read')").run(i.id);
        // A game cited or marked by the owner on the page needs no reader; one the owner confirmed (it has its words) needs nothing else.
        const there = new Map((db.prepare('SELECT page, title_key, source, printed FROM mentions WHERE issue_id = ?').all(i.id) as { page: number; title_key: string; source: string; printed: string | null }[]).map((r) => [`${r.page}|${r.title_key}`, r]));
        const had = (x: { page: number; title: string }) => there.get(`${x.page}|${matchKey(baseTitle(x.title))}`);
        const fromWords = found.filter((x) => !(had(x)?.source === 'owner' && had(x)?.printed));
        for (const x of [...fromWords, ...read.filter((r) => !had(r))]) {
          const reader = 'reader' in x ? (x.reader as string) : null;
          add.run(i.id, x.page, x.platformKey, x.title, matchKey(baseTitle(x.title)), x.printed, x.kind, x.score, reader === null ? 'ocr' : 'read', x.confidence, x.state, x.box && JSON.stringify(x.box), now, JSON.stringify(x.consoles), JSON.stringify(x.keys ?? [printedKey(x.printed)]), reader);
          if (x.state === 'linked') linked++;
          else asked++;
        }
        // Its text may be new since it was last looked through, so whether it's Japanese is kept afresh, before its mark.
        this.setState(`japanese:${i.id}`, pages.some((p) => JAPANESE_TEXT.test(p.text)) ? 'yes' : 'no');
        this.setState(`spotted:${i.id}`, mark(i));
      })();
      await new Promise((resolve) => setImmediate(resolve));
    }
    return issues.length === 0 ? 'Nothing new to look through' : `${issues.length} issues looked through: ${linked} games linked, ${asked} to answer on Review > Magazines${unknown.size > 0 ? `; ${unknown.size} names readers gave are no game known here` : ''}`;
  }

  /** Whether an issue's text has any Japanese: read from its pages once, then kept (spotGames renews it with the text). */
  private hasJapanese(issueId: number): boolean {
    const kept = this.stateOf(`japanese:${issueId}`);
    if (kept !== null) return kept === 'yes';
    const pages = this.store().prepare('SELECT text FROM pages WHERE issue_id = ?').all(issueId) as { text: string }[];
    const found = pages.some((p) => JAPANESE_TEXT.test(p.text));
    this.setState(`japanese:${issueId}`, found ? 'yes' : 'no');
    return found;
  }

  private stateOf(key: string): string | null {
    return (this.store().prepare('SELECT value FROM state WHERE key = ?').get(key) as { value: string } | undefined)?.value ?? null;
  }

  private setState(key: string, value: string): void {
    this.store().prepare('INSERT INTO state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  private rules(): Map<string, string> {
    return new Map((this.store().prepare('SELECT printed_key, magazine, answer FROM mention_rules').all() as { printed_key: string; magazine: string; answer: string }[]).map((r) => [`${r.printed_key}|${r.magazine}`, r.answer]));
  }

  private rulesVersion(): string {
    return this.stateOf('rules') ?? '0';
  }

  /**
   * The owner's answer about a game found on a page (D192): this is it, not this game, another game, or not a game.
   * Each becomes a rule for those printed words (in this magazine, or everywhere), applied to every issue at the next
   * look through; the mention itself is answered at once. Every "not this game" about the same words is kept, and it
   * goes for all the words the game was found by, English and Japanese, so the others don't bring it back.
   *
   * A game a reader gave (D315) becomes the owner's own once confirmed, so it stays when that reader's answers go.
   */
  answer(id: number, a: { answer: 'yes' | 'no' | 'game' | 'not-a-game'; platformKey?: string; title?: string; everywhere?: boolean }): boolean {
    const db = this.store();
    const m = db.prepare('SELECT mn.*, mg.name AS magazine FROM mentions mn JOIN issues i ON i.id = mn.issue_id JOIN magazines mg ON mg.id = i.magazine_id WHERE mn.id = ?').get(id) as
      | (MentionRow & { magazine: string; rule_keys: string | null })
      | undefined;
    if (!m) return false;
    // Found before its keys were kept: a Japanese title's rule goes under its Japanese key, also when it has Latin letters in it: those alone could be another game's.
    const [key, ...others] = m.rule_keys ? (JSON.parse(m.rule_keys) as string[]) : [japaneseKey(m.printed ?? m.title) || printedKey(m.printed ?? m.title)];
    const shown = `${m.platform_key}|${m.title}`;
    const kept = (of: string, where: string) => (db.prepare('SELECT answer FROM mention_rules WHERE printed_key = ? AND magazine = ?').pluck().get(of, where) as string | undefined)?.split('\n') ?? [];
    // An answer for every magazine also goes in place of one already kept for this magazine, which would come first.
    const places = (of: string) => (!a.everywhere ? [m.magazine] : kept(of, m.magazine).length > 0 ? ['*', m.magazine] : ['*']);
    const save = db.prepare('INSERT INTO mention_rules (printed_key, magazine, answer) VALUES (?, ?, ?) ON CONFLICT(printed_key, magazine) DO UPDATE SET answer = excluded.answer');
    const itIs = (game: string) => {
      for (const where of places(key!)) save.run(key, where, [`game:${game}`, ...kept(key!, where).filter((l) => l.startsWith('notgame:') && l !== `notgame:${game}`)].join('\n'));
    };
    const itIsNot = (of: string) => {
      for (const where of places(of)) {
        const lines = kept(of, where).filter((l) => l !== `game:${shown}` && l !== `notgame:${shown}`);
        if (!lines.includes('not')) save.run(of, where, [...lines, `notgame:${shown}`].join('\n'));
      }
    };
    if (a.answer === 'yes') {
      itIs(shown);
      db.prepare(`UPDATE OR REPLACE mentions SET state = 'linked', confidence = 1, ${OWNERS_NOW} WHERE id = ?`).run(id);
    } else {
      // The game shown is wrong: the other words it was found by don't mean it either.
      for (const of of others) itIsNot(of);
      if (a.answer === 'game' && a.platformKey && a.title) {
        itIs(`${a.platformKey}|${a.title}`);
        db.prepare(`UPDATE OR REPLACE mentions SET state = 'linked', confidence = 1, platform_key = ?, title = ?, title_key = ?, ${OWNERS_NOW} WHERE id = ?`).run(a.platformKey, a.title, matchKey(baseTitle(a.title)), id);
      } else {
        if (a.answer === 'no') itIsNot(key!);
        else for (const where of places(key!)) save.run(key, where, 'not');
        db.prepare('DELETE FROM mentions WHERE id = ?').run(id);
      }
    }
    this.setState('rules', String(Number(this.rulesVersion()) + 1));
    return true;
  }

  /** A game the owner marked on a page by hand (D192: a logo the text doesn't name), with its box. */
  markGame(issueId: number, page: number, g: { platformKey: string; title: string; box: [number, number, number, number] }): MentionView | null {
    const db = this.store();
    if (!db.prepare('SELECT 1 FROM issues WHERE id = ?').get(issueId)) return null;
    const r = db
      .prepare(
        "INSERT OR REPLACE INTO mentions (issue_id, page, platform_key, title, title_key, printed, kind, score, source, confidence, state, box, created_at) VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, 'owner', 1, 'linked', ?, ?)",
      )
      .run(issueId, page, g.platformKey, g.title, matchKey(baseTitle(g.title)), JSON.stringify(g.box.map((n) => Math.round(n))), new Date().toISOString());
    return this.gamesOn(issueId).find((m) => m.id === Number(r.lastInsertRowid)) ?? null;
  }

  /** A mention taken off a page (one the owner marked by mistake, or a wrong one). */
  forgetMention(id: number): boolean {
    return this.store().prepare('DELETE FROM mentions WHERE id = ?').run(id).changes > 0;
  }

  /** Review > Magazines (D192): the games found that are maybes, to answer; the surest first. */
  toReview(limit = 200): MentionView[] {
    if (!this.enabled()) return [];
    const rows = this.store()
      .prepare(
        `SELECT mn.*, i.pages AS issue_pages, i.file_mtime AS version, mg.name AS magazine FROM mentions mn JOIN issues i ON i.id = mn.issue_id JOIN magazines mg ON mg.id = i.magazine_id
         WHERE mn.state = 'suggested' ORDER BY mn.confidence DESC, mn.id LIMIT ?`,
      )
      .all(limit) as MentionRow[];
    return this.mentionViews(rows);
  }

  /** The owner says a file page is a printed page ("this is page 28"): the issue's offset (D191). */
  setPageOffset(id: number, filePage: number, printed: number): IssueView | null {
    this.store().prepare('UPDATE issues SET page_offset = ? WHERE id = ?').run(filePage - printed, id);
    return this.issue(id);
  }

  /** The dates Squirrelcade worked out (D181), to check on Name these. */
  guessed(): IssueView[] {
    if (!this.enabled()) return [];
    return (this.store().prepare(`${this.issueQuery} WHERE i.owner_year IS NULL AND i.date_from IS NOT NULL ORDER BY m.name, CAST(i.volume AS INTEGER), CAST(i.number AS INTEGER)`).all() as Parameters<MagazineService['view']>[0][]).map((r) => this.view(r));
  }

  /** The owner's date for an issue (kept over what its file says); the dates worked out from it follow. */
  setDate(id: number, year: number | null, month: number | null): IssueView | null {
    this.store().prepare('UPDATE issues SET owner_year = ?, owner_month = ? WHERE id = ?').run(year, month, id);
    this.fillDates();
    return this.issue(id);
  }

  /**
   * A page's picture (n from 1): as it is in its CBZ, or, asked for a width, made that wide (D182: a step up from it,
   * never wider than the setting or the scan) and kept in magazines-cache, so a phone gets a small page at once.
   */
  async page(id: number, n: number, want = 0): Promise<PagePicture | null> {
    const row = this.store().prepare('SELECT path, file_mtime AS version FROM issues WHERE id = ?').get(id) as { path: string; version: number } | undefined;
    return row ? this.sizedPage(`${id}-${row.version}`, row.path, n, want) : null;
  }

  /** A page of a file in the magazines folder at the width asked for, kept in magazines-cache under the stem's name. */
  private async sizedPage(stem: string, path: string, n: number, want: number): Promise<PagePicture | null> {
    const max = this.settings.get('magazines.pageWidth');
    if (want > 0 && max > 0) {
      const width = Math.min(PAGE_WIDTHS.find((w) => w >= want) ?? PAGE_WIDTHS.at(-1)!, max);
      const file = join(this.cacheDir(), `${stem}-${n}-${width}.jpg`);
      try {
        const data = await readFile(file);
        void utimes(file, new Date(), new Date()).catch(() => undefined);
        return { data, type: 'image/jpeg' };
      } catch {
        // Not made yet.
      }
      const original = await this.pageOf(path, n);
      if (!original) return null;
      let data: Buffer;
      try {
        const image = sharp(original.data, { failOn: 'none' });
        const meta = await image.metadata();
        if (!meta.width || meta.width <= width) return original;
        data = await image.rotate().resize({ width }).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
      } catch {
        // A picture sharp can't read is sent as it is.
        return original;
      }
      await mkdir(this.cacheDir(), { recursive: true });
      await writeFile(file, data);
      if (++this.made % 50 === 0) void this.pruneCache().catch((err) => this.log.warn({ context: 'magazines', err }, "The magazines' page cache couldn't be trimmed"));
      return { data, type: 'image/jpeg' };
    }
    return this.pageOf(path, n);
  }

  private made = 0;

  private cacheDir(): string {
    return join(this.env.configDir, 'magazines-cache');
  }

  /** The pages made for screens, past their room: the ones used longest ago go. */
  async pruneCache(): Promise<number> {
    const dir = this.cacheDir();
    if (!existsSync(dir)) return 0;
    const files = await Promise.all((await readdir(dir)).map(async (name) => ({ name, ...(await stat(join(dir, name)).then((s) => ({ size: s.size, at: s.mtimeMs }))) })));
    let total = files.reduce((t, f) => t + f.size, 0);
    const room = this.settings.get('magazines.cacheMb') * 1024 * 1024;
    let gone = 0;
    for (const f of files.sort((a, b) => a.at - b.at)) {
      if (total <= room) break;
      await rm(join(dir, f.name), { force: true });
      total -= f.size;
      gone++;
    }
    return gone;
  }

  /** A page's size in its scan (the words' boxes are in its pixels), kept once known. */
  async pageSize(id: number, n: number): Promise<{ width: number; height: number } | null> {
    const row = this.store().prepare('SELECT width, height FROM pages WHERE issue_id = ? AND n = ?').get(id, n) as { width: number | null; height: number | null } | undefined;
    if (row?.width && row.height) return { width: row.width, height: row.height };
    const original = await this.originalPage(id, n);
    if (!original) return null;
    const meta = await sharp(original.data, { failOn: 'none' })
      .metadata()
      .catch(() => null);
    if (!meta?.width || !meta.height) return null;
    if (row) this.store().prepare('UPDATE pages SET width = ?, height = ? WHERE issue_id = ? AND n = ?').run(meta.width, meta.height, id, n);
    return { width: meta.width, height: meta.height };
  }

  /** A page's picture, as it is in its CBZ (n from 1). */
  private async originalPage(id: number, n: number): Promise<PagePicture | null> {
    const row = this.store().prepare('SELECT path FROM issues WHERE id = ?').get(id) as { path: string } | undefined;
    return row ? this.pageOf(row.path, n) : null;
  }

  private async pageOf(path: string, n: number): Promise<PagePicture | null> {
    const root = this.folder();
    if (!root) return null;
    const items = await this.pageItems(join(root, path));
    const item = items[n - 1];
    if (!item) return null;
    const ext = item.name.split('.').pop()!.toLowerCase();
    return { data: await zipRead(join(root, path), item), type: ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/jpeg' };
  }

  /** A page's words with their boxes (for the reader's highlights), when it has text. */
  pageWords(id: number, n: number): PageWord[] {
    const row = this.store().prepare('SELECT words, lines FROM pages WHERE issue_id = ? AND n = ?').get(id, n) as { words: string; lines: string | null } | undefined;
    return row ? wordsOf(row) : [];
  }

  /**
   * Search magazines: the pages whose text has every word (or the phrase, in quotes), best first, with the words
   * marked in a snippet; only one magazine's, or a span of years, when asked.
   */
  search(q: string, options: { magazineId?: number; from?: number; to?: number; limit?: number } = {}): PageHit[] {
    if (!this.enabled()) return [];
    const words = q.match(/"[^"]+"|\S+/g) ?? [];
    const match = words.map((w) => (w.startsWith('"') ? `"${w.slice(1, -1).replace(/"/g, '')}"` : `"${w.replace(/"/g, '')}"`)).join(' ');
    if (!match) return [];
    const rows = this.store()
      .prepare(
        `SELECT f.issue_id AS issueId, f.n AS page, snippet(pages_fts, 0, '[', ']', '…', 16) AS snippet
         FROM pages_fts f JOIN issues i ON i.id = f.issue_id
         WHERE pages_fts MATCH ? AND (? IS NULL OR i.magazine_id = ?) AND (? IS NULL OR COALESCE(i.owner_year, i.year) >= ?) AND (? IS NULL OR COALESCE(i.owner_year, i.year) <= ?)
         ORDER BY rank LIMIT ?`,
      )
      .all(match, options.magazineId ?? null, options.magazineId ?? null, options.from ?? null, options.from ?? null, options.to ?? null, options.to ?? null, options.limit ?? 50) as { issueId: number; page: number; snippet: string }[];
    return rows.map((r) => ({ ...r, label: this.issue(r.issueId)?.label ?? '' }));
  }

  // What's missing (D221).

  /** The magazines your games' reviews cite, worked out each night (RootsService.citedMagazines), kept until the next. */
  setCited(works: readonly CitedWork[]): void {
    if (!this.enabled()) return;
    this.setState('cited', JSON.stringify(works));
    this.setState('citedAt', new Date().toISOString());
  }

  private cited(): CitedWork[] {
    if (!this.settings.get('magazines.suggest')) return [];
    const raw = this.readState('cited');
    try {
      return raw ? (JSON.parse(raw) as CitedWork[]) : [];
    } catch {
      return [];
    }
  }

  private gapAnswers(): Map<string, Map<string, string>> {
    const out = new Map<string, Map<string, string>>();
    for (const r of this.store().prepare('SELECT magazine, key, answer FROM gap_answers').all() as { magazine: string; key: string; answer: string }[]) {
      out.set(r.magazine, (out.get(r.magazine) ?? new Map<string, string>()).set(r.key, r.answer));
    }
    return out;
  }

  /** Each magazine's missing issues, number jumps and months with no issue, worked out from the issues you have. */
  missing(): MissingView[] {
    if (!this.enabled()) return [];
    const db = this.store();
    const rows = db
      .prepare('SELECT m.id, m.name, i.number, i.volume, COALESCE(i.owner_year, i.year) AS year, CASE WHEN i.owner_year IS NOT NULL THEN i.owner_month ELSE i.month END AS month FROM issues i JOIN magazines m ON m.id = i.magazine_id ORDER BY m.name COLLATE NOCASE')
      .all() as { id: number; name: string; number: string | null; volume: string | null; year: number | null; month: number | null }[];
    const byMagazine = new Map<number, { name: string; held: typeof rows }>();
    for (const r of rows) {
      const m = byMagazine.get(r.id) ?? { name: r.name, held: [] };
      m.held.push(r);
      byMagazine.set(r.id, m);
    }
    const answers = this.gapAnswers();
    const fromOne = this.settings.get('magazines.missingFromOne');
    const cited = this.cited();
    return [...byMagazine].map(([id, { name, held }]) => {
      const mine = answers.get(name) ?? new Map<string, string>();
      const whole = (k: string) => (/^\d+$/.test(mine.get(k) ?? '') ? Number(mine.get(k)) : null);
      const runFirst = whole('first');
      const runLast = whole('last');
      // The numbers and months the magazine never printed (the magazine index), under the owner's own answers.
      const never = neverPrinted(name);
      const gaps = magazineGaps(held, { first: runFirst, last: runLast, fromOne, answers: new Map([...never.map((k): [string, string] => [k, 'not']), ...mine]) });
      // How many of your games each issue reviews: the citations of this magazine, by its number or its month.
      const issues: Record<string, number> = {};
      for (const w of cited) {
        if (magazineOf(w.name, [name]) !== name && magazineKey(w.name) !== magazineKey(name)) continue;
        for (const [k, n] of Object.entries(w.issues)) issues[k] = (issues[k] ?? 0) + n;
      }
      const ym = (y: number | null, m: number | null) => (y && m ? `${y}-${String(m).padStart(2, '0')}` : '');
      return {
        id,
        name,
        issues: held.length,
        first: gaps.first,
        last: gaps.last,
        unnumbered: gaps.unnumbered,
        byVolume: gaps.byVolume,
        runFirst,
        runLast,
        missing: gaps.missing.map((m) => ({ ...m, cited: (gaps.byVolume ? 0 : (issues[`#${m.number}`] ?? 0)) || (issues[ym(m.year, m.month)] ?? 0) })),
        jumps: gaps.jumps,
        months: gaps.months.map((m) => ({ ...m, cited: issues[m.key] ?? 0 })),
        answers: [...mine].filter(([k]) => k !== 'first' && k !== 'last').map(([key, answer]) => ({ key, answer })),
        neverPrinted: never,
      };
    });
  }

  /** The owner's answer on a missing issue or a jump ("not", "none", "missing"), or the run's first or last issue (a number); null forgets it. */
  answerGap(magazineId: number, key: string, answer: string | null): boolean {
    const db = this.store();
    const m = db.prepare('SELECT name FROM magazines WHERE id = ?').get(magazineId) as { name: string } | undefined;
    if (!m) return false;
    if (answer === null) db.prepare('DELETE FROM gap_answers WHERE magazine = ? AND key = ?').run(m.name, key);
    else db.prepare('INSERT INTO gap_answers (magazine, key, answer) VALUES (?, ?, ?) ON CONFLICT(magazine, key) DO UPDATE SET answer = excluded.answer').run(m.name, key, answer);
    return true;
  }

  /** The owner's choice of a magazine's language, kept by its name (a scan or a restore can give it a new row); 'auto' forgets it. */
  setLanguage(magazineId: number, language: MagazineLanguage): boolean {
    if (!MAGAZINE_LANGUAGES.includes(language)) return false;
    const db = this.store();
    const m = db.prepare('SELECT name FROM magazines WHERE id = ?').get(magazineId) as { name: string } | undefined;
    if (!m) return false;
    if (language === 'auto') db.prepare('DELETE FROM magazine_languages WHERE magazine = ?').run(m.name);
    else db.prepare('INSERT INTO magazine_languages (magazine, language) VALUES (?, ?) ON CONFLICT(magazine) DO UPDATE SET language = excluded.language').run(m.name, language);
    return true;
  }

  /** Remembers what the check of a magazine's pages found, by its name like the owner's choice, so it's checked once. An unclear one is marked to ask. */
  rememberLanguageCheck(magazineId: number, result: JapaneseVerdict): boolean {
    const db = this.store();
    const m = db.prepare('SELECT name FROM magazines WHERE id = ?').get(magazineId) as { name: string } | undefined;
    if (!m) return false;
    db.prepare(
      `INSERT INTO magazine_language_checks (magazine, result, ask, checked_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(magazine) DO UPDATE SET result = excluded.result, ask = excluded.ask, checked_at = excluded.checked_at`,
    ).run(m.name, result, result === 'unclear' ? 1 : 0, new Date().toISOString());
    return true;
  }

  /** The language to read a magazine in: the owner's choice, else Japanese when the check found it, else automatic. `ask` is only for one without a choice. */
  languageToRead(magazineId: number): { language: MagazineLanguage; checkedAt: string | null; ask: boolean } | null {
    const row = this.store()
      .prepare(
        `SELECT l.language AS chosen, c.result, c.ask, c.checked_at AS checkedAt FROM magazines m
         LEFT JOIN magazine_languages l ON l.magazine = m.name LEFT JOIN magazine_language_checks c ON c.magazine = m.name WHERE m.id = ?`,
      )
      .get(magazineId) as { chosen: MagazineLanguage | null; result: JapaneseVerdict | null; ask: number | null; checkedAt: string | null } | undefined;
    if (!row) return null;
    return { language: row.chosen ?? (row.result === 'japanese' ? 'ja' : 'auto'), checkedAt: row.checkedAt, ask: !row.chosen && row.ask === 1 };
  }

  /**
   * Checks once whether a magazine is Japanese, from three inside pages of one of its issues, and remembers the answer.
   * Nothing is sent when the owner chose its language, it was checked before, or no Japanese reader is set up. A page
   * the reader can't read counts as one with no text. When a page or the reader isn't available, or none of the pages can
   * be read, nothing is remembered, so it can be tried again. True when an answer was remembered.
   */
  async checkLanguage(issueId: number, run?: { noChecks?: boolean }): Promise<boolean> {
    const address = this.settings.get('magazines.japaneseReader');
    if (!address) return false;
    const issue = this.store().prepare('SELECT magazine_id AS magazine, pages FROM issues WHERE id = ?').get(issueId) as { magazine: number; pages: number } | undefined;
    if (!issue) return false;
    const known = this.languageToRead(issue.magazine);
    if (!known || known.language !== 'auto' || known.checkedAt) return false;
    const chosen = pagesToJudge(issue.pages);
    if (chosen.length === 0) return false;
    const texts: string[] = [];
    let unreadable = 0;
    for (const n of chosen) {
      const picture = await this.page(issueId, n);
      if (!picture) return false;
      let read = await readJapanesePage(address, picture.data);
      // It may only be restarting, which it does every so many pages: the page is sent once more when it's back.
      if (read === 'lost') {
        const goOn = () => this.enabled() && this.settings.get('magazines.japaneseReader') === address;
        const back = await this.waitForReader((atMost) => readerAnswers(address, { limitMs: atMost }), goOn);
        if (back === 'up') read = await readJapanesePage(address, picture.data);
      }
      if (read === 'not available' || read === 'lost' || read === 'busy' || read === 'too slow') {
        if (run) run.noChecks = true;
        return false;
      }
      if (read === 'unreadable') unreadable++;
      texts.push(read === 'unreadable' ? '' : read.text);
    }
    if (unreadable === chosen.length) return false;
    return this.rememberLanguageCheck(issue.magazine, judgeJapanese(texts));
  }

  /**
   * Which reader an issue gets: the Japanese one when its magazine is Japanese and a reader is set up, otherwise the usual
   * one. A magazine nobody has set or checked is checked first, with this issue and then up to two others of it, once per
   * run (`run.tried`) and not while the reader is out (`run.readerOut`). Without an answer it's read as usual.
   */
  async readerFor(issueId: number, run: { tried: Set<number>; readerOut: boolean; noChecks?: boolean }): Promise<'japanese' | 'usual'> {
    if (!this.settings.get('magazines.japaneseReader')) return 'usual';
    const issue = this.store().prepare('SELECT magazine_id AS magazine FROM issues WHERE id = ?').get(issueId) as { magazine: number } | undefined;
    if (!issue) return 'usual';
    const known = this.languageToRead(issue.magazine);
    if (known?.language === 'auto' && !known.checkedAt && !run.readerOut && !run.noChecks && !run.tried.has(issue.magazine)) {
      run.tried.add(issue.magazine);
      const others = this.store().prepare('SELECT id, pages FROM issues WHERE magazine_id = ? AND id <> ? ORDER BY id DESC').all(issue.magazine, issueId) as { id: number; pages: number }[];
      const candidates = [issueId, ...others.filter((o) => pagesToJudge(o.pages).length > 0).slice(0, 2).map((o) => o.id)];
      // A check the reader didn't answer ends this run's checks, so its long waits aren't repeated for every magazine.
      for (const id of candidates) if ((await this.checkLanguage(id, run)) || run.noChecks) break;
    }
    return this.languageToRead(issue.magazine)?.language === 'ja' ? 'japanese' : 'usual';
  }

  /** The magazines you don't have that your games' review tables cite most (Settings > Magazines > What's missing). */
  suggestions(): SuggestedMagazine[] {
    if (!this.enabled()) return [];
    const cited = this.cited();
    if (cited.length === 0) return [];
    const owned = (this.store().prepare('SELECT DISTINCT m.name FROM magazines m JOIN issues i ON i.magazine_id = m.id').all() as { name: string }[]).map((r) => r.name);
    const ownedKeys = new Set(owned.map(magazineKey));
    const skip = new Set(this.settings.get('magazines.suggestSkip').map(magazineKey));
    const english = this.settings.get('magazines.suggestEnglish');
    const groups = new Map<string, SuggestedMagazine>();
    for (const w of cited) {
      const key = magazineKey(w.name);
      if (!key || ownedKeys.has(key) || magazineOf(w.name, owned) || skip.has(key)) continue;
      if (english && w.otherLanguage * 2 > w.games) continue;
      const g = groups.get(key);
      if (g) {
        g.games += w.games;
        for (const e of w.examples) if (g.examples.length < 3 && !g.examples.includes(e)) g.examples.push(e);
      } else groups.set(key, { name: w.name, games: w.games, examples: [...w.examples] });
    }
    return [...groups.values()].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name)).slice(0, this.settings.get('magazines.suggestCount'));
  }

  /** "Not for me": a suggested magazine joins Settings > Magazines > Magazines not to suggest. */
  skipSuggestion(name: string): void {
    const skip = this.settings.get('magazines.suggestSkip');
    if (skip.some((s) => magazineKey(s) === magazineKey(name))) return;
    this.settings.update({ 'magazines.suggestSkip': [...skip, name].slice(-200) });
  }

  /** The places to look for an issue, from Settings > Magazines (lines that aren't "Name | http..." are left out). */
  findLinks(): FindLink[] {
    return this.settings
      .get('magazines.findLinks')
      .map((line) => {
        const at = line.indexOf('|');
        return at > 0 ? { name: line.slice(0, at).trim(), url: line.slice(at + 1).trim() } : null;
      })
      .filter((l): l is FindLink => l !== null && l.name.length > 0 && /^https?:\/\//i.test(l.url));
  }

  /** What Settings > Magazines and Leaves say of the library and its reading. */
  status(): { folder: string | null; found: boolean; issues: number; withText: number; failed: number; estimate: { perIssueSeconds: number; issuesLeft: number; hoursLeft: number } | null; secondLeft: number | null; japaneseLeft: { issues: number; hours: number | null } | null } {
    const folder = this.folder();
    if (!this.enabled()) return { folder, found: false, issues: 0, withText: 0, failed: 0, estimate: null, secondLeft: null, japaneseLeft: null };
    const c = this.store().prepare("SELECT COUNT(*) AS issues, SUM(text_state IN ('hocr', 'ocr')) AS withText, SUM(text_state = 'failed') AS failed, SUM(text_state IN ('hocr', 'ocr') AND second_at IS NULL AND japanese_at IS NULL) AS second FROM issues").get() as {
      issues: number;
      withText: number | null;
      failed: number | null;
      second: number | null;
    };
    const e = this.readState('ocrEstimate');
    // D244: the issues still waiting for the second read of their thin pages, while it's on.
    const secondLeft = this.settings.get('magazines.ocr') && this.settings.get('magazines.secondRead') ? (c.second ?? 0) : null;
    // The Japanese issues waiting to be read again, while there's a Japanese reader; the hours once its speed is known.
    const again = this.settings.get('magazines.ocr') && this.settings.get('magazines.japaneseReader') ? this.japaneseLeft() : null;
    const page = Number(this.readState('japanesePageSeconds') || 0);
    const japaneseLeft = again && { issues: again.issues, hours: page ? Math.ceil((again.pages * page) / 3600) : null };
    return { folder, found: Boolean(folder && existsSync(folder)), issues: c.issues, withText: c.withText ?? 0, failed: c.failed ?? 0, estimate: e ? (JSON.parse(e) as { perIssueSeconds: number; issuesLeft: number; hoursLeft: number }) : null, secondLeft, japaneseLeft };
  }
}

export function registerMagazineRoutes(
  app: FastifyInstance,
  magazines: MagazineService,
  tasks: { enqueue: (name: string) => boolean },
  answerOf: (m: { platformKey: string | null; title: string }) => Record<string, unknown> = () => ({}),
): void {
  const off = (reply: { code: (n: number) => { send: (b: unknown) => unknown } }) => reply.code(404).send({ error: 'off', message: 'Leaves is off (Settings > Features).' });
  // D209: the read text shared with a friend who has the same scans: the owner's only (never a viewer's).
  const ownerOnly = (request: FastifyRequest, reply: FastifyReply) => (isViewer(request) ? reply.code(403).send({ error: 'forbidden', message: 'Only the owner shares the magazines\' text.' }) : null);
  app.get('/api/v1/magazines/text', async (request, reply) => {
    if (!magazines.enabled()) return off(reply);
    return ownerOnly(request, reply) ?? magazines.textShare();
  });
  // The Japanese reader's state (Settings > Magazines): asked only here, so Leaves never waits for it. The owner's only.
  app.get('/api/v1/magazines/reader', async (request, reply) => {
    if (!magazines.enabled()) return off(reply);
    if (isViewer(request)) return reply.code(403).send({ error: 'forbidden', message: 'Only the owner sees the Japanese reader.' });
    return { reader: await magazines.japaneseReader() };
  });
  app.post('/api/v1/magazines/text/export', async (request, reply) => {
    if (!magazines.enabled()) return off(reply);
    if (ownerOnly(request, reply)) return reply;
    const since = String((request.body as { since?: unknown } | null)?.since ?? 'all');
    if (!(since === 'all' || since === 'last' || /^\d{4}-\d{2}-\d{2}$/.test(since))) return reply.code(400).send({ error: 'invalid', message: "since is 'all', 'last' or a day (YYYY-MM-DD)." });
    if (!magazines.startTextExport(since)) return reply.code(409).send({ error: 'busy', message: 'An export or import of the text is running: wait for it to finish.' });
    return reply.code(202).send(magazines.textShare());
  });
  app.get('/api/v1/magazines/text/exports/:name', async (request, reply) => {
    if (!magazines.enabled()) return off(reply);
    if (ownerOnly(request, reply)) return reply;
    const { name } = request.params as { name: string };
    const path = join(magazines.exportsFolder(), name);
    if (!TEXT_EXPORT.test(name) || !existsSync(path)) return reply.code(404).send({ error: 'not-found', message: 'No such export.' });
    return reply.header('content-type', 'application/zip').header('content-disposition', `attachment; filename="${name}"`).header('content-length', statSync(path).size).send(createReadStream(path));
  });
  // A friend's export, uploaded (it can be hundreds of megabytes): saved, read in the background, then deleted.
  app.post('/api/v1/magazines/text/import', async (request, reply) => {
    if (!magazines.enabled()) return off(reply);
    if (ownerOnly(request, reply)) return reply;
    const file = await request.file({ limits: { fileSize: 16 * 1024 ** 3 } });
    if (!file) return reply.code(400).send({ error: 'invalid', message: 'Send the export (a zip).' });
    const rules = (file.fields.rules as { value?: unknown } | undefined)?.value === 'true';
    mkdirSync(magazines.exportsFolder(), { recursive: true });
    const path = join(magazines.exportsFolder(), `incoming-${Date.now()}.zip`);
    await pipeline(file.file, createWriteStream(path));
    if (file.file.truncated) {
      rmSync(path, { force: true });
      return reply.code(413).send({ error: 'too-large', message: 'That file is too big.' });
    }
    if (!magazines.startTextImport(path, { rules, removeAfter: true }, () => tasks.enqueue('magazines-games'))) {
      rmSync(path, { force: true });
      return reply.code(409).send({ error: 'busy', message: 'An export or import of the text is running: wait for it to finish.' });
    }
    return reply.code(202).send(magazines.textShare());
  });
  // D315: readers' answers about the pages (which games each names), brought in as a file, and taken out again. The owner's only.
  app.get('/api/v1/magazines/readings', async (request, reply) => {
    if (!magazines.enabled()) return off(reply);
    return ownerOnly(request, reply) ?? { readers: magazines.readers() };
  });
  app.post('/api/v1/magazines/readings', async (request, reply) => {
    if (!magazines.enabled()) return off(reply);
    if (ownerOnly(request, reply)) return reply;
    const file = await request.file({ limits: { fileSize: READINGS_MAX_BYTES } });
    if (!file) return reply.code(400).send({ error: 'invalid', message: 'Send the file of answers (JSON).' });
    const data = await file.toBuffer().catch(() => null);
    if (!data) return reply.code(413).send({ error: 'too-large', message: `That file is over ${READINGS_MAX_BYTES / 1024 / 1024} MB: split its issues over several files.` });
    let imported: ReadingsImported;
    try {
      imported = await magazines.importReadings(data.toString('utf8'));
    } catch (err) {
      return reply.code(400).send({ error: 'invalid', message: err instanceof Error ? err.message : String(err) });
    }
    if (imported.issues > 0) tasks.enqueue('magazines-games');
    return { imported, readers: magazines.readers() };
  });
  app.delete('/api/v1/magazines/readings', async (request, reply) => {
    if (!magazines.enabled()) return off(reply);
    if (ownerOnly(request, reply)) return reply;
    const { reader, issue } = request.query as { reader?: string; issue?: string };
    if (!reader || (issue !== undefined && !/^\d+$/.test(issue))) return reply.code(400).send({ error: 'invalid', message: "Say whose answers to take out (reader), and an issue's id to take out only its." });
    const removed = magazines.removeReadings(reader, issue === undefined ? null : Number(issue));
    if (removed > 0) tasks.enqueue('magazines-games');
    return { removed, readers: magazines.readers() };
  });
  app.get('/api/v1/magazines', async (_request, reply) => (magazines.enabled() ? { magazines: magazines.magazines(), status: magazines.status() } : off(reply)));
  app.get('/api/v1/magazines/undated', async (_request, reply) => (magazines.enabled() ? { issues: magazines.undated(), guessed: magazines.guessed() } : off(reply)));
  // What's missing (D221): each magazine's missing issues, where to look for them, and magazines to add.
  app.get('/api/v1/magazines/missing', async (_request, reply) => (magazines.enabled() ? { magazines: magazines.missing(), suggestions: magazines.suggestions(), links: magazines.findLinks() } : off(reply)));
  // "Not an issue", "No issues there", "They're missing", or the run's first or last issue ({ key: 'first', answer: '1' }); null forgets the answer.
  app.put('/api/v1/magazines/:id/gaps', async (request, reply) => {
    if (!magazines.enabled()) return off(reply);
    const b = (request.body ?? {}) as { key?: unknown; answer?: unknown };
    const key = typeof b.key === 'string' ? b.key.trim() : '';
    const run = key === 'first' || key === 'last';
    const answer = b.answer === null ? null : typeof b.answer === 'string' || typeof b.answer === 'number' ? String(b.answer).trim() : undefined;
    const valid =
      /^(#\d{1,5}|v\d{1,4}#\d{1,5}|\d{4}-\d{2}|jump:(v\d{1,4})?#\d{1,5}-\d{1,5}|first|last)$/.test(key) &&
      answer !== undefined &&
      (answer === null || (run ? /^\d{1,5}$/.test(answer) : key.startsWith('jump:') ? answer === 'none' || answer === 'missing' : answer === 'not'));
    if (!valid) return reply.code(400).send({ error: 'invalid', message: 'Give the key (#237, v6#1, 1984-02, a jump, first or last) and the answer (not; none or missing for a jump; a number for first or last; null to forget).' });
    return magazines.answerGap(Number((request.params as { id: string }).id), key, answer) ? { ok: true } : reply.code(404).send({ error: 'not-found', message: 'No such magazine.' });
  });
  // A magazine's language, the owner's choice: which reader its pages get. 'auto' leaves it to Squirrelcade again.
  app.put('/api/v1/magazines/:id/language', async (request, reply) => {
    if (!magazines.enabled()) return off(reply);
    const language = MAGAZINE_LANGUAGES.find((l) => l === (request.body as { language?: unknown } | null)?.language);
    if (!language) return reply.code(400).send({ error: 'invalid', message: 'Give the language: auto, en or ja.' });
    return magazines.setLanguage(Number((request.params as { id: string }).id), language) ? { ok: true, language } : reply.code(404).send({ error: 'not-found', message: 'No such magazine.' });
  });
  // "Not for me" on a suggested magazine: it joins Settings > Magazines > Magazines not to suggest.
  app.post('/api/v1/magazines/suggestions/skip', async (request, reply) => {
    if (!magazines.enabled()) return off(reply);
    const name = String((request.body as { name?: unknown } | null)?.name ?? '').trim();
    if (!name || name.length > 200) return reply.code(400).send({ error: 'invalid', message: 'Give the magazine.' });
    magazines.skipSuggestion(name);
    return { suggestions: magazines.suggestions() };
  });
  app.get('/api/v1/magazines/search', async (request, reply) => {
    if (!magazines.enabled()) return off(reply);
    const q = request.query as { q?: string; magazine?: string; from?: string; to?: string };
    const num = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
    return { hits: magazines.search(String(q.q ?? '').slice(0, 200), { magazineId: num(q.magazine), from: num(q.from), to: num(q.to) }) };
  });
  app.post('/api/v1/magazines/scan', async (_request, reply) => (magazines.enabled() ? { queued: tasks.enqueue('magazines-scan') } : off(reply)));
  app.get('/api/v1/magazines/:id', async (request, reply) => (magazines.enabled() ? { issues: magazines.issues(Number((request.params as { id: string }).id)) } : off(reply)));
  app.get('/api/v1/magazines/issues/:id', async (request, reply) => magazines.issue(Number((request.params as { id: string }).id)) ?? reply.code(404).send({ error: 'not-found', message: 'No such issue.' }));
  app.put('/api/v1/magazines/issues/:id', async (request, reply) => {
    const b = (request.body ?? {}) as { year?: unknown; month?: unknown };
    const year = typeof b.year === 'number' && b.year >= 1950 && b.year <= 2100 ? Math.round(b.year) : null;
    const month = typeof b.month === 'number' && b.month >= 1 && b.month <= 12 ? Math.round(b.month) : null;
    return magazines.setDate(Number((request.params as { id: string }).id), year, month) ?? reply.code(404).send({ error: 'not-found', message: 'No such issue.' });
  });
  // In the magazines (D191): a game's mentions, and an issue's games.
  app.get('/api/v1/game/magazines', async (request, reply) => {
    const { title, state, limit } = request.query as { title?: string; state?: string; limit?: string };
    if (!title?.trim()) return reply.code(400).send({ error: 'invalid', message: 'Give a title.' });
    if (state !== undefined && state !== 'linked' && state !== 'suggested') return reply.code(400).send({ error: 'invalid', message: 'state is linked or suggested.' });
    const most = limit === undefined ? undefined : Number(limit);
    if (most !== undefined && !(Number.isInteger(most) && most > 0)) return reply.code(400).send({ error: 'invalid', message: 'limit is a whole number, 1 or more.' });
    return magazines.mentionsOf(title.trim(), { state, limit: most });
  });
  // A game's strategy guides, and one guide with its pages for the reader.
  app.get('/api/v1/game/guides', async (request, reply) => {
    const { title } = request.query as { title?: string };
    if (!title?.trim()) return reply.code(400).send({ error: 'invalid', message: 'Give a title.' });
    return { guides: magazines.guidesOf(title.trim()) };
  });
  // The Guides list. A viewer sees each guide's games, and nothing of what waits for the owner.
  app.get('/api/v1/magazines/guides', async (request, reply) => {
    const { q, show = 'all', offset = '0', limit = '60' } = request.query as { q?: string; show?: string; offset?: string; limit?: string };
    if (!(GUIDE_SHOWS as readonly string[]).includes(show)) return reply.code(400).send({ error: 'invalid', message: `show is one of ${GUIDE_SHOWS.join(', ')}.` });
    const [from, most] = [Number(offset), Number(limit)];
    if (!(Number.isInteger(from) && from >= 0)) return reply.code(400).send({ error: 'invalid', message: 'offset is a whole number, 0 or more.' });
    if (!(Number.isInteger(most) && most > 0 && most <= 200)) return reply.code(400).send({ error: 'invalid', message: 'limit is a whole number from 1 to 200.' });
    return magazines.guideList({ q, show: show as GuideShow, offset: from, limit: most, suggestions: !isViewer(request) }) ?? reply.code(404).send({ error: 'not-found', message: 'Strategy guides are off.' });
  });
  // The owner's answers (viewers are refused before they get here): a game linked or refused, and a general book or not.
  app.put('/api/v1/magazines/guides/:id/games', async (request, reply) => {
    const { title, answer } = (request.body ?? {}) as { title?: unknown; answer?: unknown };
    if (typeof title !== 'string' || title.length > 300 || !matchKey(baseTitle(title.trim()))) return reply.code(400).send({ error: 'invalid', message: "Give the game's title." });
    if (answer !== 'linked' && answer !== 'refused') return reply.code(400).send({ error: 'invalid', message: 'answer is linked or refused.' });
    return magazines.answerGuide(Number((request.params as { id: string }).id), title.trim(), answer) ?? reply.code(404).send({ error: 'not-found', message: 'No such guide, or no such game on it.' });
  });
  app.put('/api/v1/magazines/guides/:id', async (request, reply) => {
    const { general } = (request.body ?? {}) as { general?: unknown };
    if (typeof general !== 'boolean') return reply.code(400).send({ error: 'invalid', message: 'general is true or false.' });
    return (await magazines.setGuideGeneral(Number((request.params as { id: string }).id), general)) ?? reply.code(404).send({ error: 'not-found', message: 'No such guide.' });
  });
  app.get('/api/v1/magazines/guides/:id', async (request, reply) => magazines.guide(Number((request.params as { id: string }).id)) ?? reply.code(404).send({ error: 'not-found', message: 'No such guide.' }));
  app.get('/api/v1/magazines/guides/:id/pages/:n', async (request, reply) => {
    const { id, n } = request.params as { id: string; n: string };
    const w = Number((request.query as { w?: string }).w ?? 0);
    const page = await magazines.guidePage(Number(id), Number(n), Number.isFinite(w) && w > 0 ? Math.min(Math.round(w), 8000) : 0);
    if (!page) return reply.code(404).send({ error: 'not-found', message: 'No such page.' });
    return reply.header('Content-Type', page.type).header('Cache-Control', 'private, max-age=604800').send(page.data);
  });
  // A whole issue's games, or the maybes to review: without each one's full answer (a lookup each made a long list
  // slow); the page answers have-it from the owned-consoles map it already has.
  app.get('/api/v1/magazines/issues/:id/games', async (request) => ({ games: magazines.gamesOn(Number((request.params as { id: string }).id)) }));
  // A page's games (D192), with the scan's size their boxes are in, and each one's answer (have it, wishlist...).
  app.get('/api/v1/magazines/issues/:id/pages/:n/games', async (request) => {
    const { id, n } = request.params as { id: string; n: string };
    const games = magazines.gamesOn(Number(id)).filter((m) => m.page === Number(n));
    // The scan's size, which the boxes are in (and a box drawn by hand is turned into).
    const size = await magazines.pageSize(Number(id), Number(n));
    return { width: size?.width ?? null, height: size?.height ?? null, games: games.map((m) => ({ ...m, ...answerOf(m) })) };
  });
  app.post('/api/v1/magazines/issues/:id/pages/:n/mentions', async (request, reply) => {
    const { id, n } = request.params as { id: string; n: string };
    const b = (request.body ?? {}) as { platformKey?: unknown; title?: unknown; box?: unknown };
    const box = Array.isArray(b.box) && b.box.length === 4 && b.box.every((x) => typeof x === 'number' && x >= 0) ? (b.box as [number, number, number, number]) : null;
    if (typeof b.platformKey !== 'string' || typeof b.title !== 'string' || !b.title.trim() || !box) return reply.code(400).send({ error: 'invalid', message: 'Give the game (its console and title) and its box on the page.' });
    return magazines.markGame(Number(id), Number(n), { platformKey: b.platformKey, title: b.title.trim(), box }) ?? reply.code(404).send({ error: 'not-found', message: 'No such issue.' });
  });
  app.post('/api/v1/magazines/mentions/:id/answer', async (request, reply) => {
    const b = (request.body ?? {}) as { answer?: unknown; platformKey?: unknown; title?: unknown; everywhere?: unknown };
    if (!['yes', 'no', 'game', 'not-a-game'].includes(String(b.answer))) return reply.code(400).send({ error: 'invalid', message: 'Answer yes, no, game or not-a-game.' });
    const done = magazines.answer(Number((request.params as { id: string }).id), {
      answer: b.answer as 'yes',
      platformKey: typeof b.platformKey === 'string' ? b.platformKey : undefined,
      title: typeof b.title === 'string' ? b.title : undefined,
      everywhere: b.everywhere === true,
    });
    return done ? { ok: true } : reply.code(404).send({ error: 'not-found', message: 'No such game on a page.' });
  });
  app.delete('/api/v1/magazines/mentions/:id', async (request) => ({ removed: magazines.forgetMention(Number((request.params as { id: string }).id)) }));
  app.get('/api/v1/magazines/review', async () => ({ mentions: magazines.toReview() }));
  // "This is page 28" (D191): the issue's printed page numbers from here on.
  app.put('/api/v1/magazines/issues/:id/page-offset', async (request, reply) => {
    const b = (request.body ?? {}) as { filePage?: unknown; printed?: unknown };
    if (typeof b.filePage !== 'number' || typeof b.printed !== 'number' || b.filePage < 1 || b.printed < -20 || b.printed > 2000) return reply.code(400).send({ error: 'invalid', message: 'Give the page in the file and the number printed on it.' });
    return magazines.setPageOffset(Number((request.params as { id: string }).id), Math.round(b.filePage), Math.round(b.printed)) ?? reply.code(404).send({ error: 'not-found', message: 'No such issue.' });
  });
  // A page's picture: the same bytes as long as its file stays the same, so the browser keeps it.
  app.get('/api/v1/magazines/issues/:id/pages/:n', async (request, reply) => {
    const { id, n } = request.params as { id: string; n: string };
    // ?w=: as wide as the screen needs (D182); without it, the page as it is in its scan.
    const w = Number((request.query as { w?: string }).w ?? 0);
    const page = await magazines.page(Number(id), Number(n), Number.isFinite(w) && w > 0 ? Math.min(Math.round(w), 8000) : 0);
    if (!page) return reply.code(404).send({ error: 'not-found', message: 'No such page.' });
    return reply.header('Content-Type', page.type).header('Cache-Control', 'private, max-age=604800').send(page.data);
  });
  app.get('/api/v1/magazines/issues/:id/pages/:n/words', async (request) => {
    const { id, n } = request.params as { id: string; n: string };
    const words = magazines.pageWords(Number(id), Number(n));
    // The scan's own size, which the boxes are in (a page sent smaller is scaled to it).
    const size = words.length > 0 ? await magazines.pageSize(Number(id), Number(n)) : null;
    return { words, width: size?.width ?? null, height: size?.height ?? null };
  });
}
