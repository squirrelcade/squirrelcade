import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spotWindow } from '@squirrelcade/core';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { igdbGames, otherReleases, pcReleases, platforms } from './db/schema.js';
import { seedCatalogs, setUp, testApp, type TestApp } from './test-helpers.js';
import { writeZip } from './zip.js';

let g: TestApp;
let dir: string;
afterEach(async () => {
  await g.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

const game = (id: number, name: string, released: string | null, rating: number | null = null, ratingCount = 0, gameType = 'Main Game') => ({
  igdbId: id,
  data: JSON.stringify({ id, name, altNames: [], coverId: null, genres: [], themes: [], perspectives: [], franchise: null, japanese: false, released, gameType, rating, ratingCount }),
});

describe('Now in and the Time machine (D190)', () => {
  it("shows a window's games, most important first, one line each, and the magazines on sale then, within the budget", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-tm-'));
    mkdirSync(join(dir, 'Nintendo Power'));
    // A November 1996 issue was on sale in October 1996; a December one, in November.
    for (const [n, month] of [[90, 11], [91, 12]] as const) writeFileSync(join(dir, 'Nintendo Power', `Nintendo Power #0${n} (1996-${month}).cbz`), writeZip([{ name: '001.jpg', data: Buffer.from('page') }]));
    g = await testApp();
    const cookies = await setUp(g);
    seedCatalogs(g, { owned: [['1', 'Okami', 'PlayStation 2']], catalogs: { 'nintendo-64': ['Super Mario 64'], playstation: ['Crash Bandicoot'] } });
    const idOf = (key: string) => g.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, key)).get()!.id;
    const n64 = idOf('nintendo-64');
    const ps1 = idOf('playstation');
    // Thousands of releases around the years, a few in the window.
    const filler = Array.from({ length: 30000 }, (_, i) => ({ ...game(100000 + i, `Filler ${i}`, `19${80 + (i % 20)}-0${1 + (i % 9)}-15`, 40, 1), platformId: n64 }));
    for (let i = 0; i < filler.length; i += 500) g.db.insert(igdbGames).values(filler.slice(i, i + 500)).run();
    g.db
      .insert(igdbGames)
      .values([
        { ...game(1, 'Super Mario 64', '1996-09-29', 94, 900), platformId: n64 },
        { ...game(2, 'Crash Bandicoot', '1996-09-09', 80, 500), platformId: ps1 },
        { ...game(3, 'Tetris Attack Pack', '1996-10-20', 70, 5, 'Bundle'), platformId: ps1 },
        { ...game(4, 'Pilotwings 64', '1996-10-30', 75, 200), platformId: n64 },
        { ...game(5, 'Pilotwings 64', '1996-11-02', 60, 3), platformId: ps1 },
        { ...game(6, 'Wave Race 64', '1996-11-01', 82, 150), platformId: n64 },
        { ...game(7, 'Too Early', '1996-09-01', 99, 999), platformId: n64 },
      ])
      .run();
    g.igdb.forgetPlatforms();
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir });
    await g.magazines.scan();
    const get = async (url: string) => {
      const start = performance.now();
      const res = await g.app.inject({ url, cookies });
      return { body: res.json(), status: res.statusCode, ms: performance.now() - start };
    };
    // The index is built once (the first answer), then each window is a search of it.
    await get('/api/v1/history/day?date=1996-10-26');
    const day = await get('/api/v1/history/day?date=1996-10-26');
    expect(day.status).toBe(200);
    expect(day.ms).toBeLessThan(300);
    expect(day.body).toMatchObject({ from: '1996-10-12', to: '1996-11-09' });
    expect(day.body.games.map((x: { title: string; consoles: { key: string }[] }) => [x.title, x.consoles.map((c) => c.key)])).toEqual([
      ['Wave Race 64', ['nintendo-64']],
      ['Pilotwings 64', ['nintendo-64', 'playstation']],
    ]);
    // On sale then, their covers a month ahead: November's issue in October, December's from November 1st.
    expect(day.body.magazines.map((m: { label: string }) => m.label)).toEqual(['Nintendo Power #90 · November 1996', 'Nintendo Power #91 · December 1996']);
    // A week earlier, only November's.
    expect((await get('/api/v1/history/day?date=1996-10-15')).body.magazines.map((m: { label: string }) => m.label)).toEqual(['Nintendo Power #90 · November 1996']);
    // A wider window for its decade.
    g.settings.update({ 'roots.windowDaysByDecade': ['1990s: 60'] });
    const wide = await get('/api/v1/history/day?date=1996-10-26');
    expect(wide.body.games.map((x: { title: string }) => x.title)).toEqual(expect.arrayContaining(['Super Mario 64', 'Crash Bandicoot', 'Too Early']));
    // Now in: five decades back from today, each a window.
    const now = await get('/api/v1/history/now-in');
    expect(now.body.windows).toHaveLength(5);
    expect(now.ms).toBeLessThan(300);
    expect((await get('/api/v1/history/day?date=nope')).status).toBe(400);
  }, 60_000);

  it("knows what came out on a day of the year, a game's re-releases and remakes, and its line of its time (D194)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-tm-'));
    g = await testApp();
    const cookies = await setUp(g);
    seedCatalogs(g, { owned: [['1', 'Okami', 'PlayStation 2']], catalogs: { 'super-nintendo': ['Super Metroid'], 'nintendo-switch': ['Metroid Dread'] } });
    const idOf = (key: string) => g.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, key)).get()!.id;
    const snes = idOf('super-nintendo');
    const sw = idOf('nintendo-switch');
    const today = (await g.app.inject({ url: '/api/v1/history/on-this-day', cookies })).json().today as string;
    const md = today.slice(5);
    g.db
      .insert(igdbGames)
      .values([
        { platformId: snes, igdbId: 1103, data: JSON.stringify({ ...JSON.parse(game(1103, 'Super Metroid', '1994-03-19', 94, 900).data), remasters: [5000] }) },
        { ...game(5000, 'Super Metroid Remastered', '2030-01-01', 80, 10), platformId: sw },
        { ...game(1104, 'Super Metroid', '2019-09-05', 90, 50), platformId: sw },
        { ...game(2000, 'A Game From Today', `1999-${md}`, 80, 100), platformId: snes },
        { ...game(2001, 'Another From This Month', `2005-${md.slice(0, 2)}-${md.slice(3) === '01' ? '02' : '01'}`, 70, 30), platformId: sw },
      ])
      .run();
    g.igdb.forgetPlatforms();
    const day = (await g.app.inject({ url: '/api/v1/history/on-this-day', cookies })).json();
    // The Super Metroid releases have fixed days, so in some months they're rightly on the list too: leave them out here.
    const others = <T extends { title: string }>(games: T[]) => games.filter((x) => !x.title.startsWith('Super Metroid'));
    expect(others(day.games as { year: number; title: string }[]).map((x) => [x.year, x.title])).toEqual([[1999, 'A Game From Today']]);
    const month = (await g.app.inject({ url: '/api/v1/history/on-this-day?month=1', cookies })).json();
    expect(others(month.games as { title: string }[]).map((x) => x.title).sort()).toEqual(['A Game From Today', 'Another From This Month']);
    const rel = (await g.app.inject({ url: '/api/v1/game/releases?platform=super-nintendo&title=Super%20Metroid', cookies })).json().releases;
    expect(rel.map((r: { day: string; platform: string; kind: string }) => [r.day, r.platform, r.kind])).toEqual([
      ['1994-03-19', 'Super Nintendo', 'release'],
      ['2019-09-05', 'Nintendo Switch', 'release'],
      ['2030-01-01', 'Nintendo Switch', 'remaster'],
    ]);
    // Store Mode's line of its time: the day it came out (no Wikipedia reading here, nothing fetched).
    expect((await g.app.inject({ url: '/api/v1/game/era?platform=super-nintendo&title=Super%20Metroid', cookies })).json()).toEqual({ released: '1994-03-19', review: null, magazine: null });
    }, 60_000);

  it("finds PC games only for a magazine that covers PC, and never in a console's lists", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-tm-'));
    g = await testApp();
    await setUp(g);
    expect(g.timeMachine.hasPc()).toBe(false);
    g.db
      .insert(pcReleases)
      .values([
        { igdbId: 1, title: 'Made-up Quest', names: '["Quest, Made-up"]', day: '1998-02-10', type: 'Main Game' },
        { igdbId: 2, title: 'Made-up Quest: Level Pack', day: '1998-02-11', type: 'DLC' },
        { igdbId: 3, title: 'Later Quest', day: '2004-02-10', type: null },
      ])
      .run();
    g.igdb.forgetPlatforms();
    const makers = ['PC Gamer: pc', 'Nintendo Power: nintendo', 'Next Generation: consoles, pc'];
    const pcIn = (magazine: string) => {
      const w = spotWindow({ magazine, year: 1998, month: 3 }, '2, 1', makers);
      return g.timeMachine.releasesBetween(w.from, w.to, w.keep).filter((r) => r.platformKey === 'pc');
    };
    const quest = { platformKey: 'pc', title: 'Made-up Quest', day: '1998-02-10', names: ['Quest, Made-up'] };
    expect(g.timeMachine.hasPc()).toBe(true);
    expect(pcIn('PC Gamer')).toEqual([quest]);
    expect(pcIn('Next Generation')).toEqual([quest]);
    expect(pcIn('Nintendo Power')).toEqual([]);
    expect(pcIn('A Magazine With No Line')).toEqual([]);
    expect(g.timeMachine.releasesBetween('1990-01-01', '2010-01-01').some((r) => r.platformKey === 'pc')).toBe(false);
  });

  it("finds untracked consoles' games only when switched on, and a tracked console's game first", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-tm-'));
    g = await testApp();
    await setUp(g);
    seedCatalogs(g, { owned: [['1', 'Made-up Quest', 'Super Nintendo']], catalogs: { 'super-nintendo': ['Made-up Quest'] } });
    const snes = g.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, 'super-nintendo')).get()!.id;
    g.db.insert(igdbGames).values([{ ...game(1, 'Made-up Quest', '1993-02-10', 80, 10), platformId: snes }]).run();
    g.db
      .insert(otherReleases)
      .values([
        { igdbId: 1, platform: 'game-boy', title: 'Made-up Quest', day: '1993-04-10', type: 'Main Game' },
        { igdbId: 2, platform: 'game-boy', title: 'Pocket Quest', names: '["Made-up Quest", "Quest To Go"]', day: '1993-05-10', type: 'Main Game' },
        { igdbId: 3, platform: 'game-boy', title: 'Pocket Quest: Level Pack', day: '1993-05-11', type: 'DLC' },
        { igdbId: 4, platform: 'game-boy', title: 'Later Pocket Quest', day: '2001-05-10', type: null },
        { igdbId: 5, platform: 'sega-saturn', title: 'Ringed Quest', day: '1993-05-12', type: null },
        { igdbId: 6, platform: 'super-nintendo', title: 'Tracked Since', day: '1993-05-13', type: null },
      ])
      .run();
    // Following Roots' consoles would track them all.
    g.settings.update({ 'platforms.followRoots': false });
    g.igdb.forgetPlatforms();
    const found = (makers: string[]) => {
      const w = spotWindow({ magazine: 'Game Mag', year: 1993, month: 6 }, '2, 1', makers);
      return g.timeMachine.releasesBetween(w.from, w.to, w.keep).map((r) => [r.platformKey, r.title, r.names]);
    };
    const own = ['super-nintendo', 'Made-up Quest', []];
    const pocket = ['game-boy', 'Pocket Quest', ['Quest To Go']];

    expect(g.timeMachine.hasOthers()).toBe(false);
    expect(found([])).toEqual([own]);

    g.settings.update({ 'magazines.otherConsoles': true });
    expect(g.timeMachine.hasOthers()).toBe(true);
    expect(found([])).toEqual([own, pocket, ['sega-saturn', 'Ringed Quest', []]]);
    // A magazine about one company's consoles still looks at that company's only.
    expect(found(['Game Mag: sony'])).toEqual([]);
    const history = g.timeMachine.releasesBetween('1990-01-01', '2010-01-01', (k) => k === 'super-nintendo').map((r) => r.title);
    expect(history).toEqual(['Made-up Quest']);
  });

  it("brings a game's release in its console's other region along, whenever that was (D320)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-tm-'));
    g = await testApp();
    await setUp(g);
    seedCatalogs(g, { owned: [], catalogs: { 'super-nintendo': ['Made-up Quest'], 'super-famicom': ['Made-up Quest'], 'nintendo-64': ['Made-up Quest'] } });
    const idOf = (key: string) => g.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, key)).get()!.id;
    const [snes, sfc, n64] = [idOf('super-nintendo'), idOf('super-famicom'), idOf('nintendo-64')];
    g.db
      .insert(igdbGames)
      .values([
        { ...game(1, 'Made-up Quest', '1991-02-10'), platformId: snes },
        { ...game(1, 'Made-up Quest', '1995-02-10'), platformId: sfc },
        // Another console's isn't its other region's.
        { ...game(1, 'Made-up Quest', '1999-02-10'), platformId: n64 },
        // No day known for one region: as if out with the other's.
        { ...game(2, 'Undated Quest', null), platformId: snes },
        { ...game(2, 'Undated Quest', '1995-03-10'), platformId: sfc },
        // Out in both within the days asked for: each once.
        { ...game(3, 'Twice Quest', '1995-04-10'), platformId: snes },
        { ...game(3, 'Twice Quest', '1995-05-10'), platformId: sfc },
        { ...game(4, 'Never Dated', null), platformId: snes },
      ])
      .run();
    g.igdb.forgetPlatforms();
    const found = (keep?: (key: string) => boolean) => g.timeMachine.releasesBetween('1995-01-01', '1995-12-31', keep).map((r) => `${r.platformKey}|${r.title}|${r.day}`).sort();
    const sfcOnly = ['super-famicom|Made-up Quest|1995-02-10', 'super-famicom|Twice Quest|1995-05-10', 'super-famicom|Undated Quest|1995-03-10'];
    expect(found()).toEqual([...sfcOnly, 'super-nintendo|Made-up Quest|1991-02-10', 'super-nintendo|Twice Quest|1995-04-10', 'super-nintendo|Undated Quest|1995-03-10']);
    expect(found((key) => key === 'super-famicom')).toEqual(sfcOnly);
  });

  it("leaves pirate copies of well-known games out of what a magazine may mean, and nothing else (D321)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-tm-'));
    g = await testApp();
    await setUp(g);
    seedCatalogs(g, { owned: [], catalogs: { 'nintendo-entertainment-system': ['Listed Fighter'], 'super-nintendo': ['Star Fighter II'], famicom: ['Something Else'] } });
    const idOf = (key: string) => g.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, key)).get()!.id;
    const [nes, fami, snes, arcade] = [idOf('nintendo-entertainment-system'), idOf('famicom'), idOf('super-nintendo'), idOf('arcade')];
    const made = (g: ReturnType<typeof game>, more: object) => ({ ...g, data: JSON.stringify({ ...JSON.parse(g.data), ...more }) });
    const real = { franchise: 'Star Fighter', franchises: ['Star Fighter'], developers: ['Big Maker'], publishers: ['Big Maker'] };
    const pirate = { franchises: [], developers: ['Copy Team'], publishers: ['Copy Soft'], parent: null, versionOf: null };
    const well = (id: number, name: string, count = 300) => ({ ...made(game(id, name, '1992-07-15', 80, count), real), platformId: snes });
    g.db
      .insert(igdbGames)
      .values([
        well(1, 'Star Fighter II'),
        { ...made(game(2, 'Star Fighter II', '1992-12-31'), pirate), platformId: nes },
        { ...made(game(2, 'Star Fighter II', null), pirate), platformId: fami },
        // In the console's own list: a real game.
        well(3, 'Listed Fighter'),
        { ...made(game(4, 'Listed Fighter', '1992-12-31'), pirate), platformId: nes },
        // By one of the well-known game's makers.
        well(5, 'Own Fighter'),
        { ...made(game(6, 'Own Fighter', '1992-12-31'), { ...pirate, publishers: ['Big Maker USA'] }), platformId: nes },
        // A port IGDB ties to the game it's of.
        well(7, 'Port Fighter'),
        { ...made(game(8, 'Port Fighter', '1992-12-31', null, 0, 'Port'), { ...pirate, parent: 7 }), platformId: nes },
        // The other one isn't well known.
        well(9, 'Small Fighter', 5),
        { ...made(game(10, 'Small Fighter', '1992-12-31'), pirate), platformId: nes },
        // Somebody rated it.
        well(11, 'Rated Fighter'),
        { ...made(game(12, 'Rated Fighter', '1992-12-31', 70, 1), pirate), platformId: nes },
        // A console with no list to be missing from.
        well(13, 'Arcade Fighter'),
        { ...made(game(14, 'Arcade Fighter', '1992-12-31'), pirate), platformId: arcade },
      ])
      .run();
    g.igdb.forgetPlatforms();
    const found = g.timeMachine.releasesBetween('1992-12-01', '1993-01-31').map((r) => `${r.platformKey}|${r.title}`).sort();
    expect(found).toEqual(['arcade|Arcade Fighter', ...['Listed', 'Own', 'Port', 'Rated', 'Small'].map((n) => `nintendo-entertainment-system|${n} Fighter`)]);
    expect(g.timeMachine.releasesBetween('1992-01-01', '1993-12-31').filter((r) => r.title === 'Star Fighter II').map((r) => r.platformKey)).toEqual(['super-nintendo']);
  });
});
