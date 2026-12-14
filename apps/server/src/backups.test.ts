import Database from 'better-sqlite3';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { companions } from './backups.js';
import { testApp } from './test-helpers.js';

let g: Awaited<ReturnType<typeof testApp>>;
beforeEach(async () => {
  g = await testApp();
});
afterEach(async () => {
  await g.cleanup();
});

/** A Leaves database with one hand-entered fact, and one audit shelf photo. */
function seedLeavesAndPhotos(note: string, photo: string): void {
  const mag = new Database(join(g.dir, 'magazines.db'));
  mag.pragma('journal_mode = WAL');
  mag.exec('CREATE TABLE IF NOT EXISTS curation (note TEXT)');
  mag.exec('DELETE FROM curation');
  mag.prepare('INSERT INTO curation VALUES (?)').run(note);
  mag.close();
  mkdirSync(join(g.dir, 'audit', '1'), { recursive: true });
  writeFileSync(join(g.dir, 'audit', '1', '1-1.jpg'), photo);
}

describe('backups carry Leaves data and audit photos', () => {
  it('backs up magazines.db and the audit photos beside the database, and never lists them as backups', async () => {
    seedLeavesAndPhotos('owner year 1994', 'photo-one');
    const backup = await g.backups.create('manual');
    const c = companions(backup.name);
    expect(existsSync(join(g.backups.folder(), c.magazines))).toBe(true);
    expect(readFileSync(join(g.backups.folder(), c.audit, '1', '1-1.jpg'), 'utf8')).toBe('photo-one');
    expect(g.backups.list().map((b) => b.name)).toEqual([backup.name]);
  });

  it('puts both back on restore, keeping the old ones, and leaves them alone for an older backup without them', async () => {
    seedLeavesAndPhotos('before', 'photo-before');
    const withLeaves = await g.backups.create('manual');
    seedLeavesAndPhotos('after', 'photo-after');
    g.backups.stageRestore(withLeaves.name);
    await g.restart();
    const mag = new Database(join(g.dir, 'magazines.db'), { readonly: true });
    expect(mag.prepare('SELECT note FROM curation').pluck().get()).toBe('before');
    mag.close();
    expect(readFileSync(join(g.dir, 'audit', '1', '1-1.jpg'), 'utf8')).toBe('photo-before');
    const kept = readdirSync(g.dir);
    expect(kept.some((f) => f.startsWith('magazines.before-restore-'))).toBe(true);
    expect(kept.some((f) => f.startsWith('audit.before-restore-'))).toBe(true);

    // A backup without companions (made before this existed) must not wipe current Leaves data when restored.
    const plain = await g.backups.create('manual');
    const c = companions(plain.name);
    rmSync(join(g.backups.folder(), c.magazines), { force: true });
    rmSync(join(g.backups.folder(), c.audit), { recursive: true, force: true });
    seedLeavesAndPhotos('newest', 'photo-newest');
    g.backups.stageRestore(plain.name);
    await g.restart();
    const after = new Database(join(g.dir, 'magazines.db'), { readonly: true });
    expect(after.prepare('SELECT note FROM curation').pluck().get()).toBe('newest');
    after.close();
    expect(readFileSync(join(g.dir, 'audit', '1', '1-1.jpg'), 'utf8')).toBe('photo-newest');

    g.backups.delete(withLeaves.name);
    expect(existsSync(join(g.backups.folder(), companions(withLeaves.name).magazines))).toBe(false);
    expect(existsSync(join(g.backups.folder(), companions(withLeaves.name).audit))).toBe(false);
  });
});
