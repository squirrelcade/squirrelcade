import { japaneseKey } from './japanese.js';

/** The shortest title looked for, in characters of its key: shorter ones are ordinary words too often. */
export const JAPANESE_MIN_LENGTH = 3;

export interface JapaneseFound {
  /** The title's key, as japaneseKey makes it. */
  key: string;
  /** Where it starts in the text's own key. */
  at: number;
  /** Other writing runs straight on from it, so it may be part of a longer word. */
  joined: boolean;
}

/** Known titles, ready to be looked for: by their first characters, the longest first. */
export interface JapaneseIndex {
  minLength: number;
  byStart: ReadonlyMap<string, readonly string[]>;
}

/** Built once and kept. The titles are given as keys; those that are too short are left out. */
export function japaneseIndex(keys: Iterable<string>, minLength = JAPANESE_MIN_LENGTH): JapaneseIndex {
  const least = Math.max(1, minLength);
  const byStart = new Map<string, string[]>();
  for (const key of new Set(keys)) {
    if (key.length < least) continue;
    const start = key.slice(0, least);
    const list = byStart.get(start);
    if (list) list.push(key);
    else byStart.set(start, [key]);
  }
  for (const list of byStart.values()) list.sort((a, b) => b.length - a.length);
  return { minLength: least, byStart };
}

/** What stands between words: not letters, numbers, voicing marks or anything read as a long vowel mark. */
const SEPARATOR = /[^\p{L}\p{N}\p{M}゛゜ー‐‑‒–—―−─━~〜_-]+/gu;

/** A number after a title that counts something (a date, a price, a score) isn't a sequel's. */
const COUNTER = '月日年円点位人本枚万億';
const SEQUEL_JOINED = new RegExp(`^\\d+(?![\\d${COUNTER}])`);
const SEQUEL_APART = new RegExp(`^\\d{1,2}(?![\\d${COUNTER}])`);

const SAME_WORD = [/^\p{Script=Katakana}{2}$/u, /^[a-z]{2}$/, /^\d{2}$/];
/** A title this long, in characters of its key, is found even when katakana runs into its start: a heading read as one line with it. */
const LONG_TITLE = 12;
const KATAKANA_PAIR = SAME_WORD[0]!;
const MAYBE_SAME_WORD = /^[\p{Script=Han}\p{Script=Hiragana}]{2}$/u;

/**
 * The known titles in a line of text, in the order they're printed. The longest title wins the characters it covers,
 * so a shorter one inside it isn't found as well. A title that is only part of a longer katakana or Latin word, or
 * that a sequel's number follows, isn't found; a long one with katakana run into its start is, as joined.
 */
export function findJapaneseTitles(text: string, index: JapaneseIndex): JapaneseFound[] {
  const page = japaneseKey(text);
  if (page.length < index.minLength) return [];

  // Where the print has a gap or a mark between two characters that stand side by side in the key. Worked out only
  // once a title is there to check.
  let gaps: Set<number> | undefined;
  const apart = (at: number) => {
    gaps ??= new Set([...text.matchAll(SEPARATOR)].map((m) => japaneseKey(text.slice(0, m.index)).length));
    return gaps.has(at);
  };

  const all: JapaneseFound[] = [];
  for (let at = 0; at + index.minLength <= page.length; at++) {
    for (const key of index.byStart.get(page.slice(at, at + index.minLength)) ?? []) {
      if (!page.startsWith(key, at)) continue;
      const end = at + key.length;
      const edges = [at, end].filter((e) => !apart(e)).map((e) => page.slice(Math.max(0, e - 1), e + 1));
      const headed = key.length >= LONG_TITLE && !apart(at) && KATAKANA_PAIR.test(page.slice(Math.max(0, at - 1), at + 1));
      if ((headed ? edges.slice(1) : edges).some((pair) => SAME_WORD.some((same) => same.test(pair)))) continue;
      if ((apart(end) ? SEQUEL_APART : SEQUEL_JOINED).test(page.slice(end))) continue;
      all.push({ key, at, joined: headed || edges.some((pair) => MAYBE_SAME_WORD.test(pair)) });
    }
  }

  const found: JapaneseFound[] = [];
  for (const one of all.sort((a, b) => b.key.length - a.key.length || a.at - b.at)) {
    if (found.every((f) => one.at + one.key.length <= f.at || f.at + f.key.length <= one.at)) found.push(one);
  }
  return found.sort((a, b) => a.at - b.at);
}
