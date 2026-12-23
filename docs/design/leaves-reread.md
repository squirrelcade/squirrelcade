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

**Built since:** the extra year is a third number in the settings, so the window can say which years are extra: `spotYears` `2, 1, 1`, and `spotYearsOlder` `1989: 6, 1` and `1994: 4, 1, 1`. These are now the defaults on this branch. Games from the window without the extra year are judged against each other only, as before, so an older game can't make them ambiguous. A game from the extra year is judged against all of them, and gives way when both could be meant.

**Measured on the whole library, against the word-cutting run:** 429,565 links became 447,033 (17,938 new, 470 lost), and suggestions in Review went from 387,660 to 418,158. The 1,818 known reviews barely moved (linked / maybe / missed): 1,189 / 166 / 463 became 1,195 / 168 / 455. Of the 3,789 links the plain wider window lost, 3,320 are linked now.

Judged by hand from the words around them, without the page images, as right / near / wrong:

| Cover date | New links | Judged | Lost links | Judged |
|---|---|---|---|---|
| 1990s | 4,156 | 18 / 3 / 4 | 105 | 6 / 3 / 6 |
| 2000s | 11,829 | 21 / 3 / 1 | 245 | 5 / 9 / 1 |
| 2010s | 1,953 | 16 / 8 / 1 | 120 | 2 / 11 / 2 |

- **New:** scaled up, about 79% right, 14% near and 7% wrong: roughly 14,200 right links and 1,200 wrong ones. The 1980s didn't change.
- **Lost:** 13 of the 45 judged were right. Nine of those are still suggestions in Review and four are gone, which scales to about 100 and 40.
- **Wrong or near:** a service that is also listed as a game (Xbox Live Arcade, 105 new links, the most of any title), films and characters (Donald Duck), a sequel's number read wrong ("Ill" for III), and special editions standing in for the plain game.

With 15 to 25 judged in each group, these are rough too.

## Why 164 candidates were missed

Each of the 164 was sorted by the rule that stopped it. For titles that weren't matched at all, one change to the text was tried at a time, and the first that made the title findable was counted.

| What stopped it | Count |
|---|---|
| Not matched, though printed | 65 |
| Matched, but scored under 0.6 | 77 |
| Matched well enough | 16 |
| Hidden by a longer title | 4 |
| Not a candidate after all | 2 |

**Not matched (65).** About 60 come from how the text is cut into words, not from the text recognition:

- A dash or hyphen joined to the title, 18: "After Burner-style", "April—Sky Skipper", "Kung Fu Master-Disk". One is false ("25-tank battalion").
- ™ read as the letters "tm", 16: "Blades of Steel™", "The Legendary Axe™".
- Joined to its neighbours by dots, numbers or prices, 7: "SONIC THE HEDGEHOG......39.00", "Donkey Kong...Dan".
- A bare "n" for "and", 5: "GHOULS N GHOSTS", "LOCK N CHASE".
- Punctuation inside the title, 2: "New York, New York".
- The other 17, sorted by eye: about 12 joined by other marks ("Racket Attack+Mickey Mousecapade", "BEHOLDER(SSI)"), and a few one-offs ("Final Fantasy I & II" read as "| & II").

**Scored too low (77).**

- The series rule, 61: 0.15 comes off when a longer title starts with the same words. Without it, 39 would become suggestions and none would become links. Some are real (The Walking Dead, The Conduit, Medal of Honor), and some are ordinary phrases ("around the world" 10 times, "the mission" 4).
- A phrase in lower case, 12: nearly all rightly held back ("wait and see", "private eye").
- Part of a longer phrase, 3, and one ordinary word, 1: rightly held back, except Lock n Chase.

**Matched well enough (16).** 14 were never missed: they are in the results, 9 as suggestions (The Getaway, The Goonies) and 5 as links (The Duel: Test Drive II, Black Ops II). They were counted as misses by mistake, for a reason not yet known, so the true figure is about 150. The other 2 were dropped because another title in the series is on the page (The Conduit beside Conduit 2, The Terminator beside Terminator 2).

**Hidden by a longer title (4):** Zelda by Majora's Mask, rightly; also Quarterback, Medabots Rokusho and a Transformers title. **Not a candidate (2):** Sonic the Hedgehog in 1995, GTA London 1969 in 2001.

