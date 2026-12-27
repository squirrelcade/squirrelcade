import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, pendingMigrations } from './index.js';

const MIGRATIONS = join(import.meta.dirname, '../../drizzle');

let dirs: string[] = [];
const temp = (prefix: string) => {
  const d = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

/** A copy of the migrations folder as an older version shipped it (without the newest one, or without `from` and what came after it). */
function olderMigrations(from?: string): string {
  const dir = temp('squirrelcade-migrations-');
  cpSync(MIGRATIONS, dir, { recursive: true });
  const journalPath = join(dir, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] };
  const at = from ? journal.entries.findIndex((e) => e.tag === from) : journal.entries.length - 1;
  if (at < 0) throw new Error(`No migration ${from}`);
  const newer = journal.entries.splice(at);
  writeFileSync(journalPath, JSON.stringify(journal));
  for (const { tag } of newer) rmSync(join(dir, `${tag}.sql`));
  return dir;
}

describe('database updates', () => {
  it('backs up an existing database before a new version changes it', () => {
    const config = temp('squirrelcade-db-');
    const first = openDatabase(config, olderMigrations());
    // A new database needs no backup.
    expect(first.updateBackup).toBeNull();
    first.db.$client.prepare("insert into app_state (key, value) values ('marker', 'kept')").run();
    first.db.$client.close();

    const second = openDatabase(config, MIGRATIONS);
    expect(second.updateBackup).toMatchObject({ migrations: 1 });
    expect(second.updateBackup!.name).toMatch(/^squirrelcade-\d{8}-\d{6}-update\.db$/);
    expect(pendingMigrations(second.db.$client, MIGRATIONS)).toBe(0);
    second.db.$client.close();
    expect(readdirSync(join(config, 'backups'))).toEqual([second.updateBackup!.name]);
    expect(existsSync(join(config, 'backups', second.updateBackup!.name))).toBe(true);

    // Opening again without new migrations makes no backup.
    const third = openDatabase(config, MIGRATIONS);
    expect(third.updateBackup).toBeNull();
    expect(third.db.$client.prepare("select value from app_state where key = 'marker'").get()).toEqual({ value: 'kept' });
    third.db.$client.close();
  });

  it('fills the store of the copies that came in from On the way before it was kept, once', () => {
    const config = temp('squirrelcade-db-');
    const old = openDatabase(config, olderMigrations('0058_copy_store')).db.$client;
    const copy = old.prepare(
      `insert into copies (id, key, product_id, title, console_label, region, include_string, condition_string, completeness, sealed, has_box, has_manual, sku, notes, grading_company, grading_cert_id, folder, source, added_at, updated_at)
       values (?, ?, '', 'A Game', 'A Console', '', '', '', 'complete', 0, 1, 1, '', '', '', '', '', 'squirrelcade', '2026-01-01', '2026-01-01')`,
    );
    for (let id = 1; id <= 6; id++) copy.run(id, `k${id}`);
    const item = old.prepare(
      `insert into coming_items (mail_ref, item_index, store, listing_title, read_by, status, copy_id, created_at) values (?, 0, ?, 'A Game', 'plain', ?, ?, '2026-01-01')`,
    );
    item.run('m1', ' A Shop ', 'arrived', 1);
    item.run('m2', 'Long '.repeat(60), 'arrived', 2);
    item.run('m3', '  ', 'arrived', 3);
    item.run('m4', 'Put away', 'dismissed', 4);
    item.run('m5', 'Not linked', 'arrived', null);
    old.close();

    const stores = (c: typeof old) => (c.prepare('select store from copies order by id').all() as { store: string | null }[]).map((r) => r.store);
    const now = openDatabase(config, MIGRATIONS).db.$client;
    expect(stores(now)).toEqual(['A Shop', 'Long '.repeat(40), null, null, null, null]);
    // The owner clears one: opening again doesn't fill it back in.
    now.prepare('update copies set store = null where id = 1').run();
    now.close();
    const again = openDatabase(config, MIGRATIONS).db.$client;
    expect(stores(again)[0]).toBeNull();
    again.close();
  });

  it("keeps an install's list lengths and variety penalties when their defaults change, and leaves a new one alone (D310)", () => {
    const stored = (db: ReturnType<typeof openDatabase>['db']) =>
      Object.fromEntries((db.$client.prepare("select key, value from settings where key like 'wishlist.%'").all() as { key: string; value: string }[]).map((r) => [r.key, r.value]));
    const used = temp('squirrelcade-db-');
    const before = openDatabase(used, olderMigrations('0068_list_defaults')).db;
    before.$client.prepare("insert into users (username, password_hash, created_at) values ('someone', 'x', '2026-01-01')").run();
    before.$client.prepare("insert into settings (key, value, updated_at) values ('wishlist.perPlatformMax', '35', '2026-01-01')").run();
    before.$client.close();
    const after = openDatabase(used, MIGRATIONS).db;
    expect(stored(after)).toEqual({ 'wishlist.perPlatformMax': '35', 'wishlist.platformListSize': '35', 'wishlist.consoleDiversityPenalty': '5', 'wishlist.franchiseDiversityPenalty': '3' });
    after.$client.close();
    const fresh = openDatabase(temp('squirrelcade-db-'), MIGRATIONS).db;
    expect(stored(fresh)).toEqual({});
    fresh.$client.close();
  });
});
