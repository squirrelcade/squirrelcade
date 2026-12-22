// PriceCharting's own picture of a product, kept so a copy's cover photo can be looked at beside it (D261): the
// edition check's second layer. The browser extension reads the picture from the product's page on the owner's
// click, one small picture per product, and it is kept for good: a product's picture doesn't change, so it is never
// asked for twice. Kept in app_state, one row per product, so nothing here needs a table of its own.
import { eq, like } from 'drizzle-orm';
import type { Db } from './db/index.js';
import { appState } from './db/schema.js';

const PREFIX = 'pc-picture:';

/** PriceCharting's product ids are plain numbers; a made-up id ("s-…") has no page to read a picture from. */
export const PC_PICTURE_ID = /^\d{1,12}$/;

/** The picture kinds kept. */
const MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** The most a kept picture may weigh, in bytes: PriceCharting's small size is about 12 KB. */
export const PC_PICTURE_MAX_BYTES = 400_000;

export interface PcPicture {
  mime: string;
  data: Buffer;
}

/** The products whose picture is kept. */
export function pcPictureIds(db: Db): Set<string> {
  const rows = db.select({ key: appState.key }).from(appState).where(like(appState.key, `${PREFIX}%`)).all();
  return new Set(rows.map((row) => row.key.slice(PREFIX.length)));
}

/** Keeps a product's picture; false when it isn't a picture this keeps (the kind, the size, the id). */
export function savePcPicture(db: Db, pcId: string, mime: string, base64: string): boolean {
  if (!PC_PICTURE_ID.test(pcId) || !MIMES.has(mime)) return false;
  if (typeof base64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return false;
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length === 0 || bytes.length > PC_PICTURE_MAX_BYTES) return false;
  const value = JSON.stringify({ mime, data: bytes.toString('base64'), at: new Date().toISOString() });
  db.insert(appState).values({ key: PREFIX + pcId, value }).onConflictDoUpdate({ target: appState.key, set: { value } }).run();
  return true;
}

/** A product's kept picture, or null. */
export function readPcPicture(db: Db, pcId: string): PcPicture | null {
  if (!PC_PICTURE_ID.test(pcId)) return null;
  const row = db.select().from(appState).where(eq(appState.key, PREFIX + pcId)).get();
  if (!row) return null;
  try {
    const kept = JSON.parse(row.value) as { mime?: unknown; data?: unknown };
    if (typeof kept.mime !== 'string' || !MIMES.has(kept.mime) || typeof kept.data !== 'string') return null;
    return { mime: kept.mime, data: Buffer.from(kept.data, 'base64') };
  } catch {
    return null;
  }
}
