import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { corners, findBoxes, readingOrder, smallestRect } from './boxes.mjs';
import { readCharacters, spell } from './letters.mjs';
import { cut, openPage, resize } from './pixels.mjs';
import { makeServer } from './server.mjs';

test('finds the smallest rectangle around a tilted square', () => {
  const r = smallestRect([[5, 0], [10, 5], [5, 10], [0, 5], [5, 5]]);
  assert.ok(Math.abs(r.w * r.h - 50) < 1e-6);
  assert.deepEqual(corners({ cx: 5, cy: 5, ux: 0, uy: 1, w: 4, h: 10 }), [[0, 3], [10, 3], [10, 7], [0, 7]]);
});

test('boxes a patch of text, grown and scaled to the page, and skips specks and faint patches', () => {
  const W = 100, H = 40;
  const map = new Float32Array(W * H);
  const fill = (x0, y0, x1, y1, v) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) map[y * W + x] = v;
  };
  fill(20, 10, 60, 20, 0.9);
  fill(80, 5, 81, 6, 0.9);
  fill(10, 30, 60, 38, 0.4);
  // 40 x 10 grows by 40 * 10 * 1.5 / 100 = 6 on each side; the page is twice the map's size.
  assert.deepEqual(findBoxes(map, W, H, 200, 80), [[[28, 8], [132, 8], [132, 52], [28, 52]]]);
});

test('reads boxes on nearly the same height left to right', () => {
  const at = (x, y) => [[x, y], [x + 5, y], [x + 5, y + 5], [x, y + 5]];
  assert.deepEqual(readingOrder([at(50, 0), at(10, 4), at(0, 30)]).map((b) => b[0][0]), [10, 50, 0]);
});

test('cuts a line out, and turns a vertical one on its side', () => {
  const data = new Uint8Array(4 * 4 * 3).map((_, i) => Math.floor(i / 3));
  const page = { data, w: 4, h: 4 };
  const reds = (c) => [...c.data].filter((_, i) => i % 3 === 0);
  assert.deepEqual(reds(cut(page, [[1, 1], [4, 1], [4, 3], [1, 3]])), [5, 6, 7, 9, 10, 11]);
  const turned = cut(page, [[1, 0], [3, 0], [3, 4], [1, 4]]);
  assert.deepEqual([turned.w, turned.h], [4, 2]);
  assert.deepEqual(reds(turned), [2, 6, 10, 14, 1, 5, 9, 13]);
  assert.deepEqual(reds(resize({ data: new Uint8Array([0, 0, 0, 100, 0, 0]), w: 2, h: 1 }, 4, 1)), [0, 25, 75, 100]);
});

test("reads the model's characters, quoted or not", () => {
  const yml = "PostProcess:\n  character_dict:\n  - '!'\n  - ''''\n  - $\n  - \u3000\n  - \"\\u3042\"\n  - ア\nOther: 1\n";
  assert.deepEqual(readCharacters(yml), ['!', "'", '$', '\u3000', 'あ', 'ア']);
});

test('spells out a line without blanks and repeats', () => {
  const pick = [1, 1, 0, 1, 2, 0];
  const probs = new Float32Array(18);
  pick.forEach((c, t) => (probs[t * 3 + c] = 0.5));
  assert.deepEqual(spell(probs, 0, 6, 3, ['ド', 'ラ']), { text: 'ドドラ', score: 0.5 });
});

test('reads one page at a time, turns extra ones away, and survives a page it cannot read', async (t) => {
  let now = 0;
  let peak = 0;
  const server = makeServer(
    async (image) => {
      peak = Math.max(peak, ++now);
      await new Promise((r) => setTimeout(r, 50));
      now--;
      if (String(image) === 'bad') throw new Error('bad page (expected in this test)');
      return { width: 1, height: 1, lines: [] };
    },
    { most: 2 },
  );
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  t.mock.method(console, 'error', () => {});
  const at = `http://127.0.0.1:${server.address().port}`;
  const send = (body) => fetch(`${at}/read`, { method: 'POST', body }).then((r) => r.status);
  assert.deepEqual((await Promise.all([send('a'), send('b'), send('c')])).sort(), [200, 200, 503]);
  assert.equal(peak, 1);
  assert.equal(await send('bad'), 422);
  assert.equal(await send(''), 400);
  assert.equal(await send('a'), 200);
  // Squirrelcade asks for exactly this (apps/server/src/pageReader.ts).
  assert.deepEqual(await (await fetch(`${at}/health`)).json(), { ok: true, reader: 'japanese', version: 1 });
  assert.equal((await fetch(`${at}/nope`)).status, 404);
});

