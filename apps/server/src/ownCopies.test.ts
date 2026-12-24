import { classifyIncludes } from '@squirrelcade/core';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INCLUDE_OF } from './collection.js';
import { copies, copyPhotos, pendingPurchases, platforms } from './db/schema.js';
import { HEADER, seedCatalogs, setUp, testApp } from './test-helpers.js';

let g: Awaited<ReturnType<typeof testApp>>;
let cookies: Record<string, string>;
beforeEach(async () => {
  g = await testApp();
  cookies = await setUp(g);
  // One game of five may go without holding an update (these tests drop one at a time).
  g.settings.update({ 'collection.maxRemovalPercent': 50 });
});
afterEach(async () => {
  await g.cleanup();
});

type Copy = { id: number; key: string; title: string; completeness: string; source: string; valueCents: number | null; costCents: number | null; datePurchased: string | null; missingSince: string | null };
const row = (id: string, title: string, label: string, cents: number, inc = 'Item, Box, and Manual', paid = '0') => `${id},"${title}",${label},${cents},"${inc}",,,,${paid},1,2026-01-01,,,,`;
const exportOf = (...rows: string[]) => [HEADER, ...rows].join('\n');
const BASE = [row('1', 'Uncharted', 'Playstation 3', 1000), row('2', 'Journey', 'Playstation 3', 1500), row('3', 'Flower', 'Playstation 3', 900)];
let day = 1;
const update = (...rows: string[]) => g.collection.importText(exportOf(...rows), { source: 'upload', fileName: `collection_202610${String(day++).padStart(2, '0')}.csv` });
const items = (q = '') => g.collection.items({ q, all: true }).items as unknown as Copy[];
/** A copy as it's stored. */
const stored = (id: number) => g.db.select().from(copies).where(eq(copies.id, id)).get()!;
const add = (payload: Record<string, unknown>, who = cookies) => g.app.inject({ method: 'POST', url: '/api/v1/collection/copies', cookies: who, payload });
const edit = (id: number, payload: Record<string, unknown>) => g.app.inject({ method: 'PUT', url: `/api/v1/collection/copies/${id}`, cookies, payload });
const remove = (id: number, reason: string) => g.app.inject({ method: 'POST', url: `/api/v1/collection/copies/${id}/remove`, cookies, payload: { reason } });
const send = async () => (await g.app.inject({ url: '/api/v1/send/pricecharting', cookies })).json() as { toSend: { id: number; line: string; conditionReadThere: boolean }[]; waiting: { id: number }[]; toRemove: { id: number; title: string }[]; text: string };

