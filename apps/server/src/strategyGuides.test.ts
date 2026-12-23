import { baseTitle, matchKey } from '@squirrelcade/core';
import type { Database } from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { viewerMay } from './access.js';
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

/** A file in the magazines folder: a CBZ of made-up pages (told apart by what's in them), or the bytes given. */
const put = (rel: string, what: string | Buffer) => {
  const path = join(dir!, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof what === 'string' ? writeZip([1, 2].map((n) => ({ name: `00${n}.jpg`, data: Buffer.from(`${what} ${n}`) }))) : what);
};
const start = async () => {
  dir = mkdtempSync(join(tmpdir(), 'sq-guides-'));
  g = await testApp();
  const cookies = await setUp(g);
  g.settings.update({ 'features.magazines': true, 'magazines.folder': dir });
  return cookies;
};

describe('strategy guides: the scan', () => {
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

  it('says when a file named .cbz is really a RAR', async () => {
    await start();
    put('Strategy Guides/Chrono Trigger.cbz', Buffer.from('Rar!\x1a\x07\x00, then the pages of the guide', 'latin1'));
    put('Strategy Guides/Broken.cbz', Buffer.from('not a zip at all, just some words'));
    await said();
    expect(guides().map((x) => [x.title, x.problem])).toEqual([
      ['Broken', 'Not a CBZ that can be read: not a zip (no table of contents)'],
      ['Chrono Trigger', "A CBR (RAR) named .cbz, which can't be opened here: only a real CBZ can"],
    ]);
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

describe('strategy guides: on a game', () => {
  const KEY = matchKey(baseTitle('Super Metroid'));
  let cookies: Record<string, string>;
  const picture = (color: string) => sharp({ create: { width: 1200, height: 1600, channels: 3, background: color } }).jpeg().toBuffer();
  const get = (url: string) => g.app.inject({ url: `/api/v1${url}`, cookies });
  const titles = async (title: string) => ((await get(`/game/guides?title=${encodeURIComponent(title)}`)).json() as { guides: { title: string }[] }).guides.map((x) => x.title);
  /** One issue and one guide, each the first of its table (so with the same id), and the guide linked to its game. */
  const begin = async () => {
    cookies = await start();
    put('Nintendo Power/Nintendo Power 050.cbz', writeZip([{ name: '001.jpg', data: await picture('red') }]));
    put('Strategy Guides/Super Metroid.cbz', writeZip([{ name: '001.jpg', data: await picture('blue') }, { name: '002.jpg', data: await picture('blue') }]));
    await g.magazines.scan();
    const db = storeOf(g);
    const id = db.prepare('SELECT id FROM guides').pluck().get() as number;
    db.prepare('DELETE FROM guide_games').run();
    db.prepare("INSERT INTO guide_games (guide_id, title_key, title, source, state) VALUES (?, ?, 'Super Metroid', 'owner', 'linked')").run(id, KEY);
    return id;
  };

  it('are listed by its title, in the collection or not, and only the linked ones', async () => {
    const id = await begin();
    const r = await get('/game/guides?title=Super%20Metroid');
    expect(r.json()).toEqual({ guides: [expect.objectContaining({ id, title: 'Super Metroid', pages: 2, problem: null, consoles: [] })] });
    expect(r.body).not.toContain('.cbz');
    expect(await titles('Metroid Prime')).toEqual([]);
    for (const state of ['suggested', 'refused']) {
      storeOf(g).prepare('UPDATE guide_games SET state = ?').run(state);
      expect(await titles('Super Metroid')).toEqual([]);
    }
    expect((await get('/game/guides?title=%20')).statusCode).toBe(400);
  });

  it('open in the reader, at the width asked for, never mixed with an issue of the same number', async () => {
    const id = await begin();
    expect(storeOf(g).prepare('SELECT id FROM issues').pluck().get()).toBe(id);
    expect((await get(`/magazines/guides/${id}`)).json()).toMatchObject({ title: 'Super Metroid', pages: 2 });
    // The same file time too, so only the name's start tells their kept pages apart.
    storeOf(g).exec('UPDATE issues SET file_mtime = 5; UPDATE guides SET file_mtime = 5');
    const blue = async (url: string) => {
      const r = await get(url);
      expect(r.statusCode).toBe(200);
      const { channels } = await sharp(r.rawPayload).stats();
      return { blue: channels[2]!.mean > channels[0]!.mean, width: (await sharp(r.rawPayload).metadata()).width };
    };
    const issue = await blue(`/magazines/issues/${id}/pages/1?w=400`);
    const guide = await blue(`/magazines/guides/${id}/pages/1?w=400`);
    expect(issue.blue).toBe(false);
    expect(guide).toEqual({ blue: true, width: issue.width });
    expect(guide.width).toBeLessThan(1200);
    expect(await blue(`/magazines/guides/${id}/pages/1?w=400`)).toEqual(guide);
    expect((await blue(`/magazines/guides/${id}/pages/2`)).width).toBe(1200);
    expect((await get(`/magazines/guides/${id}/pages/3`)).statusCode).toBe(404);
    expect((await get('/magazines/guides/999')).statusCode).toBe(404);
    expect((await get('/magazines/guides/999/pages/1')).statusCode).toBe(404);
  });

  it('are gone while guides or Leaves are off', async () => {
    const id = await begin();
    expect(await titles('Super Metroid')).toEqual(['Super Metroid']);
    g.settings.update({ 'magazines.guides': false });
    expect(await titles('Super Metroid')).toEqual([]);
    expect((await get(`/magazines/guides/${id}`)).statusCode).toBe(404);
    expect((await get(`/magazines/guides/${id}/pages/1`)).statusCode).toBe(404);
    g.settings.update({ 'magazines.guides': true, 'features.magazines': false });
    expect(await titles('Super Metroid')).toEqual([]);
    expect((await get(`/magazines/guides/${id}/pages/1`)).statusCode).toBe(404);
  });

  it('are read by viewers only when they may read the magazines, and never changed by them', async () => {
    await start();
    const paths = ['/api/v1/game/guides', '/api/v1/magazines/guides/1', '/api/v1/magazines/guides/1/pages/2'];
    for (const on of [false, true]) {
      g.settings.update({ 'magazines.viewers': on });
      expect(paths.map((p) => viewerMay('GET', p, g.settings))).toEqual([on, on, on]);
      expect(viewerMay('PUT', paths[1]!, g.settings)).toBe(false);
    }
  });
});

describe('strategy guides: the list', () => {
  type Listed = { guides: { id: number; title: string; general: boolean; games: { title: string; source: string; state: string }[] }[]; total: number; counts: Record<string, number> };
  let cookies: Record<string, string>;
  const get = (query = '') => g.app.inject({ url: `/api/v1/magazines/guides${query}`, cookies });
  const list = async (query = '') => (await get(query)).json() as Listed;
  const titles = async (query = '') => (await list(query)).guides.map((x) => x.title);
  /** A linked guide, a suggested one, a general book and one with no game. */
  const begin = async () => {
    cookies = await start();
    const db = storeOf(g);
    const add = (path: string, title: string, publisher: string | null, general = 0) => {
      const id = addGuide(db, path);
      db.prepare('UPDATE guides SET title = ?, publisher = ?, year = 1995, general = ? WHERE id = ?').run(title, publisher, general, id);
      return id;
    };
    const game = db.prepare('INSERT INTO guide_games (guide_id, title_key, title, source, state) VALUES (?, ?, ?, ?, ?)');
    const acorn = add('Strategy Guides/a.cbz', 'Acorn Quest Player\'s Guide', 'Prima');
    game.run(acorn, 'acorn quest', 'Acorn Quest', 'name', 'linked');
    game.run(acorn, 'acorn racer', 'Acorn Racer', 'owner', 'refused');
    game.run(add('Strategy Guides/w.cbz', 'Walnut Adventurs', 'BradyGames'), 'walnut adventures', 'Walnut Adventures', 'name', 'suggested');
    add('Strategy Guides/s.cbz', 'Secrets of the Games', 'Prima', 1);
    add('Strategy Guides/p.cbz', 'Pokémon Nuts', null);
    return acorn;
  };

  it('has every guide by title with its games, and never a file name or a refused game', async () => {
    const id = await begin();
    const r = await get();
    const all = r.json() as Listed;
    expect(all.guides.map((x) => x.title)).toEqual(["Acorn Quest Player's Guide", 'Pokémon Nuts', 'Secrets of the Games', 'Walnut Adventurs']);
    expect(all.guides[0]).toMatchObject({ id, general: false, games: [{ title: 'Acorn Quest', source: 'name', state: 'linked' }] });
    expect([all.total, all.counts]).toEqual([4, { all: 4, unmatched: 1, suggested: 1, general: 1 }]);
    expect(r.body).not.toMatch(/\.cbz|Acorn Racer/);
  });

  it('filters by unmatched, suggested and general, the owner\'s word on a general book first', async () => {
    await begin();
    expect(await titles('?show=unmatched')).toEqual(['Pokémon Nuts']);
    expect(await titles('?show=suggested')).toEqual(['Walnut Adventurs']);
    expect(await titles('?show=general')).toEqual(['Secrets of the Games']);
    storeOf(g).prepare("UPDATE guides SET owner_general = CASE title WHEN 'Secrets of the Games' THEN 0 WHEN 'Pokémon Nuts' THEN 1 END").run();
    expect(await titles('?show=unmatched')).toEqual(['Secrets of the Games']);
    expect(await titles('?show=general')).toEqual(['Pokémon Nuts']);
  });

  it('searches titles, publishers, years and games, any case or accent, and counts what it found', async () => {
    await begin();
    expect(await titles('?q=pokemon')).toEqual(['Pokémon Nuts']);
    expect(await titles('?q=PRIMA%20acorn')).toEqual(["Acorn Quest Player's Guide"]);
    expect(await titles('?q=adventures')).toEqual(['Walnut Adventurs']);
    expect(await titles('?q=1995%20prima')).toHaveLength(2);
    expect(await titles('?q=%25')).toEqual([]);
    expect(await list('?q=prima&show=general')).toMatchObject({ total: 1, counts: { all: 2, unmatched: 0, suggested: 0, general: 1 } });
  });

  it('comes a page at a time, and refuses a filter or page it does not know', async () => {
    await begin();
    const page = await list('?offset=1&limit=2');
    expect([page.guides.map((x) => x.title), page.total]).toEqual([['Pokémon Nuts', 'Secrets of the Games'], 4]);
    for (const bad of ['?show=mine', '?offset=-1', '?limit=0', '?limit=201', '?limit=x']) expect((await get(bad)).statusCode).toBe(400);
  });

  it('is not found with guides off', async () => {
    await begin();
    g.settings.update({ 'magazines.guides': false });
    expect((await get()).statusCode).toBe(404);
  });

  it('shows a viewer the linked games and no suggestions', async () => {
    await begin();
    const seen = g.magazines.guideList({ suggestions: false })!;
    expect(seen.guides.flatMap((x) => x.games.map((y) => y.title))).toEqual(['Acorn Quest']);
    expect(seen.counts.suggested).toBe(0);
    expect(g.magazines.guideList({ q: 'adventures', suggestions: false })!.total).toBe(0);
    for (const on of [false, true]) {
      g.settings.update({ 'magazines.viewers': on });
      expect(viewerMay('GET', '/api/v1/magazines/guides', g.settings)).toBe(on);
    }
    expect(viewerMay('PUT', '/api/v1/magazines/guides', g.settings)).toBe(false);
  });

  it('adds the owner\'s column to a guides table made before it', async () => {
    await begin();
    storeOf(g).exec('ALTER TABLE guides DROP COLUMN owner_general');
    g.magazines.close();
    expect((await list()).total).toBe(4);
  });

  type One = Listed['guides'][number];
  const send = (path: string, payload: object) => g.app.inject({ method: 'PUT', url: `/api/v1/magazines/guides/${path}`, payload, cookies });
  const answer = (id: number, title: string, said: string) => send(`${id}/games`, { title, answer: said });
  const idOf = async (title: string) => (await list()).guides.find((x) => x.title === title)!.id;
  const gamesOf = (x: One) => x.games.map((y) => [y.title, y.source, y.state]);
  const known = (...titles: string[]) => g.magazines.setGuideGames(() => titles.map((title) => ({ title, names: [], consoles: ['snes'] })));

  it('takes a yes or a no to a suggestion, and the game page follows', async () => {
    await begin();
    const id = await idOf('Walnut Adventurs');
    const onGame = async () => ((await g.app.inject({ url: '/api/v1/game/guides?title=Walnut%20Adventures', cookies })).json() as { guides: unknown[] }).guides.length;
    expect(await onGame()).toBe(0);
    const yes = await answer(id, 'Walnut Adventures', 'linked');
    expect([yes.statusCode, gamesOf(yes.json() as One)]).toEqual([200, [['Walnut Adventures', 'owner', 'linked']]]);
    expect(await onGame()).toBe(1);
    expect((await list()).counts.suggested).toBe(0);

    expect(gamesOf((await answer(id, 'Walnut Adventures', 'refused')).json() as One)).toEqual([]);
    expect(await onGame()).toBe(0);
    expect(await titles('?show=unmatched')).toContain('Walnut Adventurs');
  });

  it('links any game by hand, which drops the suggestions, and a refused one again', async () => {
    const acorn = await begin();
    const id = await idOf('Walnut Adventurs');
    expect(gamesOf((await answer(id, '  Pinecone Racer ', 'linked')).json() as One)).toEqual([['Pinecone Racer', 'owner', 'linked']]);
    // A second game joins the first; the one refused before can be linked after all.
    const two = gamesOf((await answer(acorn, 'Acorn Racer', 'linked')).json() as One);
    expect(two).toHaveLength(2);
    expect(two).toEqual(expect.arrayContaining([['Acorn Quest', 'name', 'linked'], ['Acorn Racer', 'owner', 'linked']]));
    // A game linked to a general book makes it a guide to that game.
    const linked = (await answer(await idOf('Secrets of the Games'), 'Acorn Quest', 'linked')).json() as One;
    expect([linked.general, gamesOf(linked)]).toEqual([false, [['Acorn Quest', 'owner', 'linked']]]);
  });

  it('marks a guide as a general book, which has no games, and looks its name up again when it is not one', async () => {
    cookies = await start();
    put('Strategy Guides/Acorn Quest.cbz', 'acorn');
    known('Acorn Quest', 'Pinecone Racer');
    await g.magazines.scan();
    const id = (await list()).guides[0]!.id;
    await answer(id, 'Pinecone Racer', 'linked');
    await answer(id, 'Pinecone Racer', 'refused');
    const on = (await send(String(id), { general: true })).json() as One;
    expect([on.general, on.games]).toEqual([true, []]);
    await g.magazines.scan();
    expect((await list()).guides[0]).toMatchObject({ general: true, games: [] });

    const off = (await send(String(id), { general: false })).json() as One;
    // The earlier no to Pinecone Racer still stands.
    expect([off.general, gamesOf(off)]).toEqual([false, [['Acorn Quest', 'name', 'linked']]]);
    expect(storeOf(g).prepare("SELECT title FROM guide_games WHERE state = 'refused'").pluck().all()).toEqual(['Pinecone Racer']);
  });

  it('keeps every answer through a rescan and a move', async () => {
    cookies = await start();
    for (const f of ['Acorn Quest', 'Walnut Kingdom Adventurs', 'Pinecone Racer']) put(`Strategy Guides/${f}.cbz`, f);
    known('Acorn Quest', 'Walnut Kingdom Adventures', 'Pinecone Racer');
    await g.magazines.scan();
    const byPath = async () => new Map((await list()).guides.map((x) => [x.id, [x.general, gamesOf(x)]]));
    const at = (f: string) => storeOf(g).prepare('SELECT id FROM guides WHERE path LIKE ?').pluck().get(`%${f}.cbz`) as number;
    await answer(at('Acorn Quest'), 'Acorn Quest', 'refused');
    await answer(at('Walnut Kingdom Adventurs'), 'Walnut Kingdom Adventures', 'linked');
    await send(String(at('Pinecone Racer')), { general: true });
    const kept = await byPath();
    expect([...kept.values()]).toEqual(expect.arrayContaining([[false, []], [false, [['Walnut Kingdom Adventures', 'owner', 'linked']]], [true, []]]));
    await g.magazines.scan();
    expect(await byPath()).toEqual(kept);
    mkdirSync(join(dir!, 'Strategy Guides/Prima'));
    for (const f of ['Acorn Quest', 'Walnut Kingdom Adventurs', 'Pinecone Racer']) renameSync(join(dir!, `Strategy Guides/${f}.cbz`), join(dir!, `Strategy Guides/Prima/${f}.cbz`));
    await g.magazines.scan();
    expect(await byPath()).toEqual(kept);
  });

  it('refuses an answer it cannot read, and does not find a guide or game that is not there', async () => {
    const id = await begin();
    const status = async (path: string, payload: object) => (await send(path, payload)).statusCode;
    for (const bad of [{}, { title: 'Acorn Quest' }, { title: 'Acorn Quest', answer: 'suggested' }, { title: ' ', answer: 'linked' }, { title: 5, answer: 'linked' }, { title: 'a'.repeat(301), answer: 'linked' }]) expect(await status(`${id}/games`, bad)).toBe(400);
    for (const bad of [{}, { general: 1 }, { general: null }]) expect(await status(String(id), bad)).toBe(400);
    expect(await status(`${id}/games`, { title: 'Never Heard Of It', answer: 'refused' })).toBe(404);
    for (const none of ['999', 'x']) {
      expect(await status(`${none}/games`, { title: 'Acorn Quest', answer: 'linked' })).toBe(404);
      expect(await status(none, { general: true })).toBe(404);
    }
    g.settings.update({ 'magazines.guides': false });
    expect(await status(`${id}/games`, { title: 'Acorn Quest', answer: 'refused' })).toBe(404);
    expect(await status(String(id), { general: true })).toBe(404);
  });

  it('takes no answer from a viewer, or from anyone signed out', async () => {
    const id = await begin();
    g.settings.update({ 'magazines.viewers': true });
    for (const path of [`/api/v1/magazines/guides/${id}`, `/api/v1/magazines/guides/${id}/games`]) {
      expect(viewerMay('PUT', path, g.settings)).toBe(false);
      expect((await g.app.inject({ method: 'PUT', url: path, payload: { general: true, title: 'Acorn Quest', answer: 'refused' } })).statusCode).toBe(401);
    }
    expect((await list()).guides[0]).toMatchObject({ general: false, games: [{ title: 'Acorn Quest' }] });
  });
});
