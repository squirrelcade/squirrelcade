/** A strategy guide linked to a game (GET /api/v1/game/guides), whether or not the game is in the collection. */
export interface GameGuide {
  id: number;
  title: string;
  publisher: string | null;
  year: number | null;
  consoles: string[];
  pages: number;
  problem: string | null;
  version: number;
}

/** A guide's page as a picture, at most so many pixels wide (0: as scanned). */
export function guidePage(id: number, n: number, version: number, width = 0): string {
  return `/api/v1/magazines/guides/${id}/pages/${n}?v=${version}${width > 0 ? `&w=${width}` : ''}`;
}

/** Where a guide's back arrow goes: the page it was opened from (the link passes it: a game's, or the list of guides), or Leaves when it was opened by its address. */
export function guideBack(state: unknown): { to: string; label: string } {
  const from = (state as { from?: unknown } | null)?.from;
  if (typeof from !== 'string' || !/^\/(?!\/)/.test(from)) return { to: '/leaves', label: 'Leaves' };
  return { to: from, label: /^\/leaves\/guides(\?|$)/.test(from) ? 'Strategy guides' : 'Back to the game' };
}

/** What's known of a guide, in one line: its publisher, its year, how long it is, or why its file can't be opened. */
export function guideLine(g: Pick<GameGuide, 'publisher' | 'year' | 'pages' | 'problem'>): string {
  return [g.publisher, g.year, g.problem ?? (g.pages > 0 ? `${g.pages} ${g.pages === 1 ? 'page' : 'pages'}` : null)].filter(Boolean).join(' · ');
}

/**
 * The game page's Magazines & guides tab: its label with the count, and why it's empty (null when it isn't). The
 * guides count with the issues that mention the game and the ones its article cites. Until both lists have answered,
 * nothing is said to be missing.
 */
export function magazinesTab(v: { on: boolean; loading: boolean; guides: number; mentions: number; cited: number }): { label: string; why: string | null } {
  const count = v.cited + (v.on ? v.guides + v.mentions : 0);
  const label = `Magazines & guides${count > 0 ? ` · ${count}` : ''}`;
  if (count > 0 || (v.on && v.loading)) return { label, why: null };
  return {
    label,
    why: v.on
      ? 'No strategy guide of it, and none of your magazines mentions it yet (their text is read at night).'
      : 'Leaves, your magazine and guide scans, is off (Settings › Features).',
  };
}