describe('copies of Squirrelcade\'s own', () => {
  it('adds a game by hand on a new install, with no export and no catalog yet (Add a game, 0.60.0)', async () => {
    // A console nothing was imported for: created when its first game is added.
    const first = await add({ platformKey: 'sega-saturn', title: 'Panzer Dragoon Saga', completeness: 'complete', costCents: 25000, notes: 'From a garage sale' });
    expect(first.statusCode).toBe(201);
    expect(first.json().copy).toMatchObject({ title: 'Panzer Dragoon Saga', costCents: 25000, notes: 'From a garage sale' });
    const summary = (await g.app.inject({ url: '/api/v1/collection/summary', cookies })).json();
    expect(summary).toMatchObject({ currentImport: null, totals: { copies: 1 } });
    expect((await add({ platformKey: 'not-a-console', title: 'X', completeness: 'complete' })).statusCode).toBe(400);
  });

  it('suggests titles for a console from the collection and its catalog, words matching at their start', async () => {
    seedCatalogs(g, { owned: [['1', 'Uncharted', 'Playstation 3']], catalogs: { 'playstation-3': ['Uncharted 2: Among Thieves', 'Uncharted 3', 'Journey', 'Flower'] } });
    const suggest = async (q: string, platform = 'playstation-3') =>
      (await g.app.inject({ url: `/api/v1/collection/add/suggest?platform=${platform}&q=${encodeURIComponent(q)}`, cookies })).json().suggestions as { title: string; sources: string[]; owned: number }[];
    const unch = await suggest('uncha');
    expect(unch.map((x) => x.title)).toEqual(['Uncharted', 'Uncharted 3', 'Uncharted 2: Among Thieves']);
    expect(unch[0]).toMatchObject({ owned: 1, sources: expect.arrayContaining(['collection']) });
    expect((await suggest('among thi')).map((x) => x.title)).toEqual(['Uncharted 2: Among Thieves']);
    expect(await suggest('ourney')).toEqual([]);
    expect(await suggest('')).toEqual([]);
  });

  it('keeps the PriceCharting products the extension found for a copy with no ID, until one is picked (D258)', async () => {
    update(...BASE);
    const fresh = (await add({ platformKey: 'playstation-3', title: 'Puppeteer', completeness: 'item-box' })).json().copy;
    const other = (await add({ platformKey: 'playstation-3', title: 'Tokyo Jungle', completeness: 'complete' })).json().copy;
    const known = (await add({ platformKey: 'playstation-3', title: 'Uncharted', completeness: 'complete' })).json().copy;
    const get = async () => (await g.app.inject({ url: '/api/v1/send/pricecharting/suggestions', cookies })).json() as { wanted: { id: number; title: string; platform: string }[]; suggestions: Record<string, { candidates: { pcId: string; title: string; console: string }[] }> };
    const put = (id: number, candidates: unknown) => g.app.inject({ method: 'PUT', url: `/api/v1/send/pricecharting/${id}/suggestions`, cookies, payload: { candidates } });
    // Only the copies with no ID are wanted: Uncharted has its product from the export.
    expect((await get()).wanted.map((w) => w.title).sort()).toEqual(['Puppeteer', 'Tokyo Jungle']);
    expect((await put(fresh.id, 'x')).statusCode).toBe(400);
    expect((await put(known.id, [])).statusCode).toBe(404);
    // At most three, each with a real ID, none twice.
    const found = [{ pcId: '45678', title: 'Puppeteer', console: 'Playstation 3' }, { pcId: 'abc', title: 'Bad' }, { pcId: '45678', title: 'Again' }, { pcId: '2', title: 'B' }, { pcId: '3', title: 'C' }, { pcId: '4', title: 'D' }];
    expect((await put(fresh.id, found)).json()).toEqual({ ok: true });
    // Nothing fit the other: kept as searched, so it isn't asked for again.
    await put(other.id, []);
    let now = await get();
    expect(now.wanted).toEqual([]);
    expect(now.suggestions[fresh.id]!.candidates.map((c) => c.pcId)).toEqual(['45678', '2', '3']);
    expect(now.suggestions[other.id]!.candidates).toEqual([]);
    // Taken back, it can be searched once more.
    await g.app.inject({ method: 'DELETE', url: `/api/v1/send/pricecharting/${other.id}/suggestions`, cookies });
    expect((await get()).wanted.map((w) => w.title)).toEqual(['Tokyo Jungle']);
    // Picking one is the same as pasting its ID, and the suggestion goes.
    await g.app.inject({ method: 'PUT', url: `/api/v1/send/pricecharting/${fresh.id}/product`, cookies, payload: { pcId: '45678' } });
    now = await get();
    expect(now.suggestions[fresh.id]).toBeUndefined();
    expect((await send()).toSend.find((c) => c.id === fresh.id)).toMatchObject({ pcId: '45678' });
  });

  it('writes each condition the way PriceCharting does, so it reads back the same', () => {
    for (const [completeness, include] of Object.entries(INCLUDE_OF)) expect(classifyIncludes(include).completeness).toBe(completeness);
  });

  it('adds a copy that counts at once, sharing the product (and its value) of a copy from an export', async () => {
    update(...BASE);
    const res = await add({ platformKey: 'playstation-3', title: 'Uncharted', completeness: 'complete', costCents: 500, datePurchased: '2026-09-20', notes: 'Second copy' });
    expect(res.statusCode).toBe(201);
    expect(res.json().copy).toMatchObject({ title: 'Uncharted', completeness: 'complete', condition: 'Complete in box', costCents: 500, datePurchased: '2026-09-20', notes: 'Second copy', source: 'squirrelcade', sentAt: null });
    const uncharted = items('Uncharted');
    expect(uncharted).toHaveLength(2);
    expect(new Set(uncharted.map((c) => c.valueCents))).toEqual(new Set([1000]));
    // A game no export has: a product of Squirrelcade's own, no value yet.
    const puppeteer = (await add({ platformKey: 'playstation-3', title: 'Puppeteer', completeness: 'sealed' })).json().copy;
    expect(items('Puppeteer')).toMatchObject([{ id: puppeteer.id, valueCents: null, completeness: 'sealed' }]);
    expect((await g.app.inject({ url: '/api/v1/collection/summary', cookies })).json().totals).toMatchObject({ games: 4, copies: 5 });
    // What isn't valid is refused.
    for (const bad of [
      { platformKey: 'nope', title: 'X', completeness: 'loose' },
      { platformKey: 'playstation-3', title: ' ', completeness: 'loose' },
      { platformKey: 'playstation-3', title: 'X', completeness: 'mint' },
      { platformKey: 'playstation-3', title: 'X', completeness: 'loose', costCents: -1 },
      { platformKey: 'playstation-3', title: 'X', completeness: 'loose', datePurchased: 'yesterday' },
    ]) {
      expect((await add(bad)).statusCode).toBe(400);
    }
  });

  it('keeps the store a copy was bought from, which can be changed and cleared', async () => {
    const game = { platformKey: 'playstation-3', title: 'Puppeteer', completeness: 'complete' };
    const added = await add({ ...game, store: '  Corner Games ' });
    expect(added.statusCode).toBe(201);
    const { id } = added.json().copy as Copy;
    expect(added.json().copy).toMatchObject({ store: 'Corner Games' });
    expect(stored(id).store).toBe('Corner Games');
    // A change to something else leaves it.
    expect((await edit(id, { notes: 'x' })).json().copy).toMatchObject({ store: 'Corner Games', notes: 'x' });
    expect((await edit(id, { store: 'Flea market' })).json().copy).toMatchObject({ store: 'Flea market' });
    for (const store of [5, 'x'.repeat(201)]) {
      expect((await edit(id, { store })).statusCode).toBe(400);
      expect((await add({ ...game, store })).statusCode).toBe(400);
    }
    expect(stored(id).store).toBe('Flea market');
    for (const empty of ['', null]) {
      await edit(id, { store: 'Flea market' });
      expect((await edit(id, { store: empty })).json().copy).toMatchObject({ store: null });
      expect(stored(id).store).toBeNull();
    }
    // One added without a store has none.
    expect((await add(game)).json().copy).toMatchObject({ store: null });
  });

  it('gives the store out wherever it gives the day bought', async () => {
    const game = { platformKey: 'playstation-3', title: 'Puppeteer', completeness: 'complete' };
    await add({ ...game, datePurchased: '2026-04-02', store: 'Corner Games' });
    const get = async (url: string) => (await g.app.inject({ url: `/api/v1${url}`, cookies })).json();
    const bought = { title: 'Puppeteer', datePurchased: '2026-04-02', store: 'Corner Games' };
    expect((await get('/game?platform=playstation-3&title=Puppeteer')).copies).toMatchObject([bought]);
    expect((await get('/collection/recent?days=3650')).items).toContainEqual(expect.objectContaining(bought));
    expect((await get('/collection/improve')).items).toContainEqual(expect.objectContaining(bought));
    const csv = (await g.app.inject({ url: '/api/v1/collection/export', cookies })).body;
    const [head, ...lines] = csv.split(/\r?\n/).map((l) => l.split(','));
    expect(head!.at(-1)).toBe('Bought from');
    const row = lines.find((l) => l[0] === 'Puppeteer')!;
    expect([row[head!.indexOf('Bought')], row.at(-1)]).toEqual(['2026-04-02', 'Corner Games']);
  });

  it("keeps the owner's changes to a copy from an export, and the export still finds it", async () => {
    update(...BASE);
    const journey = items('Journey')[0]!;
    const changed = await edit(journey.id, { completeness: 'item-box', costCents: 1200, datePurchased: '2020-05-01', store: 'Corner Games' });
    expect(changed.json().copy).toMatchObject({ completeness: 'item-box', costCents: 1200, datePurchased: '2020-05-01', store: 'Corner Games' });
    // PriceCharting still has it complete, with no price paid: the same copy, the owner's condition, price and store kept, its new value taken.
    const outcome = update(row('1', 'Uncharted', 'Playstation 3', 1000), row('2', 'Journey', 'Playstation 3', 1700), row('3', 'Flower', 'Playstation 3', 900));
    expect(outcome.report.copies).toEqual({ matched: 3, added: 0, missing: 0, gone: 0 });
    expect(items('Journey')).toMatchObject([{ id: journey.id, completeness: 'item-box', costCents: 1200, datePurchased: '2020-05-01', valueCents: 1700 }]);
    expect(stored(journey.id).store).toBe('Corner Games');
    expect((await edit(999, { notes: 'x' })).statusCode).toBe(404);
    expect((await edit(journey.id, { completeness: 'mint' })).statusCode).toBe(400);
  });

  it('renames one copy: what the owner recorded stays, and it takes the new game\'s product and value', async () => {
    update(...BASE);
    const own = { platformKey: 'playstation-3', completeness: 'complete', costCents: 2500, datePurchased: '2026-05-01', notes: 'From a friend' };
    const first = (await add({ ...own, title: 'Journey Standard Edition [EU Import]' })).json().copy as Copy;
    const second = (await add({ ...own, title: 'Journey Standard Edition [EU Import]' })).json().copy as Copy;
    expect((await g.app.inject({ method: 'PUT', url: '/api/v1/copy', cookies, payload: { key: first.key, location: 'Shelf 2' } })).statusCode).toBe(200);
    g.db.insert(copyPhotos).values({ copyKey: first.key, productId: stored(first.id).productId, mime: 'image/jpeg', bytes: 1, data: Buffer.from([1]), createdAt: '2026-05-01T10:00:00.000Z' }).run();
    const before = stored(second.id);

    expect((await edit(first.id, { title: '  Journey ' })).statusCode).toBe(200);
    expect(stored(first.id)).toMatchObject({ key: first.key, title: 'Journey', productId: '2', valueCents: 1500, completeness: 'complete', costCents: 2500, datePurchased: '2026-05-01', notes: 'From a friend' });
    // Its details and photo are still found, under the new product.
    expect((await g.app.inject({ url: `/api/v1/copy?key=${encodeURIComponent(first.key)}`, cookies })).body).toContain('Shelf 2');
    expect(g.db.select().from(copyPhotos).all()).toMatchObject([{ copyKey: first.key, productId: '2' }]);
    // The other copy of the same game is as it was.
    expect(stored(second.id)).toEqual(before);
  });

  it('drops the old value when a renamed copy\'s new game has none, and refuses an empty title or an unknown region', async () => {
    update(...BASE);
    const flower = items('Flower')[0]!;
    expect((await edit(flower.id, { title: '  ' })).statusCode).toBe(400);
    expect((await edit(flower.id, { region: 'moon' })).statusCode).toBe(400);
    expect(stored(flower.id)).toMatchObject({ title: 'Flower', productId: '3', valueCents: 900 });
    await edit(flower.id, { title: 'Folklore' });
    expect(stored(flower.id)).toMatchObject({ title: 'Folklore', valueCents: null });
    expect(stored(flower.id).productId).toMatch(/^g-/);
  });

  it('matches a renamed copy to the console\'s catalog', async () => {
    seedCatalogs(g, { owned: [['1', 'Uncharted', 'Playstation 3']], catalogs: { 'playstation-3': ['Uncharted', 'Journey'] } });
    const copy = (await add({ platformKey: 'playstation-3', title: 'Jurney Standard [EU Import]', completeness: 'complete' })).json().copy as Copy;
    const status = async () => (await g.app.inject({ url: '/api/v1/catalogs/playstation-3?q=journey', cookies })).json().entries[0].status;
    expect(await status()).toBe('missing');
    await edit(copy.id, { title: 'Journey' });
    expect(await status()).toBe('owned');
  });

  it('gives a copy another region, with its console label, and leaves the rest alone', async () => {
    const copy = (await add({ platformKey: 'nintendo-switch', title: 'SOMA', completeness: 'sealed', costCents: 3000 })).json().copy as Copy;
    expect(stored(copy.id).region).toBe('north-america');
    expect((await edit(copy.id, { region: 'europe' })).statusCode).toBe(200);
    expect(stored(copy.id)).toMatchObject({ key: copy.key, title: 'SOMA', region: 'europe', consoleLabel: 'PAL Nintendo Switch', completeness: 'sealed', costCents: 3000 });
  });

  it('moves a copy to a regional console nothing is filed on yet', async () => {
    const copy = (await add({ platformKey: 'nintendo-entertainment-system', title: 'Obake no Q Tarou', completeness: 'loose', costCents: 500 })).json().copy as Copy;
    const famicom = () => g.db.select().from(platforms).where(eq(platforms.key, 'famicom')).all();
    expect(famicom()).toEqual([]);
    expect((await edit(copy.id, { platformKey: 'not-a-console' })).statusCode).toBe(400);
    expect((await edit(copy.id, { platformKey: 'famicom', region: 'japan' })).statusCode).toBe(200);
    const [there, ...more] = famicom();
    expect(more).toEqual([]);
    expect(stored(copy.id)).toMatchObject({ key: copy.key, platformId: there!.id, title: 'Obake no Q Tarou', region: 'japan', consoleLabel: 'Famicom', completeness: 'loose', costCents: 500 });
  });

  it('keeps a new name through later PriceCharting imports, without another copy', async () => {
    update(...BASE);
    const flower = items().find((c) => c.title === 'Flower')!;
    await edit(flower.id, { title: 'Folklore' });
    // The file still says Flower, now worth more: that price isn't Folklore's.
    update(BASE[0]!, BASE[1]!, row('3', 'Flower', 'Playstation 3', 5000));
    expect(items().map((c) => c.title).sort()).toEqual(['Folklore', 'Journey', 'Uncharted']);
    expect(items().find((c) => c.id === flower.id)).toMatchObject({ title: 'Folklore', valueCents: null, missingSince: null });
    // The name fixed on PriceCharting too: still the one copy, now with its own price.
    update(BASE[0]!, BASE[1]!, row('9', 'Folklore', 'Playstation 3', 4000));
    expect(items()).toHaveLength(3);
    expect(items().find((c) => c.id === flower.id)).toMatchObject({ title: 'Folklore', valueCents: 4000, missingSince: null });
  });

  it('keeps a new region through later PriceCharting imports, without another copy', async () => {
    update(...BASE);
    const flower = items().find((c) => c.title === 'Flower')!;
    await edit(flower.id, { region: 'europe' });
    update(BASE[0]!, BASE[1]!, row('3', 'Flower', 'Playstation 3', 5000));
    expect(items()).toHaveLength(3);
    expect(stored(flower.id)).toMatchObject({ title: 'Flower', region: 'europe', consoleLabel: 'PAL Playstation 3', missingSince: null });
    expect(stored(flower.id).valueCents).not.toBe(5000);
  });

  it('knows a copy sent to PriceCharting and then renamed when the export lists it by its old name', async () => {
    update(...BASE);
    const copy = (await add({ platformKey: 'playstation-3', title: 'Folklor', completeness: 'complete', costCents: 1500 })).json().copy as Copy;
    await g.app.inject({ method: 'POST', url: '/api/v1/send/pricecharting/sent', cookies, payload: { ids: [copy.id] } });
    await edit(copy.id, { title: 'Folklore' });
    for (let i = 0; i < 2; i++) {
      update(...BASE, row('4', 'Folklor', 'Playstation 3', 4000));
      expect(items().map((c) => c.title).sort()).toEqual(['Flower', 'Folklore', 'Journey', 'Uncharted']);
      expect(stored(copy.id)).toMatchObject({ title: 'Folklore', costCents: 1500, missingSince: null });
    }
  });

  it('keeps a renamed copy that was removed from coming back', async () => {
    update(...BASE);
    const flower = items().find((c) => c.title === 'Flower')!;
    await edit(flower.id, { title: 'Folklore' });
    await remove(flower.id, 'sold');
    update(...BASE);
    expect(items().map((c) => c.title).sort()).toEqual(['Journey', 'Uncharted']);
  });

  it('moves one copy to another console: its photos, price, date, condition and notes stay', async () => {
    update(...BASE);
    const own = { platformKey: 'nintendo-entertainment-system', title: 'Star Rally', completeness: 'loose', costCents: 700, datePurchased: '2026-05-01', notes: 'Label is worn' };
    const first = (await add(own)).json().copy as Copy;
    const second = (await add(own)).json().copy as Copy;
    g.db.insert(copyPhotos).values({ copyKey: first.key, productId: stored(first.id).productId, mime: 'image/jpeg', bytes: 1, data: Buffer.from([1]), createdAt: '2026-05-01T10:00:00.000Z' }).run();
    const was = stored(first.id);
    const other = stored(second.id);

    expect((await edit(first.id, { platformKey: 'moon-console' })).statusCode).toBe(400);
    expect(stored(first.id)).toEqual(was);

    expect((await edit(first.id, { platformKey: 'famicom' })).statusCode).toBe(200);
    const now = stored(first.id);
    expect(now).toMatchObject({ key: first.key, title: 'Star Rally', consoleLabel: 'Famicom', region: 'japan', completeness: 'loose', costCents: 700, datePurchased: '2026-05-01', notes: 'Label is worn' });
    expect(now.platformId).not.toBe(was.platformId);
    expect(now.productId).not.toBe(was.productId);
    expect(g.db.select().from(copyPhotos).all()).toMatchObject([{ copyKey: first.key, productId: now.productId }]);
    // The other copy stays where it was.
    expect(stored(second.id)).toEqual(other);
  });

  // The second start is a copy that was already Japanese when it was filed on the wrong console.
  it.each(['north-america', 'japan'])('keeps a copy on its new console through later PriceCharting imports, without another copy (was %s)', async (region) => {
    update(...BASE, row('4', 'Star Rally', 'NES', 900));
    const copy = items().find((c) => c.title === 'Star Rally')!;
    g.db.update(copies).set({ region }).where(eq(copies.id, copy.id)).run();
    await edit(copy.id, { platformKey: 'famicom', notes: 'Label is worn' });
    const moved = stored(copy.id);
    // The file still lists it on the old console, now worth more: that price isn't the Famicom game's.
    for (let i = 0; i < 2; i++) {
      update(...BASE, row('4', 'Star Rally', 'NES', 5000));
      expect(items()).toHaveLength(4);
      expect(stored(copy.id)).toMatchObject({ consoleLabel: 'Famicom', platformId: moved.platformId, region: 'japan', productId: moved.productId, valueCents: null, notes: 'Label is worn', missingSince: null });
    }
    // The console fixed on PriceCharting too: still the one copy, now with its own price.
    for (let i = 0; i < 2; i++) {
      update(...BASE, row('9', 'Star Rally', 'Famicom', 4000));
      expect(items()).toHaveLength(4);
      expect(stored(copy.id)).toMatchObject({ consoleLabel: 'Famicom', platformId: moved.platformId, region: 'japan', valueCents: 4000, notes: 'Label is worn', missingSince: null });
    }
  });

  it('knows a copy sent to PriceCharting and then moved when the export lists it on its old console', async () => {
    update(...BASE);
    const copy = (await add({ platformKey: 'nintendo-entertainment-system', title: 'Star Rally', completeness: 'loose', costCents: 700 })).json().copy as Copy;
    await g.app.inject({ method: 'POST', url: '/api/v1/send/pricecharting/sent', cookies, payload: { ids: [copy.id] } });
    await edit(copy.id, { platformKey: 'famicom' });
    const moved = stored(copy.id);
    for (const [id, label] of [['4', 'NES'], ['4', 'NES'], ['9', 'Famicom'], ['9', 'Famicom']] as const) {
      update(...BASE, row(id, 'Star Rally', label, 4000, 'Item only'));
      expect(items()).toHaveLength(4);
      expect(stored(copy.id)).toMatchObject({ consoleLabel: 'Famicom', platformId: moved.platformId, region: 'japan', completeness: 'loose', costCents: 700, missingSince: null });
    }
  });

  it('matches a moved copy to its new console\'s catalog', async () => {
    seedCatalogs(g, { owned: [['1', 'Uncharted', 'NES'], ['2', 'Journey', 'Famicom']], catalogs: { 'nintendo-entertainment-system': ['Star Rally'], famicom: ['Star Rally'] } });
    const copy = (await add({ platformKey: 'nintendo-entertainment-system', title: 'Star Rally', completeness: 'loose' })).json().copy as Copy;
    const status = async (key: string) => (await g.app.inject({ url: `/api/v1/catalogs/${key}?q=star`, cookies })).json().entries[0].status;
    expect([await status('nintendo-entertainment-system'), await status('famicom')]).toEqual(['owned', 'missing']);
    await edit(copy.id, { platformKey: 'famicom' });
    expect([await status('nintendo-entertainment-system'), await status('famicom')]).toEqual(['missing', 'owned']);
  });

  it('says whether Squirrelcade and the last export agree, and counts each kind of difference', async () => {
    const send = async () => (await g.app.inject({ url: '/api/v1/send/pricecharting', cookies })).json().agreement;
    expect(await send()).toBeNull();
    await update(...BASE);
    expect(await send()).toMatchObject({ both: 3, toSend: 0, sentAfter: 0, sentMissing: 0, toRemove: 0, left: 0, agree: true });
    const copy = (await add({ platformKey: 'playstation-3', title: 'Puppeteer', completeness: 'item-box' })).json().copy;
    expect(await send()).toMatchObject({ both: 3, toSend: 1, agree: false });
    await g.app.inject({ method: 'POST', url: '/api/v1/send/pricecharting/sent', cookies, payload: { ids: [copy.id] } });
    expect(await send()).toMatchObject({ toSend: 0, sentAfter: 1, sentMissing: 0, agree: false });
  });

  it("sends copies whose PriceCharting product is known as a CSV with their details, the rest as the paste list", async () => {
    update(...BASE);
    // Sold since: its product is still known, from that export.
    const flower = items('Flower')[0]!;
    await remove(flower.id, 'sold');
    const second = (await add({ platformKey: 'playstation-3', title: 'Uncharted', completeness: 'complete', costCents: 1997, datePurchased: '2026-10-02', notes: 'From the flea market, "mint", sealed manual' })).json().copy;
    const again = (await add({ platformKey: 'playstation-3', title: 'Flower', completeness: 'sealed' })).json().copy;
    const fresh = (await add({ platformKey: 'playstation-3', title: 'Puppeteer', completeness: 'item-box', costCents: 800 })).json().copy;
    const list = (await g.app.inject({ url: '/api/v1/send/pricecharting', cookies })).json();
    expect(list.toSend.map((c: { title: string; pcId: string | null }) => [c.title, c.pcId])).toEqual([
      ['Uncharted', '1'],
      ['Flower', '3'],
      ['Puppeteer', null],
    ]);
    // The paste list has only the game PriceCharting has to find by its title.
    expect(list.text).toBe('Puppeteer Playstation 3');
    const csv = await g.app.inject({ url: '/api/v1/send/pricecharting.csv', cookies });
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toMatch(/attachment; filename="squirrelcade-for-pricecharting-\d{4}-\d{2}-\d{2}\.csv"/);
    expect(csv.body).toBe(
      'id,condition-id,quantity,cost-basis-in-pennies,date-purchased,notes,grading-company,grading-cert-id,folder\r\n1,3,1,1997,2026-10-02,"From the flea market, ""mint"", sealed manual",,,\r\n3,2,1,,,,,,\r\n',
    );
    // A folder for every row, when one is given (D151).
    const foldered = (await g.app.inject({ url: `/api/v1/send/pricecharting.csv?folder=${encodeURIComponent('Flea market, Oct')}`, cookies })).body;
    expect(foldered.split('\r\n')[2]).toBe('3,2,1,,,,,,"Flea market, Oct"');
    // Given its PriceCharting ID, Puppeteer moves to the CSV, with what was paid and its condition (item and box: 8).
    expect((await g.app.inject({ method: 'PUT', url: `/api/v1/send/pricecharting/${fresh.id}/product`, cookies, payload: { pcId: 'abc' } })).statusCode).toBe(400);
    expect((await g.app.inject({ method: 'PUT', url: `/api/v1/send/pricecharting/${fresh.id}/product`, cookies, payload: { pcId: '45678' } })).json()).toEqual({ ok: true });
    let after = (await g.app.inject({ url: '/api/v1/send/pricecharting', cookies })).json();
    expect(after.text).toBe('');
    // No export of the owner's has that ID and reading PriceCharting's pages is off, so nothing here can name it: the
    // check says so plainly, and the copy stays in the CSV unless the owner unticks it (the owner, 2026-11-12).
    const mine = (l: { toSend: { id: number }[] }) => l.toSend.find((c) => c.id === fresh.id);
    expect(mine(after)).toMatchObject({ pcId: '45678', check: 'flagged', verdict: 'unknown', lookup: 'off', inCsv: true, pcTitle: null, why: [expect.stringContaining("can't check it")] });
    expect(after.csv).toContain('45678,8,1,800,,');
    // Unticked in the check: the CSV has only the copies left ticked.
    const ticked = (await g.app.inject({ url: `/api/v1/send/pricecharting.csv?ids=${second.id},${again.id}`, cookies })).body;
    expect(ticked).not.toContain('45678');
    expect(ticked).toContain('\r\n1,3,1,1997,');
    // Settings > Collection > Sending to PriceCharting can leave the ones that don't match out until they're ticked (or,
    // as before, said to be right).
    g.settings.update({ 'collection.pcMismatchRows': 'out' });
    after = (await g.app.inject({ url: '/api/v1/send/pricecharting', cookies })).json();
    expect(mine(after)).toMatchObject({ inCsv: false });
    expect(after.csv).not.toContain('45678');
    expect((await g.app.inject({ method: 'POST', url: `/api/v1/send/pricecharting/${fresh.id}/confirm`, cookies })).json()).toEqual({ ok: true });
    after = (await g.app.inject({ url: '/api/v1/send/pricecharting', cookies })).json();
    expect(mine(after)).toMatchObject({ check: 'confirmed', inCsv: true });
    expect(after.csv).toContain('45678,8,1,800,,');
    g.settings.update({ 'collection.pcMismatchRows': 'in' });
    // The ones an export vouches for are fine as they are.
    expect(after.toSend.find((c: { id: number }) => c.id === second.id)).toMatchObject({ check: 'ok', verdict: 'match', lookup: 'export', why: [], pcName: 'Uncharted (Playstation 3)', pcTitle: 'Uncharted', pcConsole: 'Playstation 3' });
    // With the value of the game in its condition from the export, for the check's Paid and Value columns.
    expect(after.toSend.find((c: { id: number }) => c.id === second.id)).toMatchObject({ costCents: 1997, valueCents: 1000 });
    // A graded copy goes with who graded it and its certificate; grading on a copy that isn't graded doesn't go.
    expect((await edit(fresh.id, { completeness: 'graded', gradingCompany: 'WATA', gradingCertId: '123456-001' })).statusCode).toBe(200);
    expect((await edit(again.id, { gradingCompany: 'PSA' })).statusCode).toBe(200);
    expect((await edit(again.id, { gradingCertId: 'x'.repeat(41) })).statusCode).toBe(400);
    const graded = (await g.app.inject({ url: '/api/v1/send/pricecharting', cookies })).json().csv as string;
    expect(graded).toContain('45678,5,1,800,,,WATA,123456-001,');
    expect(graded).toContain('3,2,1,,,,,,');
    // Once sent, a copy can't be given another id; an export copy never.
    await g.app.inject({ method: 'POST', url: '/api/v1/send/pricecharting/sent', cookies, payload: { ids: [second.id, again.id, fresh.id] } });
    expect((await g.app.inject({ method: 'PUT', url: `/api/v1/send/pricecharting/${fresh.id}/product`, cookies, payload: { pcId: '1' } })).statusCode).toBe(404);
    expect((await g.app.inject({ method: 'PUT', url: `/api/v1/send/pricecharting/${items('Journey')[0]!.id}/product`, cookies, payload: { pcId: '1' } })).statusCode).toBe(404);
    // The export that has them (with PriceCharting's own price paid, from the CSV) matches them; what was paid here stays.
    const outcome = update(row('1', 'Uncharted', 'Playstation 3', 1000), row('1', 'Uncharted', 'Playstation 3', 1000, 'Item, Box, and Manual', '19.97'), BASE[1]!, row('3', 'Flower', 'Playstation 3', 2500, 'New'), row('45678', 'Puppeteer', 'Playstation 3', 1100, 'Item and Box'));
    expect(outcome.report.copies).toMatchObject({ added: 0 });
    expect(items('Puppeteer')).toMatchObject([{ id: fresh.id, source: 'pricecharting', costCents: 800, valueCents: 1100 }]);
  });

  it("checks a pasted PriceCharting ID against the owner's exports, and lets a mistake be changed or taken back (D187)", async () => {
    update(...BASE);
    const copy = (await add({ platformKey: 'playstation-3', title: 'Puppeteer', completeness: 'complete' })).json().copy;
    const put = (pcId: string, pasted = '') => g.app.inject({ method: 'PUT', url: `/api/v1/send/pricecharting/${copy.id}/product`, cookies, payload: { pcId, pasted } });
    const mine = async () => (await send()).toSend.find((c) => c.id === copy.id) as unknown as { pcId: string | null; check: string | null; why: string[] };
    // Another game's ID (a misread): Flower's, which the export knows.
    expect((await put('3')).statusCode).toBe(200);
    expect(await mine()).toMatchObject({ pcId: '3', check: 'flagged', verdict: 'mismatch', pcTitle: 'Flower', pcConsole: 'Playstation 3', why: ['PriceCharting calls it "Flower"'] });
    // Flagged at the top of the check, in the CSV unless unticked.
    expect((await g.app.inject({ url: '/api/v1/send/pricecharting.csv', cookies })).body).toMatch(/\r\n3,/);
    expect((await g.app.inject({ url: '/api/v1/send/pricecharting.csv?ids=', cookies })).body).not.toMatch(/\r\n3,/);
    // Changed: another ID; the pasted Item Details' UPC is checked against the game's barcode.
    await g.app.inject({ method: 'POST', url: '/api/v1/barcodes', cookies, payload: { code: '711719000001', platformKey: 'playstation-3', title: 'Puppeteer' } });
    expect((await put('77777', 'Genre: Platformer\nUPC: 711719999999\nPriceCharting ID: 77777')).statusCode).toBe(200);
    expect((await mine()).why).toEqual(['Another barcode: PriceCharting\'s 711719999999, this game\'s 711719000001']);
    // The game's own barcode in what was pasted vouches for an ID no export has.
    expect((await put('77778', 'UPC: 711719000001\nPriceCharting ID: 77778')).statusCode).toBe(200);
    expect(await mine()).toMatchObject({ check: 'ok', why: [] });
    // Taken back: no ID, by title again.
    expect((await put('')).statusCode).toBe(200);
    expect(await mine()).toMatchObject({ pcId: null, check: null });
    expect((await send()).text).toContain('Puppeteer');
  });

  it("adds a copy on a console you don't collect with PriceCharting's name for it, so it can go there (D188)", async () => {
    update(...BASE);
    // A Super Rare Games release scanned as the PAL Switch's: no catalog, no copies on it yet.
    const made = await add({ platformKey: 'nintendo-switch-pal', title: 'Cosmic Star Heroine', completeness: 'complete' });
    expect(made.statusCode).toBe(201);
    expect(items('Cosmic Star Heroine')).toMatchObject([{ platformKey: 'nintendo-switch-pal', consoleLabel: 'PAL Nintendo Switch', region: 'europe' }]);
    // To PriceCharting by title, under its name there.
    expect((await send()).text).toContain('Cosmic Star Heroine PAL Nintendo Switch CIB');
    // A named one keeps its own name there.
    await add({ platformKey: 'super-famicom', title: 'Rudra no Hihou', completeness: 'loose' });
    expect(items('Rudra no Hihou')).toMatchObject([{ consoleLabel: 'Super Famicom', region: 'japan' }]);
  });

  it('gives each copy to send the barcode Squirrelcade knows for its game on its console (D154)', async () => {
    update(...BASE);
    const saveBarcode = (code: string, platformKey: string, title: string) => g.app.inject({ method: 'POST', url: '/api/v1/barcodes', cookies, payload: { code, platformKey, title } });
    const puppeteer = (await add({ platformKey: 'playstation-3', title: 'Puppeteer', completeness: 'complete' })).json().copy;
    const tearaway = (await add({ platformKey: 'playstation-3', title: 'Tearaway', completeness: 'loose' })).json().copy;
    const saturn = (await add({ platformKey: 'sega-saturn', title: 'Tearaway', completeness: 'loose' })).json().copy;
    const uncharted = (await add({ platformKey: 'playstation-3', title: 'Uncharted', completeness: 'sealed' })).json().copy;
    expect((await send()).toSend.every((c) => (c as { barcode?: unknown }).barcode === null)).toBe(true);
    // Saved as the scan named them: the game's title in another case, and with the zero some phones add in front.
    expect((await saveBarcode('0711719000017', 'playstation-3', 'PUPPETEER')).statusCode).toBe(200);
    // Tearaway's barcode is the Saturn one: the PlayStation 3 copy has none.
    expect((await saveBarcode('045496590036', 'sega-saturn', 'Tearaway')).statusCode).toBe(200);
    expect((await saveBarcode('711719541028', 'playstation-3', 'Uncharted')).statusCode).toBe(200);
    const list = (await g.app.inject({ url: '/api/v1/send/pricecharting', cookies })).json() as { toSend: { id: number; pcId: string | null; barcode: string | null }[] };
    expect(list.toSend.map((c) => [c.id, c.pcId, c.barcode])).toEqual([
      [puppeteer.id, null, '711719000017'],
      [tearaway.id, null, null],
      [saturn.id, null, '045496590036'],
      // Its product is known from the export already: it goes in the CSV, and the barcode comes along.
      [uncharted.id, '1', '711719541028'],
    ]);
  });

  it('lists the copies to add to PriceCharting, and the export that has them takes them over', async () => {
    update(...BASE);
    const complete = (await add({ platformKey: 'playstation-3', title: 'Puppeteer', completeness: 'complete', costCents: 2500 })).json().copy;
    const boxed = (await add({ platformKey: 'playstation-3', title: 'Tearaway', completeness: 'item-box' })).json().copy;
    const list = await send();
    expect(list.toSend.map((c) => c.line)).toEqual(['Puppeteer Playstation 3 CIB', 'Tearaway Playstation 3']);
    expect(list.toSend.map((c) => c.conditionReadThere)).toEqual([true, false]);
    expect(list.text).toBe('Puppeteer Playstation 3 CIB\nTearaway Playstation 3');
    // Pasted: they wait for the export that has them.
    expect((await g.app.inject({ method: 'POST', url: '/api/v1/send/pricecharting/sent', cookies, payload: { ids: [complete.id, boxed.id] } })).json()).toEqual({ marked: 2 });
    expect(await send()).toMatchObject({ toSend: [], waiting: [{ id: complete.id }, { id: boxed.id }], text: '' });
    // PriceCharting read Tearaway as loose: still that copy, its condition kept; Puppeteer gets its value, its price paid kept.
    const outcome = update(...BASE, row('7', 'Puppeteer', 'Playstation 3', 1800), row('8', 'Tearaway', 'Playstation 3', 700, 'Item Only'));
    expect(outcome.report.copies).toEqual({ matched: 5, added: 0, missing: 0, gone: 0 });
    expect(items('Puppeteer')).toMatchObject([{ id: complete.id, source: 'pricecharting', valueCents: 1800, costCents: 2500 }]);
    expect(items('Tearaway')).toMatchObject([{ id: boxed.id, source: 'pricecharting', completeness: 'item-box', valueCents: 700 }]);
    expect(await send()).toMatchObject({ toSend: [], waiting: [] });
    // And the next export finds Tearaway again by what PriceCharting calls it (loose), not as a new copy.
    expect(update(...BASE, row('7', 'Puppeteer', 'Playstation 3', 1800), row('8', 'Tearaway', 'Playstation 3', 700, 'Item Only')).report.copies).toEqual({ matched: 5, added: 0, missing: 0, gone: 0 });
  });

  it('takes out a copy sold here, and lists it to remove on PriceCharting until its export drops it', async () => {
    update(...BASE);
    const flower = items('Flower')[0]!;
    expect((await remove(flower.id, 'sold')).json()).toEqual({ ok: true });
    expect(items('Flower')).toEqual([]);
    expect((await send()).toRemove).toMatchObject([{ id: flower.id, title: 'Flower' }]);
    // The next export still has it (with a new price): it isn't added back.
    expect(update(row('1', 'Uncharted', 'Playstation 3', 1001), BASE[1]!, BASE[2]!).report.copies).toEqual({ matched: 2, added: 0, missing: 0, gone: 0 });
    expect(items('Flower')).toEqual([]);
    expect((await send()).toRemove).toHaveLength(1);
    // Removed on PriceCharting: the next export doesn't have it, and there's nothing left to do.
    update(BASE[0]!, BASE[1]!);
    expect((await send()).toRemove).toEqual([]);
    expect(await g.app.inject({ url: '/api/v1/collection/missing', cookies }).then((r) => r.json())).toEqual([]);
    // Marked done by hand works too.
    const journey = items('Journey')[0]!;
    await remove(journey.id, 'removed');
    expect((await g.app.inject({ method: 'POST', url: '/api/v1/send/pricecharting/removed', cookies, payload: { ids: [journey.id] } })).json()).toEqual({ marked: 1 });
    expect((await send()).toRemove).toEqual([]);
    expect((await remove(journey.id, 'sold')).statusCode).toBe(404);
    expect((await remove(items()[0]!.id, 'lost')).statusCode).toBe(400);
  });

  it('takes back a copy just added, but not one with details kept on it', async () => {
    update(...BASE);
    const mistake = (await add({ platformKey: 'playstation-3', title: 'Rain', completeness: 'loose' })).json().copy;
    expect((await g.app.inject({ method: 'DELETE', url: `/api/v1/purchases/${mistake.id}`, cookies })).json()).toEqual({ removed: true });
    expect(items('Rain')).toEqual([]);
    const kept = (await add({ platformKey: 'playstation-3', title: 'Rain', completeness: 'loose' })).json().copy;
    await g.app.inject({ method: 'PUT', url: '/api/v1/copy', cookies, payload: { key: kept.key, location: 'Shelf A' } });
    expect((await g.app.inject({ method: 'DELETE', url: `/api/v1/purchases/${kept.id}`, cookies })).json()).toEqual({ removed: false });
    // A copy from an export is never undone this way.
    expect((await g.app.inject({ method: 'DELETE', url: `/api/v1/purchases/${items('Journey')[0]!.id}`, cookies })).json()).toEqual({ removed: false });
  });

  it('turns games marked "I bought it" before 0.20.0 into copies, in the condition set for a game just bought', async () => {
    seedCatalogs(g, { owned: [['1', 'Uncharted', 'Playstation 3']], catalogs: { 'playstation-3': ['Uncharted', 'Journey'] } });
    const journey = (await g.app.inject({ url: '/api/v1/catalogs/playstation-3?q=journey', cookies })).json().entries[0];
    g.db.insert(pendingPurchases).values({ entryId: journey.id, createdAt: '2026-09-01T10:00:00.000Z' }).run();
    g.settings.update({ 'collection.boughtCondition': 'sealed' });
    expect(g.collection.startPurchases()).toBe(1);
    expect(g.collection.startPurchases()).toBe(0);
    expect(items('Journey')).toMatchObject([{ completeness: 'sealed', source: 'squirrelcade' }]);
    expect((await g.app.inject({ url: '/api/v1/purchases', cookies })).json()).toMatchObject([{ title: 'Journey', entryId: journey.id, createdAt: '2026-09-01T10:00:00.000Z' }]);
  });

  it('leaves adding and changing copies to the owner', async () => {
    update(...BASE);
    const invite = await g.app.inject({ method: 'POST', url: '/api/v1/invites', payload: { name: 'Sam' }, cookies });
    const joined = await g.app.inject({ method: 'POST', url: `/api/v1${invite.json().path}`, payload: { username: 'sam', password: 'kitchen table' } });
    const viewer = { squirrelcade_session: joined.cookies.find((c: { name: string }) => c.name === 'squirrelcade_session')!.value };
    expect((await add({ platformKey: 'playstation-3', title: 'Rain', completeness: 'loose' }, viewer)).statusCode).toBe(403);
    expect((await g.app.inject({ method: 'PUT', url: `/api/v1/collection/copies/${items()[0]!.id}`, cookies: viewer, payload: { notes: 'x' } })).statusCode).toBe(403);
    expect((await g.app.inject({ url: '/api/v1/send/pricecharting', cookies: viewer })).statusCode).toBe(403);
  });

  it("changes only its own console's catalog matching (a purchase in a store doesn't make every console start over)", async () => {
    update(...BASE, row('4', 'Okami', 'Playstation 2', 1200));
    g.catalogs.syncSource('playstation-3', 'test', [{ title: 'Uncharted' }, { title: 'Journey' }, { title: 'Flower' }, { title: 'Rain' }]);
    g.catalogs.syncSource('playstation-2', 'test', [{ title: 'Okami' }, { title: 'Shadow of the Colossus' }]);
    const id = (key: string) => (g.db.$client.prepare('select id from platforms where key = ?').get(key) as { id: number }).id;
    const [ps2, ps3] = [id('playstation-2'), id('playstation-3')];
    const owned = () => Object.fromEntries((g.catalogs.summary() as { key: string; owned: number }[]).map((p) => [p.key, p.owned]));
    expect(owned()).toMatchObject({ 'playstation-2': 1, 'playstation-3': 3 });
    const before = { ps2: g.collection.consoleRevision(ps2), ps3: g.collection.consoleRevision(ps3), all: g.collection.revision() };
    // Rain bought for the PS3: the PS3's matching starts over (and counts it), the PS2's stays as it was.
    expect((await add({ platformKey: 'playstation-3', title: 'Rain', completeness: 'loose' })).statusCode).toBe(201);
    expect(g.collection.consoleRevision(ps3)).not.toBe(before.ps3);
    expect(g.collection.consoleRevision(ps2)).toBe(before.ps2);
    expect(g.collection.revision()).not.toBe(before.all);
    expect(owned()).toMatchObject({ 'playstation-2': 1, 'playstation-3': 4 });
    // An update can change any console: every one starts over.
    update(...BASE, row('4', 'Okami', 'Playstation 2', 1200), row('5', 'Shadow of the Colossus', 'Playstation 2', 800));
    expect(g.collection.consoleRevision(ps2)).not.toBe(before.ps2);
    expect(owned()).toMatchObject({ 'playstation-2': 2 });
  });
});
