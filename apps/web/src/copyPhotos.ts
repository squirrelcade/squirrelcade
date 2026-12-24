import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { api } from './api';
import { shrinkPhoto, TOUCHED } from './CopyDetails';
import { notifyError, notifySuccess } from './hooks';
import { clearKeptPhotos, keepPhoto, keptPhotos, removeCopyPhotos, removeKeptPhoto, type KeptPhoto } from './keptPhotos';
import { signOutText } from './photoSavingText';
import { uploadLimitMs, withTimeLimit, worthAnotherTry } from './photoTimeLimit';
import { createPhotoUploads, type PhotoUploads } from './photoUploads';

/** A copy's standard photo on its way to the server, with everything it needs fixed when it was taken. */
interface CopyPhoto extends Omit<KeptPhoto, 'photo'> {
  file: File;
  /** Left from an earlier visit, so its slot may have been filled since. */
  leftover?: boolean;
}

const idOf = (key: string, slot: string) => `${key}\n${slot}`;

/** What became of a leftover's place: free, taken by another photo, or gone with its copy. A check that fails throws. */
async function placeOf({ key, slot }: CopyPhoto): Promise<'free' | 'filled' | 'gone'> {
  const copy = await withTimeLimit(uploadLimitMs(0), (signal) =>
    api<{ owned?: boolean; photos: { slot: string }[] }>(`/copy?key=${encodeURIComponent(key)}`, { signal }),
  );
  // Only a clear no: a server from before this was added doesn't say.
  if (copy.owned === false) return 'gone';
  return copy.photos.some((p) => p.slot === slot) ? 'filled' : 'free';
}

/** Shrinks and saves one photo; one taken the other way than usual says so (D162). */
async function send({ key, slot, file, maxSide, sideways }: CopyPhoto): Promise<void> {
  const form = new FormData();
  form.append('key', key);
  form.append('slot', slot);
  const size = { width: 0, height: 0 };
  const photo = await shrinkPhoto(file, maxSide, size);
  form.append('file', photo, 'photo.jpg');
  await withTimeLimit(uploadLimitMs(photo.size), (signal) => api('/photos', { method: 'POST', body: form, signal }));
  const landscape = size.width > size.height;
  notifySuccess(
    size.width === size.height || landscape === sideways
      ? `${slot}: kept.`
      : `${slot}: kept. It was taken ${landscape ? 'sideways' : 'upright'}, and ${slot} is usually ${sideways ? 'sideways' : 'upright'}: retake it if it looks wrong.`,
  );
}

/** Exported for its test; the app has one, from `queueFor`. */
export function createQueue(client: QueryClient): PhotoUploads<CopyPhoto> {
  let reloads = 0;
  /** Leftovers not sent because their slot has a photo: they stay kept until they're too old (D274). */
  const held = new WeakSet<CopyPhoto>();
  const queue = createPhotoUploads<CopyPhoto>({
    send: async (photo) => {
      if (photo.leftover) {
        // Asked right before sending, and again on a retry: the slot may have been filled in between.
        const place = await placeOf(photo);
        if (place === 'filled') held.add(photo);
        if (place !== 'free') return;
      }
      await send(photo);
    },
    // Sending it twice leaves no double: the server keeps one photo per slot.
    again: worthAnotherTry,
    pauseMs: 2000,
    onFailed: (error, { game, slot }) => notifyError(error, `${game}: ${slot} couldn't be saved`),
    onDone: (photo) => {
      if (!held.has(photo)) void removeKeptPhoto(photo);
    },
    onSettled: () => {
      const reload = ++reloads;
      void Promise.all(TOUCHED.map((k) => client.invalidateQueries({ queryKey: [k] }))).then(() => {
        // From here the reloaded pages say which photos there are, so one removed later doesn't still count as taken.
        if (reload === reloads && queue.status().pending === 0) queue.forgetSaved();
      });
    },
  });
  return queue;
}

let lastTakenAt = 0;

