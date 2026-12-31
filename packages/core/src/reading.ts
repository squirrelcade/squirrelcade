import type { PageWord } from './magazines.js';
import { answerKeys, consolesPrinted, gameNamed, nameKey, namedVersion, ownersAnswer, printedKey, type SpotIndex } from './spotting.js';
import { platformsIn } from './sets.js';

/** A game a reader (an AI, or a person) says a magazine's page names (D315). */
export interface ReadName {
  /** The game's name, as the reader knows it. */
  name: string;
  /** The words on the page, when the reader gave them. */
  printed?: string;
}

/** One reader's answer about a page. */
export interface PageReading {
  reader: string;
  games: readonly ReadName[];
  /** The page is a list in small type (a shop's prices), where a reader makes more mistakes. */
  list?: boolean;
}

/** A game found on the page by its own words, as far as a reading is compared with it. */
export interface FoundOnPage {
  platformKey: string;
  title: string;
  printed: string;
  state: 'linked' | 'suggested';
  box: [number, number, number, number] | null;
}

/** A game a reading puts on the page. */
export interface ReadMention {
  platformKey: string;
  title: string;
  printed: string;
  confidence: number;
  state: 'linked' | 'suggested';
  box: [number, number, number, number] | null;
  consoles: string[];
  /** The keys an answer about it is kept under. */
  keys: string[];
  reader: string;
}

export interface ReadingOptions {
  magazine: string;
  coverDay: string;
  linkAt: number;
  askAt: number;
  /** The owner's answers, by "key|magazine". */
  rules: ReadonlyMap<string, string>;
  /** A page with this many different games is a list, whatever the reader said. 0: only the pages a reader said are. */
  listNames: number;
  /** The games the issue names in full somewhere (`titlesRead`, and its own linked finds), as `sameGame` tells them. */
  whole?: ReadonlySet<string>;
  /** What makes two titles the same game. */
  sameGame: (title: string) => string;
}

/** Goes up when readings are matched differently, so the issues that have them are looked through again. */
export const READING_VERSION = 2;

/** How sure a game read by its own name is, and one by a name that may be a series', or read on a list by one reader alone. */
const READ = 0.9;
const READ_MAYBE = 0.7;

/** Where a page's words say this, run together however they're spaced: the box around them. */
function boxOf(words: readonly PageWord[], keys: readonly string[], key: string): [number, number, number, number] | null {
  if (key.length < 4) return null;
  for (let i = 0; i < words.length; i++) {
    if (!keys[i] || !key.startsWith(keys[i]!)) continue;
    let run = '';
    for (let j = i; j < words.length && run.length < key.length; j++) {
      run += keys[j]!;
      if (!key.startsWith(run)) break;
      if (run !== key) continue;
      const all = words.slice(i, j + 1).map((w) => w.box);
      return [Math.min(...all.map((b) => b[0])), Math.min(...all.map((b) => b[1])), Math.max(...all.map((b) => b[2])), Math.max(...all.map((b) => b[3]))];
    }
  }
  return null;
}

/** The games an issue's readings name by their whole title, on any page: there, a shorter name means that game. */
export function titlesRead(readings: Iterable<PageReading>, index: SpotIndex, sameGame: (title: string) => string): Set<string> {
  const out = new Set<string>();
  const names = new Set<string>();
  for (const r of readings) for (const g of r.games) names.add(g.name);
  for (const name of names) {
    const game = gameNamed(name, index);
    if (game?.as === 'title') out.add(sameGame(game.title));
  }
  return out;
}

/**
 * The games that readers' answers about a page add to those its own words gave (D315).
 *
 * A name is a game only when it's the whole name of one the issue could be about: linked when it's that game's own,
 * asked about when several go by it. A part of its title, or another name of it, is asked about too, unless the reader's
 * name and the printed words both lead to that game, or the issue names it in full elsewhere. The owner's answers come first, as they do for the page's words. On a list in
 * small type a name is asked about unless a second reader, or the page's own words, have it too.
 *
 * `replaces` are the finds of the page's words that a reading settles: an unsure one it's sure of is linked, in the
 * same place on the page. A linked find stays as it is, and a game is never on a page twice. `unknown` are the names
 * that are no game known here.
 */
