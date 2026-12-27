import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { igdbGames, platforms } from './db/schema.js';
import { seedCatalogs, setUp, testApp } from './test-helpers.js';

// A way to play a game the owner has (1.5.1, the owner: Mega Man 2 is in a Mega Man collection he has; the NES and SNES
// Final Fantasies are in the Pixel Remasters).
let g: Awaited<ReturnType<typeof testApp>>;
let cookies: Record<string, string>;

const game = (id: number, name: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ id, name, altNames: [], coverId: null, genres: [], themes: [], perspectives: [], franchise: null, japanese: null, released: '1990-01-01', gameType: 'Main Game', ...extra });

beforeEach(async () => {
  g = await testApp({ features: ['igdb'] });
  cookies = await setUp(g);
  seedCatalogs(g, {
    owned: [
      ['1', 'Mega Man Legacy Collection 1 + 2', 'Nintendo Switch'],
      ['2', 'Final Fantasy I-VI Collection Pixel Remaster', 'Nintendo Switch'],
      ['3', 'Final Fantasy VII Remake', 'Playstation 4'],
      ['4', 'Super Mario Bros.', 'NES'],
    ],
    catalogs: {
      'nintendo-entertainment-system': ['Mega Man 2', 'Final Fantasy', 'DuckTales', 'Super Mario Bros.'],
      'super-nintendo': ['Final Fantasy VI'],
      playstation: ['Final Fantasy VII'],
    },
  });
  const id = (key: string) => g.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, key)).get()!.id;
  const rows: [string, number, string, Record<string, unknown>?][] = [
    ['nintendo-entertainment-system', 1715, 'Mega Man 2', { bundles: [89843, 19874] }],
    ['nintendo-entertainment-system', 385, 'Final Fantasy', { remasters: [158980] }],
    ['nintendo-entertainment-system', 999, 'DuckTales'],
    ['super-nintendo', 386, 'Final Fantasy VI', { remasters: [158985] }],
    ['playstation', 427, 'Final Fantasy VII', { remakes: [11169] }],
    ['nintendo-switch', 19874, 'Mega Man Legacy Collection', { gameType: 'Bundle', bundles: [87782] }],
    ['nintendo-switch', 87782, 'Mega Man Legacy Collection 1 + 2', { gameType: 'Bundle' }],
    ['nintendo-switch', 89843, 'Mega Man Legacy Collection: Special Edition', { gameType: 'Bundle' }],
    ['nintendo-switch', 158980, 'Final Fantasy', { gameType: 'Remaster', bundles: [159253] }],
    ['nintendo-switch', 158985, 'Final Fantasy VI', { gameType: 'Remaster', bundles: [159253] }],
    ['nintendo-switch', 159253, 'Final Fantasy: Pixel Remaster Collection', { gameType: 'Bundle', altNames: ['Final Fantasy I-VI Bundle'] }],
    ['playstation-4', 11169, 'Final Fantasy VII Remake', { gameType: 'Remake' }],
  ];
  g.db
    .insert(igdbGames)
    .values(rows.map(([key, igdbId, name, extra]) => ({ platformId: id(key), igdbId, data: game(igdbId, name, extra) })))
    .run();
  g.igdb.forgetPlatforms();
  // The PC library (owned for good on Steam).
  // The PC library's family reads an edition as the game, so both names are "owned on Steam".
  g.wishlist.setPcOwnership((title) => (title.startsWith('Mega Man Legacy Collection') && !title.includes('1 + 2') ? ['Steam'] : []));
  g.wishlist.invalidate();
});
afterEach(async () => {
  await g.cleanup();
});

const candidate = (platformKey: string, title: string) => [...g.wishlist.compute().all.values()].find((c) => c.platformKey === platformKey && c.title === title);

