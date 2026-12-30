import Database from 'better-sqlite3';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { companions } from './backups.js';
import { RESTORE_MAGAZINES_FILE } from './db/index.js';
import { restoreLeaves } from './leavesBackup.js';
import { testApp } from './test-helpers.js';

let g: Awaited<ReturnType<typeof testApp>>;
beforeEach(async () => {
  g = await testApp();
});
afterEach(async () => {
  await g.cleanup();
});

/** A Leaves database with one hand-entered fact, and one audit shelf photo. */
function seedLeavesAndPhotos(note: string, photo: string): void {
  const mag = new Database(join(g.dir, 'magazines.db'));
  mag.pragma('journal_mode = WAL');
  mag.exec('CREATE TABLE IF NOT EXISTS curation (note TEXT)');
  mag.exec('DELETE FROM curation');
  mag.prepare('INSERT INTO curation VALUES (?)').run(note);
  mag.close();
  mkdirSync(join(g.dir, 'audit', '1'), { recursive: true });
  writeFileSync(join(g.dir, 'audit', '1', '1-1.jpg'), photo);
}

describe('backups carry Leaves data and audit photos', () => {
  it('backs up magazines.db and the audit photos beside the database, and never lists them as backups', async () => {
    seedLeavesAndPhotos('owner year 1994', 'photo-one');
    const backup = await g.backups.create('manual');
    const c = companions(backup.name);
    expect(existsSync(join(g.backups.folder(), c.magazines))).toBe(true);
    expect(readFileSync(join(g.backups.folder(), c.audit, '1', '1-1.jpg'), 'utf8')).toBe('photo-one');
    expect(g.backups.list().map((b) => b.name)).toEqual([backup.name]);
  });

  it('puts both back on restore, keeping the old ones, and leaves them alone for an older backup without them', async () => {
    seedLeavesAndPhotos('before', 'photo-before');
    const withLeaves = await g.backups.create('manual');
    seedLeavesAndPhotos('after', 'photo-after');
    await g.backups.stageRestore(withLeaves.name);
    await g.restart();
    const mag = new Database(join(g.dir, 'magazines.db'), { readonly: true });
    expect(mag.prepare('SELECT note FROM curation').pluck().get()).toBe('before');
    mag.close();
    expect(readFileSync(join(g.dir, 'audit', '1', '1-1.jpg'), 'utf8')).toBe('photo-before');
    const kept = readdirSync(g.dir);
    expect(kept.some((f) => f.startsWith('magazines.before-restore-'))).toBe(true);
    expect(kept.some((f) => f.startsWith('audit.before-restore-'))).toBe(true);

    // A backup without companions (made before this existed) must not wipe current Leaves data when restored.
    const plain = await g.backups.create('manual');
    const c = companions(plain.name);
    rmSync(join(g.backups.folder(), c.magazines), { force: true });
    rmSync(join(g.backups.folder(), c.audit), { recursive: true, force: true });
    seedLeavesAndPhotos('newest', 'photo-newest');
    await g.backups.stageRestore(plain.name);
    await g.restart();
    const after = new Database(join(g.dir, 'magazines.db'), { readonly: true });
    expect(after.prepare('SELECT note FROM curation').pluck().get()).toBe('newest');
    after.close();
    expect(readFileSync(join(g.dir, 'audit', '1', '1-1.jpg'), 'utf8')).toBe('photo-newest');

    g.backups.delete(withLeaves.name);
    expect(existsSync(join(g.backups.folder(), companions(withLeaves.name).magazines))).toBe(false);
    expect(existsSync(join(g.backups.folder(), companions(withLeaves.name).audit))).toBe(false);
  });
});

type Pages = { n: number; text: string; words: never[] }[];
/** What a test needs of the magazines' own insides: its database, and the step that keeps an issue's text. */
const inside = () => g.magazines as unknown as { store(): Database.Database; savePages(issueId: number, pages: Pages, source: 'hocr' | 'ocr'): Promise<void> };
const db = () => inside().store();
const one = (sql: string) => db().prepare(sql).pluck().get();
const page = (text: string): Pages => [{ n: 1, text, words: [] }];
const found = (words: string) => g.magazines.search(words).map((h) => h.issueId);

function addIssue(id: number, size = 100): void {
  db()
    .prepare("INSERT INTO issues (id, magazine_id, path, file_size, file_mtime, year, pages, named_by, updated_at) VALUES (?, 1, ?, ?, 5, 1990, 1, 'file', 'now')")
    .run(id, `Quarterly/Issue ${id}.cbz`, size);
}

function addMention(issue: number, title: string, source: string, confidence: number | null): void {
  db()
    .prepare("INSERT INTO mentions (issue_id, page, title, title_key, source, confidence, state, created_at) VALUES (?, 1, ?, ?, ?, ?, 'linked', 'now')")
    .run(issue, title, title.toLowerCase(), source, confidence);
}

