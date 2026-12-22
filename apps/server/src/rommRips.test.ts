import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { copyTests } from './db/schema.js';
import { ROMM_RIP_NOTE, RommRipsService } from './rommRips.js';
import { exportCsv, setUp, testApp, type TestApp } from './test-helpers.js';

let g: TestApp;
afterEach(async () => {
  await g?.cleanup();
});

const COLLECTION = exportCsv([
  ['1', 'Doom', 'Playstation 4', 1000],
  ['2', 'Bloodborne', 'Playstation 4', 1500],
  ['3', 'Celeste', 'Nintendo Switch', 1500],
]);

/** RomM has Doom for sure, Bloodborne only by a look-alike title, and Celeste on a console that isn't ripped. */
const romm = (_platformKey: string, title: string) => (title === 'Bloodborne' ? { possible: true } : { possible: false });

const rips = () => g.db.select().from(copyTests).where(eq(copyTests.kind, 'rip')).all();

describe('rips found in RomM (D262)', () => {
  it('does nothing until it is turned on', async () => {
    g = await testApp();
    await setUp(g);
    g.collection.importText(COLLECTION, { source: 'upload', fileName: 'collection_20260927.csv' });
    g.settings.update({ 'collection.ripConsoles': ['playstation-4'] });
    const service = new RommRipsService(g.db, g.settings, g.details, romm);
    expect(service.run()).toBe(0);
    expect(rips()).toEqual([]);
  });

  it('records one working rip per sure match on a ripped console, and leaves a rip taken back alone', async () => {
    g = await testApp();
    await setUp(g);
    g.collection.importText(COLLECTION, { source: 'upload', fileName: 'collection_20260927.csv' });
    g.settings.update({ 'collection.ripConsoles': ['playstation-4'], 'collection.ripFromRomm': true });
    const service = new RommRipsService(g.db, g.settings, g.details, romm);
    expect(service.run()).toBe(1);
    const found = rips();
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ result: 'works', note: ROMM_RIP_NOTE });
    // A second sync adds nothing, and neither does one after the owner takes the rip back.
    expect(service.run()).toBe(0);
    expect(g.details.removeTest(found[0]!.id)).toBe(true);
    expect(service.run()).toBe(0);
    expect(rips()).toEqual([]);
    // A possible match that later becomes sure is recorded then.
    const sure = new RommRipsService(g.db, g.settings, g.details, () => ({ possible: false }));
    expect(sure.run()).toBe(1);
    expect(rips()).toHaveLength(1);
  });
});
