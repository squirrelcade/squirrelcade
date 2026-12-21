import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { restoreLeaves } from '../leavesBackup.js';
import * as schema from './schema.js';

export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

export const DB_FILE = 'squirrelcade.db';
export const RESTORE_FILE = 'restore-pending.db';
export const RESTORE_MAGAZINES_FILE = 'restore-pending.magazines.db';
export const RESTORE_AUDIT_DIR = 'restore-pending.audit';

/** UTC time as YYYYMMDD-HHMMSS, for backup file names. */
export function backupStamp(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}-${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}`;
}

/** Puts the staged audit photos in place, keeping the old ones beside them. */
function restorePhotos(live: string, pending: string, aside: string): void {
  const had = existsSync(live);
  if (had) renameSync(live, aside);
  try {
    renameSync(pending, live);
  } catch (err) {
    if (had) renameSync(aside, live);
    throw err;
  }
}

/**
 * If a backup was staged for restore, swap it in before opening. The replaced
 * database is kept next to it so a restore can itself be undone.
 *
 * Leaves' magazines and the audit photos staged with it come first, and the database last: its staged file says a
 * restore is still to do, so one cut short is finished at the next start. If either can't be restored, what's there
 * stays as it was, and `problems` says why (the backup still holds it).
 */
export function applyPendingRestore(configDir: string): { stamp: string; problems: string[] } | null {
  const pending = join(configDir, RESTORE_FILE);
  if (!existsSync(pending)) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const problems: string[] = [];
  const companion = (what: string, file: string, apply: (staged: string) => void) => {
    const staged = join(configDir, file);
    if (!existsSync(staged)) return;
    try {
      apply(staged);
    } catch (err) {
      problems.push(`${what} weren't restored, and are as they were: ${err instanceof Error ? err.message : String(err)}`);
      try {
        rmSync(staged, { recursive: true, force: true });
      } catch {
        // Left there: the next restore staged replaces it.
      }
    }
  };
  companion("Leaves' magazines", RESTORE_MAGAZINES_FILE, (staged) =>
    restoreLeaves(join(configDir, 'magazines.db'), staged, join(configDir, `magazines.before-restore-${stamp}.db`)),
  );
  companion("The audit's shelf photos", RESTORE_AUDIT_DIR, (staged) => restorePhotos(join(configDir, 'audit'), staged, join(configDir, `audit.before-restore-${stamp}`)));
  const current = join(configDir, DB_FILE);
  for (const suffix of ['', '-wal', '-shm']) {
    if (existsSync(current + suffix)) renameSync(current + suffix, join(configDir, `squirrelcade.before-restore-${stamp}.db${suffix}`));
  }
  renameSync(pending, current);
  return { stamp, problems };
}

/**
 * How many migrations the database hasn't applied yet. Drizzle applies the
 * ones newer than the last it recorded; a brand-new database counts as none.
 */
export function pendingMigrations(client: Database.Database, migrationsDir: string): number {
  const journal = join(migrationsDir, 'meta', '_journal.json');
  if (!existsSync(journal)) return 0;
  const entries = (JSON.parse(readFileSync(journal, 'utf8')) as { entries: { when: number }[] }).entries;
  const recorded = client.prepare("select name from sqlite_master where type = 'table' and name = '__drizzle_migrations'").get();
  if (!recorded) return 0;
  const last = (client.prepare('select max(created_at) as last from __drizzle_migrations').get() as { last: number | null }).last ?? 0;
  return entries.filter((e) => e.when > last).length;
}

/** Copies the database into the backup folder before an update changes it. */
function backupBeforeUpdate(client: Database.Database, configDir: string): string {
  const name = `squirrelcade-${backupStamp()}-update.db`;
  const folders = [join(configDir, 'backups')];
  try {
    const row = client.prepare("select value from settings where key = 'storage.backupFolder'").get() as { value: string } | undefined;
    const chosen: unknown = row ? JSON.parse(row.value) : '';
    if (typeof chosen === 'string' && chosen) folders.unshift(chosen);
  } catch {
    // No settings yet: the default folder.
  }
  let lastError: unknown;
  for (const folder of folders) {
    try {
      mkdirSync(folder, { recursive: true });
      client.prepare('VACUUM INTO ?').run(join(folder, name));
      return name;
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(`Could not back up the database before updating it, so it was left unchanged: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
}

export interface OpenedDatabase {
  db: Db;
  /** The backup made because this start updates the database, if it did. */
  updateBackup: { name: string; migrations: number } | null;
}

export function openDatabase(configDir: string, migrationsDir: string): OpenedDatabase {
  mkdirSync(configDir, { recursive: true });
  const client = new Database(join(configDir, DB_FILE));
  client.pragma('journal_mode = WAL');
  client.pragma('foreign_keys = ON');
  client.pragma('busy_timeout = 5000');
  client.pragma('synchronous = NORMAL');
  const pending = pendingMigrations(client, migrationsDir);
  const updateBackup = pending > 0 ? { name: backupBeforeUpdate(client, configDir), migrations: pending } : null;
  const db = drizzle(client, { schema });
  migrate(db, { migrationsFolder: migrationsDir });
  return { db: db as Db, updateBackup };
}
