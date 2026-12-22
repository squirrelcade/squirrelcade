import type { Database } from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { testApp, type TestApp } from './test-helpers.js';

let g: TestApp;
afterEach(async () => {
  await g.cleanup();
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
