import { japaneseKey } from './japanese.js';
import { platformsIn } from './sets.js';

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

/** A console's name here is a magazine's own ("ファミコン通信"), not a console the page is about. */
const NOT_A_MAGAZINE = '(?!\\s*(?:通信|必勝本|マガジン|ファン|FAN|Magazine))';

/** Kana that differ only by their small marks, which text recognition mixes up ("ブレイステーション" for "プレイステーション"). */
const MARK_FAMILIES = 'カガ キギ クグ ケゲ コゴ サザ シジ スズ セゼ ソゾ タダ チヂ ツヅ テデ トド ハバパ ヒビピ フブプ ヘベペ ホボポ'.split(' ');

/** A console's name, as a pattern that takes any of a kana's marks. Only for console names: in a title they tell words apart. */
function anyMarks(name: string): string {
  return name.replace(/[ァ-ヶ]/g, (kana) => {
    const family = MARK_FAMILIES.find((one) => one.includes(kana));
    return family ? `[${family}]` : kana;
  });
}

/** The consoles as Japanese pages print them, longest name first; both keys where the West's console has its own. */
const PRINTED_CONSOLES: readonly [RegExp, readonly string[]][] = (
  [
    ['プレイステーション\\s*[・･]?\\s*ポータブル', ['psp']],
    ['プレイステーション\\s*2', ['playstation-2']],
    ['プレイステーション\\s*3', ['playstation-3']],
    ['プレイステーション\\s*4', ['playstation-4']],
    ['プレイステーション\\s*5', ['playstation-5']],
    ['プレイステーション(?!\\s*\\d)', ['playstation']],
    ['ドリームキャスト', ['sega-dreamcast']],
    ['セガ[・･]?サターン', ['sega-saturn']],
    ['メガドライブ', ['sega-genesis']],
    ['ゲームギア', ['sega-game-gear']],
    ['ゲームボーイ\\s*アドバンス', ['game-boy-advance']],
    ['ゲームボーイ\\s*カラー', ['game-boy-color']],
    ['ゲームボーイ', ['game-boy']],
    ['ゲームキューブ', ['nintendo-gamecube']],
    ['(?:ニンテンド[ーウ]|NINTENDO)\\s*64', ['nintendo-64']],
    ['ニンテンドー\\s*3DS', ['nintendo-3ds']],
    ['ニンテンドー\\s*DS', ['nintendo-ds']],
    ['スーパー\\s*ファミコン', ['super-famicom', 'super-nintendo']],
    ['ディスク\\s*システム', ['famicom-disk-system']],
    ['ファミコン', ['famicom', 'nintendo-entertainment-system']],
    ['PC\\s*エンジン', ['pc-engine', 'turbografx-16']],
  ] as const
).map(([name, keys]) => [new RegExp(anyMarks(name) + NOT_A_MAGAZINE, 'gi'), keys]);

/** The short names printed next to a title. */
const SHORT_CONSOLES: Record<string, readonly string[]> = {
  PS: ['playstation'],
  PS2: ['playstation-2'],
  PS3: ['playstation-3'],
  PSP: ['psp'],
  DC: ['sega-dreamcast'],
  SS: ['sega-saturn'],
  MD: ['sega-genesis'],
  GB: ['game-boy'],
  GBC: ['game-boy-color'],
  GBA: ['game-boy-advance'],
  GC: ['nintendo-gamecube'],
  N64: ['nintendo-64'],
  DS: ['nintendo-ds'],
  '3DS': ['nintendo-3ds'],
  FC: ['famicom', 'nintendo-entertainment-system'],
  SFC: ['super-famicom', 'super-nintendo'],
};

/**
 * The consoles a Japanese page names, by key: written out ("プレイステーション2"), or short ("DC版"), in full-width
 * letters or not. A two-letter name only counts against Japanese text or a bracket, or alone on its line, since it can
 * be anything elsewhere.
 */
export function japaneseConsoles(text: string): string[] {
  const found = new Set<string>();
  let rest = text.normalize('NFKC');
  for (const [name, keys] of PRINTED_CONSOLES) {
    // Taken out once read, so スーパーファミコン isn't also ファミコン.
    rest = rest.replace(name, () => {
      for (const k of keys) found.add(k);
      return ' ';
    });
  }
  for (const m of rest.matchAll(/(?<![A-Za-z0-9])[A-Z0-9]{2,3}(?![A-Za-z0-9])/g)) {
    // "DS対応" on a PlayStation page is the DualShock pad, not the Nintendo DS.
    if (m[0] === 'DS' && rest.startsWith('対応', m.index + 2)) continue;
    const keys = Object.hasOwn(SHORT_CONSOLES, m[0]) ? SHORT_CONSOLES[m[0]]! : [];
    const [before, after] = [rest[m.index - 1] ?? '\n', rest[m.index + m[0].length] ?? '\n'];
    const beside = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}()[\]【】「」『』<>〈〉《》]/u;
    if (m[0].length > 2 || beside.test(before) || beside.test(after) || (before === '\n' && after === '\n')) for (const k of keys) found.add(k);
  }
  return [...found];
}

const BRACKETS = '()\\[\\]【】「」『』<>〈〉《》"“”';
const SHORT_NAMES = [...Object.keys(SHORT_CONSOLES), 'PS4', 'PS5', 'Wii ?U', 'Wii', 'Xbox ?360', 'Xbox ?One', 'Xbox', 'Switch ?2', 'Switch'].sort((a, b) => b.length - a.length);
const ONE_CONSOLE = `(?:${PRINTED_CONSOLES.map(([name]) => name.source).join('|')}|(?<![A-Za-z0-9])(?:${SHORT_NAMES.join('|')})(?![A-Za-z0-9])(?!対応))`;
const CONSOLES_RUN = `(?<run>${ONE_CONSOLE}(?:[/・,、&]${ONE_CONSOLE})*)(?:版|用)?`;
/** What may stand on a console's other side: anything but another title, which the console could belong to instead. */
const OPEN = `[^\\p{L}\\p{N}${BRACKETS}]`;
const CONSOLE_BEFORE = new RegExp(`(?:(?:^|${OPEN})[${BRACKETS}]*|\\p{Script=Hiragana})${CONSOLES_RUN}[${BRACKETS}]*$`, 'iu');
const CONSOLE_AFTER = new RegExp(`^[${BRACKETS}]*${CONSOLES_RUN}(?:[${BRACKETS}]*(?:$|${OPEN})|\\p{Script=Hiragana})`, 'iu');

/**
 * The consoles printed directly against a title, by key, from the text before and after it on its line:
 * "GCバイオハザード4", "『バイオハザード4』(GC)". Only brackets may come between them, not a space.
 */
export function consolesAgainst(before: string, after: string): string[] {
  const runs = [CONSOLE_BEFORE.exec(before.normalize('NFKC')), CONSOLE_AFTER.exec(after.normalize('NFKC'))].flatMap((m) => m?.groups?.run ?? []);
  return [...new Set(runs.flatMap((run) => run.split(/[/・,、&]/)).flatMap((name) => [...japaneseConsoles(name), ...platformsIn(name)]))];
}
