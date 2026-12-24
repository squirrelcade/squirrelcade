// Turns the text map (how likely each pixel is text, 0 to 1) into boxes around lines of text,
// the way PaddleOCR does: each patch of likely pixels gets its smallest rectangle, tilted if
// need be, which is then grown a little, because the map marks only the middle of a line.

/** Convex hull of [x, y] points, in order around it. */
export function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1 && cross(out.at(-2), out.at(-1), q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}

/** The smallest rectangle around the points: centre, unit direction of its first side, both sides. */
export function smallestRect(points) {
  const h = hull(points);
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const [ax, ay] = h[i];
    const [bx, by] = h[(i + 1) % h.length];
    const len = Math.hypot(bx - ax, by - ay);
    const ux = len ? (bx - ax) / len : 1;
    const uy = len ? (by - ay) / len : 0;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of h) {
      const u = x * ux + y * uy;
      const v = y * ux - x * uy;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const w = u1 - u0;
    const t = v1 - v0;
    if (!best || w * t < best.w * best.h - 1e-9) {
      const u = (u0 + u1) / 2;
      const v = (v0 + v1) / 2;
      best = { cx: u * ux - v * uy, cy: u * uy + v * ux, ux, uy, w, h: t };
    }
  }
  return best;
}

/** A rectangle's corners: top left, top right, bottom right, bottom left. */
export function corners({ cx, cy, ux, uy, w, h }) {
  const at = (a, b) => [cx + (a * w * ux - b * h * uy) / 2, cy + (a * w * uy + b * h * ux) / 2];
  const p = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)].sort((a, b) => a[0] - b[0]);
  const [tl, bl] = p[0][1] <= p[1][1] ? [p[0], p[1]] : [p[1], p[0]];
  const [tr, br] = p[2][1] <= p[3][1] ? [p[2], p[3]] : [p[3], p[2]];
  return [tl, tr, br, bl];
}

/** Mean of the map inside a rectangle. */
function meanInside(map, W, H, r) {
  const c = corners(r);
  const xs = c.map((p) => p[0]);
  const ys = c.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)));
  const x1 = Math.min(W - 1, Math.ceil(Math.max(...xs)));
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)));
  let sum = 0;
  let n = 0;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const dx = x - r.cx;
      const dy = y - r.cy;
      if (Math.abs(dx * r.ux + dy * r.uy) > r.w / 2 + 0.01) continue;
      if (Math.abs(dy * r.ux - dx * r.uy) > r.h / 2 + 0.01) continue;
      sum += map[y * W + x];
      n++;
    }
  return n ? sum / n : 0;
}

export const FIND = { pixel: 0.3, box: 0.6, grow: 1.5, minSide: 3, most: 3000 };

/** Boxes (four whole-number corners each) on a page of pageW x pageH, from a W x H map. */
export function findBoxes(map, W, H, pageW, pageH, o = FIND) {
  const seen = new Uint8Array(W * H);
  const stack = new Int32Array(W * H);
  const found = [];
  for (let start = 0; start < map.length && found.length < o.most; start++) {
    if (seen[start] || map[start] <= o.pixel) continue;
    // One patch: only the ends of each of its rows can matter to the rectangle.
    const rows = new Map();
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top) {
      const i = stack[--top];
      const x = i % W;
      const y = (i - x) / W;
      const row = rows.get(y);
      if (!row) rows.set(y, [x, x]);
      else if (x < row[0]) row[0] = x;
      else if (x > row[1]) row[1] = x;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(H - 1, y + 1); ny++)
        for (let nx = Math.max(0, x - 1); nx <= Math.min(W - 1, x + 1); nx++) {
          const j = ny * W + nx;
          if (!seen[j] && map[j] > o.pixel) {
            seen[j] = 1;
            stack[top++] = j;
          }
        }
    }
    const points = [];
    for (const [y, [a, b]] of rows) points.push([a, y], [b, y]);
    const r = smallestRect(points);
    if (Math.min(r.w, r.h) < o.minSide || meanInside(map, W, H, r) < o.box) continue;
    const by = (r.w * r.h * o.grow) / (2 * (r.w + r.h));
    const big = { ...r, w: r.w + 2 * by, h: r.h + 2 * by };
    if (Math.min(big.w, big.h) < o.minSide + 2) continue;
    found.push(
      corners(big).map(([x, y]) => [
        Math.min(pageW, Math.max(0, Math.round((x / W) * pageW))),
        Math.min(pageH, Math.max(0, Math.round((y / H) * pageH))),
      ]),
    );
  }
  return readingOrder(found);
}

/** Top to bottom; boxes that start within 10 pixels of the same height go left to right. */
export function readingOrder(boxes) {
  const b = [...boxes].sort((p, q) => p[0][1] - q[0][1] || p[0][0] - q[0][0]);
  for (let i = 0; i < b.length - 1; i++)
    for (let j = i; j >= 0; j--) {
      if (Math.abs(b[j + 1][0][1] - b[j][0][1]) >= 10 || b[j + 1][0][0] >= b[j][0][0]) break;
      [b[j], b[j + 1]] = [b[j + 1], b[j]];
    }
  return b;
}
