import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { barcodes, comingItems, copies, igdbGames, platforms } from './db/schema.js';
import { seedCatalogs, setUp, testApp, type TestApp } from './test-helpers.js';

let g: TestApp;
let cookies: Record<string, string>;
beforeEach(async () => {
  g = await testApp();
  cookies = await setUp(g);
  seedCatalogs(g, {
    owned: [
      ['1', 'Halo 3', 'Xbox 360'],
      ['2', 'Cars 2: The Video Game', 'Playstation 3'],
      ['3', 'Gears of War [Platinum Hits]', 'Xbox 360'],
    ],
    catalogs: { 'xbox-360': ['Halo 3', 'Halo Reach', 'Gears of War'], 'playstation-3': ['Cars 2: The Video Game', "Demon's Souls"] },
  });
});
afterEach(async () => {
  await g.cleanup();
});

const check = (items: unknown) => g.app.inject({ method: 'POST', url: '/api/v1/deal-check', cookies, payload: { items } });

describe('subtitleOf', () => {
  it('knows a subtitle or an edition from another game', async () => {
    const { subtitleOf } = await import('./dealCheck.js');
    expect(subtitleOf('Tiger Woods PGA Tour 12', 'Tiger Woods PGA Tour 12: The Masters')).toBe(true);
    expect(subtitleOf('Uncharted 2: Among Thieves', 'Uncharted 2: Among Thieves [Game Of The Year]')).toBe(true);
    expect(subtitleOf('Halo', 'Halo 3')).toBe(false);
    expect(subtitleOf('Halo Reach', 'Halo Reach')).toBe(false);
    expect(subtitleOf('Tiger Woods PGA Tour', 'Tiger Woods PGA Tour 12: The Masters')).toBe(false);
    const { sameWords } = await import('./dealCheck.js');
    expect(sameWords('Grand Theft Auto: Trilogy - The Definitive Edition', 'Grand Theft Auto: The Trilogy [Definitive Edition]')).toBe(true);
    expect(sameWords('Halo 3', 'Halo 3 ODST')).toBe(false);
  });

  it('partOnly: a guess that names only part of the listing', async () => {
    const { partOnly } = await import('./dealCheck.js');
    expect(partOnly('Killzone', 'Killzone Trilogy')).toBe(true);
    expect(partOnly('Game', '3D Dot Game Heroes')).toBe(true);
    expect(partOnly('Minecraft Story Mode', 'Minecraft')).toBe(true);
    expect(partOnly('Last Kids on Earth and the Staff of Doom', 'Doom')).toBe(true);
    expect(partOnly('Halo 3', 'Halo 3')).toBe(false);
    expect(partOnly('Grand Theft Auto V', 'Grand Theft Auto V Premium Edition')).toBe(false);
    expect(partOnly('Red Dead Redemption 2', 'Red Dead Redemption')).toBe(false);
    expect(partOnly('Borderlands', 'Borderlands [Platinum Hits]')).toBe(false);
    expect(partOnly("Marvel's Spider-Man 2", 'Marvel Spiderman 2 [Launch Edition]')).toBe(false);
    expect(partOnly('Raging Loop', 'Raging Loop [Day One]')).toBe(false);
  });
});

describe('aliasTitle', () => {
  it('puts in the name the collection uses', async () => {
    const { aliasTitle } = await import('./dealCheck.js');
    expect(aliasTitle('Ryu ga Gotoku 3 Sony PlayStation 3 PS3 Japan JPN')).toBe('Yakuza 3 Sony PlayStation 3 PS3 Japan JPN');
    expect(aliasTitle('Drag-On Dragoon 3')).toBe('Drakengard 3');
    expect(aliasTitle('Alien vs. Predator')).toBe('Aliens vs. Predator');
    expect(aliasTitle('Syberia')).toBe('Syberia Complete Collection');
    expect(aliasTitle('Syberia 2')).toBeNull();
    expect(aliasTitle('Killzone Trilogy Collection')).toBeNull();
  });
});

