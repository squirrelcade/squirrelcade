/** What the reader shows at a page: one page, or two side by side with the cover alone, then 2-3, 4-5... */
export function spreadAt(page: number, pages: number, two: boolean): { left: number; shown: number[] } {
  const left = two && page > 1 ? (page % 2 === 0 ? page : page - 1) : page;
  return { left, shown: two && left > 1 && left + 1 <= pages ? [left, left + 1] : [left] };
}

/** The page a turn back from here opens at (a spread back, but one page back to the cover). */
export const pageBefore = (left: number, two: boolean) => left - (two && left > 2 ? 2 : 1);

/** A page number kept inside the scan: 1 to its last page. */
export const clampPage = (n: number, pages: number) => Math.min(Math.max(1, n), Math.max(1, pages));