export function readingMentions(
  page: { text: string; words: readonly PageWord[] },
  readings: readonly PageReading[],
  found: readonly FoundOnPage[],
  index: SpotIndex,
  o: ReadingOptions,
): { add: ReadMention[]; replaces: FoundOnPage[]; unknown: string[] } {
  const named = platformsIn(page.text.replace(/\n+/g, ', '));
  const printedConsoles = consolesPrinted(page.text);
  const wordKeys = page.words.map((w) => nameKey(w.text));
  const readBy = new Map<string, Set<string>>();
  for (const r of readings)
    for (const g of r.games) {
      const key = nameKey(g.name);
      const set = readBy.get(key);
      if (set) set.add(r.reader);
      else readBy.set(key, new Set([r.reader]));
    }
  const byGame = new Map<string, ReadMention>();
  const unknown = new Set<string>();
  for (const r of readings) {
    const list = r.list === true || (o.listNames > 0 && new Set(r.games.map((g) => nameKey(g.name))).size >= o.listNames);
    for (const g of r.games) {
      const words = (g.printed ?? '').trim() || g.name;
      const plain = g.name.replace(/\s*\([^)]*\)/g, '').trim();
      const known = gameNamed(g.name, index) ?? (plain !== g.name ? gameNamed(plain, index) : null);
      const other = nameKey(words) !== nameKey(g.name) ? gameNamed(words, index) : null;
      // A scrap of a logo ("ET" of Gauntlet) says nothing by itself: the name stands in for it, and no answer is kept under it.
      const printed = known && !other ? g.name : words;
      const keys = [...new Set([...answerKeys(printed), printedKey(g.name)])].filter(Boolean);
      const said = ownersAnswer(o.rules, o.magazine, keys);
      if (said.not) continue;
      let game: { platformKey: string; title: string } | null = null;
      let confidence = 1;
      if (said.game) {
        const [platformKey, ...title] = said.game.split('|');
        game = { platformKey: platformKey!, title: title.join('|') };
      } else {
        const whole = known ?? other;
        if (!whole) {
          unknown.add(g.name);
          continue;
        }
        game = namedVersion(whole, whole.versions, named, printedConsoles, o.coverDay, index.japanese) ?? whole;
        if (said.refused.has(`${game.platformKey}|${game.title}`)) continue;
        const id = o.sameGame(whole.title);
        const agreed = (known && other && o.sameGame(other.title) === id) || o.whole?.has(id);
        confidence = whole.series || (whole.as !== 'title' && !agreed) ? READ_MAYBE : READ;
      }
      const box = boxOf(page.words, wordKeys, nameKey(words)) ?? boxOf(page.words, wordKeys, nameKey(g.name));
      if (list && confidence < 1 && !box && readBy.get(nameKey(g.name))!.size < 2) confidence = Math.min(confidence, READ_MAYBE);
      if (confidence < o.askAt) continue;
      const id = o.sameGame(game.title);
      const had = byGame.get(id);
      if (had && had.confidence >= confidence) continue;
      byGame.set(id, { platformKey: game.platformKey, title: game.title, printed, confidence, state: confidence >= o.linkAt ? 'linked' : 'suggested', box, consoles: [...named], keys, reader: r.reader });
    }
  }
  const add: ReadMention[] = [];
  const replaces: FoundOnPage[] = [];
  for (const [id, m] of byGame) {
    const words = new Set([printedKey(m.printed), ...m.keys]);
    const same = found.filter((f) => o.sameGame(f.title) === id || words.has(printedKey(f.printed)));
    if (same.some((f) => f.state === 'linked')) continue;
    // Both unsure: the page's own find is the one asked about.
    if (same.length > 0 && m.state === 'suggested') continue;
    replaces.push(...same);
    add.push({ ...m, box: same.find((f) => f.box)?.box ?? m.box });
  }
  return { add, replaces: [...new Set(replaces)], unknown: [...unknown] };
}