describe('renameTitle and withoutLastNumber', () => {
  it('gives the one game another name means', async () => {
    const { renameTitle } = await import('./dealCheck.js');
    expect(renameTitle('Hell Boy: The Science Evil')).toBe('Hellboy: The Science of Evil');
    expect(renameTitle('Gundam Musou')).toBe('Dynasty Warriors: Gundam');
    expect(renameTitle('Dr. Blowhole Returns Again')).toBe('Dr. Blowhole Returns Again');
    expect(renameTitle('Super Mario', 'nintendo-64')).toBe('Super Mario 64');
    expect(renameTitle('Super Mario', 'wii')).toBe('Super Mario');
    expect(renameTitle('Super Mario Party', 'nintendo-64')).toBe('Super Mario Party');
  });

  it('takes off only a number at the end', async () => {
    const { withoutLastNumber } = await import('./dealCheck.js');
    expect(withoutLastNumber('X-Blades 2009')).toBe('X-Blades');
    expect(withoutLastNumber('Risen 1')).toBe('Risen');
    expect(withoutLastNumber('1942')).toBeNull();
    expect(withoutLastNumber('Left 4 Dead')).toBeNull();
  });
});

describe('labelOnly and siblingOf', () => {
  it('tells a label from another game of the family', async () => {
    const { labelOnly, siblingOf } = await import('./dealCheck.js');
    expect(labelOnly('Goldeneye 007', '007 GoldenEye')).toBe(true);
    expect(labelOnly('Borderlands GOTY', 'Borderlands [Platinum Hits]')).toBe(true);
    expect(labelOnly('Call of Duty: Black Ops 6 Day One Edition', 'Call of Duty: Black Ops 6')).toBe(true);
    expect(labelOnly('Sonic Mania Plus Textured Foil', 'Sonic Mania Plus')).toBe(true);
    expect(labelOnly('Halo 3 ODST', 'Halo 3')).toBe(false);
    expect(labelOnly('The Legend of Zelda™: Ocarina of Time', 'Zelda: Ocarina Of Time [Textured Foil]')).toBe(true);
    expect(labelOnly("Marvel's Spider-Man 2", 'Marvel Spiderman 2 [Launch Edition]')).toBe(true);
    expect(labelOnly('Avatar: Frontiers of Pandora', 'Avatar Frontiers Of Pandora [From The Ashes Edition]')).toBe(true);
    expect(labelOnly('Hyper Sentinel [STANDARD EDITION] [VGNY SOFT]', 'Hyper Sentinel [Elite Edition]')).toBe(true);
    expect(labelOnly("Assassin's Creed Valhalla Gold Steelbook", "Assassin's Creed Valhalla")).toBe(true);
    expect(labelOnly('Elite Dangerous', 'Dangerous')).toBe(false);
    expect(siblingOf('Mario Party Jamboree', 'Super Mario Party')).toBe(true);
    expect(siblingOf('Mortal Kombat XL', 'Mortal Kombat X')).toBe(true);
    expect(siblingOf('GTA V', 'Grand Theft Auto V')).toBe(false);
    expect(siblingOf('Borderlands GOTY', 'Borderlands [Platinum Hits]')).toBe(false);
  });
});

describe('unmatchedVariant', () => {
  it('flags a named variant your copy lacks, never a printing label', async () => {
    const { unmatchedVariant } = await import('./dealCheck.js');
    expect(unmatchedVariant('Syberia Collection [THQ NORDIC VARIANT] - PS3', ['Syberia Collection'])).toBe('THQ NORDIC VARIANT');
    expect(unmatchedVariant('Syberia Collection [THQ NORDIC VARIANT]', ['Syberia Collection [THQ Nordic Variant]'])).toBeNull();
    expect(unmatchedVariant('Halo 3 [Greatest Hits]', ['Halo 3'])).toBeNull();
    expect(unmatchedVariant('Borderlands [Game of the Year Edition]', ['Borderlands'])).toBeNull();
    expect(unmatchedVariant('Halo 3', ['Halo 3'])).toBeNull();
  });
});

