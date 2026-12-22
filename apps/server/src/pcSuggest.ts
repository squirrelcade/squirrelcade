import { eq, like } from 'drizzle-orm';
import type { Db } from './db/index.js';
import { appState } from './db/schema.js';

/**
 * PriceCharting ID suggestions (D258). A copy added here has no PriceCharting ID until the owner pastes one. The
 * browser extension can search PriceCharting for it (on the owner's click, from their own browser) and leave up to
 * three products here; the owner picks one on Send to PriceCharting or says none is it. Nothing here asks PriceCharting
 * anything, and nothing needs the extension: pasting a link or an ID works as before.
 */
export interface PcCandidate {
  pcId: string;
  title: string;
  console: string;
}
export interface PcSuggestion {
  /** Empty: searched and nothing fit, or the owner said none is it. It isn't searched again. */
  candidates: PcCandidate[];
  at: string;
}

const PREFIX = 'pc-suggest:';
const ID = /^\d{1,12}$/;
const text = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

/** What the extension sent, cleaned: at most three products, each with a PriceCharting ID, none twice. Null when it isn't a list. */
export function cleanCandidates(input: unknown): PcCandidate[] | null {
  if (!Array.isArray(input)) return null;
  const out: PcCandidate[] = [];
  for (const raw of input) {
    const c = (raw ?? {}) as Record<string, unknown>;
    const pcId = String(c.pcId ?? '').trim();
    if (!ID.test(pcId) || out.some((o) => o.pcId === pcId)) continue;
    out.push({ pcId, title: text(c.title), console: text(c.console) });
    if (out.length === 3) break;
  }
  return out;
}

export function pcSuggestions(db: Db): Record<string, PcSuggestion> {
  const out: Record<string, PcSuggestion> = {};
  for (const row of db.select().from(appState).where(like(appState.key, `${PREFIX}%`)).all()) {
    try {
      const v = JSON.parse(row.value) as PcSuggestion;
      if (Array.isArray(v?.candidates)) out[row.key.slice(PREFIX.length)] = v;
    } catch {
      // A row that can't be read is as good as none.
    }
  }
  return out;
}

export function savePcSuggestion(db: Db, copyId: number, candidates: PcCandidate[], now = new Date()): void {
  const value = JSON.stringify({ candidates, at: now.toISOString() } satisfies PcSuggestion);
  db.insert(appState).values({ key: PREFIX + copyId, value }).onConflictDoUpdate({ target: appState.key, set: { value } }).run();
}

export function dropPcSuggestion(db: Db, copyId: number): void {
  db.delete(appState).where(eq(appState.key, PREFIX + copyId)).run();
}

/** Suggestions for copies that are gone or have their ID now are of no use: only the listed copies' are kept. */
export function prunePcSuggestions(db: Db, keep: Set<number>): void {
  for (const id of Object.keys(pcSuggestions(db))) if (!keep.has(Number(id))) dropPcSuggestion(db, Number(id));
}
