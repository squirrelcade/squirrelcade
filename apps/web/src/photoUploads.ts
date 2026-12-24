import {
  nextUpload,
  queueUpload,
  retryUploads,
  uploadCounts,
  uploadDone,
  uploadFailed,
  uploadSending,
  type Upload,
} from '@squirrelcade/core';

// Saves photos in the background, one after another, so the camera is ready for the next one right
// away. It knows nothing of the page: it's told how to send a photo, and says how each one stands.

export type PhotoState = 'waiting' | 'sending' | 'saved' | 'failed';

export interface PhotoUploadsStatus<T> {
  /** How each photo stands, by its id: the latest one taken, when it was taken again. */
  states: ReadonlyMap<string, PhotoState>;
  /** Photos still to be saved, the one being sent included. */
  pending: number;
  /** Photos that couldn't be saved, kept until they're tried again or given up. */
  failed: number;
  /** Those photos themselves, in the order they were taken. */
  failures: readonly T[];
}

export interface PhotoUploadsOptions<T> {
  /** Saves one photo. Anything slow (making it smaller) belongs here, not before `add`. */
  send: (data: T, id: string) => Promise<unknown>;
  /** Whether a photo that failed is sent once more by itself before it counts as failed. Without it, never. */
  again?: (error: unknown) => boolean;
  /** How long to wait before that second try, in milliseconds. */
  pauseMs?: number;
  /** A photo couldn't be saved. */
  onFailed?: (error: unknown, data: T) => void;
  /** A photo isn't needed any more: it was saved, taken again or given up. One that failed still is. */
  onDone?: (data: T) => void;
  /** Nothing is waiting any more, and something was saved since the last time: reload once. */
  onSettled?: () => void;
}

export interface PhotoUploads<T> {
  /** Takes a photo and returns at once. One with the same id replaces the earlier one. */
  add: (id: string, data: T) => void;
  /** Sends every failed photo again. */
  retry: () => void;
  /** Gives up the failed photos (the person chose to lose them). */
  dropFailed: () => void;
  /** Gives up every photo `match` picks, also the one being sent: whatever comes of that one is ignored, and it isn't tried again. */
  drop: (match: (data: T) => boolean) => void;
  /** Forgets which photos were saved, once the page itself shows them. */
  forgetSaved: () => void;
  /** The same object until something changes, as React's useSyncExternalStore needs. */
  status: () => PhotoUploadsStatus<T>;
  /** Calls back after every change; returns how to stop. */
  subscribe: (listener: () => void) => () => void;
}

export function createPhotoUploads<T>(options: PhotoUploadsOptions<T>): PhotoUploads<T> {
  let queue: Upload<T>[] = [];
  let unreported = false;
  const saved = new Set<string>();
  const listeners = new Set<() => void>();
  let current: PhotoUploadsStatus<T> = { states: new Map(), pending: 0, failed: 0, failures: [] };

  const change = (next: Upload<T>[]) => {
    queue = next;
    const states = new Map<string, PhotoState>();
    for (const id of saved) states.set(id, 'saved');
    const taken = [...queue].sort((a, b) => a.n - b.n);
    for (const u of taken) states.set(u.id, u.state);
    current = { states, ...uploadCounts(queue), failures: taken.filter((u) => u.state === 'failed').map((u) => u.data) };
    for (const listener of [...listeners]) listener();
  };

  /** The photo being sent. Marked here when it's given up: the queue's numbers start again once it's empty, so they can't tell. */
  let turn: { data: T; dropped: boolean } | null = null;

  const takenAgain = ({ id, n }: Upload<T>) => queue.some((u) => u.id === id && u.n > n);

  /** Sends a photo, once more if that can help. Null when it's saved. It stays "sending" throughout. */
  const attempt = async (photo: Upload<T>, mine: { dropped: boolean }): Promise<{ error: unknown } | null> => {
    for (let tries = 1; ; tries++) {
      try {
        await options.send(photo.data, photo.id);
        return null;
      } catch (error) {
        if (tries > 1 || !options.again?.(error)) return { error };
        await new Promise((r) => setTimeout(r, options.pauseMs ?? 0));
        // A later photo took its place during the wait: this one isn't needed any more.
        if (mine.dropped || takenAgain(photo)) return { error };
      }
    }
  };

  const pump = async () => {
    // Null while one is being sent, so calling this again never sends two at once.
    for (let next = nextUpload(queue); next; next = nextUpload(queue)) {
      const { n, id, data } = next;
      change(uploadSending(queue, n));
      const mine = { data, dropped: false };
      turn = mine;
      const failure = await attempt(next, mine);
      if (turn === mine) turn = null;
      // Given up meanwhile: it's out of the queue already.
      if (mine.dropped) continue;
      if (!failure) {
        saved.add(id);
        unreported = true;
        change(uploadDone(queue, n));
        options.onDone?.(data);
      } else if (takenAgain(next)) {
        // It was taken again meanwhile: only the later photo counts. Kept, this one could be sent
        // again after it and take its place.
        change(uploadDone(queue, n));
        options.onDone?.(data);
      } else {
        change(uploadFailed(queue, n));
        options.onFailed?.(failure.error, data);
      }
    }
    if (unreported && uploadCounts(queue).pending === 0) {
      unreported = false;
      options.onSettled?.();
    }
  };

  return {
    add: (id, data) => {
      change(queueUpload(queue, id, data));
      void pump();
    },
    retry: () => {
      change(retryUploads(queue));
      void pump();
    },
    dropFailed: () => {
      const dropped = current.failures;
      change(queue.filter((u) => u.state !== 'failed'));
      for (const data of dropped) options.onDone?.(data);
    },
    drop: (match) => {
      const dropped = queue.filter((u) => match(u.data));
      if (turn && match(turn.data)) turn.dropped = true;
      change(queue.filter((u) => !dropped.includes(u)));
      for (const u of dropped) options.onDone?.(u.data);
    },
    forgetSaved: () => {
      saved.clear();
      change(queue);
    },
    status: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
