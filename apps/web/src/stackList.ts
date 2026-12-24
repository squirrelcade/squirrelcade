import type { StackResult } from '@squirrelcade/core';
import { consoleName } from './ConsoleMark';

/** One line of the list: a spine, and what is known of it. */
export interface StackLine {
  place: number;
  /** The game's title when it's settled, else the words read off the spine. */
  title: string;
  /** Its console's name; null while that isn't known. */
  console: string | null;
  /** Whether it's On the way, in words. */
  state: string;
  /** What it may be, when the owner has to say. */
  maybe: string[];
}

const ASKS: Record<NonNullable<StackResult['why']>, string> = {
  title: 'May be On the way, but the name isn’t certain',
  game: 'May be On the way, but that entry’s game isn’t settled yet',
  console: 'On the way for another console',
  entries: 'More than one entry On the way fits',
  copies: 'More copies in the stack than are On the way',
};

function line(r: StackResult): StackLine {
  const entry = r.entryId === null ? undefined : (r.options.find((o) => o.entryId === r.entryId) ?? r.options[0]);
  const base = { place: r.place, title: entry?.title ?? r.read, console: entry?.platformKey ? consoleName(entry.platformKey) : null, maybe: [] };
  if (r.status === 'matched') return { ...base, state: 'On the way' };
  if (r.status === 'no-data' && entry && !entry.platformKey) return { ...base, state: 'On the way, but that entry’s game isn’t settled yet' };
  if (r.status === 'no-data') return { ...base, state: 'On the way, but there’s no data for this game yet' };
  if (r.status === 'no-match') return { ...base, state: 'Not found On the way' };
  return {
    ...base,
    state: r.why ? ASKS[r.why] : ASKS.title,
    maybe: r.options.map((o) => (o.platformKey ? `${o.title} (${consoleName(o.platformKey)})` : o.title)),
  };
}

/** The spines that need a look, then the settled games, each from the top of the stack down. */
export function stackList(results: readonly StackResult[]): { look: StackLine[]; matched: StackLine[] } {
  const sorted = [...results].sort((a, b) => a.place - b.place);
  return {
    look: sorted.filter((r) => r.status !== 'matched').map(line),
    matched: sorted.filter((r) => r.status === 'matched').map(line),
  };
}