## Cutting words better, measured

The word-cutting changes (dashes and ™; dots, prices and joining marks; a bare "n" as "and") ran together over the same 2,499 issues, at today's window.

| Spotter | Links | New | Lost | In Review | Known reviews: linked / Review / missed |
|---|---|---|---|---|---|
| Before | 420,901 | | | 383,712 | 1,186 / 167 / 465 |
| Words cut better | 429,565 | 8,839 | 175 | 387,660 | 1,189 / 166 / 463 |

Of the new links, 6,766 weren't found at all before and 2,073 were suggestions. Of the lost ones, 79 are now suggestions and 96 are gone.

**Are the new links right?** 100 were judged by hand from the words around them, without the page images: right game / near / wrong, as above.

| Cover date | New links | Judged | Lost links |
|---|---|---|---|
| 1980s | 945 | 23 / 0 / 2 | 31 |
| 1990s | 4,538 | 24 / 1 / 0 | 52 |
| 2000s | 2,971 | 21 / 2 / 2 | 85 |
| 2010s | 385 | 21 / 2 / 2 | 7 |

- **New links:** scaled up, about 91% right, 5% near and 4% wrong: roughly 8,000 right links and 350 wrong ones. With 25 judged in each group, the percentages are rough.
- **Wrong ones** are mostly names used for something else: "Star Wars-style cantina", "MR.FREEZE", the Resident Evil films, "Once upon a time".
- **Lost links:** of 52 judged, 15 were right, about 40 of the 175 scaled up. Most of those are from the 1980s and 1990s, chiefly Donkey Kong, plainly named; why they went hasn't been looked into. The rest were near or wrong, such as Donkey Kong Junior or a "Collector's Edition" standing in for another game of the series.
- **Speed:** matching is about 8% slower, timed in four alternating rounds over 42 issues (5,133 pages): 24.9 seconds on average before, 26.9 after. It runs in the background.

As with the wider window, the known reviews barely moved (2 fewer missed): the gain is in other mentions of a game.

## Next

One change at a time, counting wrong matches as well as new right ones:

1. Done: cut words better (™, dashes, titles run together by dots, prices and other marks, and a bare "n").
2. Ease the series rule for real names without letting ordinary phrases in.
3. Done: use the wider window from 1990 on, and keep the links the usual window gives when the extra year would only make them ambiguous.
4. Try other readers on the same pages, then on Japanese and PC pages.

## Plan: the text recognition trial

