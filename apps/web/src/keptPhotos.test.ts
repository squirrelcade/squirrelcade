import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearKeptPhotos, KEEP_PHOTOS_MS, keepPhoto, keptPhotos, removeCopyPhotos, removeKeptPhoto } from './keptPhotos';

/** Just enough of IndexedDB: one store, whose changes count only once their transaction completes. */
function fakeIndexedDb() {
  const state = { rows: new Map<string, unknown>(), full: false };
  const open = () => {
    const request: Record<string, unknown> & { onsuccess?: () => void } = {};
    request.result = {
      close: () => undefined,
      transaction: () => {
        const draft = new Map(state.rows);
        const tx: { error: unknown; oncomplete?: () => void; onabort?: () => void } = { error: null };
        let waiting = 0;
        const ask = (run: () => unknown) => {
          const r: { result?: unknown; onsuccess?: () => void } = {};
          waiting++;
          setTimeout(() => {
            r.result = run();
            r.onsuccess?.();
            if (--waiting > 0) return;
            if (tx.error) return tx.onabort?.();
            state.rows = draft;
            tx.oncomplete?.();
          }, 0);
          return r;
        };
        return Object.assign(tx, {
          objectStore: () => ({
            get: (id: string) => ask(() => structuredClone(draft.get(id))),
            getAll: () => ask(() => structuredClone([...draft.values()])),
            put: (value: unknown, id: string) =>
              ask(() => {
                if (state.full) tx.error = new Error('QuotaExceededError');
                else draft.set(id, structuredClone(value));
              }),
            delete: (id: string) => ask(() => void draft.delete(id)),
            clear: () => ask(() => draft.clear()),
          }),
        });
      },
    };
    setTimeout(() => request.onsuccess?.(), 0);
    return request;
  };
  return { state, open };
}

const NOW = 1_800_000_000_000;
const shot = (slot: string, takenAt = NOW, text = slot, key = 'copy-1') => ({
  key,
  slot,
  takenAt,
  photo: new Blob([text], { type: 'image/jpeg' }),
  game: 'Made-up Game (Wii)',
  maxSide: 1600,
  sideways: slot === 'Disc',
});
const slots = async (now = NOW) => (await keptPhotos(now)).map((p) => p.slot);

describe('keptPhotos', () => {
  let db: ReturnType<typeof fakeIndexedDb>;
  beforeEach(() => {
    db = fakeIndexedDb();
    vi.stubGlobal('indexedDB', db);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('gives back the photo with everything that was kept, in the order they were taken', async () => {
    expect(await keepPhoto(shot('Disc', NOW + 2))).toBe(true);
    expect(await keepPhoto(shot('Front', NOW + 1, 'the front', 'copy-2'))).toBe(true);
    const [front, disc] = await keptPhotos(NOW);
    expect(front).toMatchObject({ key: 'copy-2', slot: 'Front', takenAt: NOW + 1 });
    expect(await front!.photo.text()).toBe('the front');
    expect(front!.photo.type).toBe('image/jpeg');
    expect(front).toMatchObject({ game: 'Made-up Game (Wii)', maxSide: 1600, sideways: false });
    expect(disc).toMatchObject({ slot: 'Disc', sideways: true });
  });

  it('keeps one photo per slot: the latest', async () => {
    await keepPhoto(shot('Front', NOW, 'blurry'));
    await keepPhoto(shot('Front', NOW + 5, 'sharp'));
    const kept = await keptPhotos(NOW);
    expect(kept).toHaveLength(1);
    expect(await kept[0]!.photo.text()).toBe('sharp');
  });

  it('removes a saved photo, but not one retaken since', async () => {
    await keepPhoto(shot('Front'));
    await keepPhoto(shot('Back', NOW + 5));
    await removeKeptPhoto(shot('Front'));
    await removeKeptPhoto(shot('Back', NOW));
    expect(await slots()).toEqual(['Back']);
  });

  it("removes the earlier photo once its retake is saved, when the retake couldn't be kept", async () => {
    await keepPhoto(shot('Front', NOW, 'blurry'));
    db.state.full = true;
    expect(await keepPhoto(shot('Front', NOW + 5, 'sharp'))).toBe(false);
    await removeKeptPhoto(shot('Front', NOW + 5));
    expect(await slots()).toEqual([]);
  });

  it('removes a photo that is still being written', async () => {
    void keepPhoto(shot('Front'));
    await removeKeptPhoto(shot('Front'));
    expect(await slots()).toEqual([]);
  });

  it('deletes photos older than the limit, and keeps the rest', async () => {
    await keepPhoto(shot('Old', NOW - KEEP_PHOTOS_MS - 1));
    await keepPhoto(shot('Recent', NOW - KEEP_PHOTOS_MS));
    await keepPhoto(shot('Wrong clock', NOW + KEEP_PHOTOS_MS + 1));
    expect(await slots()).toEqual(['Recent']);
    expect(db.state.rows.size).toBe(1);
  });

  it('keeps nothing after signing out, even one that was still being written', async () => {
    await keepPhoto(shot('Front'));
    void keepPhoto(shot('Back'));
    await clearKeptPhotos();
    expect(db.state.rows.size).toBe(0);
  });

  it("removes one copy's photos, even one that was still being written, and no other copy's", async () => {
    await keepPhoto(shot('Front'));
    await keepPhoto(shot('Front', NOW, 'the front', 'copy-2'));
    void keepPhoto(shot('Back'));
    await removeCopyPhotos(shot('Front').key);
    expect((await keptPhotos(NOW)).map((p) => p.key)).toEqual(['copy-2']);
    expect(db.state.rows.size).toBe(1);
  });

  it("says when a photo couldn't be kept, and goes on with the next", async () => {
    db.state.full = true;
    expect(await keepPhoto(shot('Front'))).toBe(false);
    db.state.full = false;
    expect(await keepPhoto(shot('Back'))).toBe(true);
    expect(await slots()).toEqual(['Back']);
  });

  it('never fails without storage', async () => {
    vi.stubGlobal('indexedDB', undefined);
    expect(await keepPhoto(shot('Front'))).toBe(false);
    await removeKeptPhoto(shot('Front'));
    await clearKeptPhotos();
    await removeCopyPhotos('copy-1');
    expect(await keptPhotos(NOW)).toEqual([]);
  });
});
