# Leaves: your magazine scans

**Leaves** keeps your scanned game magazines (Nintendo Power, EGM, GamePro and the like): each magazine and its issues, a reader for any screen, and their text searched. The scans stay where they are: Squirrelcade only reads them, and what it learns from them (each issue, each page's text) is kept in its own small database, rebuilt from the scans if it's ever lost (so it's left out of backups).

## Setting it up

1. Keep each magazine in a folder of its own, its issues as **CBZ** files (a zip of the pages' pictures), each with its `ComicInfo.xml` (the file Kavita and Komga read: the magazine, its number, its year and month, the cover story). An issue without one is named from its file name, as `Nintendo Power #045 (1993-02) Star Fox.cbz`.
2. Add the folder to the compose file, **read-only**, and recreate the container:

   ```yaml
       volumes:
         - /path/to/Magazines:/magazines:ro
   ```

3. **Settings > Features:** turn on **Leaves: your magazine scans**. In Docker, Squirrelcade looks in `/magazines` by itself; **Settings > Magazines** has the rest.

Squirrelcade reads the folder a few minutes after it starts and then every night (**Read the folder now** on Leaves does it at once). The first time it reads every issue's table of contents and `ComicInfo.xml` only (a few kilobytes each, never the whole scan), so even a big library is read in minutes; after that, only the files that changed. Folders and files starting with `_` or `.` are left out (**Folders and files to leave out**).

**When a file changes.** Squirrelcade tells whether a changed file still holds the same pages from its table of contents (each page's checksum and size, in order), not from its date or size:

- **The same pages** (a library copied to another disk, a `ComicInfo.xml` written into the file, the same pictures packed again): its name, number and date are read again, and its text and the games found in it stay as they are.
- **Other pages** (another scan of the issue put in its place under the same name): what was read from the old pages no longer fits, so its text, its search results and the games found in that text are dropped, and the issue is back in line to be read (the folder's read says how many: "1 with other pages, to be read again"). Your answers on Review > Magazines are kept and applied to the new text. Games you marked by hand stay on the pages you marked them on, so check them (**Not on this page** on a game's card takes one off); one on a page the new file no longer has is dropped. The printed page number you typed in the **p.** box is kept when the file has as many pages as before, and asked again when it hasn't.
- **A file taken out of the folder** is forgotten with its text and every game on its pages, your marks among them; put back, it's a new issue.

**If Squirrelcade can't read the folder.** Squirrelcade runs as the `user:` in your compose file (`1000:1000`, say), and that account needs permission to read the magazines folder and every file in it. When it can't, the folder's light on **System > Status > Integrations** turns red with "Squirrelcade can't open the magazines folder", the night's reading stops instead of marking every issue failed, and the issues it couldn't open are counted apart from ones that couldn't be read. Give the account read permission (on Linux, `sudo chmod -R a+rX /path/to/Magazines`; on a Synology, the folder's Permissions, read for that user or Everyone), then **Check now** on its line: the issues that couldn't be opened go back in line by themselves.

## Reading their text at night

With **Read the rest of their text at night** on (Settings > Magazines, off to start), Tesseract reads the pages without text, at the lowest priority, in the **Reading hours** (it starts within a few minutes of them opening). It runs beside Squirrelcade's other work, so email checks, the game of the day and the syncs never wait for it. **Processor cores for each page** (2) is what one page may use; **Pages read at once** (1) reads several pages together, each with its own Tesseract: on a server with 8 cores or more, 4 at once reads about three times as fast. On a NAS with a slow processor (an Intel Atom, a Celeron J-series, an ARM NAS), keep 1, or leave the reading off and use scans that come with their text: there it takes about an hour or more per 100 pages.

**A second read of thin pages.** The first read works out a page's layout (its columns and blocks) and reads what it finds there. That leaves out a good deal of display type: a game's name set big across an ad, a review's heading in outline letters, a title printed over a picture. With **Read thin pages a second time** on (Settings > Magazines, off to start), once every issue has its text Squirrelcade reads again the pages where that matters most:

- pages with little text (fewer words than **A thin page has fewer words than**, 120 to start with): ads, covers, title pages;
- contents pages;
- reviews' pages.

This read looks for every bit of text on the page, wherever it is. What it finds that the first read didn't have is added to the page: beside the words of its line that the first read did have (a heading read in part becomes whole), or on a line of its own. Where it reads a word otherwise than the first read did ("Channel" where the first read made "Chanel" of it), its reading is kept beside the first one. Nothing the first read gave is changed or taken out, and a word or another reading is kept only when the reader is sure of it, because this way of reading also takes pictures for letters. The search finds the new words and the other readings, and the games on a page that gained any are looked for again, both ways where a word has two readings.

It runs in the reading hours like the first read, the newest issue first, each issue once, and an issue that still waits for its first read always goes before it. About four pages in ten are read again, so it takes about half as long as the first read did. Leaves says how many issues still wait. A file replaced by another scan gets both reads again.

## Japanese magazines

Tesseract reads Japanese pages poorly. The **Japanese reader** is a small, free program of its own that reads them better. It's optional: without it, Leaves reads every page as described above, and nothing on this page about choosing a language applies.

**Setting it up**

1. Run the reader beside Squirrelcade. [The setup guide](https://github.com/squirrelcade/squirrelcade/blob/main/docs/guide/connect.md#japanese-magazines-optional) has the lines for Docker Compose. It also runs without Docker, on a computer with Node 22 or newer. It uses the server's processor and up to about 1.5 GB of memory. It has no sign-in, so keep it on a private network that only Squirrelcade can reach.
2. **Settings > Magazines:** with **Read the rest of their text at night** on, put its address in **The Japanese reader's address** (`http://japanese-reader:8090`, say). Pictures of pages go to that address and nowhere else.
3. Turn on **Download Japanese titles** there too (off to start). Squirrelcade needs them to know which game a Japanese title is. They come from the MAME project's lists (once, for consoles up to the Game Boy Advance and Dreamcast) and from Wikidata (once a month). Both are free and need no account.

**The Japanese reader** on the same page says whether it answers, how much is left for it to read and which magazines' language isn't known yet. **Check again** asks it once more.

**A magazine's language.** Squirrelcade looks at three inside pages of one issue to tell whether a magazine is Japanese, and remembers the answer. When it can't tell, the magazine says **Which language?** in Leaves. Open the magazine and choose under **Language**: **Automatic**, **English, or any language but Japanese**, or **Japanese**. Your choice always wins, so use it too when Squirrelcade got one wrong.

**Issues read before.** Once the reader is set up, Japanese issues that already have text are read again with it, at night, after every issue still waiting for its first read. An issue keeps its old text, still searched, until all of its new text is there. The games you marked and the answers you gave are kept. A large library takes many nights.

**When the reader is off or doesn't answer**, Japanese issues wait for another night and keep the text they have. The others are read as usual.

**What to expect.** On the Japanese pages it was tried on, Squirrelcade found about a third of the printed titles. It misses the rest: many games aren't in the lists, and others are printed in a way the reader can't make out. When it isn't sure which game a title is, it asks you on **Review > Magazines** instead of linking it. A Japanese title can lead to both the Japanese version and the Western one, when the lists say they're the same game. A console printed beside the title decides which version is meant.

## Sharing the text with a friend

Someone with the same scans doesn't have to read them again. On **Settings > Magazines > Share the text with a friend**:

- **Export the text** writes a zip (in the config folder's `exports`, with a link to download it; a big library is a few hundred megabytes): each page's words and where they are, as Tesseract's hOCR, a folder per issue, with a list of the issues (their file, magazine, number, volume and date). **Only what was read since the last export** makes the next share small. It holds only the magazines' text, never your collection.
- **Import a friend's text** reads their zip into your issues that have no text yet (never over text you have), each found by its file's name, else by its magazine and its number and volume (or its date), with the same number of pages; it says how many it filled and how many it couldn't find. **Also their answers about which game a page means** brings their Review > Magazines answers too (off to start). Then the games on the new pages are found.
- A big export uploads best from home: through a tunnel, an upload can be limited (Cloudflare's free plan stops at 100 MB). Or put the zip in the magazines' text folder (**Text already read**): the next reading of the folder brings it in, once.

On a NAS with a slow processor, this is the way to have the magazines' text without the night's reading: leave **Read the rest of their text at night** off and import a friend's.

## Answers from a page reader

The text recognition reads words in plain type, and misses many games in logos, screenshots and small or colored type. An AI that can look at pictures reads more of them. Squirrelcade doesn't run one itself, and doesn't need one: you, or a script, show an AI the pages, save the games it names, and bring them in on **Settings > Magazines > Answers from a page reader**.

- **Import answers** reads a file and keeps its answers with each issue, found by its file's name, else by its magazine and its number and volume (or its date). An issue here with another number of pages is left out, and the page says which. Bringing the same file in twice changes nothing; a page answered again by the same reader takes the new answer.
- Then the games are found in the background. A name that clearly means one game is linked. One that could mean another is asked on **Review > Magazines**, and a name that's no game Squirrelcade knows is left out. Your own answers and marks always win.
- **Lists in small type** (a shop's prices) are read less well. There, a game only one reader found is a maybe, unless the page's own words have it too. The file can say which pages are lists, and **A page with this many games is a list** (60 to start) catches the others.
- **Remove** takes out one reader's answers and the games they added. Games you confirmed stay, and what the page's own text gave comes back.

The file is JSON:

```json
{
  "format": "squirrelcade-magazine-readings",
  "readings": [
    {
      "reader": "the AI's name",
      "issues": [
        {
          "path": "Electronic Gaming Monthly/Electronic Gaming Monthly Issue 059 (June 1994).cbz",
          "pageCount": 200,
          "pages": [
            { "page": 12, "games": ["Super Metroid", { "name": "The Legend of Zelda: A Link to the Past", "printed": "ZELDA III" }] },
            { "page": 180, "list": true, "games": ["Star Fox"] }
          ]
        }
      ]
    }
  ]
}
```

`path` is the issue's file inside the magazines' folder. `page` counts the file's pages from 1, the cover. `printed` is how the page writes the name, when that's different. An issue can also have `folder`, `number`, `volume`, `year` and `month`, to find it when its file has another name here. A file can be up to 32 MB: put more issues in more files.

## Reading

**Leaves** in the menu shows your magazines as covers, with how many issues and their years. A magazine shows its issues by year; an issue opens the **reader**: a page at a time on a phone, two side by side on a wider screen (**Two pages side by side on a wide screen**, as they were printed), turned with the arrows, the narrow arrow down each side of the pages (tap it as in a comic reader; **Turn pages from the page's edges**, on), your keyboard's arrow keys or a swipe; the zoom buttons (or a double tap) to read the small print. The next pages are fetched ahead, and Squirrelcade remembers the page you were on in each issue. Each page is sent as wide as your screen needs (a phone gets a much smaller file than the scan, a cover tile a tiny one), made once on the server and kept in the config folder's magazines-cache, so pages open fast on the phone; **Largest page sent** and **Room for the pages made** (Settings > Magazines, after Show advanced) set how wide and how much room.

**Name these**: issues whose files don't say when they came out are listed there (a link on Leaves); give each its month and year, and it takes its place among its magazine's years. Before that, Squirrelcade dates what it can itself: from its magazine index (GameFan's volumes and issues, for now) and from an issue's number between two dated issues of its magazine that came out one a month (Computer Gaming World's #41 between #40, October 1987, and #43, January 1988). Those are listed under **Dated by Squirrelcade** on the same page, to check; give one another date if it's wrong, and yours is kept.

## The games in the magazines

Squirrelcade finds the games your issues talk about, two ways, once a day (System > Tasks: **Find the games in the magazines**):

- **The reviews Wikipedia cites.** A game's Roots reads its Wikipedia article, whose review table cites magazines by issue or date and page ("EGM, June 1994, p. 28"). When you have that issue, the review shows **Open your scan** on the game's page and opens it there. A printed page number and the file's page can differ (covers, inserts): turn to any page in the reader and type the number printed on it in the **p.** box once, and the issue's page numbers line up.
- **The games named on the pages with text.** Each page's text is checked for the games the issue could be about: the magazine's consoles (Nintendo Power's are Nintendo's; Settings > Magazines > **A magazine's consoles**) and the games out from two years before its cover date to a year after, and a year further back for games still being written about (**Games an issue could be about**; an older issue looks further back, **Older issues look further back**: six years through 1989, four and one more through 1994, as games then took years to cross the sea). A game is found however the page writes it: "Spiderman" or "Spider Man" for Spider-Man, "and" for "&", "2" for "II" (and the "Il" a reading makes of it), "N" for "and", with dashes, dots or a ® in it, without its "The" or its "Tom Clancy's", by its subtitle, or by another name it went by (Starwing for Star Fox).

  How sure Squirrelcade is of a game rests on its title and on the page. Three words or more are sure. Two words are sure when written as a title (capitals) and at least one isn't an ordinary word of that issue's text ("Contra Force"; "Dead Space" needs more). One word counts when the issue never writes it small ("Dishonored", not "Rampage" or "Fear"), and never when it's a console's or a company's name. A heading, a console named right after it ("(PS3, 360)") and the title named again each make it surer; a number or "Super" beside it (another game's title), less.

  Then the rest of the issue has its say. A maybe becomes sure when a review of the game is cited for that issue, when the game is on the contents page, or when another page of the issue names it surely. Two words found once, with nothing else in the issue to go on, are a maybe. A series' name beside one of its games ("Final Fantasy" on a page about Final Fantasy VII) is left out, as is a name several games share ("The Video Game") and the magazine's own.

  From **Link games found at** (0.85) a game is linked; from **Ask me about games found at** (0.6) it's a maybe. Between 0.80 and 0.85 are the likely ones (about nine in ten are right): set **Link games found at** to 0.80 to link those too and have far fewer to answer. EGM's Review Crew scores and Nintendo Power's ratings on a review page go with the game reviewed.

**PC, arcade and other consoles' games.** Pages are matched to lists of games, and the games of the PC and the arcade aren't in the lists of your consoles. Until their own lists are here, those games aren't found, and a page about one may be taken for the same game on a console.

- **PC games:** their list comes from [IGDB](features.md#igdb-keys) with its scheduled download, once you have PC magazines and IGDB's keys. It's used for PC magazines only. Well-known ones, such as PC Gamer, count by themselves; name any other in **A magazine's consoles**, as `My PC Magazine: pc`, or `Next Generation: consoles, pc` for one about both.
- **The arcade, and consoles you don't track:** turn on **Find games of consoles you don't track** (Settings > Magazines, off to start). Their lists come from IGDB too, and neither the consoles nor their games join your collection.

**After an update that finds games better**, every issue is looked through once more in the background, from the text it already has. No page is read again for it, and your answers are kept: a game you said no to stays away from those words.

**On the page:** **Games** in the reader shows each game's outline: green you have it, blue on another console, gold on your wishlist, grey none, dotted for a maybe. Tap one for its card: whether you have it, **Play on RomM**, this page's score, where else your magazines mention it, and the game itself. A maybe's card asks **This is it**, **Not this game** or **Not a game**; your answer is kept for those words in that magazine, in every issue. **Mark a game**, then draw a box around a logo or box art the text can't read, and pick the game. **In this issue** under the reader lists them all by page.

**Review > Magazines** (Leaves' menu, and a link on Review) lists every maybe, the surest first, to answer the same way.

On a game's page, **In your magazines** (in its Roots) lists its reviews and mentions in your scans, each opening at its page; Now in and the Time machine show its reviews beside it.

**The chest on a magazine's games.** Every game found in your magazines has the Stash's chest: on the page (at its box's top right, while the boxes show), in **In this issue**, on **Review > Magazines**, on its card and in a game's **Magazines & guides** tab. It's **filled when you have the game on the console the article is about**: a console the page names that the game came out on ("PS2", "Nintendo 64"), any of them when it names several, or the magazine's console when the page names none. It's **grey** otherwise, including when you have it only on a console the article isn't about (its blue outline still says "on another console").

## Strategy guides

Your scanned strategy guides show on the games they're for. Put them in a folder named `Strategy Guides` inside your magazines folder, in as many folders of their own as you like (one for each publisher, say). Each guide is one CBZ file, named like `Title - Publisher Official Strategy Guide (Year) [PS2, XBOX].cbz`. Only the title is needed; the rest helps to tell two guides apart. PDF and CBR files can't be read: they're counted and named, so you know which to convert.

- **On a game:** its page's **Magazines & guides** tab lists its guides first, and one opens in the reader. A guide goes by the game's title, so it also shows on a game you don't own.
- **Which game a guide is for:** a guide with exactly a game's title is linked to it by itself. When the titles are only close, the game is suggested, and you say **Yes** or **No**. Your answer stays, whatever later scans find.
- **Leaves > Guides** lists them all, with a search, and shows **All**, **No game yet**, **Suggested** or **General**. **Change games** links a guide to more games (a guide to a whole series, say) or takes one off, and marks a book that's about no one game as general.

Settings > Magazines has the switches: **Strategy guides** (on with the magazines), **The guides' folder**, if yours has another name, and **Suggest games for guides**. The text inside the guides isn't searched yet, only their names.

## Searching

**Search** finds every page whose text has your words (or a phrase, in quotes: `"Chrono Trigger"`), best first, with the words marked; filter by magazine or years. A result opens the reader at that page with the words marked on it.

A page needs its text to be found:

- **Text that came with the scans**: if your scans were read by Tesseract already (its hOCR, one file per page, in `<magazine folder>/ocr/<issue>/001.hocr`...), Squirrelcade takes it as it is from **Text already read** (to start, `_derived` in the magazines folder): the issue a folder is is the number at the end of its name (`NP-010` is #10).
- **Read the rest of their text at night** (off to start): [Tesseract](https://github.com/tesseract-ocr/tesseract), in Squirrelcade's image, reads the pages that have none, newest issues first, in the **Reading hours** (1 AM to 6 AM to start), on the **Processor cores it may use**, at the lowest priority so everything else comes first. After its first issue, Leaves says how long the rest will take. A big library is weeks of nights: that's expected.

## What's missing

**What's missing** (on Leaves, and the **missing** button on a magazine's page) lists the issues missing from each of your runs, worked out from the numbers and cover dates of the issues you have, with nothing to look up:

- **Between the first and last issue you have**: each missing number, with its month when the issues around it came out one a month (else the months of the issues on each side). Long runs fold into one line (**Show them**).
- **Before your first issue**, from #1 (**Count from #1**, on to start). Name where a run started and ended (**It ran from # to #**) to count from another first issue, or past your last one to the magazine's last.
- **A magazine numbered by volume** (GameFan's Vol. 6 #3): each volume's gaps, a volume filled to the usual number of issues.
- **A magazine without numbers**: the months with no issue, at its usual pace (some magazines skipped months: say **It didn't come out**).
- **A jump**: when the numbers run ahead of the months between two issues (GamePro's #80 in March 1996, then #91 in April), past one extra issue a year, the magazine skipped numbers or a file's number is off. Say **No issues there**, or **They're missing** to list them.

Numbers and months a magazine never printed aren't counted, and the magazine's card says which: the magazine index knows GamePro's skipped #81 to #90, GameFan's five issues of 1998 (and no Vol. 7 #2), EGM's #237 (finished in 2009 but never printed), and the months Electronic Games came out every other month.

**Not an issue** takes a number off the list (never printed, a numbering quirk); **Your answers** under a magazine takes one back. **Copy the list** copies every missing issue as text, for a shopping list or someone helping you look.

**Look for it** opens each place in **Settings > Magazines > Where to look for an issue**, searched for that issue: to start, the Video Game History Foundation's library, the Internet Archive and eBay. Add your own as `Name | address`, with `{q}` where the search words go.

With Roots on, each night's **Find the games in the magazines** also counts the print magazines Wikipedia's review tables cite for the games you have:

- **The missing issues that review the most of your games**, at the top, and on each missing issue how many of your games it reviews: the ones to look for first.
- **Magazines your games' reviews are in**: the magazines you don't have that review the most of your games (**Magazines suggested**, 12), each with **Look for it** and **Not for me** (it joins **Magazines not to suggest**, which starts with magazines that aren't about games). **English magazines only** (on) leaves out magazines cited mostly in another language, such as Famitsu. Turn it off if you collect those too.

## Who sees them

Your magazines and strategy guides are yours alone unless **People you invite can read them too** is on (Settings > Magazines). What's missing is yours only, and only you change which games a guide is for.
