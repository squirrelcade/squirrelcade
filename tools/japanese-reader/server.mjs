// The reader's address: GET /health says it's up; POST /read takes a page image as the body and
// answers with its lines of text. One page is read at a time, and others wait their turn.
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const BIGGEST = 40 * 1024 * 1024;

/**
 * `most` is how many pages may be in hand, counting the one being read. After `pages` pages (0: never) it takes no
 * more, finishes those in hand, and calls `onDone` once their answers have gone out.
 */
export function makeServer(readPage, { most = 4, pages = 0, onDone = () => {} } = {}) {
  let turn = Promise.resolve();
  let inHand = 0;
  let count = 0;
  let open = 0; // requests not fully answered yet
  let closing = false;
  let done = false;
  const leave = () => {
    if (!closing || done || inHand || open) return;
    done = true;
    onDone();
  };
  return http.createServer(async (req, res) => {
    // Hung up on, not told "busy": to whoever asks, it's already down.
    if (closing) return req.socket.destroy();
    open++;
    res.once('close', () => {
      open--;
      leave();
    });
    const answer = (status, body) => {
      if (res.headersSent || res.destroyed) return;
      if (closing) res.setHeader('connection', 'close');
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(body));
    };
    const url = (req.url ?? '').split('?')[0];
    if (req.method === 'GET' && url === '/health') return answer(200, { ok: true, reader: 'japanese', version: 1 });
    if (req.method !== 'POST' || url !== '/read') return answer(404, { error: 'Not found' });
    if (inHand >= most) {
      res.setHeader('retry-after', '10');
      res.setHeader('connection', 'close');
      return answer(503, { error: 'Busy with other pages' });
    }
    inHand++;
    try {
      const parts = [];
      let size = 0;
      for await (const part of req) {
        size += part.length;
        if (size > BIGGEST) {
          res.setHeader('connection', 'close');
          return answer(413, { error: 'The page image is too big' });
        }
        parts.push(part);
      }
      if (!size) return answer(400, { error: 'No page image was sent' });
      const image = Buffer.concat(parts);
      const mine = turn.then(() => {
        if (res.destroyed) return null; // whoever asked has gone
        const from = performance.now();
        return readPage(image)
          .then((page) => ({ ...page, seconds: Math.round(performance.now() - from) / 1000 }))
          .finally(() => {
            if (pages > 0 && ++count >= pages) closing = true;
          });
      });
      turn = mine.catch(() => {});
      answer(200, await mine);
    } catch (err) {
      console.error(err);
      answer(422, { error: "The page couldn't be read" });
    } finally {
      inHand--;
      leave();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { openReader } = await import('./reader.mjs');
  const readPage = await openReader({
    models: process.env.MODELS_DIR || path.join(import.meta.dirname, 'models'),
    threads: Number(process.env.THREADS) || 0,
  });
  const port = Number(process.env.PORT) || 8090;
  const asked = process.env.RESTART_AFTER?.trim();
  const server = makeServer(readPage, {
    pages: /^\d+$/.test(asked ?? '') ? Number(asked) : 50,
    onDone: () => {
      console.log('Stopping to give memory back; whatever runs this should start it again');
      process.exit(0);
    },
  });
  server.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Ready on port ${port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
}
