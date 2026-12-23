/**
 * Sends one page picture to the Japanese reader (tools/japanese-reader) and gives back its text.
 * The picture goes to the address given and nowhere else: a redirect counts as a failure.
 */
import { z } from 'zod';

/** A page takes a few seconds, and may wait behind others at the reader. */
export const PAGE_READER_LIMIT_MS = 120_000;

const Answer = z.object({ lines: z.array(z.object({ text: z.string() })) });

/** Where the reader takes pages, or null when the address isn't a plain http or https one. */
function readerUrl(address: string): URL | null {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password || url.search || url.hash) return null;
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/read`;
  return url;
}

/**
 * The page's text, a line of print to a line ('' when the page has none). 'not available' when there's
 * no usable address, or the reader is down, busy, too slow, or answers with anything else. Never throws.
 */
export async function readJapanesePage(
  address: string,
  image: Uint8Array,
  limitMs = PAGE_READER_LIMIT_MS,
): Promise<{ text: string } | 'not available'> {
  const url = readerUrl(address);
  if (!url) return 'not available';
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Uint8Array(image),
      redirect: 'error',
      signal: AbortSignal.timeout(limitMs),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return 'not available';
    }
    const { lines } = Answer.parse(await response.json());
    return { text: lines.map((line) => line.text).join('\n') };
  } catch {
    return 'not available';
  }
}
