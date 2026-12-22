import { guideFromFileName, pageNames, skippedName } from '@squirrelcade/core';
import type { Database } from 'better-sqlite3';
import type { Dirent } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Logger } from 'pino';
import { isLocked, pagesFingerprint, zipContents } from './magazines.js';

/**
 * Strategy guides (docs/design/guides.md): scans of guides, each tied to the games it covers. They're kept in Leaves'
 * database, in their own tables, so a guide never counts as a magazine.
 *
 * guides: one row a file. `consoles` is a JSON list of console keys; `general` is 1 for a book of tips on many games,
 * which isn't waiting for a game; `fingerprint` is its pages' (pagesFingerprint), to know a file that was moved.
 *
 * guide_games: the games a guide covers, one row a game, so the owner's answer (source 'owner') takes the place of what
 * the name said (source 'name'). A game the owner said no to stays as 'refused', so a rescan can't bring it back.
 */
export const GUIDE_SCHEMA = `
CREATE TABLE IF NOT EXISTS guides (
  id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, file_size INTEGER NOT NULL, file_mtime INTEGER NOT NULL, fingerprint TEXT,
  title TEXT NOT NULL, publisher TEXT, year INTEGER, consoles TEXT NOT NULL DEFAULT '[]', general INTEGER NOT NULL DEFAULT 0,
  pages INTEGER NOT NULL DEFAULT 0, problem TEXT, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS guides_fingerprint ON guides(fingerprint);
CREATE TABLE IF NOT EXISTS guide_games (
  guide_id INTEGER NOT NULL REFERENCES guides(id) ON DELETE CASCADE, title_key TEXT NOT NULL, title TEXT NOT NULL,
  source TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY (guide_id, title_key)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS guide_games_title ON guide_games(title_key, state);
`;

/** Whether a folder in the magazines folder is the strategy guides' one (Settings > Magazines names it). */
export function isGuidesFolder(name: string, setting: string): boolean {
  const wanted = setting.trim().replace(/^[\\/]+|[\\/]+$/g, '').toLowerCase();
  return wanted !== '' && name.toLowerCase() === wanted;
}

interface KnownGuide {
  id: number;
  path: string;
  size: number;
  mtime: number;
  fingerprint: string | null;
  title: string;
  publisher: string | null;
  year: number | null;
  consoles: string;
  general: number;
}

export interface GuideScan {
  db: Database;
  /** The magazines folder. */
  root: string;
  /** The guides' folder in it, as it's written there: none when it's missing (two on a disk that tells case apart). */
  folders: string[];
  skip: readonly string[];
  log: Logger;
  progress: (line: string) => void;
}

/**
 * Reads the guides' folder, at any depth, into the guides table: each file's name, and a CBZ's table of contents. A
 * file that hasn't changed isn't opened again. A guide that moved or was renamed keeps its row, and so its games, when
 * its pages are the same. A PDF, a CBR or a broken CBZ is kept with what's wrong, so that it's never skipped in silence.
 * The message is empty when there are no guides.
 */
