import { plain } from './roots.js';

/**
 * Game of the year (D312): the winners of five awards, from Wikipedia's "List of Game of the Year awards". Each award has
 * its own heading and one table: the year (often spanning several rows, or a link to that year's ceremony), then the game
 * in italics, sometimes with what it won for ("Console: ''...''").
 */

/** The article the winners are read from. */
export const GOTY_ARTICLE = 'List of Game of the Year awards';

/** One win: the award by the name shown, the year as the article gives it ("1997/1998"), and the game's names. */
export interface GotyWin {
  award: string;
  year: string;
  title: string;
  /** Its article's name without "(2018 video game)", when it differs from the title. */
  article?: string;
}

/** The awards that count, by how their headings read. */
const AWARDS: [RegExp, string][] = [
  [/^the game awards$/i, 'The Game Awards'],
  [/^d\.i\.c\.e\./i, 'D.I.C.E.'],
  [/\bBAFTA\b/, 'BAFTA'],
  [/^game developers choice/i, 'Game Developers Choice'],
  [/^golden joystick/i, 'Golden Joystick'],
];

const YEAR = /\b(?:19|20)\d\d(?:\s*[/–-]\s*(?:(?:19|20)\d\d|\d\d))?\b/;

/** The year a win counts for: the first of "1997/1998". */
export const gotyYear = (win: Pick<GotyWin, 'year'>): number => Number(win.year.slice(0, 4));

export function gameOfTheYearWins(wikitext: string): GotyWin[] {
  const text = wikitext
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref\b[^>]*\/>/gi, '')
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '')
    // {{Not a typo|Med|iEvil}} writes "MediEvil".
    .replace(/\{\{\s*(?:not a typo|sic|nowrap|nobr)\s*\|([^{}]*)\}\}/gi, (_, parts: string) => parts.split('|').filter((p) => !p.includes('=')).join(''))
    .replace(/&nbsp;/g, ' ');
  const wins: GotyWin[] = [];
  const seen = new Set<string>();
  const headings = [...text.matchAll(/^(={2,3})\s*(.+?)\s*\1\s*$/gm)];
  headings.forEach((h, i) => {
    const award = AWARDS.find(([re]) => re.test(plain(h[2]!).trim()))?.[1];
    if (!award) return;
    const section = text.slice(h.index + h[0].length, headings[i + 1]?.index);
    const start = section.indexOf('{|');
    if (start < 0) return;
    const end = section.indexOf('\n|}', start);
    let year = '';
    for (const row of section.slice(start, end < 0 ? undefined : end).split(/^\|-.*$/m).slice(1)) {
      // The year comes before the game; a row under a year that spans several starts with the game.
      const first = row.search(/''/);
      if (first < 0) continue;
      const cell = plain(row.slice(0, first).split(/\|\||\n[|!]/).map((c) => c.replace(/^[^[|]*\|(?!\|)/, '')).find((c) => YEAR.test(plain(c))) ?? '');
      year = YEAR.exec(cell)?.[0].replace(/\s/g, '') ?? year;
      if (!year) continue;
      for (const m of row.matchAll(/''+(.+?)''+/g)) {
        const title = plain(m[1]!).trim();
        const article = /\[\[([^\]|#]+)/.exec(m[1]!)?.[1]?.replace(/\s*\([^)]*\)\s*$/, '').trim();
        const key = `${award}|${year}|${title}`;
        if (!title || seen.has(key)) continue;
        seen.add(key);
        wins.push({ award, year, title, ...(article && article !== title ? { article } : {}) });
      }
    }
  });
  return wins;
}