A small trial was done in November (the audit's REPORT.md), on 16 pages where a title had been missed. Of the 11 whose title the nightly reading had not read, a sparse pass read 3, a page at twice the size 3, three sparse passes (as scanned, inverted, more contrast) 5, and PaddleOCR with the Check a shelf models 5, at 11 seconds a page. The second read of thin pages, on since then, raised games linked by only 1.2%. So this trial tests what that one didn't: newer readers, ordinary pages as well as missed ones, wrong titles, and speed on the same computer.

1. Pages: 20, picked. 10 English ones that include titles missed today, and 10 Japanese ones: 5 from Famitsu (1992 and 2004) and 5 from Dengeki PlayStation (1999 and 2000). English and Japanese are counted apart. PC pages come later.
2. Truth first: done. The game titles on all 20 were read by eye, from reduced copies, before any reader was run. The pages and labels are kept outside the repository. The English names given to the Japanese titles still need checking against IGDB.
3. Baseline: today's reading as it is on the server, `-l eng`, plus the `--psm 11` second read where the page would get one.
4. Page images: twice the size; gray with more contrast; inverted; and the best of these together.
5. Tesseract settings: `--psm 11` on every page, `--psm 3` against `--psm 12`, and the slower "best" English data if the image has the "fast" one (to check).
6. Free readers: PaddleOCR on both sets, with a model whose own licence allows use in a public app (to check first). On the Japanese pages, compare it with Tesseract's Japanese models, for text across and text down the page. A second reader only if its licence allows it and it runs without a graphics card.
7. Measure, for each way: titles on the page whose words were read; right and wrong games linked by today's matching from that text (English only: matching has no Japanese titles yet); seconds a page, one core, same computer; memory; and the days for about 300,000 pages.
8. Go on only with a way that finds at least 10% more right titles than the baseline with no more wrong links for each right one. Then try it on about 200 other pages before any full reading: 20 pages show a direction, not a rate.
9. Paid, listed only: Google Cloud Vision, about $1.50 per 1,000 pages after the first 1,000 a month, so about $450 for 300,000 pages (from search results; confirm on its price page). Needs the owner's OK first.
10. Expect a limited gain on English pages: the audit put reading at 3 to 4 of the 14 points of cited reviews missed. Matching and the PC and Japanese lists may bring more.

### The readers, set up

Both readers run on the test computer (Windows, no graphics card used), in a folder git ignores, with nothing installed system-wide. Each was run on one English and one Japanese page only to prove that it works: nothing was compared with the labels, so this says nothing yet about which reads better.

| Reader | Version | Licence | Size on disk | English page | Japanese page |
| --- | --- | --- | --- | --- | --- |
| Tesseract, "best" data | 5.5.6 | Apache 2.0 | 73 MB, plus 44 MB of data | 2.5 s | 8.3 s |
| Tesseract, "fast" data | 5.5.6 | Apache 2.0 | 73 MB, plus 10 MB of data | 1.4 s | 4.2 s |
| PaddleOCR, PP-OCRv6 medium | paddleocr 3.8.0, paddlepaddle 3.3.1 | Apache 2.0 (code and both models) | 911 MB, plus 133 MB of models | 109 s | 115 s |

- The times are one run each, with every core free to be used, so they aren't the one-core figures point 7 asks for.
- PaddleOCR's usual speed-up for ordinary processors (oneDNN) stops with an error in this version on Windows, so it ran with that off. At this speed 300,000 pages would take over a year, so a faster way to run it (another version, the small models, Linux) has to be found before it could be used, however well it reads.
- PaddleOCR shrinks a page whose long side is over 4,000 pixels, so the twice-the-size images of point 4 can't be given to it as they are.
- Tesseract's Japanese data comes in two sets, for text across and text down. The down-the-page set was only tried on a page printed mostly across, where it gave nonsense, as expected. It still needs a page printed down.
- The licences are those stated by the projects and on the model pages. The licences of the packages PaddleOCR brings along weren't checked one by one; that is needed before shipping it in the app.

### English pages: plain Tesseract

The 10 English pages carry 23 labeled titles. Each page was read as it is, with both sets of Tesseract data, and the readings went through today's matcher. "Read" means the title is in the text exactly; "linked" means the matcher links the right game by itself; "asked" means it is only sure enough to ask.

| Reading | Read | Linked | Asked | Missed | Wrong links | Wrong asks |
| --- | --- | --- | --- | --- | --- | --- |
| Fast data, today's way (the baseline) | 20 | 8 | 0 | 15 | 1 | 3 |
| Fast data, one read (`--psm 3`) | 18 | 8 | 0 | 15 | 1 | 3 |
| Fast data, scattered text only (`--psm 11`; 12 is the same) | 18 | 7 | 0 | 16 | 0 | 3 |
| Best data, today's way | 19 | 7 | 1 | 15 | 1 | 3 |
| Best data, one read (`--psm 3`) | 17 | 7 | 1 | 15 | 1 | 3 |
| Best data, scattered text only (`--psm 11`; 12 is the same) | 17 | 6 | 1 | 16 | 0 | 3 |

- The best data does no better than the fast data. The one title it misreads, the matcher still finds after its own clean-up, but only to ask. That is the only title found that way.
- Of the baseline's 15 misses, 3 titles weren't read, 7 were read but not matched, and 5 were read but aren't in the list of games the page was matched against. So on these pages most misses come after the reading.
- The 7 read but not matched: Batman (on two pages), Super Castlevania IV, Flipull, Tutankham, Hot Shots Golf and VR Sports Powerboat Racing. Some are printed shorter than the list has them (Flipull for "Flipull: An Exciting Cube Game"); the others still need their reason found.
- The 5 not in the list: The Amazing Spider-Man, Amidar, Lady Bug, Dragon Quest V and NBA Courtside.
- The wrong link is "Mario Bros." The wrong asks are Superman, The Warriors, and Bells & Whistles.
- Limits: 10 pages is few, and they were picked mostly for titles missed before, so these aren't rates for the whole library. The list of games is a copy from about September with console games only. Each page was matched alone, without what the rest of its issue would add.

### English pages: cleaned-up pages and PaddleOCR

Cleaned-up pages, fast data, the usual read plus the scattered-text read, on the same 10 pages and 23 titles:

| Page | Read | Linked | Asked | Missed | Wrong links | Wrong asks |
| --- | --- | --- | --- | --- | --- | --- |
| As it is (the baseline) | 20 | 8 | 0 | 15 | 1 | 3 |
| Twice the size | 19 | 7 | 0 | 16 | 1 | 4 |
| Gray, contrast evened | 21 | 8 | 0 | 15 | 1 | 3 |
| Colors reversed | 20 | 8 | 0 | 15 | 1 | 2 |
| Twice the size and gray | 21 | 8 | 0 | 15 | 1 | 3 |

- None links one more title, so none reaches the 10% the plan asks for. The best data on the same pages does no better.
- PaddleOCR (medium) on all 10 pages, scored after the first fix below: 22 titles read, 9 linked, 3 asked about, 11 missed, no wrong link and 2 wrong asks. Today's way with the same fix: 20 read, 8 linked, 3 asked about, 12 missed, 1 wrong link and 3 wrong asks. The one title gained is Pac-Man World.
- One page took PaddleOCR 109 seconds with 16 threads (34 for its small model, which was only tried on that page), against 1.4 for Tesseract's fast data. That's too slow for a whole library.
- So today's reader stays, and the work goes into the matching.

### Japanese pages: plain Tesseract

Nine Japanese pages carry 11 labeled titles; a tenth, a chart, has 30 and is counted apart. Each was read as it is, with both sets of data, across the page and down it. "Exact" means the printed Japanese title is in the text, spaces and marks aside; "near" adds readings with at most one letter in five wrong. This scores the reading only: nothing was matched to a game, since there is no list of Japanese titles yet.

| Reading, across the page | Exact, of 11 | With near | Chart exact, of 30 | Chart with near | Seconds a page |
| --- | --- | --- | --- | --- | --- |
| Fast data (`--psm 3`) | 3 | 4 | 8 | 17 | 1.6 |
| Fast data, scattered text (`--psm 11`) | 3 | 6 | 6 | 10 | 1.8 |
| Fast data, scattered text (`--psm 12`) | 2 | 6 | 6 | 11 | 1.8 |
| Best data (`--psm 3`) | 0 | 0 | 7 | 14 | 7.7 |
| Best data, scattered text (`--psm 11`) | 3 | 5 | 5 | 9 | 8.1 |
| Best data, scattered text (`--psm 12`) | 0 | 1 | 3 | 10 | 8.3 |

- The down-the-page data (`--psm 3`, 5 and 12, both sets) found none of the titles, exact or near, and adding it to an across reading found no more. These titles are mostly printed across, so this doesn't show how it does on text printed down.
- Five of the 11 weren't found by any reading: Steel Empire, Growlanser, Alundra 2, Arc the Lad III and Crash Bash.
- The best data is no better than the fast data here, and takes over four times as long.
- Near readings carry little risk on these pages: each across reading matched one title that belongs to another page. With a full list of games there will be more.
- Limits: 11 titles is very few, the pages weren't cleaned up first, and the times are with eight pages read at once.

### Japanese pages: PaddleOCR

The same ten pages and the same scoring, with PaddleOCR's two sets of PP-OCRv6 models. Pages were read one at a time, at the lowest priority, on the processor.

| Models | Exact, of 11 | With near | Chart exact, of 30 | Chart with near | Near hits for other pages' titles | Seconds a page |
| --- | --- | --- | --- | --- | --- | --- |
| Small | 11 | 11 | 23 | 23 | 1 | 27.1 (15.7 to 37.8) |
| Medium | 11 | 11 | 22 | 23 | 1 | 95.9 (58.7 to 119.3) |

- **Far better than Tesseract here.** Tesseract's best on these pages was 3 of 11 exact (6 with near), and 8 of the chart's 30 (17 with near). PaddleOCR read all five titles that Tesseract never found.
- **The small models are the ones to use.** They found as much as the medium ones in under a third of the time.
- **Time:** at 27 seconds a page, a 200-page issue takes about an hour and a half on this processor with PaddleOCR's own engine. Another engine is much faster (next section). Tesseract took 1.6 to 1.8 seconds a page, but with eight pages at once, so the two times don't compare directly.
- Limits: 11 titles is very few, and all 11 being found doesn't mean every title would be. This scores the reading only, not the matching to games, which needs a list of Japanese titles first. No page tests text printed down the page fairly. English pages keep today's reader (above).

### The same models on another engine: ONNX Runtime

The small models again, the same ten pages, one at a time at the lowest priority, through ONNX Runtime 1.24.4 with DirectML (Windows' way of using any maker's graphics card). The models are PaddlePaddle's own ONNX versions. The graphics card is an AMD Radeon RX 7900 XTX.

| Engine | Runs on | Pages | Seconds a page | A 200-page issue |
| --- | --- | --- | --- | --- |
| PaddlePaddle | Processor | 10 | 27.1 | about an hour and a half |
| ONNX Runtime | Processor | 2 | about 4 | about 13 minutes |
| ONNX Runtime, DirectML | Graphics card | 10 | about 1.5 (0.9 to 2.3) | about 5 minutes |

- **The text is the same.** On the graphics card, 1,916 of 1,919 lines were identical to PaddlePaddle's, and three pages differed by one line each. The score didn't change: 11 of 11 titles, 23 of the chart's 30. On the processor, all 415 lines of the two pages were identical.
- **Most of the gain needs no graphics card.** The two processor pages took 37.8 and 32.0 seconds with PaddlePaddle, so ONNX Runtime was 8 to 9 times faster. Part of that is probably that PaddlePaddle's own processor speed-up had to be off, because it fails on Windows. An install without a graphics card can still read Japanese pages in reasonable time.
- **The card barely warmed.** Its hottest spot peaked at 64 °C (61 °C before starting) and its memory at 72 °C (70 °C before). The run was too short to show what hours of reading would do.
- **Recommendation:** ONNX Runtime for the small models, on the processor by default, with the graphics card as an option.
- Limits: ten pages on one computer, and only two of them for ONNX Runtime on the processor. Turning a magazine's file into page images isn't in the times. The medium models weren't tried, nor was Linux, where Squirrelcade's container runs. DirectML is for Windows only.

### Why titles that were read don't match

| Title | On the page | Why it's missed |
| --- | --- | --- |
| Batman (two pages) | Batman | Listed as "Batman: The Video Game", other name "Batman". `variantsOf` drops a one-word main title under 8 letters, and an other name with fewer than two real words, so "Batman" is never looked for. |
| Flipull | Flipull | The same: "Flipull: An Exciting Cube Game", other name "Flipull". |
| VR Sports Powerboat Racing | VR Powerboat | Shorter than both names in the list ("VR Powerboat Racing" is the other). |
| Hot Shots Golf | Hot Shots | Shorter than the name in the list; its other name is the Japanese one, "Minna no Golf". |
| Super Castlevania IV | Castlevania | The words read as text say only "Castlevania", which goes to the 1987 NES game, too weakly to ask. |
| Tutankham | Tutankhamun | A different spelling, and the match is exact. The only listing in the issue's window is the Odyssey 2's; the page is about the arcade game. |
| NBA Courtside | NBA Courtside | It is in the list, as "Kobe Bryant in NBA Courtside". The scoring counted it as not in the list; it's a name problem. |
| The Amazing Spider-Man | the same | A Game Boy game, and the list has no Game Boy. |
| Dragon Quest V | the same | The Nintendo DS version, and the list has no DS. |
| Lady Bug | the same | Arcade and ColecoVision, neither in the list. |
| Amidar | the same | An arcade game. The list has only the Atari 2600 version, dated after the issue's window. |

The list came from a development copy, which holds IGDB games for only 26 platforms. Besides those above, it has no Genesis, Master System, Saturn, Nintendo 3DS or PS Vita, so magazines from those years lose every game that came out only there.

Correction: those 26 aren't all the consoles that copy tracks. `platforms.followRoots` is on there (the default), which tracks every console Roots knows, but Nintendo DS, 3DS, Genesis and Game Boy Color, among others, have no games stored. So this trial understates what an install with every list downloaded would match, and should be scored again with complete lists.

Built: `magazines.otherConsoles` (off by default) downloads and matches the games of consoles that aren't tracked. With following on, a test install tracked 55 consoles and had none left over, so the switch matters only to someone who turned following off or unfollowed consoles.

### Suggested fixes, in order

One at a time, each measured for wrong links before the next.

1. **Short names IGDB vouches for.** Done. A one-word name (four letters or more) counts when it's the game's main title and IGDB also lists that word alone as another name. One passing mention isn't enough, since "Batman" is also the film and the comic: it takes a heading, several mentions or a console named beside it. When several games go by the same word, the nearest is asked about, not linked. On the 10 pages, today's way went from 0 asked about and 15 missed to 3 and 12 (Batman twice, Flipull); the 8 links, the 1 wrong link and the 3 wrong asks are the same ones as before. Ten pages, picked mostly for their misses, is a small check for wrong hits: a wider one, over whole issues, is still to do.
2. **A person's name in front.** Also look for what follows "<Name> in" or "<Name> featuring" when at least two real words are left. One miss: NBA Courtside.
3. **Consoles that aren't tracked.** Let magazines match games on any console, as a setting, without adding those consoles to the collection. Three misses here (Spider-Man, Dragon Quest V, Lady Bug), and probably the biggest gain over a library. It needs more IGDB data, and the reading and search times checked.
4. **Arcade games**, as part of 3, for early 1980s issues. Amidar, and Tutankham's right version.
5. **Near spellings** for single words of 9 letters or more, to ask only. Tutankham.
6. **Shortened and series names**, to ask only, when the rest of the issue points to one game. Castlevania IV, Hot Shots Golf, VR Powerboat. The riskiest, so last.

Fixes 1 and 2 could turn up to 4 of the 15 misses into links without new data. These reasons come from 10 pages picked mostly for their misses, matched one page at a time, so how often each happens over a library isn't known.

## Plan: PC games in PC magazines

Today `igdb.ts` `sync()` downloads one list per console into `igdb_games`; `timeMachine.ts` `releasesBetween()` serves them by date; `app.ts` hands them to `spotGames`; and `spotWindow` (`spotting.ts`) narrows the consoles by the magazine's line in `magazines.makers`. A magazine with no line gets every console, so PC games simply added there would reach all of them.

1. Build and test with made-up lists. The number of Windows (id 6) and DOS (id 13) games IGDB has is not known yet, and both ids are still to be checked: the first real download shows them (point 4).
2. Built: PC games are kept in tables of their own, `pc_releases` and `pc_release_sync` (IGDB id, title, other names, day, type), not in `igdb_games`: Now in, Time machine, the marks and the Top 20 all read that one.
3. Built (`syncPc` in `igdb.ts`; the caller names the kinds and the last day): download only the fields matching needs, only the kinds of release it uses, and only up to the last year a PC magazine here covers.
4. Built: it fetches in pages with the IGDB client's spacing and logs how many titles were kept; a failed or empty download keeps the old list. Built: it refreshes with the console lists, in the same background task (`igdb-sync`).
5. Built (`pcThrough` in `magazines.ts`): download nothing until the library holds a dated issue of a magazine that covers PC, so other installs pay nothing. A PC magazine added later waits for the next refresh. Built: well-known PC magazines count as PC by default (`PC_MAGAZINES` in `spotting.ts`, whole names, any edition), and a line in `magazines.makers` always wins, even an empty one. While there is no PC list (no IGDB keys, or not downloaded yet), that default is left out and such a magazine is matched against the consoles as before; an owner's own line still applies as written.
6. Built: a `pc` value in `magazines.makers` marks them ("PC Gamer: pc"). A magazine can name more than one, with commas: "nintendo, pc", or "consoles, pc" for every console and PC.
7. Built: `spotWindow` leaves PC out unless the magazine's line names it or it is a well-known PC magazine with no line and there is a PC list. Console magazines then keep exactly today's candidates.
8. Merge Windows and DOS versions of one game into a single `pc` candidate with its earliest day (part of the download). Built: whether a PC list is there is part of what decides if an issue of a PC magazine is matched again. Known limit, skipped for now: the first list triggers matching, but a later refresh does not match issues again, as it will rarely add games for old issues.
9. Built for the matcher, on a made-up list: a console magazine and an unknown one with no line get no PC games, a PC magazine gets only PC, a mixed one gets both, and Now in and Time machine stay unchanged.
10. Measure on the PC issues with the yardstick, for wrong links as well as new ones: PC has many more titles, and more of them are ordinary words. Then update Help and the settings text.

## Plan: Japanese titles

Looked up on 2026-12-22 from public documentation and public files only; IGDB itself wasn't asked. Only the matching key (step 2 below) is built. The "translation layer" is a title lookup, not machine translation: the page says ドラゴンクエストV, the lists say which game that is, and Squirrelcade shows the English title beside the Japanese one.

### Recommendation

Use all three sources. When they disagree, the higher one in the table wins. MAME's lists and Wikidata come first in the work, because together they are the quickest way to good coverage and neither needs keys. IGDB's names are measured once it can be asked.

| Source | What it gives | How it ties to a game | Licence |
| --- | --- | --- | --- |
| 1. IGDB | Alternative names, each with a comment such as "Japanese title"; localized names by region; release dates by region | Directly: it is the game list already used | Free for non-commercial use under Twitch's developer agreement (see Limits) |
| 2. Wikidata | Japanese labels | Exactly, where the item holds an IGDB id or slug | CC0 (from general knowledge, to confirm before building) |
| 3. MAME's software lists | The title in Japanese script and in Latin letters, for each Japanese cartridge or disc | By name only, so with less certainty | CC0: line 4 of each file used reads `license:CC0-1.0` (checked in version `mame0289`) |

### Coverage

IGDB's coverage of Japanese names is unknown: counting it needs keys. It gets measured once IGDB can be asked.

MAME's lists count Japanese releases, so their share means something:

| List | Japanese entries | With a title in Japanese script | Games with a Japanese version | Of those, tied to a US version in the list | Tied, and with a Japanese title |
| --- | --- | --- | --- | --- | --- |
| Super Famicom | 1,747 | 1,635 (94%) | 1,471 | 440 | 433 |
| Famicom | 1,228 | 1,142 (93%) | 1,069 | 372 | 366 |
| PlayStation | 1,012 | 967 (96%) | 997 | 87 | 77 |

The PlayStation list is far from every Japanese PlayStation game, so its 96% is of a partial list. Famicom Disk System games are in a separate list, not looked at.

Wikidata counts every region's games together, so these are not shares of the Japanese releases:

| Console | Games | With a label in Japanese script | Of those, with an IGDB id or slug |
| --- | --- | --- | --- |
| Super Nintendo and Super Famicom | 1,549 | 909 | 714 |
| NES and Famicom | 1,305 | 835 | 716 |
| PlayStation | 2,691 | 1,418 | 815 |

### From a Japanese title to both versions

1. **Read** the page with PaddleOCR's small models.
2. **Make a key that keeps Japanese.** Written as `japaneseKey` in `packages/core/src/japanese.ts`, not yet used by matching or tried on whole pages. The English key (`packages/core/src/spotting.ts`) keeps only a to z and 0 to 9, so a Japanese title becomes empty, or just its digits. The Japanese key is separate, so English matching is unchanged. It folds full-width and half-width forms, keeps kana and kanji, drops spaces, ・, ~ and the long-vowel mark ー (which also gets misread as a dash), and turns roman numerals into digits. Text with no Japanese in it gives no key, so leftover digits never match. The matcher still has to handle three limits: dropping ー can make two titles alike (ビル and ビール), a very short key needs a minimum length, and a title printed in both scripts, such as HOMELAND(ホームランド), keys as both names together.
3. **Look the key up** among the stored names of the consoles the magazine covers, as for English titles.
4. **Arrive at one IGDB game.** Usually the Japanese and US versions are the same IGDB game with a release date for each region, so one match gives both. The page links to the game, and the game shows which regions it came out in.
5. **When IGDB has them as two games,** tie them by IGDB's own links between games (version, parent, port), then by a shared Wikidata item, then by MAME's family of versions. The page then links to both.
6. **It works the other way too.** A US copy's page can show Japanese coverage, and a Japanese copy's page US coverage. Pages about the other region's version say so, because the two can differ.

### Steps

1. The Japanese key, with tests. It needs no outside source. (Written, and used by matching.)
2. MAME's lists.
   - Loading them is written. With "Download Japanese titles" on (`magazines.japaneseTitles`, off by default), the server downloads 24 lists for 19 consoles (`MAME_LISTS` in `japaneseTitles.ts`; `nes.xml` holds the Famicom games too, and the PC Engine, Nintendo 64, Neo Geo and Neo Geo Pocket each have more than one) from `https://raw.githubusercontent.com/mamedev/mame/mame0289/hash/`. The version is pinned in `japaneseTitles.ts`, so a list is downloaded once and again only when that changes.
   - Tying them to games is written, and counted below. The same daily task does it after any download, by the titles' Latin names, because the games known change from day to day. A match counts only when exactly one game on that console has the name; if a second one turns up, the title is untied.
   - A title also leads to its Western version's game, by the names its versions had in the West, only when one game fits.
     Counted below.
   - The count, on a copy of a development database whose IGDB lists were from October and incomplete, so these are probably low:

     | Console | Titles | Japanese game: one fits / several / none | Western game: one fits / several / none / no Western name listed | Tied to either |
     |---|---|---|---|---|
     | Super Famicom | 1,443 | 1,235 (86%) / 32 / 176 | 428 / 28 / 10 / 977 | 1,287 (89%) |
     | Famicom | 1,411 | 0 / 0 / 1,411 | 359 / 41 / 11 / 1,000 | 359 (25%) |
     | PlayStation | 965 | 668 (69%) / 4 / 293 | 82 / 1 / 3 / 879 | 686 (71%) |

     The copy had no Famicom games at all, so Famicom's Japanese ties are unmeasured, not failing. Tying took under a quarter of a second per console.
   - Hand-check: 36 ties spread evenly over the lists, judged by their names only, not against IGDB's pages. 35 look right. One is doubtful: ロードモナーク went to an entry also named "BS Lord Monarch", probably the Satellaview version.
   - 440 titles have both ties. In 426 both lead to the same IGDB game. The other 14 were all looked at: 13 look like true pairs (Panel de Pon and Tetris Attack). One is wrong: バトルテック went to MechWarrior 3050, which IGDB also calls "BattleTech", instead of MechWarrior.
   - Main reasons for misses, from reading a sample, not a tally:
     - No list for the console (all of Famicom).
     - Spelling in Latin letters: long vowels (Yakyū, Yakyuu), other romanizations, "Vol." and numbers, typos in MAME's list.
     - Words added or left out: subtitles, series and brand names; or the Japanese and English names in one title, or in another order.
     - Perhaps not in the incomplete list: pachinko, horse racing, mahjong, practical discs. These can't be told from spelling misses without asking IGDB.
     - Several fit: two IGDB entries on one console share a name (Doom, Mortal Kombat II). Why there are two wasn't checked.
     - The Famicom list also holds unlicensed Chinese cartridges.
3. Wikidata, joined by IGDB id. The titles are downloaded and stored, one question per console, a month between refreshes; tying them to games and joining them with MAME's comes next, and until then they aren't used.
4. Ask IGDB for the alternative names' comments, localized names with their region, and release regions, in the download that already runs in the background. The code for Japan's region has to be confirmed. This waits until IGDB can be asked and its terms are settled (see Limits).
5. Measure what IGDB adds to the other two.
6. Show both titles and both versions.

It is a setting, and everything else works without it. Each install downloads its own copy; no list goes in the repository.

### Limits

- **IGDB's terms need a decision.** Twitch's developer agreement (last changed 2024-12-04) says not to store "Program Materials" without written authorization, beyond a 24-hour cache. Whether that covers IGDB's data, or IGDB permits keeping it, isn't settled: search results say IGDB allows local copies, but no official page saying so was read. Squirrelcade already keeps IGDB's lists, so this isn't new with Japanese titles, but it should be settled.
- **The trial pages can't test this well.** Most are from about 2004 (PS2, GameCube, GBA), outside the lists. Of three PlayStation titles tried, two were found in MAME's list and one, アークザラッドIII, wasn't: either missing or spelled another way.
- **Not looked at:** No-Intro and Redump directly, and Japanese Wikipedia's lists of games. PS2, GameCube and GBA coverage hasn't been counted.
- **Shortened names** (ドラクエ, FF) are in none of the counts and would still be missed.
