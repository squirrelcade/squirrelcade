import { afterEach, describe, expect, it } from 'vitest';
import { seedCatalogs, setUp, testApp, type TestApp } from './test-helpers.js';

let g: TestApp;
afterEach(async () => {
  await g.cleanup();
});

const names = (key: string) => (g.wishlist.compute().byPlatform.get(key) ?? []).map((c) => c.title);

describe('consoles watched for the wishlist (D301)', () => {
  it("considers a watched console's games without collecting it", async () => {
    g = await testApp();
    const cookies = await setUp(g);
    seedCatalogs(g, { owned: [['1', 'Okami', 'PlayStation 2']], catalogs: { 'playstation-2': ['Okami', 'Ico'] } });
    const before = g.wishlist.compute().master.map((m) => [m.title, m.masterScore]);
    g.settings.update({ 'platforms.watching': ['vectrex'] });
    // Its catalog is kept, its console has a record, and it isn't collected.
    expect(g.catalogBuilder.trackedKeys()).toContain('vectrex');
    expect(g.collection.platformsWithLabels().find((p) => p.key === 'vectrex')).toMatchObject({ eligible: false, watched: true });
    // Nothing else moves while it has no games.
    expect(g.wishlist.compute().master.map((m) => [m.title, m.masterScore])).toEqual(before);

    g.catalogs.syncSource('vectrex', 'test', [{ title: 'Mine Storm' }, { title: 'Scramble' }, { title: 'Berzerk' }]);
    expect(names('vectrex')).toHaveLength(3);
    expect(g.wishlist.compute().all.get('vectrex|mine storm')!.components.map((c) => c.label).join()).not.toMatch(/Near complete/);
    expect(g.catalogs.summary().map((s) => s.key)).not.toContain('vectrex');
    const timeline = (await g.app.inject({ url: '/api/v1/history/timeline', cookies })).json().consoles as { platformKey: string; tracked: boolean; followed: boolean }[];
    expect(timeline.find((c) => c.platformKey === 'vectrex')).toMatchObject({ tracked: false, followed: true });
    const sources = (await g.app.inject({ url: '/api/v1/catalogs/sources', cookies })).json() as { key: string; tracked: boolean; watched: boolean }[];
    expect(sources.find((s) => s.key === 'vectrex')).toMatchObject({ tracked: false, watched: true });

    // Its own limit on the main list, and its own acorns.
    g.settings.update({ 'wishlist.perWatchedMax': 1 });
    expect(g.wishlist.compute().master.filter((m) => m.platformKey === 'vectrex')).toHaveLength(1);
    g.settings.update({ 'wishlist.platformPoints': { vectrex: -4 } });
    expect(g.wishlist.compute().all.get('vectrex|scramble')!.components.find((c) => c.label === 'Vectrex')?.points).toBe(-4);

    // Collecting it wins; stopping leaves it watched, with its catalog; stopping that takes the catalog away.
    g.settings.update({ 'platforms.collecting': ['vectrex'] });
    expect(g.catalogs.summary().map((s) => s.key)).toContain('vectrex');
    g.settings.update({ 'platforms.collecting': [] });
    expect(names('vectrex')).toHaveLength(3);
    g.settings.update({ 'platforms.watching': [] });
    expect(names('vectrex')).toEqual([]);
    expect(g.catalogs.summary().map((s) => s.key)).toEqual(['playstation-2']);
  });
});

describe('acorns for a console you have as hardware (D301)', () => {
  it('counts only a console, and only once it is worth acorns', async () => {
    g = await testApp();
    await setUp(g);
    seedCatalogs(g, {
      owned: [
        ['1', 'Okami', 'PlayStation 2'],
        ['2', 'PlayStation 2 Console', 'PlayStation 2'],
        ['3', 'Controller', 'GameCube'],
        ['4', 'Pikmin', 'GameCube'],
      ],
      catalogs: { 'playstation-2': ['Okami', 'Ico'], 'nintendo-gamecube': ['Pikmin', 'Animal Crossing'] },
    });
    const has = (k: string) => g.wishlist.compute().all.get(k)!.components.find((c) => c.label === 'You have the console')?.points;
    expect(has('playstation-2|ico')).toBeUndefined();
    g.settings.update({ 'wishlist.hardwarePoints': 3 });
    expect(has('playstation-2|ico')).toBe(3);
    expect(has('nintendo-gamecube|animal crossing')).toBeUndefined();
  });
});
