import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test } from 'vitest';
import { readJapanesePage } from './pageReader.js';

const PAGE = new Uint8Array([1, 2, 3, 250]);
const closers: (() => Promise<void>)[] = [];

/** A stand-in for the reader; gives its address. */
async function standIn(answer: RequestListener): Promise<string> {
  const server = createServer(answer);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  closers.push(
    () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  );
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

test('a page goes to the reader and its lines come back; a bad picture and a missing reader are told apart', async () => {
  const got: { method?: string; url?: string; body: Buffer }[] = [];
  const good = await standIn(async (req, res) => {
    const parts: Buffer[] = [];
    for await (const part of req) parts.push(part as Buffer);
    got.push({ method: req.method, url: req.url, body: Buffer.concat(parts) });
    res.end(JSON.stringify({ lines: [{ text: 'ドラゴンクエスト' }, { text: '発売日' }], seconds: 1 }));
  });
  expect(await readJapanesePage(good, PAGE)).toEqual({ text: 'ドラゴンクエスト\n発売日' });
  expect(await readJapanesePage(`${good}/reader/`, PAGE)).toEqual({ text: 'ドラゴンクエスト\n発売日' });
  expect(got.map((g) => `${g.method} ${g.url}`)).toEqual(['POST /read', 'POST /reader/read']);
  expect(got.map((g) => [...g.body])).toEqual([[...PAGE], [...PAGE]]);

  // A page with no print is an answer, not a failure.
  const blank = await standIn((_req, res) => void res.end('{"lines":[]}'));
  expect(await readJapanesePage(blank, PAGE)).toEqual({ text: '' });

  // The reader is there, but can't read this picture.
  for (const status of [400, 413, 422]) {
    const refuses = await standIn((_req, res) => void res.writeHead(status).end('{"error":"no"}'));
    expect(await readJapanesePage(refuses, PAGE)).toBe('unreadable');
  }

  const answers: RequestListener[] = [
    (_req, res) => void res.writeHead(503, { 'retry-after': '10' }).end('{"error":"busy"}'),
    (_req, res) => void res.writeHead(500).end(),
    (_req, res) => void res.writeHead(404).end('{"error":"Not found"}'),
    (_req, res) => void res.end('<html>hello</html>'),
    (_req, res) => void res.end('{"lines":"none"}'),
    (req) => void req.socket.destroy(),
    // The picture must not follow a redirect to another address.
    (_req, res) => void res.writeHead(307, { location: `${good}/read` }).end(),
  ];
  for (const answer of answers) expect(await readJapanesePage(await standIn(answer), PAGE)).toBe('not available');
  expect(got).toHaveLength(2);

  // Too slow: before it answers at all, and halfway through the answer.
  const silent = await standIn(() => undefined);
  const halfway = await standIn((_req, res) => void res.write('{"lines":['));
  expect(await readJapanesePage(silent, PAGE, { limitMs: 200 })).toBe('not available');
  expect(await readJapanesePage(halfway, PAGE, { limitMs: 200 })).toBe('not available');

  // Stopped: while the reader is working on the page, and before it's sent.
  const stop = new AbortController();
  const working = await standIn(() => stop.abort());
  expect(await readJapanesePage(working, PAGE, { stop: stop.signal })).toBe('not available');
  expect(await readJapanesePage(good, PAGE, { stop: stop.signal })).toBe('not available');
  expect(got).toHaveLength(2);

  // Down: nothing listens there any more.
  const down = await standIn(() => undefined);
  await closers.pop()!();
  expect(await readJapanesePage(down, PAGE)).toBe('not available');

  // No address, or one a page must not be sent to.
  const bad = ['', 'reader', 'file:///etc/hosts', 'ftp://127.0.0.1/', good.replace('//', '//me:secret@')];
  for (const address of bad) expect(await readJapanesePage(address, PAGE)).toBe('not available');
  expect(got).toHaveLength(2);
});
