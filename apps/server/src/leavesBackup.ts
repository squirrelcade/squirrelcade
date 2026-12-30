import Database from 'better-sqlite3';
import { existsSync, renameSync, rmSync } from 'node:fs';
import { setImmediate as nextTurn } from 'node:timers/promises';

/**
 * Leaves' database (magazines.db) in a backup. Nearly all of it is the pages' text and its search index, which the text
 * folder, an exported zip or text recognition can give again, so a backup carries a light copy: everything but those.
 * A restore merges the light copy into the live database, so the text that's still good stays.
 */

type Client = Database.Database;

/** Tables a light copy carries empty: the pages' text, and what's made from it. */
const TEXT_TABLES = new Set(['pages', 'pages_fts', 'page_search']);
/** What a database must have to be merged into. */
const EXPECTED = ['issues', 'mentions', 'pages', 'pages_fts', 'page_search', 'state'];
/** Rows of `state` that describe the text and its index in one database, so they mean nothing in another. */
const TEXT_STATE = "(key GLOB 'spotted:*' OR key GLOB 'textzip:*' OR key IN ('searchMapped', 'searchMappedTo'))";
/** Rows copied at a time, so the app answers in between. */
const CHUNK = 20_000;

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The columns that can be written, by name (generated ones aren't listed). */
function columns(db: Client, schema: string, table: string): { name: string; type: string }[] {
  return db.prepare(`PRAGMA ${schema}.table_info(${q(table)})`).all() as { name: string; type: string }[];
}

function tables(db: Client, schema: string): { name: string; type: string; wr: number }[] {
  return (db.prepare(`PRAGMA ${schema}.table_list`).all() as { schema: string; name: string; type: string; wr: number }[]).filter(
    (t) => t.schema === schema && !t.name.startsWith('sqlite_'),
  );
}

function hasTables(db: Client, schema: string, names: string[]): boolean {
  const there = new Set(tables(db, schema).map((t) => t.name));
  return names.every((n) => there.has(n));
}

/** Copies one table's rows from src, a chunk at a time. */
function* copyRows(db: Client, table: { name: string; wr: number }): Generator<void> {
  const cols = columns(db, 'src', table.name).map((c) => c.name);
  const has = (...names: string[]) => names.every((n) => cols.includes(n));
  let where = '1';
  // What the text gave by itself is made again from the text (respot). What the owner said yes to is kept, as are
  // the citations and the owner's own marks; a "no" lives in mention_rules.
  if (table.name === 'mentions' && has('source', 'confidence')) where = "(source <> 'ocr' OR confidence = 1)";
  if (table.name === 'state' && has('key')) where = `NOT ${TEXT_STATE}`;
  // The copy holds no text, so its issues say so.
  const value = (c: string) => {
    if (table.name !== 'issues' || !has('text_state')) return q(c);
    if (c === 'text_state') return "CASE WHEN text_state IN ('hocr', 'ocr') THEN 'none' ELSE text_state END";
    if (c === 'text_at' || c === 'second_at') return 'NULL';
    return q(c);
  };
  const insert = `INSERT INTO main.${q(table.name)} (${cols.map(q).join(', ')}) SELECT ${cols.map(value).join(', ')} FROM src.${q(table.name)} WHERE ${where}`;
  if (table.wr) {
    db.prepare(insert).run();
    yield;
    return;
  }
  const next = db.prepare(`SELECT max(r) FROM (SELECT rowid AS r FROM src.${q(table.name)} WHERE rowid > ? ORDER BY rowid LIMIT ${CHUNK})`).pluck();
  const copy = db.prepare(`${insert} AND rowid > ? AND rowid <= ?`);
  for (let from = -Number.MAX_SAFE_INTEGER; ; ) {
    const to = next.get(from) as number | null;
    if (to === null) return;
    copy.run(from, to);
    from = to;
    yield;
  }
}

/** The light copy's steps. One read transaction covers them all, so the copy is of one moment. */
function* lightCopySteps(source: string, target: string): Generator<void> {
  if (!existsSync(source)) throw new Error('there is no Leaves database to copy');
  const part = `${target}.part`;
  rmSync(part, { force: true });
  const db = new Database(part);
  try {
    db.pragma('foreign_keys = OFF');
    db.prepare('ATTACH ? AS src').run(source);
    db.exec('BEGIN');
    const all = tables(db, 'src').filter((t) => t.type !== 'shadow');
    const sql = db.prepare("SELECT sql FROM src.sqlite_master WHERE type IN ('table', 'view') AND name = ?").pluck();
    const real = all.filter((t) => t.type !== 'view');
    for (const t of real) db.exec(sql.get(t.name) as string);
    for (const t of real) if (t.type === 'table' && !TEXT_TABLES.has(t.name)) yield* copyRows(db, t);
    for (const t of all.filter((x) => x.type === 'view')) db.exec(sql.get(t.name) as string);
    const shadows = new Set(tables(db, 'src').filter((t) => t.type === 'shadow').map((t) => t.name));
    const rest = db.prepare("SELECT sql, tbl_name AS tbl FROM src.sqlite_master WHERE type IN ('index', 'trigger') AND sql IS NOT NULL").all() as { sql: string; tbl: string }[];
    for (const r of rest) if (!shadows.has(r.tbl)) db.exec(r.sql);
    db.exec('COMMIT');
    db.exec('DETACH src');
    const check = db.pragma('quick_check', { simple: true });
    if (check !== 'ok') throw new Error(`SQLite's check of the copy found a problem: ${String(check).slice(0, 200)}`);
    db.close();
    renameSync(part, target);
  } catch (err) {
    db.close();
    for (const suffix of ['', '-journal', '-wal', '-shm']) rmSync(part + suffix, { force: true });
    throw err;
  }
}

/** Writes a light copy of a Leaves database (safe while it's open), letting the app answer in between. */
export async function lightCopy(source: string, target: string): Promise<void> {
  for (const _ of lightCopySteps(source, target)) await nextTurn();
}

/** The same in one go, for the start, before anything is served. */
function lightCopySync(source: string, target: string): void {
  for (const _ of lightCopySteps(source, target));
}

/** Whether an error says the database file itself is no good (rather than busy, or a full disk). */
function damaged(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^SQLITE_(CORRUPT|NOTADB)/.test(code);
}

class Unusable extends Error {}

/** Checks a staged copy, and makes it fit to stand on its own: an issue without its pages says it has no text. */
function preparePending(pending: string): void {
  const db = new Database(pending, { fileMustExist: true });
  try {
    db.pragma('journal_mode = DELETE');
    const check = db.pragma('quick_check', { simple: true });
    if (check !== 'ok') throw new Error(`SQLite's check of it found a problem: ${String(check).slice(0, 200)}`);
    if (!hasTables(db, 'main', EXPECTED)) return;
    db.transaction(() => {
      const cols = columns(db, 'main', 'issues').map((c) => c.name);
      const clear = ['text_at', 'second_at'].filter((c) => cols.includes(c)).map((c) => `, ${c} = NULL`);
      db.exec(`UPDATE issues SET text_state = 'none'${clear.join('')} WHERE text_state IN ('hocr', 'ocr') AND id NOT IN (SELECT issue_id FROM pages)`);
      db.exec(`DELETE FROM state WHERE ${TEXT_STATE}`);
    })();
  } finally {
    db.close();
  }
}

/** Brings the live database back to the staged copy, in one transaction, keeping the text of issues that haven't changed. */
function merge(live: string, pending: string): void {
  const db = new Database(live, { fileMustExist: true });
  try {
    db.pragma('foreign_keys = OFF');
    db.prepare('ATTACH ? AS src').run(pending);
    if (!hasTables(db, 'src', EXPECTED)) throw new Error("the backup's copy isn't a Leaves database");
    db.exec('BEGIN IMMEDIATE');
    try {
      mergeRows(db);
      db.exec('COMMIT');
    } catch (err) {
      if (db.inTransaction) db.exec('ROLLBACK');
      throw err;
    }
  } finally {
    db.close();
  }
}

function mergeRows(db: Client): void {
  const run = (sql: string, ...args: unknown[]) => db.prepare(sql).run(...args);
  const pluck = (sql: string) => db.prepare(sql).pluck().get();
  // A live database from another version: give it the tables and columns the backup has.
  const live = new Set(tables(db, 'main').map((t) => t.name));
  const backup = tables(db, 'src').filter((t) => t.type === 'table' && !TEXT_TABLES.has(t.name));
  for (const t of backup) {
    if (!live.has(t.name)) {
      db.exec(db.prepare("SELECT sql FROM src.sqlite_master WHERE type = 'table' AND name = ?").pluck().get(t.name) as string);
      continue;
    }
    const there = new Set(columns(db, 'main', t.name).map((c) => c.name));
    for (const c of columns(db, 'src', t.name)) if (!there.has(c.name)) db.exec(`ALTER TABLE main.${q(t.name)} ADD COLUMN ${q(c.name)} ${c.type}`);
  }
  const issueCols = new Set(columns(db, 'main', 'issues').map((c) => c.name));
  const backupIssueCols = new Set(columns(db, 'src', 'issues').map((c) => c.name));

  // A backup from before readers' answers were kept (D315) has none: the live ones could be another issue's by its number.
  const hadReadings = live.has('readings') ? (db.prepare('SELECT DISTINCT issue_id FROM main.readings').pluck().all() as number[]) : [];
  if (live.has('readings') && !hasTables(db, 'src', ['readings'])) run('DELETE FROM main.readings');

  // The issues whose text still fits: the same file, by its size and time, or by its pages' fingerprint (a copied or
  // touched file has the same pages, as the scan itself judges it).
  const fingerprint = issueCols.has('fingerprint') && backupIssueCols.has('fingerprint') ? 'OR l.fingerprint = b.fingerprint' : '';
  const textCols = ['text_state', 'text_at', 'second_at', 'problem'].filter((c) => issueCols.has(c));
  run(`CREATE TEMP TABLE kept AS SELECT l.id, ${textCols.map((c) => `l.${c}`).join(', ')} FROM main.issues l JOIN src.issues b ON b.id = l.id AND b.path = l.path
    WHERE (l.file_size = b.file_size AND l.file_mtime = b.file_mtime) ${fingerprint}`);
  run('CREATE UNIQUE INDEX temp.kept_id ON kept(id)');

  // The other issues' text goes, from the search index first (its rows are found through page_search once that's filled).
  const mapped = pluck("SELECT value FROM main.state WHERE key = 'searchMapped'") === '1';
  const gone = db.prepare('SELECT id FROM (SELECT id FROM main.issues UNION SELECT issue_id AS id FROM main.pages) WHERE id NOT IN (SELECT id FROM temp.kept)').pluck().all() as number[];
  if (gone.length > 0) {
    run('CREATE TEMP TABLE gone (id INTEGER PRIMARY KEY)');
    const add = db.prepare('INSERT INTO temp.gone VALUES (?)');
    for (const id of gone) add.run(id);
    run(
      mapped
        ? 'DELETE FROM main.pages_fts WHERE rowid IN (SELECT s.row FROM main.page_search s JOIN temp.gone g ON g.id = s.issue_id)'
        : 'DELETE FROM main.pages_fts WHERE rowid IN (SELECT id FROM main.pages_fts_content WHERE c1 IN (SELECT id FROM temp.gone))',
    );
    run('DELETE FROM main.page_search WHERE issue_id IN (SELECT id FROM temp.gone)');
    run('DELETE FROM main.pages WHERE issue_id IN (SELECT id FROM temp.gone)');
    run('DROP TABLE temp.gone');
  }

  // Answers that differ from the backup's: every issue's games are worked out again, by the number they were found with.
  let rules: number | null = null;
  if (hasTables(db, 'src', ['mention_rules'])) {
    const cols = 'printed_key, magazine, answer';
    const differ = (a: string, b: string) => pluck(`SELECT count(*) FROM (SELECT ${cols} FROM ${a}.mention_rules EXCEPT SELECT ${cols} FROM ${b}.mention_rules)`) as number;
    const number = (schema: string) => Number(pluck(`SELECT value FROM ${schema}.state WHERE key = 'rules'`) ?? 0) || 0;
    rules = number('main');
    if (differ('main', 'src') + differ('src', 'main') > 0) rules = Math.max(rules, number('src')) + 1;
  }

  for (const t of backup) {
    const there = new Set(columns(db, 'main', t.name).map((c) => c.name));
    // A mention's id is only its row's number: the live ones keep theirs, so the backup's take new ones.
    const cols = columns(db, 'src', t.name).map((c) => c.name).filter((c) => there.has(c) && !(t.name === 'mentions' && c === 'id'));
    const list = cols.map(q).join(', ');
    let where = '1';
    if (t.name === 'mentions') {
      run("DELETE FROM main.mentions WHERE source <> 'ocr' OR issue_id NOT IN (SELECT id FROM temp.kept)");
    } else if (t.name === 'state') {
      run(`DELETE FROM main.state WHERE NOT (key IN ('searchMapped', 'searchMappedTo') OR key IN (SELECT 'spotted:' || id FROM temp.kept))`);
      where = `NOT ${TEXT_STATE}`;
    } else {
      run(`DELETE FROM main.${q(t.name)}`);
    }
    run(`INSERT OR REPLACE INTO main.${q(t.name)} (${list}) SELECT ${list} FROM src.${q(t.name)} WHERE ${where}`);
  }
  // An issue with readers' answers, then or now, is looked through again: its games came from both.
  const again = db.prepare('DELETE FROM main.state WHERE key = ?');
  if (hasTables(db, 'main', ['readings'])) hadReadings.push(...(db.prepare('SELECT DISTINCT issue_id FROM main.readings').pluck().all() as number[]));
  for (const id of hadReadings) again.run(`spotted:${id}`);
  if (rules) run("INSERT OR REPLACE INTO main.state (key, value) VALUES ('rules', ?)", String(rules));

  const clear = ['text_at', 'second_at'].filter((c) => issueCols.has(c)).map((c) => `, ${c} = NULL`);
  run(`UPDATE main.issues SET text_state = 'none'${clear.join('')} WHERE text_state IN ('hocr', 'ocr')`);
  run(`UPDATE main.issues SET ${textCols.map((c) => `${c} = k.${c}`).join(', ')} FROM temp.kept k WHERE k.id = main.issues.id`);
  run('DROP TABLE temp.kept');
}

/** Moves the live database aside whole and puts the staged copy in its place; undone if the second half fails. */
function replace(live: string, pending: string, aside: string): void {
  const moved: string[] = [];
  try {
    for (const suffix of ['', '-wal', '-shm']) {
      if (!existsSync(live + suffix)) continue;
      renameSync(live + suffix, aside + suffix);
      moved.push(suffix);
    }
    renameSync(pending, live);
  } catch (err) {
    for (const suffix of moved) renameSync(aside + suffix, live + suffix);
    throw err;
  }
}

/**
 * Applies a staged light copy to the live Leaves database, before anything opens it. `aside` is where what was there
 * is kept: a light copy when the live one could be merged into, or the whole file when it's missing tables or damaged.
 * Throws with the live database as it was.
 */
export function restoreLeaves(live: string, pending: string, aside: string): void {
  try {
    preparePending(pending);
  } catch (err) {
    throw new Error(`the backup's copy can't be used: ${message(err)}`);
  }
  if (existsSync(live)) {
    try {
      const db = new Database(live, { fileMustExist: true });
      try {
        if (!hasTables(db, 'main', EXPECTED)) throw new Unusable();
      } finally {
        db.close();
      }
      lightCopySync(live, aside);
      merge(live, pending);
      rmSync(pending, { force: true });
      return;
    } catch (err) {
      rmSync(aside, { force: true });
      if (!(err instanceof Unusable) && !damaged(err)) throw err;
    }
  }
  replace(live, pending, aside);
}
