import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test } from 'vitest';
import { readerAnswers, readJapanesePage } from './pageReader.js';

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
    res.end(JSON.stringify({ width: 1200, height: 1600, lines: [
      { text: 'ドラゴンクエスト', score: 0.98, box: [10, 20, 400, 60] },
      { text: '発売日', score: 0.91, box: [10, 80, 150, 110] },
    ], seconds: 1 }));
  });
  expect(await readJapanesePage(good, PAGE)).toEqual({ text: 'ドラゴンクエスト\n発売日', width: 1200, height: 1600, lines: [
      { text: 'ドラゴンクエスト', box: [10, 20, 400, 60] },
      { text: '発売日', box: [10, 80, 150, 110] },
    ] });
  expect(await readJapanesePage(`${good}/reader/`, PAGE)).toEqual({ text: 'ドラゴンクエスト\n発売日', width: 1200, height: 1600, lines: [
      { text: 'ドラゴンクエスト', box: [10, 20, 400, 60] },
      { text: '発売日', box: [10, 80, 150, 110] },
    ] });
  expect(got.map((g) => `${g.method} ${g.url}`)).toEqual(['POST /read', 'POST /reader/read']);
  expect(got.map((g) => [...g.body])).toEqual([[...PAGE], [...PAGE]]);

  // A page with no print is an answer, not a failure.
  const blank = await standIn((_req, res) => void res.end('{"width":1200,"height":1600,"lines":[]}'));
  expect(await readJapanesePage(blank, PAGE)).toEqual({ text: '', width: 1200, height: 1600, lines: [] });

  // The reader is there, but can't read this picture.
  for (const status of [400, 413, 422]) {
    const refuses = await standIn((_req, res) => void res.writeHead(status).end('{"error":"no"}'));
    expect(await readJapanesePage(refuses, PAGE)).toBe('unreadable');
  }

  const busy = await standIn((_req, res) => void res.writeHead(503, { 'retry-after': '10' }).end('{"error":"busy"}'));
  expect(await readJapanesePage(busy, PAGE)).toBe('busy');
  const answers: RequestListener[] = [
    (_req, res) => void res.writeHead(500).end(),
    (_req, res) => void res.writeHead(404).end('{"error":"Not found"}'),
    (_req, res) => void res.end('<html>hello</html>'),
    (_req, res) => void res.end('{"width":1200,"height":1600,"lines":"none"}'),
      (_req, res) => void res.end('{"lines":[]}'),
      (_req, res) => void res.end('{"width":0,"height":1600,"lines":[]}'),
      (_req, res) => void res.end('{"width":1200,"height":1600,"lines":[{"text":"a"}]}'),
      (_req, res) => void res.end('{"width":1200,"height":1600,"lines":[{"text":"a","box":[1,2,3]}]}'),
    // The picture must not follow a redirect to another address.
    (_req, res) => void res.writeHead(307, { location: `${good}/read` }).end(),
  ];
  for (const answer of answers) expect(await readJapanesePage(await standIn(answer), PAGE)).toBe('not available');
  expect(got).toHaveLength(2);

  // Cut off: before it answers at all, and halfway through the answer.
  const cut = await standIn((req) => void req.socket.destroy());
  const cutHalfway = await standIn((req, res) => void res.write('{"lines":[', () => req.socket.destroy()));
  expect(await readJapanesePage(cut, PAGE)).toBe('lost');
  expect(await readJapanesePage(cutHalfway, PAGE)).toBe('lost');

  // Too slow: before it answers at all, and halfway through the answer.
  const silent = await standIn(() => undefined);
  const halfway = await standIn((_req, res) => void res.write('{"lines":['));
  expect(await readJapanesePage(silent, PAGE, { limitMs: 200 })).toBe('too slow');
  expect(await readJapanesePage(halfway, PAGE, { limitMs: 200 })).toBe('too slow');

  // Stopped: while the reader is working on the page, and before it's sent.
  const stop = new AbortController();
  const working = await standIn(() => stop.abort());
  expect(await readJapanesePage(working, PAGE, { stop: stop.signal })).toBe('not available');
  expect(await readJapanesePage(good, PAGE, { stop: stop.signal })).toBe('not available');
  expect(got).toHaveLength(2);

  // Down: nothing listens there any more.
  const down = await standIn(() => undefined);
  await closers.pop()!();
  expect(await readJapanesePage(down, PAGE)).toBe('lost');

  // No address, or one a page must not be sent to.
  const bad = ['', 'reader', 'file:///etc/hosts', 'ftp://127.0.0.1/', good.replace('//', '//me:secret@')];
  for (const address of bad) expect(await readJapanesePage(address, PAGE)).toBe('not available');
  expect(got).toHaveLength(2);
});

test('says whether the reader is up', async () => {
  const asked: string[] = [];
  const up = await standIn((req, res) => {
    asked.push(`${req.method} ${req.url}`);
    res.end('{"ok":true,"reader":"japanese","version":1}');
  });
  expect(await readerAnswers(`${up}/`)).toBe(true);
  expect(asked).toEqual(['GET /health']);
  // Something else may answer at that address: only our reader, in a version this app knows, counts.
  for (const answer of [
    '{}',
    '<!doctype html><title>Another app</title>',
    '',
    '{"ok":true}',
    '{"ok":false,"reader":"japanese","version":1}',
    '{"ok":true,"reader":"korean","version":1}',
    '{"ok":true,"reader":"japanese","version":2}',
  ]) {
    const other = await standIn((_req, res) => res.end(answer));
    expect(await readerAnswers(other), answer).toBe(false);
  }
  const failing = await standIn((_req, res) => res.writeHead(500).end());
  expect(await readerAnswers(failing)).toBe(false);
  const moved = await standIn((_req, res) => res.writeHead(302, { location: `${up}/health` }).end());
  expect(await readerAnswers(moved)).toBe(false);
  const silent = await standIn(() => {});
  expect(await readerAnswers(silent, { limitMs: 200 })).toBe(false);
  expect(await readerAnswers('')).toBe(false);
  expect(await readerAnswers('file:///etc')).toBe(false);
  expect(asked).toHaveLength(1);
});

test('a page switched off in the middle is not a slow one', async () => {
  const silent = await standIn(() => {});
  expect(await readJapanesePage(silent, PAGE, { stop: AbortSignal.timeout(50), limitMs: 5000 })).toBe('not available');
});
