// The little image work the reader needs. An image here is { data, w, h }: 3 bytes a pixel, RGB.
import sharp from 'sharp';

/**
 * Opens a page the way people see it. A photo can be stored on its side with a note (EXIF) saying
 * which way up it goes; read as stored, its text and places wouldn't match the page shown.
 */
export async function openPage(image) {
  const { data, info } = await sharp(image, { limitInputPixels: 100_000_000 })
    .rotate()
    .flatten({ background: '#fff' })
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) throw new Error('The page is not a color image');
  return { data, w: info.width, h: info.height };
}

/** Resizes by blending the four nearest pixels, as the models were trained with. */
export function resize({ data, w, h }, W, H) {
  if (w === W && h === H) return { data, w, h };
  const out = new Uint8Array(W * H * 3);
  const x0 = new Int32Array(W);
  const x1 = new Int32Array(W);
  const fx = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const s = Math.min(w - 1, Math.max(0, ((x + 0.5) * w) / W - 0.5));
    x0[x] = Math.floor(s);
    x1[x] = Math.min(w - 1, x0[x] + 1);
    fx[x] = s - x0[x];
  }
  for (let y = 0; y < H; y++) {
    const s = Math.min(h - 1, Math.max(0, ((y + 0.5) * h) / H - 0.5));
    const y0 = Math.floor(s);
    const fy = s - y0;
    const a = y0 * w * 3;
    const b = Math.min(h - 1, y0 + 1) * w * 3;
    for (let x = 0; x < W; x++)
      for (let c = 0; c < 3; c++) {
        const l = x0[x] * 3 + c;
        const r = x1[x] * 3 + c;
        const up = data[a + l] + (data[a + r] - data[a + l]) * fx[x];
        const down = data[b + l] + (data[b + r] - data[b + l]) * fx[x];
        out[(y * W + x) * 3 + c] = up + (down - up) * fy + 0.5;
      }
  }
  return { data: out, w: W, h: H };
}

const cubic = (t) => {
  const a = -0.75;
  return [
    ((a * (t + 1) - 5 * a) * (t + 1) + 8 * a) * (t + 1) - 4 * a,
    ((a + 2) * t - (a + 3)) * t * t + 1,
    ((a + 2) * (1 - t) - (a + 3)) * (1 - t) * (1 - t) + 1,
    ((a * (2 - t) - 5 * a) * (2 - t) + 8 * a) * (2 - t) - 4 * a,
  ];
};

/** Cuts a box out of the page, straightened; a tall one (a vertical line) is turned on its side. */
export function cut(page, [tl, tr, br, bl]) {
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const w = Math.floor(Math.max(far(tl, tr), far(bl, br)));
  const h = Math.floor(Math.max(far(tl, bl), far(tr, br)));
  if (w < 1 || h < 1) return null;
  const out = new Uint8ClampedArray(w * h * 3);
  const straight = tl[1] === tr[1] && tl[0] === bl[0];
  if (straight) {
    for (let y = 0; y < h; y++) {
      const from = ((tl[1] + y) * page.w + tl[0]) * 3;
      out.set(page.data.subarray(from, from + w * 3), y * w * 3);
    }
  } else {
    const ax = (tr[0] - tl[0]) / w;
    const ay = (tr[1] - tl[1]) / w;
    const bx = (bl[0] - tl[0]) / h;
    const by = (bl[1] - tl[1]) / h;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const sx = tl[0] + x * ax + y * bx;
        const sy = tl[1] + x * ay + y * by;
        const ix = Math.floor(sx);
        const iy = Math.floor(sy);
        const wx = cubic(sx - ix);
        const wy = cubic(sy - iy);
        let r = 0, g = 0, b = 0;
        for (let j = 0; j < 4; j++) {
          const row = Math.min(page.h - 1, Math.max(0, iy + j - 1)) * page.w;
          for (let i = 0; i < 4; i++) {
            const p = (row + Math.min(page.w - 1, Math.max(0, ix + i - 1))) * 3;
            const k = wx[i] * wy[j];
            r += page.data[p] * k;
            g += page.data[p + 1] * k;
            b += page.data[p + 2] * k;
          }
        }
        const q = (y * w + x) * 3;
        out[q] = r;
        out[q + 1] = g;
        out[q + 2] = b;
      }
  }
  if (h / w < 1.5) return { data: out, w, h };
  const side = new Uint8Array(out.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const from = (y * w + x) * 3;
      const to = ((w - 1 - x) * h + y) * 3;
      side[to] = out[from];
      side[to + 1] = out[from + 1];
      side[to + 2] = out[from + 2];
    }
  return { data: side, w: h, h: w };
}