/** Leaves in its real shape: three issues with text, the owner's marks, a date, an offset, answers and rules. */
async function seedLeaves(): Promise<void> {
  g.settings.update({ 'features.magazines': true, 'magazines.folder': join(g.dir, 'scans') });
  await g.magazines.mapSearch();
  db().exec("INSERT INTO magazines VALUES (1, 'Quarterly', 'Quarterly', NULL)");
  for (const [id, text] of [[1, 'walrus parade'], [2, 'pelican harbor'], [3, 'badger tunnel']] as const) {
    addIssue(id);
    await inside().savePages(id, page(text), 'ocr');
    db().prepare("INSERT INTO state VALUES (?, '1')").run(`spotted:${id}`);
  }
  db().exec('UPDATE issues SET owner_year = 1991, owner_month = 4, page_offset = 2 WHERE id = 1');
  addMention(1, 'Mine', 'owner', null);
  addMention(1, 'Guessed', 'ocr', 0.7);
  addMention(1, 'Confirmed', 'ocr', 1);
  db().exec("INSERT INTO mention_rules VALUES ('walrus', '', 'not'); INSERT INTO gap_answers VALUES ('Quarterly', '1990-02', 'none'); INSERT INTO state VALUES ('rules', '4')");
}

/** The owner's own facts, as a restore has to bring them back. */
function expectOwnersFacts(): void {
  expect(db().prepare('SELECT owner_year, owner_month, page_offset FROM issues WHERE id = 1').get()).toEqual({ owner_year: 1991, owner_month: 4, page_offset: 2 });
  expect(one("SELECT count(*) FROM mentions WHERE title = 'Mine' AND source = 'owner'")).toBe(1);
  expect(one("SELECT count(*) FROM mentions WHERE title = 'Confirmed'")).toBe(1);
  expect(one("SELECT answer FROM mention_rules WHERE printed_key = 'walrus'")).toBe('not');
  expect(one("SELECT answer FROM gap_answers WHERE key = '1990-02'")).toBe('none');
}

/** Spoils the owner's facts, as a mistake would. */
function spoilFacts(): void {
  db().exec("UPDATE issues SET owner_year = NULL, owner_month = NULL, page_offset = NULL; DELETE FROM mentions WHERE source = 'owner'; DELETE FROM mention_rules; DELETE FROM gap_answers");
}

const live = () => join(g.dir, 'magazines.db');
const aside = () => readdirSync(g.dir).filter((f) => f.startsWith('magazines.before-restore-') && f.endsWith('.db'));

