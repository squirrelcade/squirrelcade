import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { igdbGames, platforms } from './db/schema.js';
import { seedCatalogs, setUp, testApp, type TestApp } from './test-helpers.js';

let g: TestApp;
let cookies: Record<string, string>;
beforeEach(async () => {
  g = await testApp();
  cookies = await setUp(g);
});
afterEach(async () => {
  await g.cleanup();
});

/** IGDB's data for games on a console: title, series and first release there. */
function igdb(platformKey: string, games: [string, string | null, string | null][]) {
  const platformId = g.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, platformKey)).get()!.id;
  g.db
    .insert(igdbGames)
    .values(
      games.map(([name, franchise, released], i) => ({
        platformId,
        igdbId: platformId * 1000 + i,
        data: JSON.stringify({ id: platformId * 1000 + i, name, altNames: [], coverId: null, genres: [], themes: [], perspectives: [], franchise, japanese: null, released, gameType: null }),
      })),
    )
    .run();
}

describe('series', () => {
  it("lists each series you own a game of, across consoles, with what's missing first", async () => {
    seedCatalogs(g, {
      owned: [
        ['1', 'Mega Man 2', 'NES'],
        ['2', 'Mega Man X', 'Super Nintendo'],
        ['3', 'Contra', 'NES'],
        ...['A', 'B', 'C', 'D', 'E'].map((x, i): [string, string, string] => [String(10 + i), `Filler ${x}`, 'NES']),
        ...['F', 'G', 'H', 'I', 'J', 'K'].map((x, i): [string, string, string] => [String(20 + i), `Filler ${x}`, 'Super Nintendo']),
      ],
      catalogs: {
        'nintendo-entertainment-system': ['Mega Man 2', 'Mega Man 3', 'Contra', 'Zelda II The Adventure of Link'],
        // Mega Man 2 on the Super Nintendo too, as a game owned on another console (made up for the test).
        'super-nintendo': ['Mega Man X', 'Mega Man X2', 'Super Metroid', 'Mega Man 2'],
      },
    });
    igdb('nintendo-entertainment-system', [
      ['Mega Man 2', 'Mega Man', '1989-06-01'],
      ['Mega Man 3', 'Mega Man', '1990-11-01'],
      ['Contra', 'Contra', '1988-02-01'],
      ['Zelda II: The Adventure of Link', 'The Legend of Zelda', '1988-12-01'],
    ]);
    igdb('super-nintendo', [
      ['Mega Man X', 'Mega Man', '1994-01-01'],
      ['Mega Man X2', 'Mega Man', '1995-01-01'],
      ['Super Metroid', 'Metroid', '1994-04-18'],
      ['Mega Man 2', 'Mega Man', '1996-01-01'],
    ]);

    const list = (await g.app.inject({ url: '/api/v1/series', cookies })).json();
    // Contra (one game) and series with nothing owned (Zelda, Metroid) aren't listed.
    expect(list).toEqual([{ name: 'Mega Man', owned: 2, missing: 3, ownedElsewhere: 1, onPc: 0, total: 5, percent: 40, platforms: ['Nintendo Entertainment System', 'Super Nintendo'] }]);

    const games = (await g.app.inject({ url: '/api/v1/series/games?name=Mega%20Man', cookies })).json();
    expect(games.map((x: { title: string; status: string }) => [x.title, x.status])).toEqual([
      ['Mega Man 3', 'missing'],
      ['Mega Man X2', 'missing'],
      ['Mega Man 2', 'missing'],
      ['Mega Man 2', 'owned'],
      ['Mega Man X', 'owned'],
    ]);
    expect(games[0].ownedOn).toEqual([]);
    // RomM is off: no link, but the field is there.
    expect(games[0].romm).toBeNull();
    // Each game comes with your preference for it, to change it right there.
    expect(games[0].preference).toBeNull();
    await g.app.inject({ method: 'PUT', url: '/api/v1/wishlist/preferences', cookies, payload: { platformKey: 'nintendo-entertainment-system', title: 'Mega Man 3', preference: 'Strong Interest', note: null } });
    expect((await g.app.inject({ url: '/api/v1/series/games?name=Mega%20Man', cookies })).json()[0]).toMatchObject({ title: 'Mega Man 3', preference: 'Strong Interest' });
    // Missing on the Super Nintendo, owned on the NES: it says so.
    expect(games.find((x: { title: string; platformKey: string }) => x.title === 'Mega Man 2' && x.platformKey === 'super-nintendo').ownedOn).toEqual(['Nintendo Entertainment System']);
    expect((await g.app.inject({ url: '/api/v1/series/games?name=Nope', cookies })).statusCode).toBe(404);

    // The Nutshell's Series (by game): Mega Man 2 counts once, had since the NES copy is yours, whatever the SNES says.
    expect((await g.app.inject({ url: '/api/v1/series?by=game', cookies })).json()).toEqual([{ name: 'Mega Man', had: 2, total: 4, onPc: 0, percent: 50, coverId: null, consoles: 2 }]);
    const byGame = (await g.app.inject({ url: '/api/v1/series/games?name=Mega%20Man&by=game', cookies })).json();
    expect(byGame.map((x: { title: string; had: boolean; released: string }) => [x.title, x.had, x.released])).toEqual([
      ['Mega Man 2', true, '1989-06-01'],
      ['Mega Man 3', false, '1990-11-01'],
      ['Mega Man X', true, '1994-01-01'],
      ['Mega Man X2', false, '1995-01-01'],
    ]);
    expect(byGame[0].consoles).toEqual([
      { platformKey: 'nintendo-entertainment-system', platform: 'Nintendo Entertainment System', status: 'owned' },
      { platformKey: 'super-nintendo', platform: 'Super Nintendo', status: 'missing' },
    ]);
    // Settings > Collection: a series needs this many catalog games to be listed.
    g.settings.update({ 'collection.seriesMinGames': 6 });
    expect((await g.app.inject({ url: '/api/v1/series', cookies })).json()).toEqual([]);
  });

  it("lists your own series: the catalogs' games whose titles have its words, whatever you own of them", async () => {
    seedCatalogs(g, {
      owned: [['1', 'Mega Man X', 'Super Nintendo']],
      catalogs: {
        'nintendo-entertainment-system': ['Mega Man 2', 'Mega Man 3', 'Contra'],
        'super-nintendo': ['Mega Man X', 'Mega Man X2', 'Super Metroid'],
      },
    });
    g.settings.update({ 'collection.customSeries': ['Blue Bomber | Mega Man X', 'Run and Gun | Contra, Gunstar', 'No Bar Here'] });
    const list = (await g.app.inject({ url: '/api/v1/series', cookies })).json() as { name: string; owned: number; total: number; custom?: boolean }[];
    // A series of your own shows even with nothing owned (Run and Gun) or a single game; a line without a bar is left out.
    expect(list.map((x) => [x.name, x.owned, x.total, x.custom ?? false])).toEqual([
      ['Blue Bomber', 1, 2, true],
      ['Run and Gun', 0, 1, true],
    ]);
    const games = (await g.app.inject({ url: '/api/v1/series/games?name=Blue%20Bomber', cookies })).json() as { title: string }[];
    expect(games.map((x) => x.title).sort()).toEqual(['Mega Man X', 'Mega Man X2']);
  });
});