describe('a way to play it you have (1.5.1)', () => {
  it('finds Mega Man 2 in the collections you have, on Switch and on PC, and takes the acorns', async () => {
    expect(g.wishlist.waysToPlay('nintendo-entertainment-system', 'Mega Man 2')).toEqual([
      { kind: 'collection', title: 'Mega Man Legacy Collection', on: ['PC (Steam)'] },
      { kind: 'collection', title: 'Mega Man Legacy Collection 1 + 2', on: ['Nintendo Switch'] },
    ]);
    const mm2 = candidate('nintendo-entertainment-system', 'Mega Man 2')!;
    expect(mm2.components).toContainEqual({ label: 'You can play it in Mega Man Legacy Collection (PC (Steam)) and in Mega Man Legacy Collection 1 + 2 (Nintendo Switch)', points: -20 });
    // The game's page says so.
    const page = (await g.app.inject({ url: '/api/v1/game?platform=nintendo-entertainment-system&title=Mega%20Man%202', cookies })).json();
    expect(page.playable).toHaveLength(2);
    // A game in nothing you have: no line, no penalty.
    expect(g.wishlist.waysToPlay('nintendo-entertainment-system', 'DuckTales')).toEqual([]);
    expect(candidate('nintendo-entertainment-system', 'DuckTales')!.components.some((c) => c.label.startsWith('You can play it'))).toBe(false);
  });

  it('finds the NES and SNES Final Fantasies in the Pixel Remaster collection you have, by its name on the box', () => {
    expect(g.wishlist.waysToPlay('nintendo-entertainment-system', 'Final Fantasy')).toEqual([{ kind: 'remaster', title: 'Final Fantasy in Final Fantasy: Pixel Remaster Collection', on: ['Nintendo Switch'] }]);
    expect(g.wishlist.waysToPlay('super-nintendo', 'Final Fantasy VI')).toEqual([{ kind: 'remaster', title: 'Final Fantasy VI in Final Fantasy: Pixel Remaster Collection', on: ['Nintendo Switch'] }]);
    expect(candidate('super-nintendo', 'Final Fantasy VI')!.components.find((c) => c.label.startsWith('You can play it'))?.points).toBe(-20);
  });

  it("doesn't count a remake until Settings say so, and can leave such games off the wishlist", () => {
    expect(g.wishlist.waysToPlay('playstation', 'Final Fantasy VII')).toEqual([]);
    g.settings.update({ 'wishlist.playableRemakes': true });
    expect(g.wishlist.waysToPlay('playstation', 'Final Fantasy VII')).toEqual([{ kind: 'remake', title: 'Final Fantasy VII Remake', on: ['PlayStation 4'] }]);
    g.settings.update({ 'wishlist.playableAction': 'off-list', 'wishlist.playableRemakes': false });
    g.wishlist.invalidate();
    expect(candidate('nintendo-entertainment-system', 'Mega Man 2')).toBeUndefined();
    expect(g.wishlist.compute().offList.get('nintendo-entertainment-system|mega man 2')).toMatch(/^You can play it in Mega Man Legacy Collection/);
    expect(candidate('nintendo-entertainment-system', 'DuckTales')).toBeDefined();
  });
});

