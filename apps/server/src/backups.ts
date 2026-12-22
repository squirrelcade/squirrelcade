import Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { createReadStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { copyFile, cp, readdir, rename, rm, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { Db } from './db/index.js';
import { backupStamp as stamp, RESTORE_AUDIT_DIR, RESTORE_FILE, RESTORE_MAGAZINES_FILE } from './db/index.js';
import { lightCopy } from './leavesBackup.js';
import type { SettingsService } from './settings.js';

const BACKUP_NAME = /^squirrelcade-(\d{8})-(\d{6})(-manual|-update)?\.db$/;

/** A database backup in the backup folder. */
export interface BackupInfo {
  name: string;
  bytes: number;
  createdAt: string;
  /** update: made automatically before a new version changed the database (kept until deleted by hand). */
  kind: 'scheduled' | 'manual' | 'update';
  /** What went wrong beside the backup itself, when something did: Leaves' data, the shelf photos, or the second folder's copy. */
  copyError?: string;
}

/**
 * Whether a backup is a sound database (SQLite's own quick check, about a second for a large collection), or what's
 * wrong with it. The backup becomes a file whole by itself first: a backup of the database is in WAL mode like it,
 * and opening one of those leaves -shm and -wal files beside it (two more every day, never pruned).
 */
export function checkBackup(path: string): string | null {
  let db: Database.Database;
  try {
    db = new Database(path, { fileMustExist: true });
  } catch (err) {
    return `the backup can't be opened (${err instanceof Error ? err.message : String(err)})`;
  }
  try {
    db.pragma('journal_mode = DELETE');
    const result = db.pragma('quick_check', { simple: true });
    return result === 'ok' ? null : `SQLite's check of the backup found a problem: ${String(result).slice(0, 200)}`;
  } catch (err) {
    return `SQLite couldn't check the backup (${err instanceof Error ? err.message : String(err)})`;
  } finally {
    db.close();
  }
}

/**
 * The same check on a thread of its own, so pages keep answering while a large backup is read. The thread's code is
 * inline: the built server is one bundled file, with no second one for a thread to start from.
 */
const CHECK_THREAD = `
const { parentPort, workerData } = require('node:worker_threads');
const Database = require(workerData.sqlite);
const said = (err) => (err instanceof Error ? err.message : String(err));
let db, problem = null;
try {
  db = new Database(workerData.path, { fileMustExist: true });
} catch (err) {
  problem = "the backup can't be opened (" + said(err) + ')';
}
if (db) {
  try {
    db.pragma('journal_mode = DELETE');
    const result = db.pragma('quick_check', { simple: true });
    if (result !== 'ok') problem = "SQLite's check of the backup found a problem: " + String(result).slice(0, 200);
  } catch (err) {
    problem = "SQLite couldn't check the backup (" + said(err) + ')';
  } finally {
    db.close();
  }
}
parentPort.postMessage(problem);
`;

export function checkBackupAside(path: string): Promise<string | null> {
  return new Promise((resolve) => {
    const failed = (why: string) => resolve(`the backup's check didn't finish (${why})`);
    const worker = new Worker(CHECK_THREAD, { eval: true, workerData: { path, sqlite: createRequire(import.meta.url).resolve('better-sqlite3') } });
    worker.once('message', (problem: string | null) => resolve(problem));
    worker.once('error', (err) => failed(err instanceof Error ? err.message : String(err)));
    worker.once('exit', (code) => failed(`it stopped with code ${code}`));
  });
}

/** The companions a backup carries beside its database: Leaves' own database (without the pages' text) and the audit's shelf photos. */
export function companions(name: string): { magazines: string; audit: string } {
  const base = name.replace(/\.db$/, '');
  return { magazines: `${base}.magazines.db`, audit: `${base}.audit` };
}

/** Removes a backup and its companions. */
function removeBackupFiles(dir: string, name: string): void {
  const c = companions(name);
  for (const file of [name, c.magazines, c.audit]) {
    rmSync(join(dir, file), { recursive: true, force: true });
    rmSync(join(dir, `${file}.part`), { recursive: true, force: true });
  }
}

/** A folder's files (by their path in it) and their sizes. */
async function sizes(dir: string): Promise<Map<string, number>> {
  const found = new Map<string, number>();
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    if (entry.isFile()) found.set(relative(dir, path), (await stat(path)).size);
  }
  return found;
}

/**
 * Copies a file or a folder under a temporary name, checks that it's whole (a share that filled up or dropped mid-copy
 * leaves a short file), then gives it its name: what has the name is always complete. Photos may be added meanwhile.
 */
async function copyWhole(from: string, to: string): Promise<void> {
  const part = `${to}.part`;
  try {
    await rm(part, { recursive: true, force: true });
    if ((await stat(from)).isDirectory()) {
      const before = await sizes(from);
      await cp(from, part, { recursive: true });
      const after = await sizes(part);
      for (const [file, size] of before) if (after.get(file) !== size) throw new Error(`the copy of ${file} came out incomplete`);
    } else {
      await copyFile(from, part);
      if ((await stat(part)).size !== (await stat(from)).size) throw new Error('the copy came out incomplete');
    }
    await rm(to, { recursive: true, force: true });
    await rename(part, to);
  } catch (err) {
    await rm(part, { recursive: true, force: true }).catch(() => undefined);
    throw err;
  }
}

const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Online copies of the database (SQLite's backup API), with retention and staged restore. */
export class BackupService {
  constructor(
    private readonly db: Db,
    readonly configDir: string,
    private readonly settings: SettingsService,
  ) {}

  folder(): string {
    return this.settings.get('storage.backupFolder') || join(this.configDir, 'backups');
  }

  /** The second backup folder (Settings > Storage and backups), or null when copies are off. */
  copyFolder(): string | null {
    return this.settings.get('storage.backupCopyFolder') || null;
  }

  async create(kind: 'scheduled' | 'manual'): Promise<BackupInfo> {
    const dir = this.folder();
    mkdirSync(dir, { recursive: true });
    // Names carry the time to the second. One made within the newest backup's second takes the next second,
    // so the newest name is always the newest backup (and pruning never takes the one just made).
    const suffix = kind === 'manual' ? '-manual' : '';
    const newest = this.list()[0];
    let at = Date.now();
    if (newest && Date.parse(newest.createdAt) >= Math.floor(at / 1000) * 1000) at = Date.parse(newest.createdAt) + 1000;
    let name = `squirrelcade-${stamp(new Date(at))}${suffix}.db`;
    for (let i = 1; existsSync(join(dir, name)); i++) name = `squirrelcade-${stamp(new Date(at + i * 1000))}${suffix}.db`;
    await this.db.$client.backup(join(dir, name));
    // A backup counts only once SQLite's own check says it's sound: a bad one is set aside (".bad", never listed or
    // restored), and the older ones are kept, not pruned for it.
    const problem = await checkBackupAside(join(dir, name));
    if (problem) {
      renameSync(join(dir, name), join(dir, `${name}.bad`));
      throw new Error(`The new backup failed its check, so it was set aside and the older ones kept: ${problem}.`);
    }
    const problems = await this.backUpCompanions(name);
    this.prune();
    const info = this.info(name)!;
    const copyProblem = await this.copy(name);
    if (copyProblem) problems.push(`copying it to the second backup folder failed: ${copyProblem}`);
    return problems.length > 0 ? { ...info, copyError: problems.join('; ') } : info;
  }

  /**
   * Backs up what lives outside squirrelcade.db: Leaves' magazines.db (a light copy, without the pages' text) and the
   * audit's shelf photos. What failed is returned, not thrown: the main backup is already sound and kept.
   */
  private async backUpCompanions(name: string): Promise<string[]> {
    const c = companions(name);
    const problems: string[] = [];
    try {
      const source = join(this.configDir, 'magazines.db');
      if (existsSync(source)) await lightCopy(source, join(this.folder(), c.magazines));
    } catch (err) {
      problems.push(`Leaves' magazines weren't backed up: ${reason(err)}`);
    }
    try {
      const audit = join(this.configDir, 'audit');
      if (existsSync(audit)) await copyWhole(audit, join(this.folder(), c.audit));
    } catch (err) {
      problems.push(`the audit's shelf photos weren't backed up: ${reason(err)}`);
    }
    return problems;
  }

  /**
   * Copies a backup into the second backup folder and trims the old scheduled copies there; returns why it
   * failed, or null. The folder is never created: a missing share shouldn't fill the container instead.
   */
  private async copy(name: string): Promise<string | null> {
    const to = this.copyFolder();
    if (!to) return null;
    try {
      if (!existsSync(to)) throw new Error(`the folder ${to} doesn't exist`);
      const c = companions(name);
      for (const file of [name, c.magazines, c.audit]) if (existsSync(join(this.folder(), file))) await copyWhole(join(this.folder(), file), join(to, file));
      const keep = this.settings.get('storage.backupRetention');
      const scheduled = readdirSync(to)
        .filter((n) => BACKUP_NAME.test(n) && !/-(manual|update)\.db$/.test(n))
        .sort()
        .reverse();
      for (const old of scheduled.slice(keep)) removeBackupFiles(to, old);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  }

  private info(name: string): BackupInfo | null {
    const m = BACKUP_NAME.exec(name);
    if (!m) return null;
    const path = join(this.folder(), name);
    if (!existsSync(path)) return null;
    const [, d, t, suffix] = m as unknown as [string, string, string, string | undefined];
    const createdAt = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}Z`;
    return { name, bytes: statSync(path).size, createdAt, kind: suffix === '-manual' ? 'manual' : suffix === '-update' ? 'update' : 'scheduled' };
  }

  list(): BackupInfo[] {
    const dir = this.folder();
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .map((n) => this.info(n))
      .filter((b): b is BackupInfo => b !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Keeps the newest scheduled backups; manual backups are only removed by hand. */
  prune(): number {
    const keep = this.settings.get('storage.backupRetention');
    const scheduled = this.list().filter((b) => b.kind === 'scheduled');
    let removed = 0;
    for (const b of scheduled.slice(keep)) {
      removeBackupFiles(this.folder(), b.name);
      removed++;
    }
    return removed;
  }

  path(name: string): string | null {
    return this.info(name) ? join(this.folder(), name) : null;
  }

  /**
   * Copies a backup into place; it replaces the database the next time Squirrelcade starts. The copies run aside, so
   * pages keep answering, and the database gets its real name only once it's whole: a stop halfway restores nothing.
   */
  stageRestore(name: string): Promise<boolean> {
    const staged = this.staging.then(() => this.stageNow(name));
    this.staging = staged.catch(() => undefined);
    return staged;
  }

  /** The restore being copied into place, so two asked for at once go one after the other. */
  private staging: Promise<unknown> = Promise.resolve();

  private async stageNow(name: string): Promise<boolean> {
    const path = this.path(name);
    if (!path) return false;
    const c = companions(name);
    // A backup made before companions existed carries none: restoring it leaves Leaves data and photos as they are.
    this.cancelRestore();
    if (existsSync(join(this.folder(), c.magazines))) await copyFile(join(this.folder(), c.magazines), join(this.configDir, RESTORE_MAGAZINES_FILE));
    if (existsSync(join(this.folder(), c.audit))) await cp(join(this.folder(), c.audit), join(this.configDir, RESTORE_AUDIT_DIR), { recursive: true });
    const part = join(this.configDir, `${RESTORE_FILE}.part`);
    await copyFile(path, part);
    renameSync(part, join(this.configDir, RESTORE_FILE));
    return true;
  }

  restorePending(): boolean {
    return existsSync(join(this.configDir, RESTORE_FILE));
  }

  cancelRestore(): void {
    rmSync(join(this.configDir, RESTORE_FILE), { force: true });
    rmSync(join(this.configDir, `${RESTORE_FILE}.part`), { force: true });
    rmSync(join(this.configDir, RESTORE_MAGAZINES_FILE), { force: true });
    rmSync(join(this.configDir, RESTORE_AUDIT_DIR), { recursive: true, force: true });
  }

  delete(name: string): boolean {
    const path = this.path(name);
    if (!path) return false;
    removeBackupFiles(this.folder(), name);
    return true;
  }
}

/** Backups: list, create, download, delete, and restore (applied at the next start). */
export function registerBackupRoutes(app: FastifyInstance, backups: BackupService): void {
  app.get('/api/v1/backups', async () => ({ folder: backups.folder(), copyFolder: backups.copyFolder(), restorePending: backups.restorePending(), backups: backups.list() }));

  app.post('/api/v1/backups', async (request) => {
    const backup = await backups.create('manual');
    request.log.info({ context: 'backup' }, `Manual backup ${backup.name} created`);
    return backup;
  });

  app.get('/api/v1/backups/:name', async (request, reply) => {
    const path = backups.path((request.params as { name: string }).name);
    if (!path) return reply.code(404).send({ error: 'not-found', message: 'No such backup.' });
    return reply
      .header('content-type', 'application/octet-stream')
      .header('content-disposition', `attachment; filename="${(request.params as { name: string }).name}"`)
      .send(createReadStream(path));
  });

  app.post('/api/v1/backups/:name/restore', async (request, reply) => {
    const { name } = request.params as { name: string };
    if (!(await backups.stageRestore(name))) return reply.code(404).send({ error: 'not-found', message: 'No such backup.' });
    // The copy that would replace the database is checked now, while there's still a working one to say so.
    const problem = await checkBackupAside(join(backups.configDir, RESTORE_FILE));
    if (problem) {
      backups.cancelRestore();
      return reply.code(422).send({ error: 'bad-backup', message: `That backup can't be restored, so nothing was changed: ${problem}.` });
    }
    request.log.warn({ context: 'backup' }, `Restore of ${name} staged; it takes effect when Squirrelcade restarts`);
    return { restartRequired: true };
  });

  app.delete('/api/v1/backups/restore', async () => {
    backups.cancelRestore();
    return { ok: true };
  });

  app.delete('/api/v1/backups/:name', async (request, reply) => {
    if (!backups.delete((request.params as { name: string }).name)) return reply.code(404).send({ error: 'not-found', message: 'No such backup.' });
    return { ok: true };
  });
}
