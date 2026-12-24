import type { StackResult } from '@squirrelcade/core';
import { api, ApiError, errorMessage } from './api';
import { unreachable, waitAtMost } from './offline';

/** A stack photo being read, as the server tells it. */
export interface StackJob {
  id: string;
  state: 'waiting' | 'reading' | 'done' | 'failed';
  error: string | null;
  results: StackResult[] | null;
}

/** What a test replaces: the server, and the clock. */
export interface StackJobTools {
  send: (photo: string) => Promise<StackJob>;
  look: (id: string) => Promise<StackJob>;
  wait: (ms: number) => Promise<void>;
  now: () => number;
}

const tools: StackJobTools = {
  send: (photo) => api<StackJob>('/intake/stack/photo', { method: 'POST', json: { photo }, signal: waitAtMost(undefined, 60_000) }),
  look: (id) => api<StackJob>(`/intake/stack/photo/${encodeURIComponent(id)}`, { signal: waitAtMost(undefined, 20_000) }),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
};

const EVERY = 2000;
const AT_MOST = 11 * 60_000;
/** Lost connections in a row before giving up: a locked phone drops a few. */
const MISSES = 5;

/**
 * Sends a stack's photo and waits until it's read: the matches, top of the
 * stack first, or null when `alive` says nobody is waiting any more.
 */
export async function readStackPhoto(photo: string, alive: () => boolean, t: StackJobTools = tools): Promise<StackResult[] | null> {
  let job = await t.send(photo);
  const until = t.now() + AT_MOST;
  let misses = 0;
  while (alive()) {
    if (job.state === 'done') return job.results ?? [];
    if (job.state === 'failed') throw new Error(job.error ?? 'The photo could not be read.');
    // Looked at once more after a long sleep, so a photo read while the phone was locked still counts.
    const last = t.now() > until;
    if (!last) await t.wait(EVERY);
    if (!alive()) return null;
    try {
      job = await t.look(job.id);
      misses = 0;
    } catch (err) {
      misses += 1;
      if (!unreachable(err) || misses >= MISSES || last) throw err;
      continue;
    }
    if (last && (job.state === 'waiting' || job.state === 'reading')) throw new Error('Reading the photo took too long.');
  }
  return null;
}

/** Why a stack's photo wasn't read, in words for the page. */
export function stackFailure(err: unknown): string {
  // No model to read with also answers 502, with its own words.
  if (err instanceof ApiError && err.code === 'vision') return err.message;
  if (unreachable(err)) return "Squirrelcade can't be reached right now. Check the connection.";
  return errorMessage(err);
}
