import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from './db/index.js';
import { appState, copies, copyTests, platforms } from './db/schema.js';
import type { CopyDetailsService } from './copyDetails.js';
import type { SettingsService } from './settings.js';

/** The note on a rip Squirrelcade recorded itself, from finding the game in RomM. */
export const ROMM_RIP_NOTE = 'Found in RomM';

const STATE_KEY = 'romm.ripsSeen';

/** What RomM has for an owned game: a sure match (not a title-only "possible" one) counts as its rip. */
export type RommOfOwned = (platformKey: string, title: string, productId: string) => { possible: boolean } | null;

/**
 * Marks a copy ripped when its game turns up in RomM (D262): a rip is recorded once per copy, only on the consoles
 * the owner rips, only for a sure match, and never again for a copy it was already recorded for, so a rip the owner
 * takes back (or changes to a failed one) stays as they left it. Off unless collection.ripFromRomm is on.
 */
export class RommRipsService {
  constructor(
    private db: Db,
    private settings: SettingsService,
    private details: CopyDetailsService,
    private rommOfOwned: RommOfOwned,
  ) {}

  private seen(): Set<string> {
    const row = this.db.select().from(appState).where(eq(appState.key, STATE_KEY)).get();
    if (!row) return new Set();
    try {
      const list: unknown = JSON.parse(row.value);
      return new Set(Array.isArray(list) ? list.filter((k): k is string => typeof k === 'string') : []);
    } catch {
      return new Set();
    }
  }

  private saveSeen(seen: Set<string>): void {
    const value = JSON.stringify([...seen]);
    this.db.insert(appState).values({ key: STATE_KEY, value }).onConflictDoUpdate({ target: appState.key, set: { value } }).run();
  }

  /** Records the rips RomM shows; gives how many it added. */
  run(): number {
    if (!this.settings.get('collection.ripFromRomm')) return 0;
    const consoles = new Set(this.settings.get('collection.ripConsoles'));
    if (consoles.size === 0) return 0;
    const ripped = new Set(
      this.db.select({ key: copyTests.copyKey }).from(copyTests).where(eq(copyTests.kind, 'rip')).all().map((r) => r.key),
    );
    const seen = this.seen();
    const rows = this.db
      .select({ key: copies.key, title: copies.title, productId: copies.productId, platformKey: platforms.key })
      .from(copies)
      .innerJoin(platforms, eq(platforms.id, copies.platformId))
      .where(and(isNull(copies.goneAt)))
      .all();
    let added = 0;
    let changed = false;
    for (const c of rows) {
      if (!consoles.has(c.platformKey) || seen.has(c.key)) continue;
      if (ripped.has(c.key)) {
        // Already has a rip the owner recorded: never add one of ours to it later.
        seen.add(c.key);
        changed = true;
        continue;
      }
      const link = this.rommOfOwned(c.platformKey, c.title, c.productId ?? '');
      if (!link || link.possible) continue;
      try {
        this.details.addTest(c.key, { kind: 'rip', result: 'works', note: ROMM_RIP_NOTE, rommSince: new Date().toISOString().slice(0, 10) });
        added += 1;
      } catch {
        // A copy that can't take a rip (a digital one, say) is left alone, and not asked again.
      }
      seen.add(c.key);
      changed = true;
    }
    if (changed) this.saveSeen(seen);
    return added;
  }
}