describe("Leaves' real database in a backup", () => {
  beforeEach(seedLeaves);

  it("leaves the pages' text out, and holds everything the owner entered", async () => {
    // A lot of text, so its absence shows in the size.
    await inside().savePages(3, Array.from({ length: 300 }, (_, i) => ({ n: i + 1, text: `badger tunnel ${'lorem ipsum dolor '.repeat(400)}`, words: [] })), 'ocr');
    const backup = await g.backups.create('manual');
    expect(backup.copyError).toBeUndefined();
    const file = join(g.backups.folder(), companions(backup.name).magazines);
    expect(statSync(file).size).toBeLessThan(200_000);
    expect(readdirSync(g.backups.folder()).filter((f) => f.endsWith('.part'))).toEqual([]);
    const copy = new Database(file, { readonly: true });
    try {
      const get = (sql: string) => copy.prepare(sql).pluck().get();
      for (const t of ['pages', 'pages_fts', 'page_search']) expect(get(`SELECT count(*) FROM ${t}`)).toBe(0);
      expect(get('SELECT count(*) FROM magazines')).toBe(1);
      expect(copy.prepare('SELECT id, owner_year, page_offset, text_state FROM issues').all()).toEqual([
        { id: 1, owner_year: 1991, page_offset: 2, text_state: 'none' },
        { id: 2, owner_year: null, page_offset: null, text_state: 'none' },
        { id: 3, owner_year: null, page_offset: null, text_state: 'none' },
      ]);
      expect(copy.prepare('SELECT title FROM mentions ORDER BY title').pluck().all()).toEqual(['Confirmed', 'Mine']);
      expect(get('SELECT count(*) FROM mention_rules')).toBe(1);
      expect(get('SELECT count(*) FROM gap_answers')).toBe(1);
      expect(copy.prepare('SELECT key FROM state').pluck().all()).toEqual(['rules']);
      expect(get("SELECT count(*) FROM sqlite_master WHERE name IN ('issues_magazine', 'mentions_one', 'mentions_title')")).toBe(3);
    } finally {
      copy.close();
    }
    // The live one keeps its text.
    expect(found('walrus')).toEqual([1]);
  });

  it('restores onto a working database, keeping the text that still fits', async () => {
    const backup = await g.backups.create('manual');
    spoilFacts();
    // Issue 2 is another scan now, and issue 4 came after the backup.
    db().exec('UPDATE issues SET file_size = 999 WHERE id = 2');
    await inside().savePages(2, page('ostrich market'), 'ocr');
    addIssue(4);
    await inside().savePages(4, page('lemur island'), 'ocr');
    await g.backups.stageRestore(backup.name);
    await g.restart();

    expectOwnersFacts();
    expect(found('walrus')).toEqual([1]);
    expect(found('badger')).toEqual([3]);
    for (const gone of ['ostrich', 'pelican', 'lemur']) expect(found(gone)).toEqual([]);
    expect(db().prepare('SELECT id, text_state FROM issues ORDER BY id').all()).toEqual([
      { id: 1, text_state: 'ocr' },
      { id: 2, text_state: 'none' },
      { id: 3, text_state: 'ocr' },
    ]);
    expect(db().prepare('SELECT issue_id FROM pages ORDER BY 1').pluck().all()).toEqual([1, 3]);
    expect(one('SELECT count(*) FROM pages_fts')).toBe(2);
    expect(one('SELECT count(*) FROM page_search')).toBe(2);
    expect(one("SELECT count(*) FROM mentions WHERE title = 'Guessed'")).toBe(1);
    // The answers changed, so the pages are looked through again.
    expect(Number(one("SELECT value FROM state WHERE key = 'rules'"))).toBeGreaterThan(4);
    // Its text can be read again, and is searched.
    await inside().savePages(2, page('pelican harbor'), 'ocr');
    expect(found('pelican')).toEqual([2]);

    // What was there is kept, light.
    expect(aside()).toHaveLength(1);
    const kept = new Database(join(g.dir, aside()[0]!), { readonly: true });
    expect(kept.prepare('SELECT count(*) FROM issues').pluck().get()).toBe(4);
    expect(kept.prepare('SELECT count(*) FROM pages').pluck().get()).toBe(0);
    kept.close();
    expect(existsSync(join(g.dir, RESTORE_MAGAZINES_FILE))).toBe(false);
  });

  it("brings readers' answers back as they were, and has their issues looked through again (D315)", async () => {
    const answer = (issue: number, reader: string) => db().prepare("INSERT INTO readings VALUES (?, ?, 1, 1, 'now', x'00')").run(issue, reader);
    answer(1, 'robot');
    const backup = await g.backups.create('manual');
    db().exec('DELETE FROM readings');
    answer(2, 'other');
    await g.backups.stageRestore(backup.name);
    await g.restart();
    expect(db().prepare('SELECT issue_id, reader FROM readings').all()).toEqual([{ issue_id: 1, reader: 'robot' }]);
    expect(db().prepare("SELECT key FROM state WHERE key LIKE 'spotted:%' ORDER BY key").pluck().all()).toEqual(['spotted:3']);
  });

  it("drops readers' answers when the backup is from before they were kept (D315)", async () => {
    const backup = await g.backups.create('manual');
    const copy = new Database(join(g.backups.folder(), companions(backup.name).magazines));
    copy.exec('DROP TABLE readings');
    copy.close();
    db().exec("INSERT INTO readings VALUES (3, 'robot', 1, 1, 'now', x'00')");
    await g.backups.stageRestore(backup.name);
    await g.restart();
    expect(one('SELECT count(*) FROM readings')).toBe(0);
    expect(one("SELECT count(*) FROM state WHERE key = 'spotted:3'")).toBe(0);
  });

  it('keeps the right text when the search was not mapped yet', async () => {
    const backup = await g.backups.create('manual');
    db().exec("DELETE FROM page_search; DELETE FROM state WHERE key LIKE 'searchMapped%'; UPDATE issues SET file_size = 999 WHERE id = 2");
    await g.backups.stageRestore(backup.name);
    await g.restart();
    expect([found('walrus'), found('pelican'), found('badger')]).toEqual([[1], [], [3]]);
    expect(await g.magazines.mapSearch()).toBe(2);
  });

  it('restores when the live database is missing', async () => {
    const backup = await g.backups.create('manual');
    await g.backups.stageRestore(backup.name);
    g.magazines.close();
    for (const suffix of ['', '-wal', '-shm']) rmSync(live() + suffix, { force: true });
    await g.restart();
    expectOwnersFacts();
    expect(one("SELECT count(*) FROM issues WHERE text_state = 'none'")).toBe(3);
    await inside().savePages(1, page('walrus parade'), 'ocr');
    expect(found('walrus')).toEqual([1]);
  });

  it('restores when the live database is damaged, keeping the damaged one', async () => {
    const backup = await g.backups.create('manual');
    await g.backups.stageRestore(backup.name);
    g.magazines.close();
    for (const suffix of ['-wal', '-shm']) rmSync(live() + suffix, { force: true });
    writeFileSync(live(), 'not a database '.repeat(1000));
    await g.restart();
    expectOwnersFacts();
    expect(aside()).toHaveLength(1);
    expect(readFileSync(join(g.dir, aside()[0]!), 'utf8')).toContain('not a database');
  });

  it("leaves the magazines as they are, and still starts, when the backup's copy is no good", async () => {
    const backup = await g.backups.create('manual');
    db().exec('UPDATE issues SET owner_year = 2001 WHERE id = 1');
    await g.backups.stageRestore(backup.name);
    writeFileSync(join(g.dir, RESTORE_MAGAZINES_FILE), 'not a database '.repeat(1000));
    await g.restart();
    expect(one('SELECT owner_year FROM issues WHERE id = 1')).toBe(2001);
    expect(found('pelican')).toEqual([2]);
    expect(aside()).toEqual([]);
    expect(existsSync(join(g.dir, RESTORE_MAGAZINES_FILE))).toBe(false);
  });

  it('undoes a restore that fails partway', async () => {
    const backup = await g.backups.create('manual');
    spoilFacts();
    db().exec("UPDATE issues SET file_size = 999 WHERE id = 2; CREATE TRIGGER stop BEFORE INSERT ON gap_answers BEGIN SELECT RAISE(ABORT, 'stopped'); END");
    g.magazines.close();
    const pending = join(g.dir, 'pending.db');
    copyFileSync(join(g.backups.folder(), companions(backup.name).magazines), pending);
    expect(() => restoreLeaves(live(), pending, join(g.dir, 'aside.db'))).toThrow('stopped');
    expect(one('SELECT count(*) FROM mention_rules')).toBe(0);
    expect(one('SELECT owner_year FROM issues WHERE id = 1')).toBeNull();
    expect([found('walrus'), found('pelican'), found('badger')]).toEqual([[1], [2], [3]]);
    expect(existsSync(join(g.dir, 'aside.db'))).toBe(false);
  });

  it('leaves the magazines alone for a backup made before it carried them', async () => {
    const backup = await g.backups.create('manual');
    rmSync(join(g.backups.folder(), companions(backup.name).magazines));
    db().exec('UPDATE issues SET owner_year = 2001 WHERE id = 1');
    await g.backups.stageRestore(backup.name);
    await g.restart();
    expect(one('SELECT owner_year FROM issues WHERE id = 1')).toBe(2001);
    expect(found('pelican')).toEqual([2]);
    expect(aside()).toEqual([]);
  });

  it("keeps the main backup and the photos when the magazines can't be copied, and says so beside a failed second copy", async () => {
    mkdirSync(join(g.dir, 'audit', '1'), { recursive: true });
    writeFileSync(join(g.dir, 'audit', '1', '1-1.jpg'), 'photo');
    g.magazines.close();
    for (const suffix of ['-wal', '-shm']) rmSync(live() + suffix, { force: true });
    writeFileSync(live(), 'not a database '.repeat(1000));
    // The second folder's name is taken by a file, so the copy there fails too.
    writeFileSync(join(g.dir, 'second'), '');
    g.settings.update({ 'storage.backupCopyFolder': join(g.dir, 'second') });
    const backup = await g.backups.create('manual');
    expect(backup.copyError).toMatch(/Leaves' magazines weren't backed up: .*second backup folder failed: /);
    expect(g.backups.list().map((b) => b.name)).toEqual([backup.name]);
    const c = companions(backup.name);
    expect(existsSync(join(g.backups.folder(), c.magazines))).toBe(false);
    expect(existsSync(join(g.backups.folder(), c.audit, '1', '1-1.jpg'))).toBe(true);
    expect(readdirSync(g.backups.folder()).filter((f) => f.includes('.part'))).toEqual([]);
  });

  it('copies all three to the second folder', async () => {
    mkdirSync(join(g.dir, 'audit', '1'), { recursive: true });
    writeFileSync(join(g.dir, 'audit', '1', '1-1.jpg'), 'photo');
    const second = join(g.dir, 'second');
    mkdirSync(second);
    g.settings.update({ 'storage.backupCopyFolder': second });
    const backup = await g.backups.create('manual');
    expect(backup.copyError).toBeUndefined();
    const c = companions(backup.name);
    expect(readdirSync(second).sort()).toEqual([backup.name, c.magazines, c.audit].sort());
    expect(readFileSync(join(second, c.audit, '1', '1-1.jpg'), 'utf8')).toBe('photo');
  });
});
