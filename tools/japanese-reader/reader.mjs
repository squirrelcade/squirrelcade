// One page image in, its lines of text with their places out. Runs on the processor.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import ort from 'onnxruntime-node';
import sharp from 'sharp';
import { FIND, findBoxes } from './boxes.mjs';
import { readCharacters, spell } from './letters.mjs';
import { cut, resize } from './pixels.mjs';

const LONGEST = 4000; // a page's longer side is brought down to this before looking for text
const TALL = 48; // the recognition model reads lines 48 pixels tall
const WIDE = [320, 3200];
const TOGETHER = 6;
const SURE = 0; // the least certainty a line needs to be kept

export async function openReader({ models, threads = 0, find = FIND }) {
  const options = { executionProviders: ['cpu'], intraOpNumThreads: threads, logSeverityLevel: 3 };
  const file = (kind, name) => path.join(models, `PP-OCRv6_small_${kind}`, name);
  const characters = [...readCharacters(await readFile(file('rec', 'inference.yml'), 'utf8')), ' '];
  const det = await ort.InferenceSession.create(file('det', 'inference.onnx'), options);
  const rec = await ort.InferenceSession.create(file('rec', 'inference.onnx'), options);

  async function boxesOn(page) {
    const k = Math.min(1, LONGEST / Math.max(page.w, page.h));
    const to32 = (n) => Math.max(32, Math.round((n * k) / 32) * 32);
    const W = to32(page.w);
    const H = to32(page.h);
    const { data } = resize(page, W, H);
    const x = new Float32Array(3 * W * H);
    // Blue first, as the model was trained.
    [[2, 0.485, 0.229], [1, 0.456, 0.224], [0, 0.406, 0.225]].forEach(([c, mean, std], plane) => {
      for (let i = 0, p = plane * W * H; i < W * H; i++) x[p + i] = (data[i * 3 + c] / 255 - mean) / std;
    });
    const out = await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, H, W]) });
    return findBoxes(out[det.outputNames[0]].data, W, H, page.w, page.h, find);
  }

  async function readLines(crops) {
    const read = new Array(crops.length);
    const order = crops.map((c, i) => [c.w / c.h, i]).sort((a, b) => a[0] - b[0]);
    for (let at = 0; at < order.length; at += TOGETHER) {
      const batch = order.slice(at, at + TOGETHER);
      const W = Math.min(WIDE[1], Math.max(WIDE[0], Math.floor(TALL * batch.at(-1)[0])));
      const x = new Float32Array(batch.length * 3 * TALL * W);
      batch.forEach(([ratio, i], n) => {
        const w = Math.min(W, Math.ceil(TALL * ratio));
        const { data } = resize(crops[i], w, TALL);
        for (let plane = 0; plane < 3; plane++)
          for (let y = 0; y < TALL; y++)
            for (let c = 0; c < w; c++)
              x[((n * 3 + plane) * TALL + y) * W + c] = data[(y * w + c) * 3 + 2 - plane] / 127.5 - 1;
      });
      const out = await rec.run({ [rec.inputNames[0]]: new ort.Tensor('float32', x, [batch.length, 3, TALL, W]) });
      const { data, dims } = out[rec.outputNames[0]];
      const [, steps, classes] = dims;
      if (classes !== characters.length + 1)
        throw new Error(`The model knows ${classes - 1} characters, but its settings file lists ${characters.length}`);
      batch.forEach(([, i], n) => {
        read[i] = spell(data, n * steps * classes, steps, classes, characters);
      });
    }
    return read;
  }

  /** { width, height, lines: [{ text, score, box: [x0, y0, x1, y1] }] }, in reading order. */
  return async function readPage(image) {
    const { data, info } = await sharp(image, { limitInputPixels: 100_000_000 })
      .flatten({ background: '#fff' })
      .toColourspace('srgb')
      .raw()
      .toBuffer({ resolveWithObject: true });
    const page = { data, w: info.width, h: info.height };
    if (info.channels !== 3) throw new Error('The page is not a color image');
    const kept = [];
    for (const box of await boxesOn(page)) {
      const crop = cut(page, box);
      if (crop) kept.push({ box, crop });
    }
    const read = await readLines(kept.map((k) => k.crop));
    const lines = [];
    kept.forEach(({ box }, i) => {
      if (!read[i].text || read[i].score < SURE) return;
      const xs = box.map((p) => p[0]);
      const ys = box.map((p) => p[1]);
      lines.push({
        text: read[i].text,
        score: Math.round(read[i].score * 1000) / 1000,
        box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      });
    });
    return { width: page.w, height: page.h, lines };
  };
}