/** Starts saving a photo at once, and keeps it in this browser until it's saved, in case the page closes first. */
export function addPhoto(queue: PhotoUploads<CopyPhoto>, photo: Omit<CopyPhoto, 'takenAt'>): void {
  // Always later than the one before, so a retake never passes for the photo it replaces.
  lastTakenAt = Math.max(Date.now(), lastTakenAt + 1);
  const { file, ...rest } = { ...photo, takenAt: lastTakenAt };
  // Not waited for: a photo that can't be kept (storage off or full) is still saved. It comes before the
  // upload, so its removal always comes after it.
  void keepPhoto({ ...rest, photo: file });
  queue.add(idOf(photo.key, photo.slot), { ...rest, file });
}

/**
 * Sends the photos an earlier visit kept but didn't get to save. They stay kept until they're saved. One whose
 * copy is gone is dropped, and one whose slot has a photo by now isn't sent: that photo may be the newer one.
 */
export async function sendKeptPhotos(queue: PhotoUploads<CopyPhoto>): Promise<void> {
  for (const { photo, ...rest } of await keptPhotos()) {
    // A photo of the same slot taken since the app started is the newer one.
    if (queue.status().states.has(idOf(rest.key, rest.slot))) continue;
    // A retake must be later than this one too, even if the clock went back in between.
    lastTakenAt = Math.max(lastTakenAt, rest.takenAt);
    queue.add(idOf(rest.key, rest.slot), { ...rest, file: new File([photo], 'photo.jpg', { type: photo.type }), leftover: true });
  }
}

/** One queue for the whole app, not one per window: photos keep saving when the window closes or moves to another copy. */
const queues = new WeakMap<QueryClient, PhotoUploads<CopyPhoto>>();

function queueFor(client: QueryClient): PhotoUploads<CopyPhoto> {
  let queue = queues.get(client);
  if (!queue) {
    queue = createQueue(client);
    queues.set(client, queue);
  }
  return queue;
}

const keptSent = new WeakSet<PhotoUploads<CopyPhoto>>();

/** Picks up the photos left from an earlier visit, once each time the app starts, as soon as `ready` (signed in, and allowed to edit). */
export function useSendKeptPhotos(ready: boolean): void {
  const queue = queueFor(useQueryClient());
  useEffect(() => {
    if (!ready || keptSent.has(queue)) return;
    keptSent.add(queue);
    void sendKeptPhotos(queue);
  }, [ready, queue]);
}

/** Every photo still being saved or that failed, whichever copy it's of. */
export function useCopyPhotosStatus() {
  const queue = queueFor(useQueryClient());
  const { pending, failures } = useSyncExternalStore(queue.subscribe, queue.status);
  return { pending, failed: failures, retry: queue.retry };
}

/** For signing out: asks first when photos aren't saved yet, and lets go of them once signed out. */
export function signingOut(queue: PhotoUploads<CopyPhoto>) {
  return {
    mayLeave: () => {
      const { pending, failed } = queue.status();
      return pending + failed === 0 || window.confirm(signOutText(pending + failed));
    },
    drop: () => {
      queue.drop(() => true);
      return clearKeptPhotos();
    },
  };
}

export const usePhotosOnSignOut = () => signingOut(queueFor(useQueryClient()));

/** Lets go of a copy's photos once it's out of the collection: there's nothing left to save them to. */
export function dropCopyPhotos(queue: PhotoUploads<CopyPhoto>, key: string): Promise<void> {
  queue.drop((photo) => photo.key === key);
  return removeCopyPhotos(key);
}

/** The standard photos of the copy `key`, saved in the background so the next one can be taken right away. */
export function useCopyPhotos(key: string) {
  const queue = queueFor(useQueryClient());
  useSyncExternalStore(queue.subscribe, queue.status);
  // Read from the queue itself: the camera asks right after a photo is taken, before the page is drawn again.
  const state = (slot: string) => queue.status().states.get(idOf(key, slot));
  return {
    drop: () => dropCopyPhotos(queue, key),
    add: (slot: string, file: File, options: { game: string; maxSide: number; sideways: boolean }) => addPhoto(queue, { key, slot, file, ...options }),
    /** Taken and still being saved. */
    saving: (slot: string) => state(slot) === 'waiting' || state(slot) === 'sending',
    /** Taken, and saved or being saved. One that failed isn't: it's asked for again. */
    taken: (slot: string) => state(slot) !== undefined && state(slot) !== 'failed',
  };
}
