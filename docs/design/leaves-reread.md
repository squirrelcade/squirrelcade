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
- **PC:** the yardstick's copy of the release lists has no PC or other computer games, so nothing can match there. Whether an install's own lists do is still to check.
- **English:** page-cited reviews found went from 74% to 86% with the November rebuild (audit). The audit put most remaining misses down to matching and naming, not reading. Short one-word titles ("Halo") and misread letters are two known causes.

## Next

Measure a sample of today's text and missed games, then try other readers on the same pages, then Japanese and PC pages.
