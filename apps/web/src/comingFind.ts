import { normalizeTitle } from '@squirrelcade/core';
import type { ComingItem } from './pages/OnTheWay';

type Named = Pick<ComingItem, 'title' | 'listingTitle' | 'maybe'>;

/** What typed words are compared with: each entry's names, worked out once and kept while the list holds the entry. */
interface Names {
  /** Each name from each of its words on, run together: "Spider-Man 2" gives "spiderman2", "man2" and "2". */
  starts: string[];
  /** As written, for names normalizing would empty (another alphabet). */
  written: string[];
}
const kept = new WeakMap<Named, Names>();

function namesOf(item: Named): Names {
  const known = kept.get(item);
  if (known) return known;
  const written = [item.title ?? '', item.listingTitle, ...item.maybe.map((m) => m.title)];
  const starts = written.flatMap((t) => {
    const words = normalizeTitle(t).split(' ').filter(Boolean);
    return words.map((_, n) => words.slice(n).join(''));
  });
  const names = { starts: [...new Set(starts)], written: written.map((t) => t.toLowerCase()) };
  kept.set(item, names);
  return names;
}

/**
 * The On the way entries that fit the words typed, in the list's order: each word starts a word of the game's name,
 * the listing's title, or a game the entry may be. Accents, capitals and punctuation don't count. No words: all of them.
 */
export function findComing<T extends Named>(items: readonly T[], asked: string): readonly T[] {
  const words = normalizeTitle(asked).split(' ').filter(Boolean);
  if (words.length > 0) return items.filter((i) => words.every((w) => namesOf(i).starts.some((s) => s.startsWith(w))));
  // Letters normalizing doesn't keep (Japanese, say) are looked for as they're written.
  const plain = asked.trim().toLowerCase();
  return /\p{L}/u.test(plain) ? items.filter((i) => namesOf(i).written.some((t) => t.includes(plain))) : items;
}
