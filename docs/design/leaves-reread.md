# Reading the magazines again: how it works today

Notes from reading the code, before changing any of it. Numbers marked (audit) come from the November audit and weren't measured again. See also `magazines.md`, `magazines-build.md` and `../leaves-yardstick.md`.

## Reading a page (`apps/server/src/magazines.ts`)

- The tool is Tesseract, run on each page image, with English fixed in the code (`-l eng`).
- Issues with no text yet are read newest first. An optional second read (`magazines.secondRead`) looks for scattered text on thin pages, once every first read is done.
- Stored in `magazines.db`: each page's text, its words with their boxes, its size and where the text came from (`pages`), plus a full-text index (`pages_fts`). Games found go in `mentions`.

## Finding the games (`packages/core/src/spotting.ts`, `spotGames` in `magazines.ts`)

- A daily task goes through the issues whose inputs changed (rules, dates, the file, `SPOT_VERSION`) and replaces the games found in their text.
- Candidates are the IGDB release lists for a window of years around the cover date, on the magazine's own consoles if it lists them, otherwise on all of them.
- A title must be spelled exactly in the page's text. Spacing may differ; a misread letter isn't forgiven.
- Each find gets a confidence from its length, capitals, heading size, console named nearby and repeats. From 0.85 it's linked; lower ones wait in Review > Magazines.

## What stands in the way

- **Japanese:** pages are read as English, and titles and text are both cut down to `a-z0-9`, so Japanese disappears from each side. Few games in the IGDB lists have a Japanese-script name (about 6% on Super Famicom, 13% on PlayStation), so another source of Japanese titles is needed.
- **PC:** the yardstick's copy of the release lists has no PC or other computer games, so nothing can match there. The one live install checked has none either: its lists cover consoles only.
- **English:** page-cited reviews found went from 74% to 86% with the November rebuild (audit). The audit put most remaining misses down to matching and naming, not reading. Short one-word titles ("Halo") and misread letters are two known causes.

## Measured, December 2026

From the November copy: 2,499 issues of 24 English magazines, not the whole library. Nothing was read again for this. No Japanese issue is in it.

**Known reviews** (986 with a page cited): 76% linked, 10% waiting in Review, 14% (138) missed. Of the 138, about 61 (44%) weren't read or were misread, and about 77 (56%) had the title's words on the page but weren't matched. An earlier hand check of 45 misses found about a third were wrong citations, so neither share is exact.

| Cover date | Linked | Linked or in Review |
|---|---|---|
| 1980-84 | 32% | 82% |
| 1985-89 | 21% | 57% |
| 1990-94 | 54% | 73% |
| 1995-99 | 77% | 82% |
| 2000-04 | 84% | 90% |
| 2005-09 | 82% | 90% |
| 2010-14 | 74% | 87% |

**A fresh sample** (40 issues, 10 a decade, 4,198 pages): every title of 2 to 8 words released from three years before the cover to two years after, looked for in the stored text.

| Decade | Printed exactly: linked / Review / missed | One letter off, missed |
|---|---|---|
| 1980s | 242 / 179 / 76 | 45 |
| 1990s | 574 / 249 / 103 | 101 |
| 2000s | 1,203 / 310 / 327 | 258 |
| 2010s | 728 / 306 / 157 | 99 |
| All | 2,747 / 1,044 / 663 | 503 |

- **Matching, 663 misses.** 458 (69%) had no release inside the app's window of dates, about 41 (6%) were only on consoles the magazine is limited to skip, and 164 (25%) were candidates and still missed. Some of the 164 are ordinary phrases that are also titles ("around the world"); others are plain misses (Final Fantasy X), cause not yet known.
- **Reading, 503 misses at most.** In a hand check of 40, about 27 were real misreadings, often Roman numerals ("II" read as "li"); the rest were other games or other spellings.

What the sample can't show: titles the reader never saw at all, one-word titles, games more than three years old at the cover date, and whether a match is the right console's version.

**So matching comes first, starting with the window of dates, and better reading second.** Misread Roman numerals can be forgiven in matching too.

## A wider window, measured

The yardstick ran four times over the same 2,499 issues, changing only the window of release dates (`magazines.spotYears` and `magazines.spotYearsOlder`). Today's window is two years back and one forward, with four back for issues up to 1994 and six back up to 1989.

| Window | Links | New | Lost | In Review | Known reviews: linked / Review / missed |
|---|---|---|---|---|---|
| Today's | 420,901 | | | 383,712 | 1,186 / 167 / 465 |
| One more year back | 437,971 | 20,859 | 3,789 | 416,983 | 1,188 / 171 / 459 |
| Two more years back | 448,471 | 33,479 | 5,909 | 441,046 | 1,188 / 171 / 459 |
| One more year forward | 420,175 | 16,984 | 17,710 | 413,392 | 1,169 / 182 / 467 |

The known reviews here are all 1,818, with or without a page cited.

**Are the new links right?** 195 were judged by hand from the words around them, without the page images: right game / near (another edition, or another game of the series) / wrong. "Right" doesn't check the console.

| Cover date | First extra year: new links | Judged | Second extra year: new links | Judged |
|---|---|---|---|---|
| 1980s | 226 | 4 / 0 / 21 | 109 | 2 / 0 / 13 |
| 1990s | 4,963 | 22 / 2 / 6 | 2,802 | 13 / 8 / 4 |
| 2000s | 13,210 | 27 / 3 / 0 | 8,859 | 19 / 4 / 2 |
| 2010s | 2,460 | 17 / 8 / 0 | 1,814 | 13 / 4 / 3 |

- **First extra year:** scaled up, about 83% right, 12% near and 6% wrong: roughly 17,200 right links and 1,200 wrong ones.
- **Second extra year** (links the first didn't add): about 69% right, 20% near and 11% wrong.
- **Lost with the first extra year:** of 65 judged, 26 were right links that went away with nothing in their place, about 1,400 of the 3,789 scaled up. The rest were wrong, near, or gave way to a title as good or better.
- **One more year forward** loses more links than it gains and finds fewer known reviews.
- Wrong links are mostly 1980s home-computer games matched to older console or arcade titles (Grand Prix, Football), and ordinary phrases that are also titles ("out of this world", "clue").

With 15 to 30 judged in each group, the percentages are rough. The known reviews barely moved (6 fewer missed), so the gain is in other mentions of a game, not in reviews.

**Suggested:** one more year back for issues from 1990 on, and no change up to 1989: `spotYears` `3, 1`, and `spotYearsOlder` `1989: 6, 1` and `1994: 5, 1`. That exact mix hasn't been run, but each issue uses only its own window, so its numbers should be today's for the 1980s and the first extra year's after that. No default has been changed.

## Next

1. Find out why the 164 candidates were missed.
2. Try other readers on the same pages, then on Japanese and PC pages.
