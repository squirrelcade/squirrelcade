import { ApiError } from './api';

/** How long a photo of this size may take to upload: 20 seconds, and one more for every 25 KB, so a
 *  slow phone connection (200 kbit/s) still gets it through. */
export function uploadLimitMs(bytes: number): number {
  return 20_000 + Math.ceil(bytes / 25_000) * 1000;
}

/** Runs an upload and stops it when it takes longer than `ms`, so one that hangs doesn't hold up the next. */
export async function withTimeLimit<R>(ms: number, run: (signal: AbortSignal) => Promise<R>): Promise<R> {
  // Not AbortSignal.timeout: older phone browsers don't have it.
  const stop = new AbortController();
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    stop.abort();
  }, ms);
  try {
    return await run(stop.signal);
  } catch (error) {
    throw late ? new Error('It took too long. The connection may be slow.') : error;
  } finally {
    clearTimeout(timer);
  }
}

/** Whether sending it once more could help: yes for a lost connection, a time limit or trouble on
 *  the server, no when the server turned the photo down. */
export function worthAnotherTry(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= 500 || error.status === 408 || error.status === 429;
}