test('stops between pages after a set number, once every page in hand is answered', async (t) => {
  t.mock.method(console, 'error', () => {});
  let release;
  const held = new Promise((r) => (release = r));
  const read = [];
  const stops = [];
  let stopped;
  const stop = new Promise((r) => (stopped = r));
  const server = makeServer(
    async (image) => {
      const name = String(image);
      read.push(name);
      if (name === 'bad') {
        await held;
        throw new Error('unreadable');
      }
      return { lines: [name] };
    },
    { pages: 2, onDone: () => stopped(stops.push([...read])) },
  );
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const at = `http://127.0.0.1:${server.address().port}`;
  const send = (body) => fetch(`${at}/read`, { method: 'POST', body });

  assert.equal((await send('one')).status, 200);
  assert.equal((await fetch(`${at}/health`)).status, 200);
  assert.equal(stops.length, 0);

  // The second page counts though it can't be read, and one more is already waiting behind it.
  let asked = 0;
  const bothIn = new Promise((r) => server.on('request', () => ++asked === 2 && r()));
  const bad = send('bad');
  const waiting = send('waiting');
  await bothIn;
  release();
  assert.equal((await bad).status, 422);
  const last = await waiting;
  assert.equal(last.headers.get('connection'), 'close');
  assert.deepEqual((await last.json()).lines, ['waiting']);
  await stop;
  assert.equal(stops[0].length, 3);

  await assert.rejects(fetch(`${at}/health`));
  await assert.rejects(send('late'));
  assert.equal(read.length, 3);
  assert.equal(stops.length, 1);
});

test('never stops by itself when the number is 0', async (t) => {
  const onDone = t.mock.fn();
  const server = makeServer(async () => ({ lines: [] }), { pages: 0, onDone });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const at = `http://127.0.0.1:${server.address().port}`;
  for (let i = 0; i < 5; i++) assert.equal((await fetch(`${at}/read`, { method: 'POST', body: 'a page' })).status, 200);
  assert.equal((await fetch(`${at}/health`)).status, 200);
  assert.equal(onDone.mock.callCount(), 0);
});

test('opens a photo the right way up, whichever way it was stored', async () => {
  // Upright: 48 wide, 32 tall, with a red, a green and a blue corner on white.
  const [W, H] = [48, 32];
  const color = (x, y) =>
    x < 16 && y < 16 ? [255, 0, 0] : x >= 32 && y < 16 ? [0, 255, 0] : x < 16 && y >= 16 ? [0, 0, 255] : [255, 255, 255];
  // For each EXIF orientation, where a stored pixel is on the upright page (w, h: the stored size).
  const shown = {
    1: (x, y) => [x, y],
    2: (x, y, w) => [w - 1 - x, y],
    3: (x, y, w, h) => [w - 1 - x, h - 1 - y],
    4: (x, y, w, h) => [x, h - 1 - y],
    5: (x, y) => [y, x],
    6: (x, y, w, h) => [h - 1 - y, x],
    7: (x, y, w, h) => [h - 1 - y, w - 1 - x],
    8: (x, y, w) => [y, w - 1 - x],
  };
  for (const [orientation, place] of [[undefined, shown[1]], ...Object.entries(shown)]) {
    const [w, h] = orientation >= 5 ? [H, W] : [W, H];
    const stored = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) stored.set(color(...place(x, y, w, h)), (y * w + x) * 3);
    let photo = sharp(stored, { raw: { width: w, height: h, channels: 3 } });
    if (orientation) photo = photo.withMetadata({ orientation: Number(orientation) });
    const jpeg = await photo.jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer();
    assert.equal((await sharp(jpeg).metadata()).orientation, orientation && Number(orientation));
    const page = await openPage(jpeg);
    assert.deepEqual([page.w, page.h], [W, H], `orientation ${orientation}`);
    for (const [x, y] of [[8, 8], [40, 8], [8, 24], [40, 24]]) {
      const got = [...page.data.subarray((y * W + x) * 3, (y * W + x) * 3 + 3)];
      const off = Math.max(...got.map((v, i) => Math.abs(v - color(x, y)[i])));
      assert.ok(off < 8, `orientation ${orientation} at ${x},${y}: ${got}`);
    }
  }
});