describe('deal-check unsure log', () => {
  it('keeps the listings it was not sure of, once each, and forgets them on request', async () => {
    const res = await g.app.inject({
      method: 'POST',
      url: '/api/v1/deal-check',
      cookies,
      payload: { store: 'www.ebay.com', items: [{ title: 'Halo 3 - Xbox 360' }, { title: 'Zorblax Quest - Xbox 360' }, { title: 'Halo 3' }, { title: 'Zorblax', platform: 'Xbox 360', second: true }] },
    });
    expect(res.statusCode).toBe(200);
    await g.app.inject({ method: 'POST', url: '/api/v1/deal-check', cookies, payload: { items: [{ title: 'Zorblax Quest - Xbox 360' }] } });
    const log = (await g.app.inject({ method: 'GET', url: '/api/v1/deal-check/unsure', cookies })).json();
    const titles = log.unsure.map((u: { listing: string }) => u.listing);
    // Halo 3 on its console is sure; the unknown title and Halo 3 without a console are grey; a second reading isn't kept.
    expect(titles).toEqual(expect.arrayContaining(['Zorblax Quest - Xbox 360', 'Halo 3']));
    expect(titles).not.toContain('Halo 3 - Xbox 360');
    expect(titles).not.toContain('Zorblax');
    const zorblax = log.unsure.find((u: { listing: string }) => u.listing === 'Zorblax Quest - Xbox 360');
    expect(zorblax).toMatchObject({ seen: 2, sure: 'unknown-title', title: 'Zorblax Quest', platform: 'Xbox 360' });
    expect((await g.app.inject({ method: 'DELETE', url: '/api/v1/deal-check/unsure', cookies })).json().removed).toBe(2);
    expect((await g.app.inject({ method: 'GET', url: '/api/v1/deal-check/unsure', cookies })).json().count).toBe(0);
  });

  it('keeps nothing from a check sent with nolog (a page an assistant browses)', async () => {
    const res = await g.app.inject({
      method: 'POST',
      url: '/api/v1/deal-check',
      cookies,
      payload: { store: 'www.amazon.com', nolog: true, items: [{ title: 'Zorblax Quest - Xbox 360' }, { title: 'Halo 3' }] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().results).toHaveLength(2);
    expect((await g.app.inject({ method: 'GET', url: '/api/v1/deal-check/unsure', cookies })).json().count).toBe(0);
  });
});

describe('deal-check corrections', () => {
  const correct = (payload: Record<string, unknown>) => g.app.inject({ method: 'POST', url: '/api/v1/deal-check/corrections', cookies, payload });
  it('reads a listing as the game you said, sure, from then on', async () => {
    const listing = 'Bungie Master Chief thing for 360';
    expect((await correct({ listing, kind: 'game', title: 'Halo 3', platformKey: 'xbox-360', wasTitle: 'Bungie Master Chief thing for 360' })).statusCode).toBe(200);
    const [r] = (await check([{ title: listing }])).json().results;
    expect(r).toMatchObject({ title: 'Halo 3', platformKey: 'xbox-360', answer: 'own', sure: 'sure', corrected: { kind: 'game', title: 'Halo 3' } });
    expect(r.why).toMatch(/^You told Squirrelcade this is Halo 3 \(Xbox 360\)/);
    const list = (await g.app.inject({ method: 'GET', url: '/api/v1/deal-check/corrections', cookies })).json().corrections;
    expect(list).toEqual([expect.objectContaining({ listing, kind: 'game', wasTitle: 'Bungie Master Chief thing for 360' })]);
    expect((await g.app.inject({ method: 'DELETE', url: `/api/v1/deal-check/corrections?listing=${encodeURIComponent(listing)}`, cookies })).statusCode).toBe(200);
    const [after] = (await check([{ title: listing }])).json().results;
    expect(after.corrected).toBeNull();
  });

  it('keeps not-a-game and lots apart', async () => {
    await correct({ listing: 'Halo 3 Xbox 360 Controller Skin', kind: 'not-game' });
    await correct({ listing: 'Halo 3 + Gears of War Xbox 360 Bundle', kind: 'lot' });
    const [skin, lot] = (await check([{ title: 'Halo 3 Xbox 360 Controller Skin' }, { title: 'Halo 3 + Gears of War Xbox 360 Bundle' }])).json().results;
    expect(skin).toMatchObject({ answer: 'need', chest: 'none', corrected: { kind: 'not-game' } });
    expect(lot).toMatchObject({ answer: 'maybe', sure: 'unsure', corrected: { kind: 'lot' } });
  });

  it('turns down a correction it cannot keep', async () => {
    expect((await correct({ listing: 'x', kind: 'game' })).statusCode).toBe(400);
    expect((await correct({ listing: 'x', kind: 'game', title: 'Halo 3', platformKey: 'no-such' })).statusCode).toBe(400);
    expect((await correct({ kind: 'lot' })).statusCode).toBe(400);
  });
});

describe('POST /api/v1/deal-check', () => {
  it("answers each listing from the collection, on the listing's console", async () => {
    const res = await check([
      { title: 'Halo 3 - Xbox 360 Standard Edition' },
      { title: 'Halo 3 (PlayStation 3, 2007) Brand New' },
      { title: 'Halo Reach', platform: 'Xbox 360' },
      { title: 'Gears of War - Xbox 360' },
    ]);
    expect(res.statusCode).toBe(200);
    const [halo, elsewhere, reach, gears] = res.json().results;
    expect(halo).toMatchObject({ title: 'Halo 3', platformKey: 'xbox-360', answer: 'own', sure: 'sure', wishlist: null });
    expect(halo.priceChartingUrl).toContain('pricecharting.com');
    expect(elsewhere).toMatchObject({ answer: 'elsewhere', platformKey: 'playstation-3', ownedOn: ['Xbox 360'] });
    expect(elsewhere.why).toMatch(/you have it on Xbox 360, not this console/);
    expect(reach).toMatchObject({ title: 'Halo Reach', answer: 'need', platformKey: 'xbox-360' });
    expect(reach.why).toMatch(/console came from the page/);
    // The chest, the marks, the drawer's game and where a preference goes (D246).
    expect(halo).toMatchObject({ chest: 'own', drawer: { platformKey: 'xbox-360', title: 'Halo 3' }, preference: null });
    expect(halo.marks).toEqual(expect.arrayContaining([expect.objectContaining({ key: 'xbox-360', owned: true })]));
    expect(halo.marks[0].svg).toMatch(/^<svg[\s\S]*Xbox 360 \(owned\)/);
    expect(elsewhere).toMatchObject({ chest: 'elsewhere', drawer: { platformKey: 'xbox-360', title: 'Halo 3' } });
    expect(reach).toMatchObject({ chest: 'none', drawer: { platformKey: 'xbox-360' }, preference: { platformKey: 'xbox-360', value: null } });
    expect(res.json().preferences[0]).toMatchObject({ name: 'Must Have', acorns: 20 });
    // A printing of the same game ("[Platinum Hits]") is the same game.
    expect(gears).toMatchObject({ answer: 'own', sure: 'sure', match: { title: 'Gears of War [Platinum Hits]' } });
  });

  it("reads a listing that isn't one game from its own words, and doesn't log it", async () => {
    const [guide, figure, lot, game] = (
      await check([
        { title: 'Halo 3 Legendary Edition Strategy Guide - Xbox 360' },
        { title: 'Funko Pop! Games: Halo - Master Chief Vinyl Figure' },
        { title: 'Lot of 5 Xbox 360 Games Halo 3 Gears of War' },
        { title: 'Halo 3 - Xbox 360' },
      ])
    ).json().results;
    expect(guide).toMatchObject({ kind: 'not-game', answer: 'need', chest: 'none', corrected: null, match: null });
    expect(guide.why).toMatch(/^Squirrelcade reads this as something that isn/);
    expect(figure).toMatchObject({ kind: 'not-game' });
    expect(lot).toMatchObject({ kind: 'lot', answer: 'maybe', sure: 'unsure' });
    expect(lot.why).toMatch(/^Squirrelcade reads this as a lot/);
    expect(game).toMatchObject({ kind: null, answer: 'own', sure: 'sure' });
    const log = (await g.app.inject({ method: 'GET', url: '/api/v1/deal-check/unsure', cookies })).json();
    expect(log.unsure.map((u: { listing: string }) => u.listing)).toEqual([]);
  });

  it('never reads a game you have as not one game', async () => {
    seedCatalogs(g, {
      owned: [
        ['1', 'Halo 3', 'Xbox 360'],
        ['2', 'Cars 2: The Video Game', 'Playstation 3'],
        ['3', 'Gears of War [Platinum Hits]', 'Xbox 360'],
        ['4', 'Halo 3 Wireless Controller', 'Xbox 360'],
      ],
      catalogs: {},
    });
    const [pad, other] = (await check([{ title: 'Halo 3 Wireless Controller - Xbox 360' }, { title: 'Gears of War Wireless Controller - Xbox 360' }])).json().results;
    expect(pad).toMatchObject({ kind: null, answer: 'own' });
    expect(other).toMatchObject({ kind: 'not-game' });
  });

  it('is never more than pretty sure without a console', async () => {
    const [halo] = (await check([{ title: 'Halo 3' }])).json().results;
    expect(halo).toMatchObject({ answer: 'own', sure: 'likely', platformKey: null });
  });

  it('flags the kind of copy', async () => {
    const [r] = (await check([{ title: "Demon's Souls - PlayStation 3 [Digital Code]" }])).json().results;
    expect(r.flags).toEqual(['digital']);
  });

  it("keeps a preference given from the badge, and answers with it", async () => {
    const [reach] = (await check([{ title: 'Halo Reach', platform: 'Xbox 360' }])).json().results;
    const put = await g.app.inject({ method: 'PUT', url: '/api/v1/wishlist/preferences', cookies, payload: { platformKey: reach.preference.platformKey, title: reach.preference.title, preference: 'Must Have' } });
    expect(put.statusCode).toBe(200);
    const [again] = (await check([{ title: 'Halo Reach', platform: 'Xbox 360' }])).json().results;
    expect(again.preference.value).toBe('Must Have');
  });

  it('says when a game is on its way to you', async () => {
    g.settings.update({ 'orders.page': true });
    g.db
      .insert(comingItems)
      .values({ mailRef: 'test:1', itemIndex: 0, store: 'eBay', orderDate: '2026-11-20', listingTitle: 'Halo Reach Xbox 360 CIB', readBy: 'plain', platformKey: 'xbox-360', title: 'Halo Reach', status: 'waiting', createdAt: new Date().toISOString() })
      .run();
    const [reach, halo] = (await check([{ title: 'Halo Reach', platform: 'Xbox 360' }, { title: 'Halo 3 - Xbox 360' }])).json().results;
    expect(reach).toMatchObject({ chest: 'coming', onTheWay: { store: 'eBay', orderDate: '2026-11-20' } });
    // A game you have keeps its chest.
    expect(halo).toMatchObject({ chest: 'own', onTheWay: null });
  });

  it("matches a listing by its ASIN or barcode, sure, whatever its words say", async () => {
    const x360 = g.db.select().from(platforms).where(eq(platforms.key, 'xbox-360')).get()!;
    g.db.insert(barcodes).values({ code: '012345678905', platformId: x360.id, title: 'Halo Reach', source: 'test', createdAt: new Date().toISOString() }).run();
    g.db.update(copies).set({ asin: 'B000FRU0NU' }).where(eq(copies.title, 'Halo 3')).run();
    const [byAsin, byUpc, junk, plain] = (
      await check([
        { title: 'Master Chief Collectors Thing', asin: 'b000fru0nu' },
        { title: 'Bungie shooter sequel, used', upc: '12345678905' },
        { title: 'Halo Reach - Xbox 360', upc: 'not-a-code', asin: 'short' },
        { title: 'Some other words', upc: '999999999999' },
      ])
    ).json().results;
    expect(byAsin).toMatchObject({ title: 'Halo 3', platformKey: 'xbox-360', answer: 'own', sure: 'sure' });
    expect(byAsin.why).toMatch(/^Sure: the listing's ASIN is one of your copies, Halo 3 \(Xbox 360\)/);
    expect(byUpc).toMatchObject({ title: 'Halo Reach', platformKey: 'xbox-360', answer: 'need', sure: 'sure' });
    expect(byUpc.why).toMatch(/barcode is a confirmed barcode/);
    // A code that isn't one is left out, and the words decide.
    expect(junk).toMatchObject({ title: 'Halo Reach', platformKey: 'xbox-360' });
    expect(plain.sure).not.toBe('sure');
  });

  it('takes 1 to 50 listings', async () => {
    expect((await check([])).statusCode).toBe(400);
    expect((await check(Array.from({ length: 51 }, () => ({ title: 'Halo 3' })))).statusCode).toBe(400);
    expect((await check([{ title: 7 }])).statusCode).toBe(400);
  });

  it('needs a sign-in', async () => {
    const res = await g.app.inject({ method: 'POST', url: '/api/v1/deal-check', payload: { items: [{ title: 'Halo 3' }] } });
    expect(res.statusCode).toBe(401);
  });
});

describe('two games IGDB lists on one console', () => {
  const seed = () =>
    seedCatalogs(g, {
      owned: [
        ['1', 'Halo 3', 'Xbox 360'],
        ['2', 'Cars 2: The Video Game', 'Playstation 3'],
        ['3', 'Gears of War [Platinum Hits]', 'Xbox 360'],
        ['11', 'Super Mario Party', 'Nintendo Switch'],
        ['12', 'Wii Fit', 'Wii'],
        ['21', "Marvel's Spider-Man", 'Playstation 4'],
      ],
      catalogs: { 'nintendo-switch': ['Super Mario Party'], wii: ['Wii Fit', 'Wii Fit Plus'] },
    });
  const ask = async () => (await check([{ title: 'Mario Party Jamboree - Nintendo Switch' }, { title: 'Wii Fit Plus - Wii' }])).json().results as { answer: string; sure: string; why: string }[];
  const igdb = (key: string, id: number, name: string) => {
    const pid = g.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, key)).get()!.id;
    g.db.insert(igdbGames).values({ platformId: pid, igdbId: id, data: JSON.stringify({ id, name, altNames: [], coverId: null, genres: [], themes: [], perspectives: [], franchise: null, japanese: false, released: '2024-10-17', gameType: 'Main Game' }) }).run();
  };

  it('needs a near twin for sure when IGDB lists both games on its console', async () => {
    seed();
    igdb('nintendo-switch', 1, 'Super Mario Party');
    igdb('nintendo-switch', 2, 'Super Mario Party Jamboree');
    igdb('wii', 3, 'Wii Fit');
    igdb('wii', 4, 'Wii Fit Plus');
    g.settings.update({ 'features.igdb': true });
    const after = await ask();
    expect(after[0]!.answer).toBe('need');
    expect(after[1]).toMatchObject({ answer: 'need', sure: 'sure' });
    expect(after[1]!.why).toMatch(/two games on Wii/);
  });

  it('leaves it a maybe when only the catalog lists the other name', async () => {
    seed();
    igdb('wii', 3, 'Wii Fit');
    g.settings.update({ 'features.igdb': true });
    expect((await ask())[1]).toMatchObject({ answer: 'maybe' });
  });

  const spidey = async () => (await check([{ title: 'Spider-Man - PlayStation 2' }])).json().results[0] as { answer: string; sure: string; why: string };

  it('tells an older game from one on a newer console that only adds a name in front', async () => {
    seed();
    igdb('playstation-2', 21, 'Spider-Man');
    igdb('playstation-4', 22, "Marvel's Spider-Man");
    g.settings.update({ 'features.igdb': true });
    const r = await spidey();
    expect(r).toMatchObject({ answer: 'need', sure: 'sure' });
    expect(r.why).toMatch(/are two games\.$/);
  });

  it('keeps it the same game on another console when IGDB has the shorter name there too', async () => {
    seed();
    igdb('playstation-2', 21, 'Spider-Man');
    igdb('playstation-4', 23, 'Spider-Man');
    igdb('playstation-4', 22, "Marvel's Spider-Man");
    g.settings.update({ 'features.igdb': true });
    expect((await spidey()).answer).toBe('elsewhere');
  });

  it('drops a number the seller added, only when no game goes by the name with it', async () => {
    igdb('xbox-360', 5, 'Risen');
    igdb('xbox-360', 6, 'Battlefield');
    igdb('playstation-3', 7, 'Battlefield 1');
    g.settings.update({ 'features.igdb': true });
    const r = (await check([{ title: 'Risen 1 - Xbox 360' }, { title: 'Battlefield 1 - Xbox 360' }])).json().results as { answer: string; title: string }[];
    expect(r[0]).toMatchObject({ answer: 'need', title: 'Risen' });
    expect(r[1]!.title).toBe('Battlefield 1');
  });

  it('reads a title that names several games as a lot, and a compilation as one game', async () => {
    igdb('playstation-2', 8, 'Grand Theft Auto III');
    igdb('playstation-2', 9, 'Grand Theft Auto: Vice City');
    igdb('playstation-2', 10, 'Grand Theft Auto: San Andreas');
    igdb('xbox-360', 11, 'Marvel: Ultimate Alliance');
    igdb('xbox-360', 12, 'Marvel: Ultimate Alliance 2');
    igdb('playstation-4', 13, 'Shenmue I');
    igdb('playstation-4', 14, 'Shenmue II');
    igdb('playstation-4', 15, 'Shenmue I & II');
    igdb('playstation-2', 16, 'Ratchet & Clank');
    g.settings.update({ 'features.igdb': true });
    const titles = ['Grand Theft Auto III, Vice City, and San Andreas for Sony PlayStation 2', 'Marvel Ultimate Alliance 1 and 2 Xbox 360 Game', 'Shenmue I & II - PlayStation 4', 'Ratchet & Clank - PlayStation 2'];
    const r = (await check(titles.map((title) => ({ title })))).json().results as { answer: string; kind: string | null }[];
    expect(r.map((x) => x.kind ?? null)).toEqual(['lot', 'lot', null, null]);
    expect(r[0]!.answer).toBe('maybe');
  });
});

describe('markKeys: the names a listing\'s game is looked up by', () => {
  it('tries the title first, then without its edition and the words sellers add', async () => {
    const { markKeys } = await import('./dealCheck.js');
    const { matchKey } = await import('@squirrelcade/core');
    const keys = (t: string) => markKeys(t);
    expect(keys('Deus Ex: Human Revolution - Director\'s Cut')).toEqual([matchKey('Deus Ex: Human Revolution - Director\'s Cut'), matchKey('Deus Ex: Human Revolution')]);
    expect(keys('Uncharted: Legacy of Thieves Remastered Collection')[0]).toBe(matchKey('Uncharted: Legacy of Thieves Collection'));
    expect(keys('Planescape: Torment & Icewind Dale Enhanced Edition')).toContain(matchKey('Planescape: Torment and Icewind Dale'));
    expect(keys('Shadow of Mordor')).toEqual([matchKey('Middle-earth: Shadow of Mordor')]);
    expect(keys('Halo 3')).toEqual([matchKey('Halo 3')]);
  });
});