describe("a series' remakes", () => {
  it('know the game they remake (IGDB links), followed back to the first version the series has', async () => {
    seedCatalogs(g, {
      owned: [
        ['1', 'Resident Evil 2', 'PlayStation'],
        ['2', 'Resident Evil', 'PlayStation'],
        ...['A', 'B', 'C', 'D', 'E'].map((x, i): [string, string, string] => [String(10 + i), `Filler ${x}`, 'PlayStation']),
      ],
      catalogs: { playstation: ['Resident Evil', 'Resident Evil 2'], 'nintendo-gamecube': ['Resident Evil (2002)'], 'playstation-4': ['Resident Evil 2 (2019)', 'Resident Evil HD Remaster'] },
    });
    // IGDB's ids are a game's on every console: the 1996 game (1) has a remake (3) with a remaster (5); the 1998 one (2) a remake (4).
    const put = (platformKey: string, games: [number, string, string, number[], number[]][]) => {
      const platformId = g.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, platformKey)).get()!.id;
      g.db
        .insert(igdbGames)
        .values(
          games.map(([id, name, released, remakes, remasters]) => ({
            platformId,
            igdbId: id,
            data: JSON.stringify({ id, name, altNames: [], coverId: null, genres: [], themes: [], perspectives: [], franchise: 'Resident Evil', japanese: null, released, gameType: null, remakes, remasters }),
          })),
        )
        .run();
    };
    put('playstation', [
      [1, 'Resident Evil', '1996-03-30', [3], []],
      [2, 'Resident Evil 2', '1998-01-21', [4], []],
    ]);
    put('nintendo-gamecube', [[3, 'Resident Evil (2002)', '2002-04-30', [], [5]]]);
    put('playstation-4', [
      [4, 'Resident Evil 2 (2019)', '2019-01-25', [], []],
      [5, 'Resident Evil HD Remaster', '2015-01-20', [], []],
    ]);
    const games = (await g.app.inject({ url: `/api/v1/series/games?name=${encodeURIComponent('Resident Evil')}`, cookies })).json() as { title: string; original?: { title: string; released: string | null; kind: string } }[];
    const versions = Object.fromEntries(games.map((x) => [x.title, x.original ?? null]));
    expect(versions).toEqual({
      'Resident Evil': null,
      'Resident Evil 2': null,
      'Resident Evil (2002)': { title: 'Resident Evil', released: '1996-03-30', kind: 'remake' },
      'Resident Evil 2 (2019)': { title: 'Resident Evil 2', released: '1998-01-21', kind: 'remake' },
      // A remaster of the remake: a version of the first game.
      'Resident Evil HD Remaster': { title: 'Resident Evil', released: '1996-03-30', kind: 'version' },
    });
  });
});

