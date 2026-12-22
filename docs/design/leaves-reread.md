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

What the sample can't show: titles the reader never saw at all, one-word titles, games more than three years old at the cover date, and whether a match is the right console's version. It also doesn't show how many wrong matches a wider window would add.

**So matching comes first, starting with the window of dates, and better reading second.** Misread Roman numerals can be forgiven in matching too.

## Next

1. Try a wider window with the yardstick, counting wrong matches as well as new ones.
2. Find out why the 164 candidates were missed.
3. Try other readers on the same pages, then on Japanese and PC pages.
