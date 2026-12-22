// The uploads waiting to be saved while photos are being taken, so the camera never waits on the
// network. One is sent at a time, in the order they were taken. A failed one stays in the list
// until it's sent again, so no photo is lost quietly.

export type UploadState = 'waiting' | 'sending' | 'failed';

export interface Upload<T> {
  /** Its number in the order the photos were taken. */
  n: number;
  /** What it's a photo of (a copy and a slot): a later photo with the same id replaces it. */
  id: string;
  state: UploadState;
  data: T;
}

/**
 * Adds a photo to send. A waiting or failed one with the same id is dropped (the photo was taken
 * again); one being sent stays, and the new one goes after it, so the later photo is the one kept.
 */
export function queueUpload<T>(queue: Upload<T>[], id: string, data: T): Upload<T>[] {
  const n = queue.reduce((max, u) => Math.max(max, u.n), 0) + 1;
  const kept = queue.filter((u) => u.id !== id || u.state === 'sending');
  return [...kept, { n, id, state: 'waiting', data }];
}

/** The next one to send: the first waiting, and none while one is being sent. */
export function nextUpload<T>(queue: Upload<T>[]): Upload<T> | null {
  if (queue.some((u) => u.state === 'sending')) return null;
  return queue.find((u) => u.state === 'waiting') ?? null;
}

function withState<T>(queue: Upload<T>[], n: number, state: UploadState): Upload<T>[] {
  return queue.map((u) => (u.n === n ? { ...u, state } : u));
}

export function uploadSending<T>(queue: Upload<T>[], n: number): Upload<T>[] {
  return withState(queue, n, 'sending');
}

/** It was saved: it leaves the list. */
export function uploadDone<T>(queue: Upload<T>[], n: number): Upload<T>[] {
  return queue.filter((u) => u.n !== n);
}

/** It couldn't be saved: it stays, marked, until it's tried again. */
export function uploadFailed<T>(queue: Upload<T>[], n: number): Upload<T>[] {
  return withState(queue, n, 'failed');
}

/** Every failed one waits to be sent again, in the order they were taken. */
export function retryUploads<T>(queue: Upload<T>[]): Upload<T>[] {
  return queue.map((u) => (u.state === 'failed' ? { ...u, state: 'waiting' as const } : u));
}

/** How many are still to be saved, and how many of the rest failed. */
export function uploadCounts<T>(queue: Upload<T>[]): { pending: number; failed: number } {
  const failed = queue.filter((u) => u.state === 'failed').length;
  return { pending: queue.length - failed, failed };
}
