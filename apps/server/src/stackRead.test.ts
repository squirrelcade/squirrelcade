import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { comingItems } from './db/schema.js';
import type { FetchLike } from './igdb.js';
import { seedCatalogs, setUp, testApp } from './test-helpers.js';

let g: Awaited<ReturnType<typeof testApp>>;
let cookies: Record<string, string>;
/** What the stand-in vision model answers. */
let answer = '';
const visionFetch: FetchLike = async () => new Response(JSON.stringify({ choices: [{ message: { content: answer } }] }), { status: 200 });

beforeEach(async () => {
  g = await testApp({ visionFetch });
  cookies = await setUp(g);
  seedCatalogs(g, {
    owned: [['1', 'Okami', 'Wii']],
    catalogs: { wii: ['Okami', 'Xenoblade Chronicles'], 'playstation-3': ['Darksiders', 'Darksiders II'] },
  });
});
afterEach(() => g.cleanup());

const add = (itemIndex: number, title: string, platformKey: string, status: 'waiting' | 'arrived' = 'waiting') =>
  g.db
    .insert(comingItems)
    .values({ mailRef: 'test:1', itemIndex, store: 'eBay', orderDate: '2026-11-20', listingTitle: `${title} CIB`, readBy: 'plain', platformKey, title, status, createdAt: new Date().toISOString() })
    .returning({ id: comingItems.id })
    .get().id;

const post = (payload: object, as = cookies) => g.app.inject({ method: 'POST', url: '/api/v1/intake/stack', payload, cookies: as });

describe('a stack matched to On the way', () => {
  it('answers in stack order, asks when two listings fit, and changes nothing', async () => {
    const reads = [{ text: 'DARKSIDERS II' }, { text: 'Some Unknown Game' }, { text: 'Okami', platformKey: 'wii' }, { text: 'Xenoblade Chronicles', score: 0.9 }];
    g.settings.update({ 'orders.page': false });
    expect((await post({ reads })).statusCode).toBe(409);
    g.settings.update({ 'orders.page': true });
    const okami = add(0, 'Okami', 'wii');
    const okami2 = add(1, 'Okami', 'wii');
    const darksiders2 = add(2, 'Darksiders II', 'playstation-3');
    // One that already arrived isn't offered again.
    add(3, 'Xenoblade Chronicles', 'wii', 'arrived');

    const res = await post({ reads });
    expect(res.statusCode).toBe(200);
    const results = res.json().results;
    expect(results.map((r: { place: number; read: string }) => [r.place, r.read])).toEqual(reads.map((r, i) => [i, r.text]));
    expect(results[0].options.map((o: { entryId: number }) => o.entryId)).toEqual([darksiders2]);
    expect(results[1]).toMatchObject({ status: 'no-match', entryId: null });
    expect(results[2]).toMatchObject({ status: 'ask', owned: true });
    expect(results[2].options.map((o: { entryId: number }) => o.entryId).sort()).toEqual([okami, okami2].sort());
    expect(results[3]).toMatchObject({ status: 'no-match', entryId: null });
    expect(g.db.select().from(comingItems).all().filter((r) => r.status === 'waiting')).toHaveLength(3);

    for (const bad of [{}, { reads: [] }, { reads: ['Okami'] }, { reads: [{ text: ' ' }] }, { reads: [{ text: 'Okami', score: 2 }] }, { reads: Array(201).fill({ text: 'Okami' }) }])
      expect((await post(bad)).statusCode).toBe(400);
    expect((await post({ reads }, {})).statusCode).toBe(401);
  });

  it('reads a photo in the background and keeps the place of a spine it could not read', async () => {
    const url = '/api/v1/intake/stack/photo';
    const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
    const send = (payload: object) => g.app.inject({ method: 'POST', url, payload, cookies });
    const look = (id: string) => g.app.inject({ method: 'GET', url: `${url}/${id}`, cookies });
    g.settings.update({ 'orders.page': true });
    // No model set up.
    expect((await send({ photo })).statusCode).toBe(502);
    g.settings.update({ 'features.vision': true, 'sources.visionApi': 'openai', 'sources.visionUrl': 'http://model.test/v1', 'sources.visionModel': 'stand-in' });
    for (const bad of [{}, { photo: 'http://x.test/a.jpg' }]) expect((await send(bad)).statusCode).toBe(400);

    const wii = add(0, 'Okami', 'wii');
    const ps3 = add(1, 'Okami', 'playstation-3');
    add(2, 'Darksiders II', 'playstation-3');
    answer = '1. Some Unknown Game | Wii\n2. ? | Switch\n3. **Okami** | PS3\n4. Okami | Wii';
    const started = await send({ photo });
    expect(started.statusCode).toBe(200);
    const { id } = started.json();
    await expect.poll(async () => (await look(id)).json().state).toBe('done');
    const { results } = (await look(id)).json();
    expect(results.map((r: { place: number; read: string }) => [r.place, r.read])).toEqual([[0, 'Some Unknown Game'], [1, ''], [2, 'Okami'], [3, 'Okami']]);
    expect(results.map((r: { status: string }) => r.status).slice(0, 2)).toEqual(['no-match', 'no-match']);
    // The console on the spine says which of two entries with the same title it is.
    expect(results.slice(2).map((r: { options: { entryId: number }[] }) => r.options[0]?.entryId)).toEqual([ps3, wii]);

    expect((await look('nothing')).statusCode).toBe(404);
    g.settings.update({ 'orders.page': false });
    expect((await send({ photo })).statusCode).toBe(409);
    expect((await look(id)).statusCode).toBe(409);
    expect((await g.app.inject({ method: 'POST', url, payload: { photo } })).statusCode).toBe(401);
  });
});
