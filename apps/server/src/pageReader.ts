/**
 * Sends one page picture to the Japanese reader (tools/japanese-reader) and gives back its text.
 * The picture goes to the address given and nowhere else: a redirect counts as a failure.
 */
import { z } from 'zod';

/** A page takes a few seconds, and may wait behind others at the reader. */
export const PAGE_READER_LIMIT_MS = 120_000;

/** The reader's answers about the picture itself: none in it, too big, or not one it can open. */
const UNREADABLE = new Set([400, 413, 422]);

const size = z.number().positive();
const at = z.number();
const Answer = z.object({
  width: size,
  height: size,
  lines: z.array(z.object({ text: z.string(), box: z.tuple([at, at, at, at]) })),
});

/** A page as the reader read it. Boxes are [left, top, right, bottom], in the pixels of the picture it was sent. */
export interface ReadPage {
  /** A line of print to a line; '' when the page has none. */
  text: string;
  width: number;
  height: number;
  lines: { text: string; box: [number, number, number, number] }[];
}

/** A page's lines as the reader gives them, or as an export keeps them (`page.json`), with its text; null for anything else. */
export function asReadPage(json: string): ReadPage | null {
  try {
    return withText(Answer.parse(JSON.parse(json)));
  } catch {
    return null;
  }
}

const withText = (page: z.infer<typeof Answer>): ReadPage => ({ ...page, text: page.lines.map((line) => line.text).join('\n') });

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
 * The page's text, and where each line is on it. 'unreadable' when the reader can't
 * read this picture, so sending it again won't help. 'too slow' when no answer came within the limit: that can be
 * the page or the reader (readerAnswers tells them apart). 'busy' when enough pages are waiting for it already.
 * 'lost' when it couldn't be reached or the connection was cut: it's down, or was for a moment.
 * 'not available' when there's no usable address, `stop` was called, or it answers with anything else. Never throws.
 */
export async function readJapanesePage(
  address: string,
  image: Uint8Array,
  { limitMs = PAGE_READER_LIMIT_MS, stop }: { limitMs?: number; stop?: AbortSignal } = {},
): Promise<ReadPage | 'unreadable' | 'too slow' | 'busy' | 'lost' | 'not available'> {
  const url = readerUrl(address, 'read');
  if (!url) return 'not available';
  const limit = AbortSignal.timeout(limitMs);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Uint8Array(image),
      // Not followed: it comes back as an answer that isn't ok.
      redirect: 'manual',
      signal: stop ? AbortSignal.any([stop, limit]) : limit,
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 503) return 'busy';
      return UNREADABLE.has(response.status) ? 'unreadable' : 'not available';
    }
    return withText(Answer.parse(await response.json()));
  } catch (error) {
    if (stop?.aborted) return 'not available';
    if (limit.aborted) return 'too slow';
    // fetch throws a TypeError for a connection that failed or was cut. An answer that makes no sense is another error.
    return error instanceof TypeError ? 'lost' : 'not available';
  }
}

/** What the reader says when it's up (tools/japanese-reader/server.mjs). */
const Up = z.object({ ok: z.literal(true), reader: z.literal('japanese'), version: z.literal(1) });

/**
 * Whether the reader is up. Something else answering at its address, or a version this app doesn't know, counts as
 * not. Sends nothing but the question. Never throws.
 */
export async function readerAnswers(address: string, { limitMs = 10_000 }: { limitMs?: number } = {}): Promise<boolean> {
  const url = readerUrl(address, 'health');
  if (!url) return false;
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(limitMs) });
    if (!response.ok) {
      await response.body?.cancel();
      return false;
    }
    return Up.safeParse(await response.json()).success;
  } catch {
    return false;
  }
}