export async function scanGuides({ db, root, folders, skip, log, progress }: GuideScan): Promise<{ message: string; warning: boolean }> {
  const known = new Map(
    (db.prepare('SELECT id, path, file_size AS size, file_mtime AS mtime, fingerprint, title, publisher, year, consoles, general FROM guides').all() as KnownGuide[]).map((r) => [r.path, r]),
  );
  // A folder that isn't there (renamed, or its disk not mounted) isn't the same as an empty one: the games the owner
  // picked for its guides would be lost with them.
  if (folders.length === 0) return known.size > 0 ? { message: `the strategy guides' folder isn't there, so its ${known.size} guides are kept as they were`, warning: true } : { message: '', warning: false };

  let added = 0;
  let changed = 0;
  let moved = 0;
  let failed = 0;
  let locked = 0;
  const missed = (rel: string, err: unknown) => {
    if (isLocked(err)) locked++;
    else failed++;
    log.warn({ context: 'magazines' }, `${rel} couldn't be read: ${err instanceof Error ? err.message : String(err)}`);
  };

  // Every file first, so that a guide at a new path can be told from a copy: its old path is gone.
  const files: { rel: string; folder: string; name: string }[] = [];
  const seen = new Set<string>();
  const walk = async (rel: string, folder: string): Promise<void> => {
    let entries: Dirent[];
    try {
      entries = await readdir(join(root, rel), { withFileTypes: true });
    } catch (err) {
      missed(rel, err);
      for (const p of known.keys()) if (p.startsWith(`${rel}/`)) seen.add(p);
      return;
    }
    for (const e of entries.filter((d) => !skippedName(d.name, skip))) {
      const path = `${rel}/${e.name}`;
      if (e.isDirectory()) await walk(path, folder ? `${folder}/${e.name}` : e.name);
      else if (e.isFile() && /\.(cbz|cbr|pdf)$/i.test(e.name)) {
        files.push({ rel: path, folder, name: e.name });
        seen.add(path);
      }
    }
  };
  for (const folder of folders) {
    progress(folder);
    await walk(folder, '');
  }
  const gone = new Map([...known].filter(([path]) => !seen.has(path)));

  const insert = db.prepare(
    `INSERT INTO guides (path, file_size, file_mtime, fingerprint, title, publisher, year, consoles, general, pages, problem, updated_at)
     VALUES (@path, @size, @mtime, @fingerprint, @title, @publisher, @year, @consoles, @general, @pages, @problem, @now)`,
  );
  const update = db.prepare(
    `UPDATE guides SET path = @path, file_size = @size, file_mtime = @mtime, fingerprint = @fingerprint, title = @title, publisher = @publisher, year = @year,
     consoles = @consoles, general = @general, pages = @pages, problem = @problem, updated_at = @now WHERE id = @id`,
  );
  const rename = db.prepare('UPDATE guides SET title = @title, publisher = @publisher, year = @year, consoles = @consoles, general = @general, updated_at = @now WHERE id = @id');

  for (const file of files) {
    const info = guideFromFileName(file.name, file.folder);
    const named = { title: info.name, publisher: info.publisher, year: info.year, consoles: JSON.stringify(info.consoles), general: info.general ? 1 : 0, now: new Date().toISOString() };
    const path = join(root, file.rel);
    try {
      const st = await stat(path);
      const mtime = Math.round(st.mtimeMs);
      const was = known.get(file.rel);
      if (was && was.size === st.size && was.mtime === mtime) {
        // What a later version reads from the same name takes the place of what an earlier one did.
        if (was.title !== named.title || was.publisher !== named.publisher || was.year !== named.year || was.consoles !== named.consoles || was.general !== named.general) rename.run({ ...named, id: was.id });
        continue;
      }
      let pages = 0;
      let fingerprint: string | null = null;
      let problem: string | null = null;
      const other = /\.(cbr|pdf)$/i.exec(file.name)?.[1]?.toUpperCase();
      if (other) problem = `A ${other} can't be opened here: only a CBZ can`;
      else {
        try {
          const items = await zipContents(path);
          pages = pageNames(items.map((i) => i.name)).length;
          if (pages > 0) fingerprint = pagesFingerprint(items);
          else problem = 'No pages in it';
        } catch (err) {
          // The disk's own trouble (permissions, a share that dropped) says nothing about the file: tried again next time.
          if (isLocked(err) || (err as { errno?: number } | null)?.errno !== undefined) throw err;
          problem = `Not a CBZ that can be read: ${err instanceof Error ? err.message : String(err)}`;
        }
      }
      if (problem) log.warn({ context: 'magazines' }, `${file.rel}: ${problem}`);
      const row = { ...named, path: file.rel, size: st.size, mtime, fingerprint, pages, problem };
      const same = was || fingerprint === null ? [] : [...gone.values()].filter((o) => o.fingerprint === fingerprint);
      const from = same.find((o) => o.path.endsWith(`/${file.name}`)) ?? same[0];
      if (was) {
        update.run({ ...row, id: was.id });
        changed++;
      } else if (from) {
        update.run({ ...row, id: from.id });
        gone.delete(from.path);
        moved++;
      } else {
        insert.run(row);
        added++;
      }
    } catch (err) {
      missed(file.rel, err);
    }
  }
  // A guide that couldn't be read may be a gone one at its new path: nothing is forgotten until everything was read.
  const unsure = failed > 0 || locked > 0;
  const forget = db.prepare('DELETE FROM guides WHERE id = ?');
  if (!unsure) for (const g of gone.values()) forget.run(g.id);

  const { n, bad } = db.prepare('SELECT count(*) AS n, count(problem) AS bad FROM guides').get() as { n: number; bad: number };
  if (n === 0 && gone.size === 0 && !unsure) return { message: '', warning: false };
  const parts = [
    `${n} strategy ${n === 1 ? 'guide' : 'guides'}`,
    added > 0 && `${added} new`,
    changed > 0 && `${changed} changed`,
    moved > 0 && `${moved} moved`,
    !unsure && gone.size > 0 && `${gone.size} gone`,
    bad > 0 && `${bad} that can't be opened here (a PDF, a CBR or a broken CBZ: the log names them)`,
    failed > 0 && `${failed} couldn't be read`,
    locked > 0 && `${locked} couldn't be opened (their permissions: Help > Magazines)`,
  ];
  return { message: parts.filter(Boolean).join(', '), warning: unsure };
}
