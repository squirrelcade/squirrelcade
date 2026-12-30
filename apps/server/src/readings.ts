import { nameKey, type PageReading, type ReadName } from '@squirrelcade/core';
import type Database from 'better-sqlite3';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

/**
 * Readers' answers about the magazines' pages (D315): the games each page names, as an AI (or a person) read them from
 * the page's picture, brought in as a file. They're kept as given, by issue and reader, apart from the games found:
 * finding the games turns them into links (spotGames), and taking a reader's answers out takes its links along.
 */

/** A readings file's format name. */
export const READINGS_FORMAT = 'squirrelcade-magazine-readings';
/** The biggest file read at once: it's held in memory whole, so more issues go in more files. */
export const READINGS_MAX_BYTES = 32 * 1024 * 1024;

const MAX_NAME = 200;
const MAX_NAMES = 5000;

/** One row an issue and reader, the pages' answers packed, so a whole library's stay small in a backup. */
export const READINGS_SCHEMA = `
CREATE TABLE IF NOT EXISTS readings (issue_id INTEGER NOT NULL, reader TEXT NOT NULL, pages INTEGER NOT NULL, names INTEGER NOT NULL, read_at TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY (issue_id, reader));
`;

export interface ReadPageAnswer {
  page: number;
  list?: boolean;
  games: ReadName[];
}

/** An issue in a readings file: found by its path, else by its magazine's folder and its numbering. */
export interface ReadIssue {
  path: string;
  folder: string;
  number: string | null;
  volume: string | null;
  year: number | null;
  month: number | null;
  pageCount: number | null;
  pages: ReadPageAnswer[];
}

export interface ReadingsFile {
  reader: string;
  issues: ReadIssue[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const textOr = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null);
const wholeOr = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) ? v : null);

/** A readings file's contents, checked. Throws, saying where, when it isn't one. */
export function parseReadings(json: string): ReadingsFile[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("This file isn't JSON.");
  }
  if (!isObject(data) || data.format !== READINGS_FORMAT || !Array.isArray(data.readings)) throw new Error(`This isn't a file of answers about magazines' pages (its format is "${READINGS_FORMAT}").`);
  return data.readings.map((r: unknown, k) => {
    const reader = isObject(r) ? textOr(r.reader) : null;
    if (!isObject(r) || !reader || reader.length > 60 || !Array.isArray(r.issues)) throw new Error(`Reading ${k + 1} needs a reader's name (up to 60 letters) and its issues.`);
    return { reader, issues: r.issues.map((i: unknown, n) => readIssue(i, `${reader}, issue ${n + 1}`)) };
  });
}

function readIssue(i: unknown, where: string): ReadIssue {
  const path = isObject(i) ? textOr(i.path) : null;
  if (!isObject(i) || !path || !Array.isArray(i.pages)) throw new Error(`${where} needs its file's path and its pages.`);
  const pages = i.pages.map((p: unknown): ReadPageAnswer => {
    const page = isObject(p) ? wholeOr(p.page) : null;
    if (!isObject(p) || page === null || page < 1 || !Array.isArray(p.games) || p.games.length > MAX_NAMES) throw new Error(`${where} (${path}) has a page without its number or its games.`);
    const games = p.games.map((g: unknown): ReadName => {
      const name = isObject(g) ? textOr(g.name) : textOr(g);
      if (!name) throw new Error(`${where} (${path}), page ${page} has a game without a name.`);
      const printed = isObject(g) ? textOr(g.printed) : null;
      return { name: name.slice(0, MAX_NAME), ...(printed && printed !== name ? { printed: printed.slice(0, MAX_NAME) } : {}) };
    });
    return { page, games, ...(p.list === true ? { list: true } : {}) };
  });
  return {
    path,
    folder: textOr(i.folder) ?? path.split('/').slice(0, -1).join('/'),
    number: textOr(i.number),
    volume: textOr(i.volume),
    year: wholeOr(i.year),
    month: wholeOr(i.month),
    pageCount: wholeOr(i.pageCount),
    pages,
  };
}

type Packed = [page: number, list: 0 | 1, games: (string | [string, string])[]];

function pack(pages: readonly ReadPageAnswer[]): Buffer {
  const rows: Packed[] = [...pages]
    .sort((a, b) => a.page - b.page)
    .map((p) => [p.page, p.list ? 1 : 0, p.games.map((g) => (g.printed && nameKey(g.printed) !== nameKey(g.name) ? [g.name, g.printed] : g.name))]);
  return deflateRawSync(JSON.stringify(rows));
}

function unpack(data: Buffer): ReadPageAnswer[] {
  return (JSON.parse(inflateRawSync(data).toString('utf8')) as Packed[]).map(([page, list, games]) => ({
    page,
    ...(list ? { list: true } : {}),
    games: games.map((g) => (typeof g === 'string' ? { name: g } : { name: g[0], printed: g[1] })),
  }));
}

/** Keeps a reader's answers about an issue: a page read again takes its new answer, the others stay. Whether anything changed. */
export function keepReading(db: Database.Database, issueId: number, reader: string, pages: readonly ReadPageAnswer[]): boolean {
  const had = db.prepare('SELECT data, read_at AS at FROM readings WHERE issue_id = ? AND reader = ?').get(issueId, reader) as { data: Buffer; at: string } | undefined;
  const all = new Map((had ? unpack(had.data) : []).map((p) => [p.page, p]));
  for (const p of pages) all.set(p.page, p);
  const data = pack([...all.values()]);
  if (had && had.data.equals(data)) return false;
  // Its time tells spotGames the answers are new, so it's never the same twice.
  const now = new Date();
  const at = had && now.toISOString() <= had.at ? new Date(Date.parse(had.at) + 1) : now;
  const names = [...all.values()].reduce((n, p) => n + p.games.length, 0);
  db.prepare('INSERT OR REPLACE INTO readings (issue_id, reader, pages, names, read_at, data) VALUES (?, ?, ?, ?, ?, ?)').run(issueId, reader, all.size, names, at.toISOString(), data);
  return true;
}

/** Every issue with answers, and what tells one set of them from another. */
export function readingStamps(db: Database.Database): Map<number, string> {
  const out = new Map<number, string>();
  for (const r of db.prepare('SELECT issue_id AS id, reader, read_at AS at FROM readings ORDER BY issue_id, reader').all() as { id: number; reader: string; at: string }[]) {
    out.set(r.id, `${out.get(r.id) ?? ''}|${r.reader}@${r.at}`);
  }
  return out;
}

/** An issue's answers, by page. */
export function readingsOf(db: Database.Database, issueId: number): Map<number, PageReading[]> {
  const out = new Map<number, PageReading[]>();
  for (const r of db.prepare('SELECT reader, data FROM readings WHERE issue_id = ? ORDER BY reader').all(issueId) as { reader: string; data: Buffer }[]) {
    for (const p of unpack(r.data)) {
      const reading: PageReading = { reader: r.reader, games: p.games, list: p.list };
      const there = out.get(p.page);
      if (there) there.push(reading);
      else out.set(p.page, [reading]);
    }
  }
  return out;
}
