// The reader's address: GET /health says it's up; POST /read takes a page image as the body and
// answers with its lines of text. One page is read at a time, and others wait their turn.
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const BIGGEST = 40 * 1024 * 1024;

/** `most` is how many pages may be in hand, counting the one being read. */
export function makeServer(readPage, { most = 4 } = {}) {
  let turn = Promise.resolve();
  let inHand = 0;
  return http.createServer(async (req, res) => {
    const answer = (status, body) => {
      if (res.headersSent || res.destroyed) return;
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
        return readPage(image).then((page) => ({ ...page, seconds: Math.round(performance.now() - from) / 1000 }));
      });
      turn = mine.catch(() => {});
      answer(200, await mine);
    } catch (err) {
      console.error(err);
      answer(422, { error: "The page couldn't be read" });
    } finally {
      inHand--;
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
  const server = makeServer(readPage);
  server.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Ready on port ${port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
}
