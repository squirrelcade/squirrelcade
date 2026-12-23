import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { api } from './api';
import { shrinkPhoto, TOUCHED } from './CopyDetails';
import { notifyError, notifySuccess } from './hooks';
import { uploadLimitMs, withTimeLimit, worthAnotherTry } from './photoTimeLimit';
import { createPhotoUploads, type PhotoUploads } from './photoUploads';

/** A copy's standard photo on its way to the server, with everything it needs fixed when it was taken. */
interface CopyPhoto {
  key: string;
  /** The game and its console, for a photo that fails after its window has closed. */
  game: string;
  slot: string;
  file: File;
  maxSide: number;
  /** This slot's photo is usually taken sideways (D162). */
  sideways: boolean;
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

function createQueue(client: QueryClient): PhotoUploads<CopyPhoto> {
  let reloads = 0;
  const queue = createPhotoUploads<CopyPhoto>({
    send,
    // Sending it twice leaves no double: the server keeps one photo per slot.
    again: worthAnotherTry,
    pauseMs: 2000,
    onFailed: (error, { game, slot }) => notifyError(error, `${game}: ${slot} couldn't be saved`),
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

/** Every photo still being saved or that failed, whichever copy it's of. */
export function useCopyPhotosStatus() {
  const queue = queueFor(useQueryClient());
  const { pending, failures } = useSyncExternalStore(queue.subscribe, queue.status);
  return { pending, failed: failures, retry: queue.retry };
}

/** The standard photos of the copy `key`, saved in the background so the next one can be taken right away. */
export function useCopyPhotos(key: string) {
  const queue = queueFor(useQueryClient());
  useSyncExternalStore(queue.subscribe, queue.status);
  const id = (slot: string) => `${key}\n${slot}`;
  // Read from the queue itself: the camera asks right after a photo is taken, before the page is drawn again.
  const state = (slot: string) => queue.status().states.get(id(slot));
  return {
    add: (slot: string, file: File, options: { game: string; maxSide: number; sideways: boolean }) => queue.add(id(slot), { key, slot, file, ...options }),
    /** Taken and still being saved. */
    saving: (slot: string) => state(slot) === 'waiting' || state(slot) === 'sending',
    /** Taken, and saved or being saved. One that failed isn't: it's asked for again. */
    taken: (slot: string) => state(slot) !== undefined && state(slot) !== 'failed',
  };
}
