// Keeps each photo in this browser until it's saved on the server, so one still waiting isn't lost when
// the page closes. It has its own database: offline.ts opens the app's other one at a fixed version.

/** A photo of a copy, waiting to be saved. */
export interface KeptPhoto {
  /** The copy's key. */
  key: string;
  slot: string;
  photo: Blob;
  /** When it was taken, in milliseconds. It tells a retaken photo from the earlier one of its slot. */
  takenAt: number;
  /** The rest of what sending it needs, fixed when it was taken: the game and its console, the longest side, usually sideways or not. */
  game: string;
  maxSide: number;
  sideways: boolean;
}

/** As stored: the photo's bytes, since Safari has had trouble keeping whole files. */
interface StoredPhoto extends Omit<KeptPhoto, 'photo'> {
  bytes: ArrayBuffer;
  type: string;
}

const DB_NAME = 'squirrelcade-photos';
const STORE = 'photos';
/** A photo is given up after this long, saved or not. */
export const KEEP_PHOTOS_MS = 3 * 24 * 60 * 60 * 1000;

const idOf = (key: string, slot: string) => `${key}\n${slot}`;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

/** Runs `run` in one transaction, and resolves only once the browser says it's written. */
async function change(run: (store: IDBObjectStore) => void): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      run(tx.objectStore(STORE));
    });
  } finally {
    db.close();
  }
}

let last: Promise<unknown> = Promise.resolve();

/** One at a time, in the order asked: a photo still being written can't land after its removal, or after signing out. */
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const mine = last.then(run);
  last = mine.catch(() => undefined);
  return mine;
}

/** Keeps a photo, in place of an earlier one of the same slot. False when it couldn't (storage off or full). */
export function keepPhoto({ key, slot, photo, takenAt, game, maxSide, sideways }: KeptPhoto): Promise<boolean> {
  return inTurn(async () => {
    try {
      const stored: StoredPhoto = { key, slot, bytes: await photo.arrayBuffer(), type: photo.type, takenAt, game, maxSide, sideways };
      await change((store) => store.put(stored, idOf(key, slot)));
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * Removes a photo that was saved or given up. One retaken since then stays; an earlier one goes too (it's still
 * there when the retake couldn't be kept), or it could be sent later and take the retake's place.
 */
export function removeKeptPhoto({ key, slot, takenAt }: Pick<KeptPhoto, 'key' | 'slot' | 'takenAt'>): Promise<void> {
  return inTurn(async () => {
    try {
      await change((store) => {
        const found = store.get(idOf(key, slot));
        found.onsuccess = () => {
          const kept = found.result as StoredPhoto | undefined;
          if (kept && kept.takenAt <= takenAt) store.delete(idOf(key, slot));
        };
      });
    } catch {
      // It goes when it's too old.
    }
  });
}

/** The photos still kept, in the order they were taken. Ones past KEEP_PHOTOS_MS are deleted instead. */
export function keptPhotos(now = Date.now()): Promise<KeptPhoto[]> {
  return inTurn(async () => {
    const kept: StoredPhoto[] = [];
    try {
      await change((store) => {
        const all = store.getAll();
        all.onsuccess = () => {
          for (const p of all.result as StoredPhoto[]) {
            // Either way: a clock that was set back mustn't keep a photo for longer.
            if (Math.abs(now - p.takenAt) > KEEP_PHOTOS_MS) store.delete(idOf(p.key, p.slot));
            else kept.push(p);
          }
        };
      });
    } catch {
      // The ones that were read still count.
    }
    return kept
      .sort((a, b) => a.takenAt - b.takenAt)
      .map(({ bytes, type, ...photo }) => ({ ...photo, photo: new Blob([bytes], { type }) }));
  });
}

/** Removes every kept photo, on signing out. */
export function clearKeptPhotos(): Promise<void> {
  return inTurn(async () => {
    try {
      await change((store) => store.clear());
    } catch {
      // Nothing kept.
    }
  });
}

/** Removes every kept photo of one copy, once the copy is out of the collection. */
export function removeCopyPhotos(key: string): Promise<void> {
  return inTurn(async () => {
    try {
      await change((store) => {
        const all = store.getAll();
        all.onsuccess = () => {
          for (const p of all.result as StoredPhoto[]) if (p.key === key) store.delete(idOf(p.key, p.slot));
        };
      });
    } catch {
      // They go when they're too old.
    }
  });
}