describe("IGDB's franchises and collections", () => {
  it("puts a game in each of its series, folds IGDB's older Mario Bros. into Mario, and counts a game spelled two ways once", async () => {
    const fill = (console: string, from: number): [string, string, string][] => ['A', 'B', 'C', 'D', 'E'].map((x, i) => [String(from + i), `Filler ${console} ${x}`, console]);
    seedCatalogs(g, {
      owned: [['1', 'Super Mario Bros 3', 'NES'], ['2', 'Super Mario Odyssey', 'Nintendo Switch'], ['3', 'Judgement', 'PlayStation 4'], ...fill('NES', 10), ...fill('Nintendo Switch', 20), ...fill('PlayStation 4', 30), ...fill('PlayStation 5', 40)],
      catalogs: {
        'nintendo-entertainment-system': ['Super Mario Bros 3', 'Mario Bros.'],
        'nintendo-switch': ['Super Mario Odyssey', 'Super Mario Bros. Wonder', 'Mario Kart 8 Deluxe'],
        'playstation-4': ['Judgement', 'Yakuza 0'],
        'playstation-5': ['Judgment'],
      },
    });
    // IGDB's newer records: every franchise (the main one first) and the collections.
    const put = (platformKey: string, games: { id: number; name: string; alt?: string[]; main?: string; franchises: string[]; collections: string[]; released: string }[]) => {
      const platformId = g.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, platformKey)).get()!.id;
      g.db
        .insert(igdbGames)
        .values(
          games.map((x) => ({
            platformId,
            igdbId: x.id,
            data: JSON.stringify({ id: x.id, name: x.name, altNames: x.alt ?? [], coverId: null, genres: [], themes: [], perspectives: [], franchise: x.main ?? x.franchises[0] ?? x.collections[0] ?? null, japanese: null, released: x.released, gameType: null, mainFranchise: x.main ?? null, franchises: x.franchises, collections: x.collections }),
          })),
        )
        .run();
    };
    put('nintendo-entertainment-system', [
      { id: 1, name: 'Super Mario Bros. 3', main: 'Mario Bros.', franchises: ['Mario Bros.', 'Mario'], collections: ['Super Mario'], released: '1990-02-12' },
      // "Mario Bros." is a collection too (the 1983 game's): it still folds, being older games' main franchise.
      { id: 7, name: 'Mario Bros.', franchises: ['Mario'], collections: ['Mario Bros.'], released: '1986-06-01' },
    ]);
    put('nintendo-switch', [
      { id: 2, name: 'Super Mario Odyssey', franchises: ['Mario'], collections: ['Super Mario'], released: '2017-10-27' },
      { id: 3, name: 'Super Mario Bros. Wonder', franchises: ['Mario'], collections: ['Super Mario Bros.', 'Super Mario'], released: '2023-10-20' },
      // A crossover: only its collection.
      { id: 4, name: 'Mario Kart 8 Deluxe', franchises: ['Mario', 'The Legend of Zelda', 'Animal Crossing', 'F-Zero'], collections: ['Mario Kart'], released: '2017-04-28' },
    ]);
    put('playstation-4', [
      { id: 5, name: 'Judgment', alt: ['Judgement'], franchises: ['Yakuza'], collections: ['Judgment'], released: '2018-12-13' },
      { id: 6, name: 'Yakuza 0', franchises: ['Yakuza'], collections: ['Yakuza'], released: '2015-03-12' },
    ]);
    put('playstation-5', [{ id: 5, name: 'Judgment', franchises: ['Yakuza'], collections: ['Judgment'], released: '2018-12-13' }]);

    type ByGame = { name: string; had: number; total: number };
    const list = async () => ((await g.app.inject({ url: '/api/v1/series?by=game', cookies })).json() as ByGame[]).map((s) => [s.name, s.had, s.total]);
    // Mario has all four of its games (Super Mario Bros. 3 through Mario Bros.), which isn't listed apart; Super
    // Mario is IGDB's collection; Judgment counts once in Yakuza. Collections of one game aren't series.
    expect(await list()).toEqual([
      ['Super Mario', 2, 3],
      ['Mario', 2, 4],
      ['Yakuza', 1, 2],
    ]);
    const games = async (name: string) => (await g.app.inject({ url: `/api/v1/series/games?name=${encodeURIComponent(name)}&by=game`, cookies })).json() as { title: string; had: boolean; consoles: { platformKey: string; status: string }[] }[];
    expect((await games('Mario')).map((x) => x.title)).toEqual(['Mario Bros.', 'Super Mario Bros 3', 'Super Mario Odyssey', 'Super Mario Bros. Wonder']);
    // The folded name opens the series it joined.
    expect((await games('Mario Bros.')).map((x) => x.title)).toEqual(['Mario Bros.', 'Super Mario Bros 3', 'Super Mario Odyssey', 'Super Mario Bros. Wonder']);
    const judgment = (await games('Yakuza')).find((x) => /^Judge?ment$/.test(x.title))!;
    expect(judgment.had).toBe(true);
    expect(judgment.consoles.map((c) => [c.platformKey, c.status])).toEqual([
      ['playstation-4', 'owned'],
      ['playstation-5', 'unconfirmed'],
    ]);
    // A game's page asks for its series, the biggest first.
    expect((await g.app.inject({ url: '/api/v1/series/of?platform=nintendo-switch&title=Super%20Mario%20Odyssey', cookies })).json()).toEqual({
      series: [
        { name: 'Mario', had: 2, total: 4 },
        { name: 'Super Mario', had: 2, total: 3 },
      ],
    });
    // Collections off: franchises only.
    g.settings.update({ 'collection.seriesCollections': false });
    expect(await list()).toEqual([
      ['Mario', 2, 4],
      ['Yakuza', 1, 2],
    ]);
  });
});
