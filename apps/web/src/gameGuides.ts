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

/** Which guides the Guides list shows (GET /api/v1/magazines/guides): all of them, those with no game yet, those with a suggested game waiting for an answer, or the general books. */
export const GUIDE_SHOWS = ['all', 'unmatched', 'suggested', 'general'] as const;
export type GuideShow = (typeof GUIDE_SHOWS)[number];

const SHOW_LABELS: Record<GuideShow, string> = { all: 'All', unmatched: 'No game yet', suggested: 'Suggested', general: 'General' };

/** The filter an address asks for. Someone who can't edit always gets the whole list, whatever the address says: the filters are for sorting out the links. */
export function guideShow(asked: string | null, canEdit: boolean): GuideShow {
  return (canEdit && GUIDE_SHOWS.find((s) => s === asked)) || 'all';
}

/** The filters to choose from, with how many guides the search finds under each (no counts until the list has answered); none for someone who can't edit. */
export function guideFilters(counts: Record<GuideShow, number> | undefined, canEdit: boolean): { value: GuideShow; label: string }[] {
  if (!canEdit) return [];
  return GUIDE_SHOWS.map((value) => ({ value, label: counts ? `${SHOW_LABELS[value]} · ${counts[value]}` : SHOW_LABELS[value] }));
}

/** The Guides list's address, after the "?": what's searched for and which filter, each only when set. */
export function guideListParams(q: string, show: GuideShow): Record<string, string> {
  return { ...(q ? { q } : {}), ...(show === 'all' ? {} : { show }) };
}

/** A game in the Guides list's answer: linked to the guide, or only suggested by its name. */
export interface GuideGame {
  title: string;
  source: 'name' | 'owner';
  state: 'linked' | 'suggested';
}

/** What to ask about a guide: whether each suggested game is right. The buttons' labels name the game and the guide, so they make sense read on their own. Nothing is asked of someone who can't edit. */
export function guideQuestions(g: { title: string; games: GuideGame[] }, canEdit: boolean): { title: string; ask: string; yes: string; no: string }[] {
  if (!canEdit) return [];
  return g.games
    .filter((x) => x.state === 'suggested')
    .map(({ title }) => ({ title, ask: `Is it for ${title}?`, yes: `Yes, ${g.title} is for ${title}`, no: `No, ${g.title} isn't for ${title}` }));
}

/** What can be changed by hand about a guide: which linked games to take away, and whether it's a general book. The labels name the game and the guide, so they make sense read on their own. */
export function guideEdits(g: { title: string; general: boolean; games: GuideGame[] }): { remove: { title: string; label: string }[]; general: { to: boolean; text: string; label: string; note: string } } {
  const remove = g.games.filter((x) => x.state === 'linked').map(({ title }) => ({ title, label: `Remove ${title} from ${g.title}` }));
  if (g.general) return { remove, general: { to: false, text: 'Not a general book', label: `${g.title} isn't a general book`, note: 'Its game is looked up by its name again.' } };
  const drops = g.games.length === 0 ? '' : g.games.length === 1 ? ' Its game above is taken off.' : ' Its games above are taken off.';
  return { remove, general: { to: true, text: "It's a general book", label: `${g.title} is a general book`, note: `For a book that covers many games: it isn't shown on any game.${drops}` } };
}

/** The games to offer for a guide: each title once, whatever consoles it's on (a guide goes with the game on all of them), without the ones already linked. */
export function guidePicks(found: { title: string }[], games: GuideGame[]): string[] {
  const linked = new Set(games.filter((x) => x.state === 'linked').map((x) => x.title));
  return [...new Set(found.map((x) => x.title))].filter((title) => !linked.has(title));
}

/** Why the Guides list is empty. */
export function noGuides(q: string, show: GuideShow): string {
  if (q) return show === 'all' ? 'No guide matches that.' : 'No guide here matches that.';
  if (show === 'unmatched') return 'Every guide has a game, a suggestion, or is a general book.';
  if (show === 'suggested') return 'No suggestions are waiting for you.';
  if (show === 'general') return 'No general books: guides that cover many games show here.';
  return 'No guides yet: they show here once their folder has been read.';
}
