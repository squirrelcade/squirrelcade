import { stackCopyId, type StackOption, type StackResult } from '@squirrelcade/core';
import { findComing } from './comingFind';
import type { IntakeItem } from './pages/Intake';
import type { ComingItem } from './pages/OnTheWay';

/** What the owner said about a spine: which entry it is, or that it's left out. */
export type StackFix = { pick: StackOption } | 'out';
/** The owner's corrections, by the spine's place in the stack. */
export type StackFixes = ReadonlyMap<number, StackFix>;

/** One entry can be offered as more than one game, so the entry alone doesn't tell two options apart. */
export const sameOption = (a: StackOption, b: StackOption): boolean => a.entryId === b.entryId && a.title === b.title && a.platformKey === b.platformKey;

/** The stack with the owner's corrections in place, and the spines left out of it. */
export function fixStack(results: readonly StackResult[], fixes: StackFixes): { results: StackResult[]; out: StackResult[] } {
  const kept: StackResult[] = [];
  const out: StackResult[] = [];
  for (const r of results) {
    const fix = fixes.get(r.place);
    if (fix === 'out') out.push(r);
    else if (fix) {
      const { pick } = fix;
      const { why: _why, doubt: _doubt, ...rest } = r;
      kept.push({
        ...rest,
        status: pick.hasData ? 'matched' : 'no-data',
        entryId: pick.entryId,
        options: [pick, ...r.options.filter((o) => !sameOption(o, pick))],
        owned: pick.owned,
      });
    } else kept.push(r);
  }
  return { results: kept, out: out.sort((a, b) => a.place - b.place) };
}

/** The other spines already settled on an entry, by place, from the top of the stack. */
export function usedBy(results: readonly StackResult[], entryId: number, place: number): number[] {
  return results
    .filter((r) => r.place !== place && r.entryId === entryId && (r.status === 'matched' || r.status === 'no-data'))
    .map((r) => r.place)
    .sort((a, b) => a - b);
}

/**
 * Entries still On the way that fit the words typed, as the page's own search finds them.
 * That list doesn't say whether a copy is owned, so `owned` is false here and means "not known".
 */
export function searchComing(items: readonly ComingItem[], asked: string, limit = 8): StackOption[] {
  const found = findComing(items, asked);
  // Nothing typed yet finds the whole list, which isn't an answer here.
  if (found === items) return [];
  return found
    .filter((i) => i.status === 'waiting')
    .slice(0, limit)
    .map((i) => ({ entryId: i.id, title: i.title ?? i.listingTitle, platformKey: i.platformKey, hasData: i.entryId !== null, owned: false }));
}

/** What an Intake game is searched by, kept while the list holds it. */
const searched = new WeakMap<IntakeItem, { item: IntakeItem; title: string; listingTitle: string; maybe: [] }>();

/** Copies on Intake that fit the words typed. The ones On the way are in searchComing. */
export function searchIntake(items: readonly IntakeItem[], asked: string, limit = 8): StackOption[] {
  if (!asked.trim()) return [];
  const names = items.flatMap((item) => {
    if (!item.copy) return [];
    const known = searched.get(item) ?? { item, title: item.title, listingTitle: item.title, maybe: [] as [] };
    searched.set(item, known);
    return [known];
  });
  const found = findComing(names, asked);
  // Only marks typed: no word to look for.
  if (found === names) return [];
  return found.slice(0, limit).map(({ item }) => {
    const { id, key, completeness, missingPhotos } = item.copy!;
    const photosLeft = item.stages.photos === 'todo' ? missingPhotos.length : 0;
    return {
      entryId: stackCopyId(id),
      copy: { id, key, platformKey: item.platformKey ?? '', platform: item.platform ?? '', title: item.title, completeness, photosLeft },
      title: item.title,
      platformKey: item.platformKey,
      hasData: true,
      owned: true,
    };
  });
}
