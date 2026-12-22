import type { Database } from 'better-sqlite3';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { setUp, testApp, type TestApp } from './test-helpers.js';
import { writeZip } from './zip.js';

let g: TestApp;
let dir: string | null = null;
afterEach(async () => {
  await g.cleanup();
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

const storeOf = (t: TestApp) => (t.magazines as unknown as { store(): Database }).store();
const addGuide = (db: Database, path: string) =>
  Number(db.prepare("INSERT INTO guides (path, file_size, file_mtime, title, updated_at) VALUES (?, 1, 1, 'Super Metroid', '2026-01-01')").run(path).lastInsertRowid);

describe('strategy guides: their tables', () => {
  it('are added to a database from before them, which keeps its magazines, and reopen with what they hold', async () => {
    g = await testApp();
    // What an install from before the guides has.
    storeOf(g).exec("DROP TABLE guide_games; DROP TABLE guides; INSERT INTO magazines (name, folder) VALUES ('Nintendo Power', 'Nintendo Power')");
    g.magazines.close();

    addGuide(storeOf(g), 'Strategy Guides/Super Metroid.cbz');
    g.magazines.close();
    expect(storeOf(g).prepare('SELECT name FROM magazines').pluck().all()).toEqual(['Nintendo Power']);
    expect(storeOf(g).prepare('SELECT path, consoles, general, pages FROM guides').all()).toEqual([{ path: 'Strategy Guides/Super Metroid.cbz', consoles: '[]', general: 0, pages: 0 }]);
  });

  it('hold one answer for each game of a guide, found by its title, and gone with the guide', async () => {
    g = await testApp();
    const db = storeOf(g);
    const id = addGuide(db, 'Strategy Guides/Pokemon Red and Blue.cbz');
    const link = db.prepare('INSERT INTO guide_games (guide_id, title_key, title, source, state) VALUES (?, ?, ?, ?, ?)');
    link.run(id, 'pokemon red', 'Pokemon Red', 'name', 'linked');
    link.run(id, 'pokemon blue', 'Pokemon Blue', 'name', 'linked');
    expect(() => link.run(id, 'pokemon red', 'Pokemon Red', 'owner', 'refused')).toThrow(/UNIQUE/);

    // The game page's lookup goes by the index, never through every guide.
    const plan = db.prepare("EXPLAIN QUERY PLAN SELECT guide_id FROM guide_games WHERE title_key = ? AND state = 'linked'").all('pokemon red') as { detail: string }[];
    expect(plan.map((p) => p.detail).join()).toContain('guide_games_title');

    db.prepare('DELETE FROM guides WHERE id = ?').run(id);
    expect(db.prepare('SELECT count(*) FROM guide_games').pluck().get()).toBe(0);
  });
});

describe('strategy guides: the scan', () => {
  /** A file in the magazines folder: a CBZ of made-up pages (told apart by what's in them), or the bytes given. */
  const put = (rel: string, what: string | Buffer) => {
    const path = join(dir!, rel);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, typeof what === 'string' ? writeZip([1, 2].map((n) => ({ name: `00${n}.jpg`, data: Buffer.from(`${what} ${n}`) }))) : what);
  };
  const start = async () => {
    dir = mkdtempSync(join(tmpdir(), 'sq-guides-'));
    g = await testApp();
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir });
  };
  const said = async () => {
    const r = await g.magazines.scan();
    return typeof r === 'string' ? { message: r, warning: false } : r;
  };
  const guides = () => storeOf(g).prepare('SELECT id, path, title, pages, problem FROM guides ORDER BY path').all() as { id: number; path: string; title: string; pages: number; problem: string | null }[];
  const issues = () => storeOf(g).prepare('SELECT path FROM issues ORDER BY path').pluck().all();

  it('reads guides at any depth, never as issues, and names what it cannot open', async () => {
    await start();
    put('Nintendo Power/Nintendo Power 050.cbz', 'issue');
    put('strategy guides/Super Metroid.cbz', 'metroid');
    put('strategy guides/Prima/Zelda/Majoras Mask.cbz', 'mask');
    put('strategy guides/_working/Half done.cbz', 'half');
    put('strategy guides/Earthbound.pdf', Buffer.from('%PDF'));
    put('strategy guides/Broken.cbz', Buffer.from('not a zip at all, just some words'));
    put('strategy guides/Empty.cbz', Buffer.alloc(0));
    put('strategy guides/notes.txt', Buffer.from('notes'));
    const { message, warning } = await said();
    expect(issues()).toEqual(['Nintendo Power/Nintendo Power 050.cbz']);
    expect(guides().map((x) => [x.path, x.pages, x.problem === null])).toEqual([
      ['strategy guides/Broken.cbz', 0, false],
      ['strategy guides/Earthbound.pdf', 0, false],
      ['strategy guides/Empty.cbz', 0, false],
      ['strategy guides/Prima/Zelda/Majoras Mask.cbz', 2, true],
      ['strategy guides/Super Metroid.cbz', 2, true],
    ]);
    expect(message).toContain("5 strategy guides, 5 new, 3 that can't be opened here");
    expect(warning).toBe(false);
    // Nothing changed: nothing is counted as new or changed again.
    expect((await said()).message).toContain("5 strategy guides, 3 that can't");
  });

  it('keeps the games of a guide that was renamed, moved or scanned again, and forgets one that is gone', async () => {
    await start();
    put('Strategy Guides/Metroid.cbz', 'metroid');
    put('Strategy Guides/Mario.cbz', 'mario');
    await said();
    const id = guides().find((x) => x.title === 'Metroid')!.id;
    storeOf(g).prepare("INSERT INTO guide_games VALUES (?, 'super metroid', 'Super Metroid', 'owner', 'linked')").run(id);
    const linked = () => storeOf(g).prepare('SELECT guide_id FROM guide_games').pluck().all();

    mkdirSync(join(dir!, 'Strategy Guides/Prima'));
    renameSync(join(dir!, 'Strategy Guides/Metroid.cbz'), join(dir!, 'Strategy Guides/Prima/Super Metroid.cbz'));
    rmSync(join(dir!, 'Strategy Guides/Mario.cbz'));
    expect((await said()).message).toContain('1 strategy guide, 1 moved, 1 gone');
    expect(guides()).toMatchObject([{ id, path: 'Strategy Guides/Prima/Super Metroid.cbz', title: 'Super Metroid' }]);

    put('Strategy Guides/Prima/Super Metroid.cbz', 'a better scan of metroid');
    expect((await said()).message).toContain('1 strategy guide, 1 changed');
    // A copy is a guide of its own.
    put('Strategy Guides/Copy.cbz', 'a better scan of metroid');
    expect((await said()).message).toContain('2 strategy guides, 1 new');
    expect(linked()).toEqual([id]);

    // The whole folder renamed: kept while it can't be found, and followed once the setting names it.
    renameSync(join(dir!, 'Strategy Guides'), join(dir!, '_Guides'));
    const lost = await said();
    expect(lost.warning).toBe(true);
    expect(lost.message).toContain('2 guides are kept');
    g.settings.update({ 'magazines.guidesFolder': '_Guides' });
    expect((await said()).message).toContain('2 strategy guides, 2 moved');
    expect(linked()).toEqual([id]);
  });

  it('takes a guide read as an issue before out of the magazines, and leaves the folder alone when guides are off', async () => {
    await start();
    put('Strategy Guides/Super Metroid.cbz', 'metroid');
    g.settings.update({ 'magazines.guidesFolder': 'Elsewhere' });
    const { message } = await said();
    expect(issues()).toHaveLength(1);
    expect(message).not.toContain('guide');

    g.settings.update({ 'magazines.guidesFolder': 'Strategy Guides', 'magazines.guides': false });
    await said();
    expect([issues(), guides()]).toEqual([[], []]);
    g.settings.update({ 'magazines.guides': true });
    await said();
    expect(guides()).toHaveLength(1);
  });
});
