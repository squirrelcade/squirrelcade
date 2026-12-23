// The recognition model's characters, and its answer turned into text.

/** The characters listed in the model's settings file, in the model's order. */
export function readCharacters(yml) {
  const lines = yml.split(/\r?\n/);
  const out = [];
  let i = lines.findIndex((l) => /^\s*character_dict:\s*$/.test(l));
  if (i < 0) throw new Error("The model's settings file lists no characters");
  for (i++; i < lines.length; i++) {
    const m = /^\s*- (.*)$/su.exec(lines[i]);
    if (!m) break;
    const v = m[1];
    if (v.length > 1 && v[0] === "'" && v.at(-1) === "'") out.push(v.slice(1, -1).replaceAll("''", "'"));
    else if (v.length > 1 && v[0] === '"' && v.at(-1) === '"')
      out.push(
        v.slice(1, -1).replace(/\\(?:x([\da-f]{2})|u([\da-f]{4})|U([\da-f]{8})|(.))/gi, (_, x, u, U, c) =>
          x || u || U ? String.fromCodePoint(parseInt(x || u || U, 16)) : c === '_' ? '\u00a0' : c,
        ),
      );
    else out.push(v);
  }
  return out;
}

/**
 * The best character at each step, with repeats and blanks (number 0) left out, and how sure the
 * model was on average. `probs` holds steps x classes values from `at`.
 */
export function spell(probs, at, steps, classes, characters) {
  let text = '';
  let sum = 0;
  let n = 0;
  let last = 0;
  for (let t = 0; t < steps; t++) {
    let best = 0;
    let p = -1;
    const row = at + t * classes;
    for (let c = 0; c < classes; c++)
      if (probs[row + c] > p) {
        p = probs[row + c];
        best = c;
      }
    if (best && best !== last) {
      text += characters[best - 1];
      sum += p;
      n++;
    }
    last = best;
  }
  return { text, score: n ? sum / n : 0 };
}
