import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { seedCatalogs, setUp, testApp, type TestApp } from './test-helpers.js';

let g: TestApp;
let cookies: Record<string, string>;

beforeEach(async () => {
  g = await testApp();
  cookies = await setUp(g);
  seedCatalogs(g, {
    owned: [['1', 'Okami', 'PlayStation 2']],
    catalogs: { 'playstation-2': ['Okami', 'Ico', 'Rez', 'Gitaroo Man', 'Katamari Damacy', 'Psychonauts'] },
  });
});
afterEach(async () => {
  await g.cleanup();
});

const add = (payload: Record<string, unknown>) => g.app.inject({ method: 'POST', url: '/api/v1/wishlist/after', cookies, payload });
const master = () => g.wishlist.compute().master;
const rankOf = (title: string) => master().find((m) => m.title === title)?.rank ?? null;
const left = (key: string) => g.wishlist.compute().platforms.find((p) => p.key === key)?.candidates;

describe("games you're after (D302)", () => {
  it('ranks a game on a console with no catalog and nothing owned, by its acorns', async () => {
    const before = master().map((m) => [m.title, m.masterScore]);
    expect((await add({ platformKey: 'vectrex', title: 'Mine Storm II' })).statusCode).toBe(201);
    const entry = master().find((m) => m.title === 'Mine Storm II')!;
    expect(entry).toMatchObject({ platformKey: 'vectrex', platformName: 'Vectrex', after: true });
    expect(entry.place).toBeUndefined();
    // The others stand as they did, and the console isn't one that's collected.
    expect(master().filter((m) => m.platformKey !== 'vectrex').map((m) => [m.title, m.masterScore])).toEqual(before);
    expect(g.catalogs.summary().map((s) => s.key)).not.toContain('vectrex');
    expect(entry.components.map((c) => c.label).join()).not.toMatch(/complete/i);
  });

  it('gives a game its place or a range, outside its console\'s limit and acorns, until it\'s owned', async () => {
    g.settings.update({ 'wishlist.perPlatformMax': 2, 'wishlist.platformPoints': { 'playstation-2': 7 } });
    await add({ platformKey: 'playstation-2', title: 'Rez', place: { from: 1, to: 1 } });
    await add({ platformKey: 'vectrex', title: 'Scramble', place: { from: 2, to: 4 } });
    expect(master().map((m) => m.title).slice(0, 2)).toEqual(['Rez', 'Scramble']);
    expect(master().filter((m) => m.platformKey === 'playstation-2')).toHaveLength(3);
    expect(master()[0]!.components.map((c) => c.label)).not.toContain('PlayStation 2');

    // Changing it keeps one entry.
    await add({ platformKey: 'playstation-2', title: 'REZ', place: { from: 2, to: 2 } });
    expect(rankOf('Rez')).toBe(2);
    const listed = (await g.app.inject({ url: '/api/v1/wishlist/after', cookies })).json().games;
    expect(listed).toHaveLength(2);
    const page = (await g.app.inject({ url: '/api/v1/wishlist', cookies })).json().master;
    expect(page[1]).toMatchObject({ title: 'Rez', after: true, place: { from: 2, to: 2 } });

    const made = await g.app.inject({ method: 'POST', url: '/api/v1/collection/copies', cookies, payload: { platformKey: 'vectrex', title: 'Scramble', completeness: 'loose' } });
    expect(made.statusCode).toBeLessThan(300);
    expect(rankOf('Scramble')).toBeNull();
    const after = (await g.app.inject({ url: '/api/v1/wishlist/after', cookies })).json().games as { title: string; owned: string | null }[];
    expect(after.find((a) => a.title === 'Scramble')?.owned).toBe('Scramble');
  });

  it('takes the games on a disc off the list as entries of their own', async () => {
    const before = left('playstation-2')!;
    await add({ platformKey: 'playstation-2', title: 'Quirky Classics Collection', contains: ['Ico', 'Katamari Damacy', 'Ico', ' '] });
    expect(master().find((m) => m.title === 'Quirky Classics Collection')?.contains).toEqual(['Ico', 'Katamari Damacy']);
    expect(rankOf('Ico')).toBeNull();
    expect(rankOf('Katamari Damacy')).toBeNull();
    expect(rankOf('Psychonauts')).not.toBeNull();
    expect(left('playstation-2')).toBe(before - 2 + 1);
    expect(g.wishlist.compute().offList.get('playstation-2|ico')).toMatch(/Quirky Classics Collection/);
    const gone = await g.app.inject({ method: 'DELETE', url: '/api/v1/wishlist/after?platform=playstation-2&title=Quirky%20Classics%20Collection', cookies });
    expect(gone.json()).toEqual({ removed: true });
    expect(rankOf('Ico')).not.toBeNull();
    expect(left('playstation-2')).toBe(before);
  });

  it('works with a wishlist picked by hand, and leaves a game added there some other way on it', async () => {
    g.settings.update({ 'wishlist.source': 'mine' });
    g.wishlist.addMine('playstation-2', 'Ico');
    g.wishlist.addMine('playstation-2', 'Psychonauts');
    await add({ platformKey: 'playstation-2', title: 'Psychonauts', place: { from: 1, to: 1 } });
    await add({ platformKey: 'vectrex', title: 'Scramble', place: { from: 2, to: 2 } });
    expect(master().map((m) => m.title)).toEqual(['Psychonauts', 'Scramble', 'Ico']);
    expect(master().map((m) => m.rank)).toEqual([1, 2, 3]);
    g.wishlist.removeAfter('playstation-2', 'Psychonauts');
    g.wishlist.removeAfter('vectrex', 'Scramble');
    expect(g.wishlist.mine().map((m) => m.title).sort()).toEqual(['Ico', 'Psychonauts']);
  });

  it('refuses what it can\'t use', async () => {
    expect((await add({ platformKey: 'nope', title: 'X' })).statusCode).toBe(404);
    expect((await add({ platformKey: 'vectrex' })).statusCode).toBe(400);
    expect((await add({ platformKey: 'vectrex', title: 'X', place: { from: 5, to: 2 } })).statusCode).toBe(400);
    expect((await add({ platformKey: 'vectrex', title: 'X', place: { from: 0 } })).statusCode).toBe(400);
    expect((await add({ platformKey: 'vectrex', title: 'X', contains: 'Y' })).statusCode).toBe(400);
  });
});