// Copies the owner already has in another form, and one version of a game (D290 to D294). Made-up games.
describe('other forms, digital copies and versions', () => {
  let o: Awaited<ReturnType<typeof testApp>>;
  let jar: Record<string, string>;
  /** Games these consoles had on a disc: the wishlist asks for evidence of one. */
  const boxed = (...titles: string[]) => titles.map((title) => ({ title, evidence: 'list' }));
  beforeEach(async () => {
    o = await testApp({ features: ['igdb'] });
    jar = await setUp(o);
    seedCatalogs(o, {
      owned: [
        ['1', 'Star Harbor', 'Playstation 3'],
        ['2', 'Moon Farm Deluxe Edition', 'Playstation 4'],
        ['3', 'Biohazard Town', 'Playstation 2'],
        ['4', 'Lamp Isle', 'Playstation 4'],
      ],
      catalogs: {
        'playstation-4': boxed('Star Harbor Remastered', 'Moon Farm: Winter Tales', 'Cave Racer', 'Moon Farm Deluxe Edition', 'Harbor and Farm Collection', 'Harbor and Racer Collection', 'Farm & Harbor Collection: Anniversary Edition'),
        'playstation-5': boxed('Moon Farm', 'Cave Racer', 'Cloud Only', 'Moon Farm: Full Moon', 'Disney Lamp Isle'),
        'nintendo-gamecube': ['Evil Town'],
        'playstation-3': ['Star Harbor'],
      },
    });
    const id = (key: string) => o.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, key)).get()!.id;
    const rows: [string, number, string, Record<string, unknown>?][] = [
      ['playstation-3', 1, 'Star Harbor', { remasters: [2], bundles: [40, 41] }],
      ['playstation-4', 2, 'Star Harbor Remastered', { gameType: 'Remaster', parent: 1 }],
      ['playstation-5', 10, 'Moon Farm', { bundles: [40] }],
      ['playstation-5', 13, 'Moon Farm: Full Moon', { gameType: 'Expanded Game', parent: 10 }],
      ['playstation-4', 11, 'Moon Farm Deluxe Edition', { versionOf: 10 }],
      ['playstation-4', 12, 'Moon Farm: Winter Tales', { gameType: 'Expansion', parent: 10 }],
      ['playstation-4', 20, 'Cave Racer', { released: '2020-01-01', bundles: [41] }],
      ['playstation-5', 20, 'Cave Racer', { released: '2020-01-01', bundles: [41] }],
      ['playstation-5', 21, 'Cloud Only'],
      ['playstation-2', 30, 'Biohazard Town'],
      ['nintendo-gamecube', 30, 'Evil Town'],
      ['playstation-4', 50, 'Disney Lamp Isle'],
      ['playstation-5', 50, 'Disney Lamp Isle'],
      ['playstation-4', 40, 'Harbor and Farm Collection', { gameType: 'Bundle' }],
      ['playstation-4', 41, 'Harbor and Racer Collection', { gameType: 'Bundle' }],
    ];
    o.db
      .insert(igdbGames)
      .values(rows.map(([key, igdbId, name, extra]) => ({ platformId: id(key), igdbId, data: game(igdbId, name, extra) })))
      .run();
    o.igdb.forgetPlatforms();
    o.wishlist.invalidate();
  });
  afterEach(async () => {
    await o.cleanup();
  });
  const on = (key: string, title: string) => [...o.wishlist.compute().all.values()].find((c) => c.platformKey === key && c.title === title);
  const change = (values: Parameters<typeof o.settings.update>[0]) => {
    o.settings.update(values);
    o.wishlist.invalidate();
  };

  it('changes nothing until turned on', () => {
    expect(o.wishlist.waysToPlay('playstation-4', 'Star Harbor Remastered')).toEqual([]);
    expect(o.wishlist.waysToPlay('playstation-5', 'Moon Farm')).toEqual([]);
    expect(on('nintendo-gamecube', 'Evil Town')?.ownedOn ?? []).toEqual([]);
  });

  it('finds the original, another edition, the base game and another name', () => {
    change({ 'wishlist.playableOriginals': true, 'wishlist.playableEditions': true, 'wishlist.playableExpansions': true, 'wishlist.matchOtherNames': true });
    expect(o.wishlist.waysToPlay('playstation-4', 'Star Harbor Remastered')).toEqual([{ kind: 'original', title: 'Star Harbor', on: ['PlayStation 3'] }]);
    expect(o.wishlist.waysToPlay('playstation-5', 'Moon Farm')).toEqual([{ kind: 'edition', title: 'Moon Farm Deluxe Edition', on: ['PlayStation 4'] }]);
    expect(o.wishlist.waysToPlay('playstation-4', 'Moon Farm: Winter Tales').map((w) => [w.kind, w.title])).toEqual([['base', 'Moon Farm Deluxe Edition']]);
    expect(on('nintendo-gamecube', 'Evil Town')!.ownedOn).toEqual(['PlayStation 2']);
    expect(on('playstation-5', 'Disney Lamp Isle')!.ownedOn).toEqual(['PlayStation 4']);
  });

  it('counts a collection whose games are all there, and an expanded version as an edition', () => {
    expect(o.wishlist.waysToPlay('playstation-4', 'Harbor and Farm Collection')).toEqual([]);
    change({ 'wishlist.playableEditions': true, 'wishlist.playableContents': true });
    expect(o.wishlist.waysToPlay('playstation-4', 'Harbor and Farm Collection')).toEqual([{ kind: 'contents', title: 'Star Harbor, Moon Farm', on: ['PlayStation 3', 'PlayStation 4'] }]);
    expect(o.wishlist.waysToPlay('playstation-4', 'Farm & Harbor Collection: Anniversary Edition').map((w) => w.kind)).toEqual(['contents']);
    // Cave Racer isn't there in any form.
    expect(o.wishlist.waysToPlay('playstation-4', 'Harbor and Racer Collection')).toEqual([]);
    expect(o.wishlist.waysToPlay('playstation-5', 'Moon Farm: Full Moon').map((w) => [w.kind, w.title])).toEqual([['edition', 'Moon Farm Deluxe Edition']]);
  });

  it('marks a digital copy on every console, and leaves out one with no disc', async () => {
    const put = (payload: object) => o.app.inject({ method: 'PUT', url: '/api/v1/wishlist/digital', payload, cookies: jar });
    expect((await put({ platformKey: 'playstation-5', title: 'Cave Racer', have: true })).statusCode).toBe(200);
    expect((await put({ platformKey: 'playstation-5', title: 'Cloud Only', have: true, noDisc: true })).statusCode).toBe(200);
    expect((await put({ platformKey: 'nowhere', title: 'X', have: true })).statusCode).toBe(404);
    expect((await put({ platformKey: 'playstation-5', title: 'X' })).statusCode).toBe(400);
    expect(on('playstation-4', 'Cave Racer')!.components.some((c) => /digital/i.test(c.label) && c.points === -10)).toBe(true);
    expect(on('playstation-5', 'Cloud Only')).toBeUndefined();
    const page = (await o.app.inject({ url: '/api/v1/game?platform=playstation-5&title=Cloud%20Only', cookies: jar })).json();
    expect(page.game?.digital ?? page.digital).toEqual({ noDisc: true });
    expect((await o.app.inject({ url: '/api/v1/wishlist/digital', cookies: jar })).json().games).toHaveLength(2);
    await put({ platformKey: 'playstation-5', title: 'Cloud Only', have: false });
    expect(on('playstation-5', 'Cloud Only')).toBeDefined();
  });

  it('lists one version, and takes the cheaper console of an even pair', () => {
    const top = () => o.wishlist.compute().master.filter((c) => c.title === 'Cave Racer').map((c) => c.platformKey);
    change({ 'wishlist.masterSize': 100 });
    expect(top()).toHaveLength(2);
    change({ 'wishlist.oneVersion': true, 'wishlist.evenPlayStation': true });
    expect(top()).toEqual(['playstation-5']);
    expect(on('playstation-4', 'Cave Racer')).toBeDefined();
    const prices: Record<string, number> = { 'playstation-5': 4000, 'playstation-4': 1500 };
    let checkedAt = new Date().toISOString();
    o.wishlist.setShopPrices((key) => ({ newCents: null, usedCents: prices[key]!, checkedAt }));
    o.wishlist.invalidate();
    expect(top()).toEqual(['playstation-4']);
    checkedAt = '2020-01-01T00:00:00.000Z';
    o.wishlist.invalidate();
    expect(top()).toEqual(['playstation-5']);
    expect(o.wishlist.withEvenHalves([{ platformKey: 'playstation-5', title: 'Cave Racer' }]).map((c) => c.platformKey)).toEqual(['playstation-5', 'playstation-4']);
  });
});
