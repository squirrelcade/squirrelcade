import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { copies, copyPhotos } from './db/schema.js';
import type { IntakeItem, IntakeView } from './intake.js';
import { exportCsv, setUp, testApp, type TestApp } from './test-helpers.js';

let g: TestApp;
let cookies: Record<string, string>;
beforeEach(async () => {
  g = await testApp();
  cookies = await setUp(g);
  g.settings.update({ 'collection.ripConsoles': ['playstation-4'] });
  // Doom came with an export and was never Squirrelcade's own; Celeste was added here.
  g.collection.importText(exportCsv([['1', 'Doom', 'Playstation 4', 1000], ['2', 'Celeste', 'Playstation 4', 2000], ['3', 'Tetris', 'GameBoy', 900]]), { source: 'upload', fileName: 'collection_20260927.csv' });
});
afterEach(async () => {
  await g?.cleanup();
});

const board = async (): Promise<IntakeView> => (await g.app.inject({ method: 'GET', url: '/api/v1/intake', cookies })).json() as IntakeView;
const find = (v: IntakeView, title: string): IntakeItem | undefined => v.items.find((i) => i.title === title);
/** Makes an imported copy one that began in Squirrelcade, as Add does. */
const begin = (title: string, values: Partial<typeof copies.$inferInsert> = {}): string => {
  g.db.update(copies).set({ source: 'squirrelcade', addedAt: new Date().toISOString(), ...values }).where(eq(copies.title, title)).run();
  g.collection.events.emit('changed');
  return g.db.select({ key: copies.key }).from(copies).where(eq(copies.title, title)).get()!.key;
};
const rip = (key: string, result: string) => g.app.inject({ method: 'POST', url: '/api/v1/copy/tests', cookies, payload: { key, kind: 'rip', result } });
const skip = (payload: object) => g.app.inject({ method: 'POST', url: '/api/v1/intake/skip', cookies, payload });

