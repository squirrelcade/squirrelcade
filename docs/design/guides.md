# Strategy guides (plan, not built yet)

A strategy guide scan belongs to the game it covers, and shows on that game's page. It lives beside Leaves (the magazine scans) and works with no AI and no outside account.

**Today:** the scan reads one level, `<magazine>/<issue>.cbz`, into `magazines` and `issues`. A game is tied to a page through `mentions` (`title_key`), and the game page's Magazines tab lists them by title (`InTheMagazines`). A guide stored that way would count as a magazine: its runs, gaps, dates and "on sale" lists would all be wrong. So guides get their own tables.

1. **Folder:** `Strategy Guides/` inside the magazines folder (a setting names it), read at any depth, so publisher and series folders stay as they are. The magazine scan leaves it out.
2. **Names:** `Title - Publisher Official Strategy Guide (Year) [PS2, XBOX] (scanner).cbz`. Only the title is needed. The parser (in `packages/core`, with tests) also takes names with no dash, year or tags.
3. **Files:** CBZ only, as in Leaves. A PDF or CBR is counted and named as one it can't read, never skipped in silence.
4. **Tables** (in `magazines.db`): `guides` (path, size, mtime, title, publisher, year, consoles, pages, problem) and `guide_games` (guide, title, title key, source `name` or `owner`, state `linked`, `suggested` or `refused`).
5. **Several games or none:** one guide can have several games ("Red and Blue"), and a general tips book has none.
6. **Matching:** an exact title key links. A near title is a suggestion to answer. The guide's consoles help choose between games with the same title.
7. **The owner's answer wins** and survives every rescan, and a file that was moved or renamed where its fingerprint allows.
8. **Every game, not only owned ones:** the link is by title, so a guide also shows on a game that isn't in the collection yet.
9. **Game page:** guides come first in the Magazines tab (renamed "Magazines & guides"), with cover, publisher and year, and open in the reader. The tab's count and its empty message include them.
10. **Leaves:** a Guides list with search, and which guides have no game yet, where the owner picks one.
11. **Speed:** scanning and matching run in the background task. The game page does one indexed lookup. Time the search, a barcode and the game page before and after.
12. **Settings:** guides on or off, the folder's name, and whether near titles are suggested.
13. **Access:** a viewer can read guides as they can magazines. Only the owner changes links.
14. **Not in the first version:** reading the guides' text, and games named inside them.

Build order, one commit each: name parser, tables and scan, matching, routes and access, game page, Leaves list, then settings text, Help, README, setup prompts, site, decision and changelog.
