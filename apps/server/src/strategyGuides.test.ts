import type { Database } from 'better-sqlite3';
import { sql } from 'drizzle-orm';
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

  const game = (title: string, ...consoles: string[]) => ({ title, names: [], consoles });
  const links = () => storeOf(g).prepare('SELECT title, source, state FROM guide_games ORDER BY guide_id, title').raw().all();
  const answer = (guide: string, key: string, title: string, state: string) =>
    storeOf(g)
      .prepare("INSERT INTO guide_games VALUES ((SELECT id FROM guides WHERE title = ?), ?, ?, 'owner', ?) ON CONFLICT DO UPDATE SET source = 'owner', state = excluded.state")
      .run(guide, key, title, state);

  it('links each guide to the games its name says, and follows the games known and the setting', async () => {
    await start();
    put('Strategy Guides/Acorn Quest.cbz', 'acorn');
    put('Strategy Guides/Walnut Kingdom Adventurs.cbz', 'walnut');
    g.magazines.setGuideGames(() => [game('Acorn Quest', 'snes'), game('Walnut Kingdom Adventures', 'snes')]);
    expect((await said()).message).toContain('1 with a game, 1 with only a suggested game');
    expect(links()).toEqual([['Acorn Quest', 'name', 'linked'], ['Walnut Kingdom Adventures', 'name', 'suggested']]);

    // No games known (a catalog not there yet) isn't an answer.
    g.magazines.setGuideGames(() => []);
    await said();
    expect(links()).toHaveLength(2);

    g.magazines.setGuideGames(() => [game('Acorn Quest', 'snes'), game('Walnut Kingdom Adventures', 'snes')]);
    g.settings.update({ 'magazines.guidesSuggest': false });
    await said();
    expect(links()).toEqual([['Acorn Quest', 'name', 'linked']]);

    // Renamed to another game: the link its old name gave goes.
    g.magazines.setGuideGames(() => [game('Acorn Quest', 'snes'), game('Pinecone Racer', 'snes')]);
    renameSync(join(dir!, 'Strategy Guides/Acorn Quest.cbz'), join(dir!, 'Strategy Guides/Pinecone Racer.cbz'));
    await said();
    expect(links()).toEqual([['Pinecone Racer', 'name', 'linked']]);
  });

  it("keeps the owner's own answers, a no included, through a rescan, a changed file and a move", async () => {
    await start();
    put('Strategy Guides/Acorn Quest.cbz', 'acorn');
    put('Strategy Guides/Walnut Kingdom Adventurs.cbz', 'walnut');
    g.magazines.setGuideGames(() => [game('Acorn Quest', 'snes'), game('Walnut Kingdom Adventures', 'snes'), game('Pinecone Racer', 'snes')]);
    await said();
    // No to the game its name says; another game picked for the one that only had a suggestion.
    answer('Acorn Quest', 'acornquest', 'Acorn Quest', 'refused');
    answer('Walnut Kingdom Adventurs', 'pineconeracer', 'Pinecone Racer', 'linked');
    const kept = [['Acorn Quest', 'owner', 'refused'], ['Pinecone Racer', 'owner', 'linked']];

    // The suggestion left over goes, now that the owner picked a game.
    expect((await said()).message).toContain('1 with a game');
    expect(links()).toEqual(kept);

    put('Strategy Guides/Acorn Quest.cbz', 'a better scan of acorn');
    await said();
    expect(links()).toEqual(kept);

    mkdirSync(join(dir!, 'Strategy Guides/Prima'));
    for (const f of ['Acorn Quest.cbz', 'Walnut Kingdom Adventurs.cbz']) renameSync(join(dir!, 'Strategy Guides', f), join(dir!, 'Strategy Guides/Prima', f));
    expect((await said()).message).toContain('2 moved');
    expect(links()).toEqual(kept);
  });

  it('asks the app itself which games there are', async () => {
    await start();
    put('Strategy Guides/Acorn Quest.cbz', 'acorn');
    g.db.run(sql`INSERT INTO pc_games (record_key, playnite_id, storefront, storefront_game_id, name, family_key, first_seen_at, last_seen_at) VALUES ('a|1', 'p', 'a', '1', 'Acorn Quest', 'acornquest', '2026-01-01', '2026-01-01')`);
    await said();
    expect(links()).toEqual([['Acorn Quest', 'name', 'linked']]);
  });
});