describe('Intake', () => {
  it('leaves out games that only ever came with an export', async () => {
    const v = await board();
    expect(v.on).toBe(true);
    expect(v.items).toEqual([]);
  });

  it('takes a game from photos to ripped, and lets it go when all is done', async () => {
    const key = begin('Celeste');
    let v = await board();
    let game = find(v, 'Celeste')!;
    expect(game.next).toBe('photos');
    expect(game.store).toBeNull();
    g.db.update(copies).set({ store: 'Corner Games' }).where(eq(copies.key, key)).run();
    expect(find(await board(), 'Celeste')!.store).toBe('Corner Games');
    expect(game.stages).toMatchObject({ bought: 'done', here: 'done', photos: 'todo', pricecharting: 'todo', ripped: 'todo', recorded: 'todo' });
    expect(v.counts).toMatchObject({ here: 0, photos: 1, pricecharting: 1, ripped: 1, recorded: 1 });

    for (const slot of game.copy!.slots) g.db.insert(copyPhotos).values({ copyKey: key, productId: '2', slot, mime: 'image/jpeg', bytes: 1, data: Buffer.from('x'), createdAt: new Date().toISOString() }).run();
    game = find(await board(), 'Celeste')!;
    expect(game.next).toBe('pricecharting');

    begin('Celeste', { sentAt: new Date().toISOString() });
    game = find(await board(), 'Celeste')!;
    expect(game.stages.pricecharting).toBe('waiting');
    expect(game.next).toBe('ripped');

    expect((await rip(key, 'works')).statusCode).toBeLessThan(300);
    v = await board();
    expect(find(v, 'Celeste')).toMatchObject({ next: null, stages: { ripped: 'done', recorded: 'done', pricecharting: 'waiting' } });

    g.db.update(copies).set({ source: 'pricecharting' }).where(eq(copies.key, key)).run();
    expect(find(await board(), 'Celeste')).toBeUndefined();
  });

  it('keeps an unfinished game that an export took over without being sent', async () => {
    const key = begin('Celeste');
    g.db.update(copies).set({ source: 'pricecharting' }).where(eq(copies.key, key)).run();
    g.collection.events.emit('changed');
    expect(find(await board(), 'Celeste')).toMatchObject({ next: 'photos', stages: { pricecharting: 'done' } });
  });

  it('asks for a failed rip again, and has no rip stages for a console that is not ripped', async () => {
    const key = begin('Celeste');
    begin('Tetris');
    await rip(key, 'broken');
    const v = await board();
    expect(find(v, 'Celeste')).toMatchObject({ ripFailed: true, stages: { ripped: 'todo', recorded: 'todo' } });
    expect(find(v, 'Tetris')!.stages).toMatchObject({ ripped: 'off', recorded: 'off' });
    expect(v.counts.ripped).toBe(1);
  });

  it('keeps a note on a failed rip, and lists the copy as wanting a replacement when that is on (D267)', async () => {
    const key = begin('Celeste');
    await rip(key, 'broken');
    const item = find(await board(), 'Celeste')!;
    expect(item).toMatchObject({ ripFailed: true, ripNote: null, wantsReplacement: false });
    expect(item.ripId).toBeGreaterThan(0);
    const patch = (payload: object) => g.app.inject({ method: 'PATCH', url: `/api/v1/copy/tests/${item.ripId}`, cookies, payload });
    expect((await patch({ note: 'Scratched: stops at 40%', wantsReplacement: true, testedAt: '2026-01-05', rommSince: '2026-01-06' })).statusCode).toBe(200);
    const v = await board();
    expect(find(v, 'Celeste')).toMatchObject({ ripNote: 'Scratched: stops at 40%', wantsReplacement: true, rippedOn: '2026-01-05T00:00:00.000Z' });
    const wanted = async () => ((await g.app.inject({ method: 'GET', url: '/api/v1/copy/replacements', cookies })).json() as { items: { title: string; note: string | null }[] }).items;
    // Off by default: nothing is listed until the setting is on.
    expect(v.replaceFailed).toBe(false);
    expect(await wanted()).toEqual([]);
    g.settings.update({ 'collection.replaceFailedRips': true });
    expect((await board()).replaceFailed).toBe(true);
    expect(await wanted()).toMatchObject([{ title: 'Celeste', note: 'Scratched: stops at 40%' }]);
    // A later rip that worked ends it.
    await rip(key, 'works');
    expect(await wanted()).toEqual([]);
  });

  it('skips a stage for one game and takes it back', async () => {
    const key = begin('Celeste');
    expect((await skip({ key, stage: 'photos' })).statusCode).toBe(200);
    expect(find(await board(), 'Celeste')).toMatchObject({ next: 'pricecharting', stages: { photos: 'skipped' } });
    await skip({ key, stage: 'ripped' });
    expect(find(await board(), 'Celeste')!.stages).toMatchObject({ ripped: 'skipped', recorded: 'skipped' });
    await skip({ key, stage: 'pricecharting' });
    expect(find(await board(), 'Celeste')).toBeUndefined();
    await skip({ key, stage: 'photos', skip: false });
    expect(find(await board(), 'Celeste')!.next).toBe('photos');
    expect((await skip({ key, stage: 'here' })).statusCode).toBe(400);
    expect((await skip({ key: 'nope', stage: 'photos' })).statusCode).toBe(404);
  });

  it('follows the settings', async () => {
    begin('Celeste', { addedAt: new Date(Date.now() - 90 * 86_400_000).toISOString() });
    expect((await board()).items).toEqual([]);
    g.settings.update({ 'intake.days': 0, 'intake.photos': false, 'intake.rips': false });
    const v = await board();
    expect(v.stages).toEqual(['bought', 'here', 'pricecharting']);
    expect(find(v, 'Celeste')!.next).toBe('pricecharting');
    g.settings.update({ 'intake.page': false });
    expect(await board()).toMatchObject({ on: false, items: [] });
  });

  it('is for the owner only', async () => {
    expect((await g.app.inject({ method: 'GET', url: '/api/v1/intake' })).statusCode).toBe(401);
  });
});
