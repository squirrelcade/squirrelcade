/**
 * Sends one page picture to the Japanese reader (tools/japanese-reader) and gives back its text.
 * The picture goes to the address given and nowhere else: a redirect counts as a failure.
 */
import { z } from 'zod';

/** A page takes a few seconds, and may wait behind others at the reader. */
export const PAGE_READER_LIMIT_MS = 120_000;

/** The reader's answers about the picture itself: none in it, too big, or not one it can open. */
const UNREADABLE = new Set([400, 413, 422]);

const Answer = z.object({ lines: z.array(z.object({ text: z.string() })) });

/** Where the reader takes pages or says it's up, or null when the address isn't a plain http or https one. */
function readerUrl(address: string, part: 'read' | 'health'): URL | null {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password || url.search || url.hash) return null;
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${part}`;
  return url;
}

/**
 * The page's text, a line of print to a line ('' when the page has none). 'unreadable' when the reader can't
 * read this picture, so sending it again won't help. 'too slow' when no answer came within the limit: that can be
 * the page or the reader (readerAnswers tells them apart). 'not available' when there's no usable address, `stop`
 * was called, or the reader is down, busy, or answers with anything else. Never throws.
 */
export async function readJapanesePage(
  address: string,
  image: Uint8Array,
  { limitMs = PAGE_READER_LIMIT_MS, stop }: { limitMs?: number; stop?: AbortSignal } = {},
): Promise<{ text: string } | 'unreadable' | 'too slow' | 'not available'> {
  const url = readerUrl(address, 'read');
  if (!url) return 'not available';
  const limit = AbortSignal.timeout(limitMs);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Uint8Array(image),
      redirect: 'error',
      signal: stop ? AbortSignal.any([stop, limit]) : limit,
    });
    if (!response.ok) {
      await response.body?.cancel();
      return UNREADABLE.has(response.status) ? 'unreadable' : 'not available';
    }
    const { lines } = Answer.parse(await response.json());
    return { text: lines.map((line) => line.text).join('\n') };
  } catch {
    return limit.aborted && !stop?.aborted ? 'too slow' : 'not available';
  }
}

/** Whether the reader is up and answering. Sends nothing but the question. Never throws. */
export async function readerAnswers(address: string, { limitMs = 10_000 }: { limitMs?: number } = {}): Promise<boolean> {
  const url = readerUrl(address, 'health');
  if (!url) return false;
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(limitMs) });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}
