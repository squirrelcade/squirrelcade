# Changelog

What changed in each version of Squirrelcade (called Gamefolio before 0.35.0). The decisions behind these (D01, D02...) are in [docs/DECISIONS.md](docs/DECISIONS.md), each with a tag to roll it back.

## Unreleased

### Added

- **Well-known games in magazines, from any year** (D314): Leaves now also looks for games from long before an issue, ones still years away, and PC games, when enough people know them. **Well-known games of any year**, in **Settings > Magazines**, says how many people must have rated a game on IGDB (20 to start; 0 looks only in the issue's own years, as before). Every issue is looked through again in the background after the update; your answers and the games you marked stay.
- **Games an AI read from a magazine's pages** (D315): **Settings > Magazines > Answers from a page reader** brings in a file of the games each page names, and links them or asks you. Your own answers win, and **Remove** takes a reader's answers and their games out again. It's optional: Squirrelcade doesn't run an AI for this. **A page with this many games is a list** (60 to start) says where one reader's word isn't enough.

### Changed

- **More of the games a magazine names are linked** (D314): initials with a number (GTA IV) where the issue also writes the name out, and the plain game rather than one of its special editions.

### Fixed

- **"CD-ROM" no longer links to Clueless** (D318): words that only say what a game comes on, or what kind of thing it is (CD-ROM, The Video Game, Volume 1, Part 2), aren't taken as a game's name by themselves. Every issue is looked through again once, in the background.
- **Magazines link to the version sold where they're from** (D320): a game out on several consoles could link to its Japanese release, or to a Game & Watch of the same name, in an American magazine. It now links to the American one, and in a Japanese magazine to the Japanese one, unless the page names another console. Every issue is looked through again once, in the background; your answers and the games you marked stay.
- **Magazines no longer link to pirate copies** (D321): a page about Street Fighter II or Mortal Kombat II could link to an unlicensed NES game of the same name. Such copies aren't looked for in magazines any more, so it links to the real game. They stay everywhere else. Every issue is looked through again once, in the background; your answers and the games you marked stay.
- **Magazines link to the console the issue is about** (D322): when a page didn't say which console it meant, a game out on several went to the version released nearest the issue's date, so a 1995 magazine's Mortal Kombat II was the Master System's. It now goes to the console the issue writes about most, of those the page names if it names any. It can still pick the wrong one when an issue covers two consoles about equally. Your answers stay.
- **No short freezes while Japanese magazines are matched** (D318): a page full of titles could hold the whole app for a second or two. The same games are found, about six times faster.
- **A game's page when Wikipedia is busy**: a game whose Wikipedia article Squirrelcade hadn't read yet got an error, or was said to have no article. The page now says Wikipedia couldn't be read just now, with a **Try again** button, and the article is asked for again the next time you open the game.

## 1.8.0

### Added

- **More ways the wishlist knows you have a game** (D290), each its own switch in **Acorns > Acorns ranking > Region and ownership**, off to start: the original of a remaster, another edition, the game an expansion belongs to, and a game sold under another name on another console. Choose whether several of them add up or only the largest counts, and let a console you're completing ask for its own copies.
- **A collection of games you have** (D295): one more switch beside those, off to start. A collection gets fewer acorns when you have every game in it in some form. A Director's Cut or other expanded version now counts as an edition of its game.
- **I have it digitally** (D291): a button on a game's page for a console game you have as a download. It gets fewer acorns, and leaves the wishlist when there's no disc or cartridge of it. **Acorns ranking** lists them, and suggests PlayStation games you have trophies for but no copy of.
- **Every series a game is in can count** (D292), not only the first; off to start.
- **One version of a game in the top picks** (D293): off to start. The console with the most acorns stays, and your preference on one version counts for all of them.
- **PlayStation 4 and 5, or Xbox One and Series X, as even** (D294): both off to start. The newer version is suggested unless the older one is cheaper at GameFly by the amount you set.
- **Games you're after** (D302): a new tab on the Acorns wishlist for games you want on it whatever your catalogs say, on any console, collected or not. Each ranks by its acorns, or takes a place you give it (#1) or a range (11 to 20). A disc of several games can list what's on it, and those games are then no longer entries of their own. A game leaves the wishlist once you have it.
- **Watch a console for the wishlist** (D301): **Watch for the wishlist**, on a console's Roots page, lets the wishlist consider its games though you don't collect it. It gets a catalog in the background, but no checklist, and it doesn't count in completion. **Most games per watched console** (Acorns ranking > Lists, 10 to start) limits how many reach the main list.
- **Acorns for a console you have** (D301): **You have the console** (Acorns ranking > Region and ownership) gives acorns to the missing games of a console in your hardware. 0 to start, so nothing changes until you set it.
- **Catalogs for the Fairchild Channel F and the Bandai Pippin** (D303), from Wikipedia. The Channel F has its 27 cartridges. The Pippin has its games from every region, since all but a few came out only in Japan (**Consoles whose catalogs take every region**, in Settings > Catalogs and matching). If you have Pippin games already, they keep their place and gain a catalog to compare with once the console is tracked.
- **Finish a console's set** (D310): on **Acorns > Acorns ranking > Lists**, **Limits for one console** gives a console its own limit on the main wishlist (or none), its own variety penalty, and the most that penalty can take off. Empty to start.
- **Every missing game of a console** (D310): the wishlist's list for one console has a **Show every missing game** button, and **Games in each console's list** sets how long those lists are.
- **Only their own copies count** (D310): Settings > Catalogs and matching can name consoles where a copy on the console before or after doesn't count as yours, so a set's missing discs all show. Acorns ranking offers it for the consoles of a completion campaign.
- **Acorns by series** (D311): on **Acorns > Acorns ranking > Your tastes**, name a series and give it acorns, or take some off, on every console, only on some, or on all but some. It adds to the acorns for a series you collect. Empty to start.
- **Acorns for a console's Top 100 and games of the year** (D312): on **Acorns > Acorns ranking > Top 100 and game of the year**, tick the consoles you're collecting for (or leave it to what you've added lately), then give acorns by a game's place in its console's Top 100 and for a game of the year at any of five awards, only for genres you like enough. All 0 to start. The winners come from Wikipedia, read in the background once they give acorns.
- **Top 100 lists for five more consoles** (D313): Nintendo Switch 2 (60 games so far), PlayStation 5, Xbox One, Xbox Series X and the original Xbox, so all of them have a Top 100 tab, stars and Roots progress. That makes 50 consoles.
- **The browser extension is now Squirrelcade Saves** (D279; it was Squirrelcade Deal check). Its toolbar window, its options, Settings, the guides and squirrelcade.com use the new name, and its key is now the **Squirrelcade Saves key**. Its windows carry Squirrelcade's wordmark, as Squirrelcade Plays' name does. Nothing to set up again: your key, settings and corrections stay, and the API's addresses are the same. The extension is 0.6.22.
- **Play on Squirrelcade Plays** (D278): a big button at the top of a game's page that opens the game in Squirrelcade Plays, a separate app for Windows and Linux. Off by default: **Settings > Interface > Game pages** turns it on. It shows on the games RomM has, owned or not, so it needs RomM links. If nothing opens, the page says the app is needed. In the API, `/game` has `inRomm`.
- **Japanese magazines can be read** (Leaves, D275): an optional program of its own, the Japanese reader, reads their pages at night better than Tesseract does. Run it beside Squirrelcade and put its address in **Settings > Magazines > The Japanese reader's address**. Pictures of pages go to that address only. Without it, magazines are read as before.
- **Japanese titles lead to their games** (Leaves, D276): with **Settings > Magazines > Download Japanese titles** on (off by default), a title printed in Japanese is matched to the Japanese version and the Western one. It finds about a third of the printed titles on Japanese pages, and asks on Review > Magazines when it isn't sure.
- **Choose a magazine's language** (Leaves, D275): with a Japanese reader set up, Squirrelcade tells from a few pages whether a magazine is Japanese, and asks when it can't. A magazine's page has **Language** to choose it yourself.
- **Japanese issues read before are read again** (Leaves, D275): once the reader is set up, at night, after the issues still waiting for their first read. An issue keeps its old text until all of the new text is there, and your marks and answers are kept.
- **PC magazines are matched to PC games** (Leaves, D277): well-known ones by themselves, others when you name them in **A magazine's consoles**. PC games aren't found until their list has come from IGDB, which needs its keys.
- **Find games of consoles you don't track** (Leaves, D277): a new setting, off by default (**Settings > Magazines**), for the arcade and consoles not in your collection. Those games aren't found until it's on and their lists have come from IGDB.
- **Strategy guides on their games** (D268): put your scanned guides (CBZ files) in a `Strategy Guides` folder inside your magazines folder, and each shows on its game's page and opens in the reader. **Leaves > Guides** lists them all, with a search; where a title is only close to a game's, it asks you. You can link a guide to several games, or mark it as a general book. Settings > Magazines has the switches.
- **The store each copy was bought from**: a game that arrives from On the way keeps the store it was ordered from, and **Edit this copy** has a **Bought from** box to fill in or change for any copy; it suggests stores you've used before. It can be one of the walk-through's questions (Settings > Collection > Adding copies), a PriceCharting import leaves it alone, and it's in the API, the collection's CSV (the last column) and the report's Collection sheet. Copies already linked to a purchase get their store once, when this version is installed.
- **Rename a copy** (D271): **Rename** in a copy's window changes the name, console and region of that one copy. Its photos, price, date, condition and notes stay, and later PriceCharting imports leave the change alone.
- **On the way guesses the condition** (D270): when an order is read, the listing's words decide first (sealed, complete, loose), then two lists you can change in **Settings > Collection > On the way**: **Shops that sell new games** and **Shops that sell used games**. An unclear purchase gets the usual condition, as before.
- **Famicom games are told from NES ones** (D270) in order emails, order history imports and the price finder, when the listing says Famicom, or FC with Japan or Japanese.
- **A failed rip gets a note, and can want a replacement** (D267): in Intake, a game whose rip failed has a box for what went wrong. With the new setting **A failed rip can want a replacement** on (Settings > Collection, off by default), tick **Wants a replacement** and the copy is listed on Acorns until a later rip works. A copy's rip also shows **In RomM since**, the day Squirrelcade first found it in RomM.
- **The photo session saves photos in the background**: the camera is ready for the next photo at once instead of waiting for each one to be saved. A line says how many are still being saved; one that couldn't be saved stays, with **Try again**, and closing the session or the page with photos not yet saved asks first.
- **A copy's photos, one right after the other** (D274): a standard photo taken in a copy's window or the step-by-step window saves in the background, so the next one can be taken at once. A line on every page says how many are still being saved, and one that couldn't be saved is named there with **Try again**. Each photo is also kept in the browser until it's saved, for up to three days, and sent the next time Squirrelcade opens. Signing out with photos not yet saved asks first.
- **The camera opens by itself** (D274): with Squirrelcade's own camera on, the step-by-step window opens it at a copy's first photo step.
- **A wider view for the inside and the disc** (D274): Squirrelcade's own camera zooms out for a photo taken sideways (**Inside**, unless you've changed the list) and for the disc's own photos, where the phone allows it, so both are taken from about as far away as the cover.
- **Intake** (D265): Acorns > Intake shows every game coming in and its next step, from bought to photographed, on PriceCharting and ripped. Skip a step a game doesn't need; turn off steps you never do in Settings > Features.
- **A photo of the stack takes in your games** (D272): on Intake, **Ready to intake games** takes one photo of a stack of new games. Squirrelcade reads the spines in the background and matches them to On the way. The list follows the stack, with the games that need a look first: pick the right entry when more than one fits, fix a wrong match, or leave a spine out. Then take the games in one after another; **Save and close** goes on to the next, and **Skip** leaves one for later. The list is kept if the page reloads. Reading the photo needs a vision model set up (the one Check a shelf uses).
- **The stack's photo finds games already on Intake** (D280): games you added by hand, or took in without their pictures, are matched too, not only the ones on On the way. Each goes straight to its pictures, in the stack's order, starting at the first one not taken yet. No second copy is added, and its notes stay as they are. It works with On the way turned off, and Japanese PlayStation spines match the PlayStation (Japan) copies.
- **A search box on On the way**: type part of a name to find a game in the list.
- **More for programs that read Squirrelcade** (D264, [docs/API.md](docs/API.md)): one short list of every game on a console (`/platforms/<key>/games`), a game found by its IGDB id (`/igdb/games/<id>`), each copy's value history and RomM links for every console in `/game`, which consoles are regional twins in `/platforms`, and a filter and limit for a game's magazine pages. Nothing that was there changed. The API guide now also covers Roots, magazines, videos and the history pages.
- **Add several games at once** (D255): Add a game has a **Several at once** choice. Scan barcodes one after another (or type titles); each is looked up while you carry on, then one list lets you fix or remove any, set conditions and prices, and add them all with one summary. The list is kept in the browser until it's added.
- **A Deal check guide in Help**: what the browser extension marks, how to install and connect it, and what to do when a listing is read wrong. The README, the Help index and the AI setup prompt point to it.
- **A yardstick for Deal check** ([docs/deal-yardstick.md](docs/deal-yardstick.md)): `npm run deals:yardstick` asks a server about 319 real store listings with the right answers written down, and counts how many it gets right, isn't sure of, or gets wrong while sure.
- **Shops whose orders are shared out evenly** (D273): list a shop that sells sets or adds free games (Settings > Collection), and every game in its orders gets the same price: the order before shipping, divided by its games. Empty to start.

### Changed

- **Ranking again after a mark is quicker.** A preference, a snooze or a place on a game keeps what was already worked out about the others: which ones you have elsewhere, in a collection or on PC, their sets and their awards.
- **Games with the same acorns** (D310) are ordered by their full total, then by your own preference, before how complete their console is.
- **New installs** (D310) start with a lighter variety penalty (1 acorn per console, 2 per series) and 25 games per console. Yours keeps its numbers.
- **Acorns below zero** (D310): the Acorns ranking page says that a console or genre can take acorns off, and its charts show the zero line with room under it.
- **More of the games in your magazines are found** (Leaves, D277): titles joined by dashes or dots, with a price or a ® against them, or with "N" for "and" are recognized, and each issue looks a year further back for games still being written about. After the update every issue is looked through once more in the background. No page is read again for it, and your answers are kept.
- **More consoles are recognized in your hardware** (D300), by the names they're sold under, so a console listed that way is hardware and not a game.
- A game page's **Magazines** tab is now **Magazines & guides**, and **People you invite can read them too** covers strategy guides as well as magazines.
- **"Sealed" now reads "New and sealed"** (D270) on screen. Downloads still say "Sealed".
- **It's here on Intake goes step by step**: it opens the same steps On the way uses, instead of the copy's edit page. On both pages the window opens as soon as the button is pressed and says the game is being added.
- **The Deal check extension finds PriceCharting IDs** (D258, extension 0.6.19): its toolbar window has a **Find PriceCharting IDs** button when copies on Send to PriceCharting still wait for an ID. Each click searches PriceCharting for five of them (by barcode when Squirrelcade knows it, otherwise by title and console) and lists up to three games it found under each copy on Send to PriceCharting, with a link to each game's page. Nothing is saved until you pick one with **Use this**; **None of these** clears them, and pasting the ID yourself works as before. No AI is involved, and Squirrelcade works the same without the extension.
- **A photo session ends with a sheet of its photos** (D266): every photo taken, game by game; tap one to take it again, then Done.
- **Add a photo that isn't on the list, in a photo session** (D266): a spine, a sticker, some damage. Name it (or leave it as "Extra") and it's taken next, saved with that copy, and shown on the sheet at the end. Help's photo session section now covers the setup, going back, the barcode jump, the sheet and this.
- **Scan a barcode in a photo session to jump to that game** (D266): a button under the shutter reads the case's barcode and moves to that game's next photo. It uses the same lookup as Add a game; without one, the session works as before.
- **A photo session falls back to the phone's own camera** (D266): where a page can't use the camera (a plain http address, an older browser), the session still opens, and each photo is taken with the phone's own camera, one after the other.
- **The Condition list in a photo session opens in front**: it opened behind the session's window, so a condition couldn't be picked there.
- **Undo for a condition changed in a photo session** (D266): changing a game's condition mid-session shows an Undo, which puts the condition and its shot list back.
- **A photo session shows the game's cover and goes back** (D266): the cover sits under the camera, and Back returns to the previous photo, or to the last photo of the game before.
- **A photo session starts with a setup screen** (D266): choose which games to photograph, see each one's shot list, and pick the order: game by game, or side by side (every front, then every back). The order it starts with is a new setting (**Settings > Collection**, `collection.photoSessionOrder`, game by game by default). The camera's title says where you are ("Game 4 of 12, photo 2 of 4"), and it moves to the next shot by itself.
- **A photo session on Improve** (D259): **Stash > Improve**'s missing-photos list has a **Photo session** button that goes through the copies one after another and takes each one's missing standard photos. What a copy has (complete, sealed, loose) can be changed on the spot, and what's taken is saved at once.
- **Squirrelcade's own camera for a copy's photos** (D260): a new setting, off by default (**Settings > Collection > Take a copy's photos with Squirrelcade's own camera**). The camera stays open for all of a copy's photos, names the one it wants, and one tap takes it and moves to the next. The inside of an open case is taken with the phone still upright. Photos that used to come out turned a quarter are stored the right way up.
- **Your cover beside PriceCharting's picture** (D261, extension 0.6.20): a new setting, off by default (**Settings > Collection > Show PriceCharting's picture beside a copy's cover photo**). With it on, the extension's toolbar window has a **Get PriceCharting's pictures** button; a copy's window then shows your cover photo beside PriceCharting's picture of the product you picked, so a wrong edition shows at a glance. The extension asks for permission to read PriceCharting's picture host the first time.
- **Ripped, from RomM** (D262): a new setting, off by default (**Settings > Collection > Mark a copy ripped when RomM has its game**). After each RomM sync, a copy whose game RomM has for certain, on a console whose games you rip, is marked **Read fully** with the note "Found in RomM". **Recently added** says so and has an **It failed** button for a rip that didn't work; a copy that couldn't be read says you may want another one. Recording a rip by hand works as before, with or without RomM.
- **Do Squirrelcade and PriceCharting agree?** (D263): the box of copies to send to PriceCharting now starts with one line that compares Squirrelcade with the export in use: how many copies are on both, and what differs (copies still to paste, copies pasted since that export, copies marked sent that the export doesn't have, copies to remove there, copies that left the export). When nothing differs, it says the two match as of that export's date.
- **On the way cleans up after itself** (D257): when two lines look like one purchase said twice (the same game from the same store, days apart), each asks **Same purchase?**, and one tap joins them into one line that keeps what both said, or **No, two copies** keeps both for good. **Not coming** is now **Didn't buy this**, and what you remove stays under **Removed** for 30 days with **Put back**; an email about it doesn't bring it back. Once, on updating, exact repeats already on the list (same store, game and price, read from two places) are joined for you.
- **Lots look different and have a page of their own** (D256, extension 0.6.17): a listing of several games gets a purple frame and a "Lot · see games" button, which opens a page in Squirrelcade listing every game it read from the listing, marked owned or not with its acorns, new ones first, with the verdict on the lot. Store descriptions that wrap the game list in a template (shipping terms, "about us") are now read without picking those lines up as games.
- **The Deal check extension has its own key** (extension 0.6.18): Settings > Security > Deal check key opens only the calls the extension makes, so a browser no longer has to keep the API key, which opens everything. The full API key still works in the extension; paste the new one over it when convenient. The extension itself also refuses any call that isn't on its own list.
- **The API key is taken only from the `x-api-key` header**: `?apikey=` in an address no longer works, since addresses end up in proxy and browser logs. A script that used it needs to send the header instead.
- **Fewer pauses**: working out the wishlist and loading the catalogs are done in small steps, so other pages keep answering meanwhile, and checking a backup runs in a thread of its own. Tasks that came due while Squirrelcade was off no longer all start in its first second.
- **Sign-in and outside calls are stricter**: simultaneous sign-in tries can't slip past the limit, calls to other services have time limits, and links to friends' Squirrelcades, Claude's sign-in and uploaded magazine files are checked more closely.

- **Deal check no longer waits forever on a slow answer** (extension 0.6.15): a read from Squirrelcade gives up after 15 seconds and says so (saving something and reading a lot still take as long as they need), and the PriceCharting lookup only ever opens www.pricecharting.com.
- **Libraries updated for their security fixes**: the image library (sharp 0.35), the input checks (zod 4) and the test tools (vitest 5) moved to new major versions, and the rest to their latest compatible ones.
- **For developers**: Dependabot proposes dependency updates each week, and publishing a prerelease no longer moves the `latest` image tag.
- **Backups carry Leaves' data and the Shelf audit's photos, and stay small**: each backup now also holds your magazines' dates, page offsets, marks and answers, and the shelf photos. The text of the magazines' pages is left out: it's gigabytes, and it comes back from the text folder, an exported zip or text recognition. A restore keeps the text of every issue that hasn't changed, and if the magazines or photos can't be backed up or restored, the rest still is (a backup's message says what's missing; a restore says it in the log).
- **PriceCharting's chip no longer fails with a bare 403** (extension 0.6.14; 0.6.13 was meant to have it, but went out without the code): PriceCharting sits behind a Cloudflare check that refuses a request with no cookies. The extension now sends your browser's own PriceCharting cookies (to PriceCharting only), so the clearance from an earlier visit counts. When PriceCharting still asks for a check, the chip says so and links to PriceCharting to open once.

- **A named variant is only a maybe** (D254): a listing like "Syberia Collection [THQ NORDIC VARIANT]" used to show "you own it" when you own the plain game. When a bracketed variant or edition tag isn't in your copy's title, the badge now says "not sure: you own a version". Printing labels (Greatest Hits, Game of the Year, Platinum, Player's Choice) are still the same game. Setting: Wishlist > Deal check > "A named variant is only a maybe" (on by default).

### Fixed

- **Signing in only from outside your network is stricter** (Settings > Security > Login required): at home, Squirrelcade opens without a sign-in at an IP address, a home name such as `nas.local`, or the address in **Settings > General > Address of this Squirrelcade**. If you use another name for it, put it there, or you'll be asked to sign in. Another website's page can't make changes through your browser.
- **Handing the collection to someone else asks for your password** (System > Users).
- **A catalog list's address** can't send Squirrelcade on from the internet into your home network, and a list over 10 MB is stopped as it downloads.
- **Talk's answers and shelf photos' titles** go only to whoever asked, and a viewer can have 60 photos read an hour.
- **A listing with a very long run of digits** no longer slows Squirrelcade Saves' check down.
- **A settings file or a save that's refused changes nothing.** Settings are checked first and then saved all together. Before, a refused one could still change the email accounts, and bringing in a settings file could empty the list of them.
- **An email account no longer accepts your Squirrelcade password.** It asks for the email service's app password instead, as the other password settings already did.
- **Daily limits follow your time zone.** The day's count of order emails and shelf photos read by a model starts again at midnight in **Settings > General**'s time zone, not at midnight UTC.
- **Prices paid and notes in Talk have their settings in view.** The two switches Talk follows were only shown with AI apps turned on; now they always show, and say they cover Talk too.
- **The browser tab names Review the magazines** while that page is open.
- **Every "no" about a game on a magazine page is remembered** (Leaves): a second "Not this game" about the same words replaced the first, and an answer for every magazine could be hidden by an older one for that magazine.
- **Checking a shelf holds the server up for less time**: while the vision model reads the photo, the titles your phone read are looked up once instead of twice. The answer is the same.
- **The log says which request held the server up**: when the server couldn't answer for a moment, the line names the slow request, and a background task is only said to be "running at the time", since it may just have been waiting.
- **A Walmart order email with "+1 item" gives all of its games**: On the way took only the first game, with no price. It now takes each game the email names. When the email prices none of them, each says "price unknown" with the whole order's total beside it, and the total is never split between them. More of Walmart's email subjects are looked for too.
- **A cover's marks stay on the cover.** On small covers (lists, Store Mode, a game's own page) the banner with the chest and the console marks could stick out past the cover's left edge. It now shrinks evenly to fit, with every mark still the same height.
- **An offer's price is shared evenly between its games** (D273): in a "3 for $90" order, each game counts as $30, not a share by its list price.
- **The split window shows what each game will really get**, and a set bought in another currency no longer takes a typed price, which was read in the wrong currency.
- **A review's link opens the right magazine issue**: Wikipedia sometimes cites an issue by its number within a volume (EGM's volume 7, number 6 is #59), and the link went to the magazine's #6 from years earlier. An issue whose date is far from the review's is no longer taken.
- **Game Players' reviews are no longer called GamePro's**: Roots read Wikipedia's short code for Game Players as GamePro. Each game's reviews are read again behind the page when you open it (what's stored shows at once), and the rest gradually.
- **A lot's summary lines are no longer read as games**: "8 Games Total", "All complete with disc and manual" or "*CLEAN*" in a lot's title or description used to be listed as games that might be yours.
- **A lot's title without commas gives more of its games**: shorthand names (GTA V, P4U) now mark where one game ends and the next begins, and a lot with names it isn't sure of says "check the photos" instead of "Skip it". Names with nothing between them and no shorthand still read as one.
- **Easier with a keyboard or a screen reader**: the menu's sections can be reached and opened from the keyboard, the account, photo and selling buttons are read out by the words they show, and a source's notes have enough contrast.
- **The browser extension's badges no longer cover Mercari's prices** (extension 0.6.16): on Mercari's grid the badge sat under the title and hid the price. It now lies compact over the picture's top-left corner, with the same chest, console marks, acorns, PriceCharting and H/M/L. Other stores are unchanged.
- **Deal check gets far more listings right**: on the yardstick's 319 real listings it went from 282 right to 309, and from 19 sure but wrong to 1. It now sees past sellers' extra words, tells other goods (car parts, movies, accessories) from games, reads a title that names several games as a lot, drops a number the seller added when no game goes by it, knows more games by their other names, and no longer takes an older game ("Spider-Man" on PS2) for a newer one with a name in front ("Marvel's Spider-Man" on PS4).

## 1.7.7

### Fixed

- **Deal check could hang the server on some listing titles**: the loop that takes a console's name off the end of a title kept going when a title ended in something its pattern couldn't cross ("Super Mario Odyssey Nintendo Switch!"), so the server spun until the watchdog restarted it. A pass that changes nothing now ends the loop, and the loop is capped.

## 1.7.6

### Fixed

- **It's here works on a purchase that isn't matched to a game**: it was greyed out until a game was picked, and the picker only finds games in the catalog, so a messy listing could get stuck. It now asks which game it is, and the title and console can be typed when the search doesn't find it.

## 1.7.5

### Fixed

- **Deal check reads "The Simpsons Game" whole again**: its last word was taken for a seller's word, so the guess was dropped as naming only part of the listing.

## 1.7.4

### Fixed

- **Deal check knows an edition is still the game**: 1.7.3 dropped a guess like "Borderlands" for "Borderlands [Platinum Hits]" or "Marvel's Spider-Man 2" for "Marvel Spiderman 2 [Launch Edition]" as naming only part of the listing. Edition words and words spelled together no longer count against it.

## 1.7.3

### Changed

- **Deal check guesses less and knows more games** (the owner: aim for 95%): a listing no catalog title matches word for word gets a second search for the longest run of its words that names a game on its console, and a guess that names only part of the listing ("Killzone" for "Killzone Trilogy", "Doom" for "Last Kids on Earth and the Staff of Doom") is dropped unless it's sure.

## 1.7.2

### Changed

- **Deal check recognizes more eBay listings** (the owner: aim for 95%): a seller's condition, warranty, region or shipping words ("1 Year Warranty EX Cond", "AUS PAL", "Same Day Dispatch") and a publisher's name before or after the title no longer hide the game; sellers' misspellings ("Plane Scape", "Hell boy", "Enhanced Ed.") are read; guitars, toys and model kits aren't taken for games; "The Simpsons Game" and "Ben 10" keep their last word; and a game's console marks are found without its edition or remaster words ("Deus Ex: Human Revolution - Director's Cut", "Shadow of Mordor").

### Fixed

- **Deal check reads eBay's and Best Buy's new search pages** (extension 0.6.12): eBay and Best Buy changed how their search results are built in December 2026, so Deal check found no listings on either and Auto stayed on "Checking this page by itself…". It reads both stores' new cards again, and an eBay catalog name of just "Game" falls back to the seller's title. Every other store Deal check reads was checked the same day and still works.

## 1.7.1

### Added

- **Deal check weighs up a lot** (D252, the owner: lots should be easier to judge than a grey Lot flag). A listing of several games gets a purple badge with a stack of boxes. Click it and Squirrelcade reads the lot's games (from an eBay listing's description, its item specifics, or else the title, sellers' shorthand included), shows which you have, what your copies are worth and which are on your wishlist, and says whether the lot is worth a look, a maybe or a skip, from the price for each game new to you (the setting `dealCheck.lotPerNewGameCents`, $5 by default). **Copy prompt for Claude** copies it all as a prompt asking for current prices and a verdict. Nothing is read until you click.

### Changed

- **Deal check reads eBay better** (the owner, going down eBay's PS3 results): a game known by another name is found by it ("Ryu ga Gotoku 3" is Yakuza 3, "Drag-On Dragoon 3" is Drakengard 3, "Aliens vs. Predator" with or without the s), a listing that's the start of your copy's name ("Syberia" for your "Syberia: The Complete Collection") is yours, a "1, 2 & 3 Trilogy Lot" is a lot, and "Army of Two Devil's Cartel" is sure without its "The". A carousel card on an eBay page is read from eBay's catalog line, not the cut-short title, and PriceCharting's prices for a listing look at the listing's own words.

## 1.7.0

### Added

- **Add a game takes a barcode** (the owner: easier adding): scan the box's barcode with the camera or type it, and Add a game finds the game in the catalog and fills in the title and console; if more than one fits, pick it. The barcode is saved with the copy, so the next scan of it is instant.
- **What each add did** (the owner): after each add, a card shows the cover, title and console, with a tick for each step (matched to the catalog, added, barcode saved, photos). It stays until **Next** or **Scan the next one**, and **Open it** goes to the game. Turn it off with the setting `collection.addResult`.
- **On the way: Clear old ones** (the owner: an easy way to clear stale entries): one button lists what's been waiting longer than `orders.staleDays` (60 by default), all ticked, and marks the ones you keep ticked Not coming in one go.
- **Deal check: Wrong game?** (D251, the owner: a way to tell it which game a listing really is). The H, M or L window says first which game Squirrelcade takes the listing for; under it, **Wrong game?** opens a search of your games (filled in with what it read, on the listing's console, every console a tick away) and two more answers, **Not a game** and **A lot**. Squirrelcade keeps what you pick for that listing's words: every later check reads them as that game, sure (H), a listing you said isn't a game is left out, and a lot is marked as one. `GET /api/v1/deal-check/corrections` lists them for the monthly reader check (T-592), which looks for what the readers keep getting wrong.
- **Deal check keeps a log of what it wasn't sure of** (the owner: "work on decreasing some of the unknowns"): every listing whose badge is grey (M or L, or a title nothing of yours or of your wishlist knows) is kept with the store, what Squirrelcade read and what came closest, at most the last 500, each once with how often it was seen. `GET /api/v1/deal-check/unsure` lists them for Claude to go through and turn repeated misreadings into rules (T-597, and the monthly T-592); `DELETE` clears them after a review. Tabs in a tab group named in the extension's new option **Don't log tabs in groups named** (default Claude, the group an AI assistant's browsing opens its tabs in) are checked as usual but not logged (`"nolog": true`), so an assistant's browsing doesn't fill the log meant for your own shopping; and an Amazon page outside Video Games (a book, a gadget) gets no badges. Fixed: a game on your wishlist on the listing's console but not among its three best consoles there (Sonic Racing: CrossWorlds on Xbox Series X) showed no acorns; a store page left open while the extension updated itself threw errors instead of asking for a refresh. Listings that aren't one game are read from their own words (an accessory, merchandise, a lot, a console bundle), and a game's "Console Edition" (7 Days to Die Console Edition, its Survival Bundle) is a game, not a console; a title starting with a number (51 Worldwide Games) is no longer taken for a lot. Power cords and 3D-printer filament are left out like UPS battery backups (which had matched The Surge).
- **Deal check reads sellers' titles better** (the owner, going down eBay's PS3 results): eBay's own catalog line under a listing ("Sony PlayStation 3 · Uncharted 2: Among Thieves") is read instead of the seller's words; a copy's condition ("CIB / Complete In Case with Manual", "Untested", "NTSC-U/C", "T-Teen") is left out; a reprint's label ("GOTY Greatest Hits", "Platinum Hits", "Player's Choice") is read as a printing of the game, which finds your GOTY copy; a console's short code in the middle of a title ends it ("Uncharted 2: Among Thieves PS3 w/ Manual"); a nickname of the title's initials in brackets ("Grand Theft Auto V (GTA 5)") is left out; a publisher before the title ("Capcom Resident Evil 6") is read without it whenever that answers better; and a listing that's the start of your game's name with only its subtitle left ("Tiger Woods PGA Tour 12" for your "Tiger Woods PGA Tour 12: The Masters") is yours, pretty sure (M). A badge's console marks are in color only as far as the chest agrees: a grey chest has grey marks. Bracketed extras ("(with Undead Nightmare DLC)", "(Includes Season Pass)") are left out, and a name with the same words apart from "the", "a", "of" and punctuation ("Grand Theft Auto: Trilogy - The Definitive Edition" for your "Grand Theft Auto: The Trilogy [Definitive Edition]") is yours, pretty sure. **The badge's color is the answer** (the owner: "keep that sort of theme going"): green when it's yours, on that console or another, and H; red when it's H that you don't have it; grey when it's M or L, the ones to look at.
- **Deal check is sure more often, and wrong less** (the owner: "recognize about 95% of games"; T-597): a store's own labels are read as a printing of the game, not part of its name ("Game of the Year", "Greatest Hits", "Player's Choice", "Day One Edition", "Textured Foil", "Steelbook", "Standard"), so a listing whose words are your game's with only a label added or dropped, on that console, is sure (H); "+" reads as "Plus", an "N-pack bundle" is a lot, and a word order swapped ("Goldeneye 007" for "007 GoldenEye") still matches. A loose match where each title has a word the other lacks ("Mario Party Jamboree" for your "Super Mario Party", "Mortal Kombat XL" for "Mortal Kombat X") is another game of the family and no longer counts as yours; initials ("GTA V") still read as the full name. An answer you gave with **Wrong game?** shows H and is no longer logged as unsure. An edition in brackets on your copy or the listing ("[Launch Edition]", "[Foil Cover]"), "The Legend of Zelda" for "Zelda", "Spider-Man" for "Spiderman" and a "Gold Steelbook" are read as the same game too. A listing with a barcode (UPC) or an Amazon ASIN that one of your copies has is matched by it, sure (H), whatever its title says. More of Mercari's own titles are read for what they are: a lot ("Wii games", "collection of six games", a stack of empty cases), a console ("Nintendo GameCube", "Atari Flashback") or an accessory, instead of a game. The words that lead into a console's name go with it ("Summer Games video game cartridge for the Atari 2600" reads as Summer Games, not "Summer Games cartridge for the"). A publisher ahead of the title ("Activision Spider-Man 3 Xbox 360", when a console is named), the console written after it twice ("Super Mario 64 Nintendo 64 N64"), "PlayStation" before it, a seller's tag in brackets and an edition after it ("Deluxe Edition", "Gold Steelbook", "Limited Run Games", "+ Booster Course Pass") are left out too, while an edition after a colon ("Cyberpunk 2077: Ultimate Edition") stays part of the name. Two games whose names differ by a word, when IGDB lists both on the listing's console ("Super Mario Party Jamboree" and "Super Mario Party", "Wii Fit Plus" and "Wii Fit"), are told apart: the listing is the other game, sure (H), and you don't have it there.
- **Deal check on every store the owner buys games from, by itself** (D249, the owner: "wherever I bought a game from, I would like to have the ability to do this" and "I find it annoying that I'm having to hit the button"). The extension now runs by itself as the page loads on the stores it reads, and checks new results as they load when you scroll (each store's **Auto** button in the bar turns that off): Amazon (its featured grids too), Walmart, Video Games Plus, eBay, Mercari, GameStop, Target, Best Buy, GameFly, the Nintendo, PlayStation and Xbox stores, and through a general reader that finds a page's product cards: Limited Run Games, Super Rare Games, Fangamer, Play-Asia, eStarland, DKOldies, PNP Games, Woot, the Square Enix Store, Deku Deals and Kinguin. A game on its way to you (On the way) gets a **soft red chest**, with the store and the order's date on hover. Another region's release ("(JPN Import)", "(PAL)", an Asian cover, an EU key) reads as the game with an **Import** flag; collector numbers ("Switch Limited Run #94:", "SRG#158:"), stores' short console names (NSW, NS2) and a console written first ("NSW - Persona 4 Golden") no longer spoil a match. Video Games Plus's prices are shown in CAD and converted to dollars for the deal meter. In the game drawer over a store's page, pictures (videos' thumbnails, magazine pages) load, videos open on YouTube and Squirrelcade's pages open at home. **The extension updates itself**: loaded from a folder, it reloads when a newer version lands there and says so in the bar. A monthly check of every store's reader is a Ticky task (T-592).
- **Turn a magazine's pages from the page's edges** (D248, the owner: "a full page, but really narrow sort of arrow to the left and right... kind of a comic reader style"): a narrow arrow runs down each side of the reader's pages; tap or click it to go back or forward a page. The arrows beside the page number, the keyboard and swiping still work. Settings > Magazines > The reader > **Turn pages from the page's edges** (on).
- **Deal check, a browser extension** (D245, the owner: a button on a store's page that shows what he has and what he doesn't, with PriceCharting's prices). Load the `extension` folder in Edge or Chrome, give it your Squirrelcade's address and API key, and press its button on Amazon or Walmart (or select titles on any other site): each game gets the Stash's chest (filled: yours on that console; grey: not), a green, yellow or red dot for how sure that is, its acorns when it's on your wishlist, flags for a Game-Key Card, a code in a box, a digital code or a marketplace seller, and a PriceCharting button with loose, complete and new prices next to the listing's. **Copy for Claude** copies the page's games as a table to paste into a chat. Nothing runs until you press it, and only on that page. Behind it, `POST /api/v1/deal-check` reads a store's listing titles ("WWE 2K26 - Nintendo Switch 2 Standard Edition") into the game and its console and answers them with the same matcher as Claude's check_ownership; **Acorns ranking > Deal check** sets where green and red start.
- **Deal check's badge, second round** (D246, the owner after trying it on Amazon and Walmart): each listing's badge now reads, in order, the Stash's chest and the console marks of every console the game came out on (in color where you have it; the chest **half filled** when you have the game on another console or PC), **your acorns as a button** (pick your preference, Must Have +20 and so on, right on the store's page; Squirrelcade keeps it and the badge checks again), PriceCharting (now with the game-of-the-day email's **deal meter**: the listing's price against the usual price, PriceCharting's new price plus typical shipping, from Overpriced to Steal) and **H, M or L** for how sure the answer is, which opens why. **The chest opens Squirrelcade's own game drawer over the store's page**: the web app's drawer, built into the extension (`npm run build:extension` in apps/web) and asking Squirrelcade through the extension with its key. Accessories, amiibo, controllers and consoles a store lists among its games are left out, Amazon's format line ("Digital Code in Box") counts, and a console's name in the middle of a listing ends its title ("Pokemon Legends: Arceus Nintendo Switch Role-Playing Game Cards").

- **A second read of thin pages** (D244, the owner: "go ahead" with a second read of the weak magazine pages): the first read works out a page's layout and reads what it finds there, which leaves out a good deal of display type (a game's name across an ad, a review's heading in outline letters) and gets some words a letter wrong. With **Settings > Magazines > Read thin pages a second time** on (off to start), once every issue has its text Squirrelcade reads again its pages with little text (fewer than 120 words: a setting), its contents pages and its reviews' pages, this time looking for every bit of text on the page. What the first read didn't have is added where it belongs (a heading read in part becomes whole); a word read otherwise this time is kept beside the first reading, and the games are looked for both ways. Nothing the first read gave is changed, and only what the reader is sure of is kept. It runs in the reading hours, the newest issue first, each issue once; Leaves says how many issues still wait. On a trial of 364 pages of the owner's library it added words to 85% of the pages it read and found 98 more games on them (38 sure enough to link), about 90 of them right on a check by hand; it reads about four pages in ten, at 2 seconds a thin page and 4 to 5 a full one.

### Changed

- **Every console mark stands the same height** (D247, the owner: "when all these logos are put side by side, they're different heights... I'd like them to have the same height"): a console's drawing now fills the mark's full height, as the Stash's chest does, so the chest, Switch 2, PS5 and Xbox Series X|S line up. A lone number (PlayStation's 1 to 5, Switch 2's 2) is as tall as the drawing, so the PS5's 5 and Switch 2's 2 are the same size, and a word or a longer number (PSP, Vita, 360, ONE, X|S, 32X, 2600) has one size in every mark, larger than before. Marks are as wide as they need to be: a PlayStation's is wider, a controller's wider still. The same marks show in the app, on covers and in Deal check's badges. The Nintendo 64's controller is drawn narrower, about as a real one is (the owner: "the controller looks too wide").
- **Leaves finds far more of the games on your magazines' pages** (D242, the owner: spot checks showed games missed). Measured on a library of 2,479 issues against the reviews Wikipedia cites with a page: 76% of them are now linked in their issue where 55% were, and 86% found where 74% were, with the new links right nearly as often as the old (57 of 60 in a hand-checked sample, the old ones 70 of 70). What changed:
  - A title is found however the page spaces or hyphenates it (Spider-Man was never found unless printed "Spider Man"), with "and" for "&", "2" for "II" and the "Il" a reading makes of it, without its "The", its possessive or its "Tom Clancy's", and by the other names IGDB has for it (Starwing, Wonder Boy III).
  - A game's words go to the game, not to an edition of it: "Lollipop Chainsaw" was taken for "Lollipop Chainsaw: Premium Edition" and left as a maybe.
  - Two words written as a title are linked when they aren't both ordinary words of the issue; one word counts when the issue never writes it small. A console named after a title speaks for it.
  - An older issue is checked for older games (**Settings > Magazines > Older issues look further back**: six years through 1989, four through 1994), and collections sold as one game are checked for too.
  - The rest of the issue settles a maybe: a review cited for the issue, the contents page, or another page that is sure of the game.
  - Fewer junk questions on Review > Magazines: a series' name beside one of its games, a name several games share ("The Video Game"), the magazine's own name, a console's or a company's name and ordinary words in headings ("One", "Up") are no longer asked about. The likely ones (0.80 to 0.85, about nine in ten right) are linked too if you set **Link games found at** to 0.80.
  - Every issue is looked through again after the update, in the background (about half an hour for 285,000 pages).
- **A yardstick for it** ([docs/leaves-yardstick.md](docs/leaves-yardstick.md)): `npm run leaves:yardstick` measures the finding against a read-only copy of an install's magazines, before and after a change.
- **Only games on On the way** (D241, the owner: "I want the non-game stuff taken off"): what a purchase email or a pasted order page has that isn't a game (a mouse, a cable, a console, a membership) is left out. A game Squirrelcade is sure of always counts; for the rest it takes the AI model's word when one reads your emails (the model now says, for each item, whether it's a video game), and otherwise goes by the item's name. Amazon's order emails name only departments, so one with no Video Games in it lists nothing and is no longer sent to the model. What was listed before that isn't a game is dismissed once, when this version first starts (it stays under what was dismissed). **Only games** (Settings > Collection > On the way), on to start with, turns it off.

### Fixed

- **Saving an issue's text no longer holds the server** (D244, seen on the owner's server: it stopped answering for 28 seconds, twice, while the night reader saved an issue): each time an issue's text was saved, the search table was asked for that issue's rows, and that table has no index by issue, so all of it was read (every page of every magazine) while nothing else could be answered. Each page's row in the search is now kept by its number and found at once; the pages read before are tied to their rows once, in the background, a few hundred at a time. A replaced scan and a file taken out of the folder go the same quick way.
- **A cited review found under its game's name** (D242): a game known only by its Wikipedia article was kept under the article's name ("Deadpool (video game)"), so its cited reviews never showed with the game's other mentions. And "Official Xbox Magazine US" is the Official Xbox Magazine you have.
- **A store's note about your shipping address no longer hides the game** (D241, the owner: Super Rare Games' orders weren't on On the way): before an order email goes to the AI model, the lines of your postal address are left out. A sentence that only mentions one ("Please double check your shipping address is correct...") was taken for the address's label, so the lines under it, the game's name among them, were left out too, and the model, given prices and no item, called the email not a purchase. Only a label starts an address now ("Shipping address", "Ship to:"), and a line with an item's count ("× 1") is never one of its lines. An email read that way before isn't read again: put its game on by pasting the order's page, or through Claude's connector.
- **A magazine replaced by another scan is read again** (D243, the owner's issues replaced in place by fuller scans): when a CBZ was replaced by another scan of the issue under the same name, the folder's read took its new number of pages but kept the old pages' text, search results and found games, now on the wrong pages, and never read the new file. Squirrelcade now tells whether a changed file still holds the same pages (from its table of contents: each page's checksum and size, in order). Other pages: what was read from the old ones is dropped and the issue is back in line to be read. The same pages (a library copied to another disk, a `ComicInfo.xml` written into the file) aren't read again. Your answers on Review > Magazines are kept and applied to the new text; games you marked by hand stay on their pages, to check; the printed page number is asked again when the number of pages changed (Help > Magazines has the whole of it). A file taken out of the folder now takes the games on its pages with it, and what earlier versions left behind for issues long gone is cleared at the next read of the folder. A file replaced before this version isn't noticed by itself: move it out of the folder, **Read the folder now**, and move it back.

## 1.6.0 (2026-11-12): one check before PriceCharting, prices that look wrong ask first, a closer shelf check, and every console in the search

### Added

- **Send to PriceCharting checks every ID in one table** (D237, the owner: "one page that has Squirrelcade do the lookup for it... you can just visually inspect it"): each copy's title and console beside the PriceCharting ID and what PriceCharting calls it, a Matches / Doesn't match / Can't check mark, and what you paid beside the game's value. Rows that disagree and prices out of line are listed at the top, and every ticked row goes in the CSV, with no clicking each entry. Names come from your exports; optionally (Settings > Collection > Sending to PriceCharting, off by default) Squirrelcade looks up IDs your exports don't have on PriceCharting's own page, once each, in the background, name and console only.
- **Prices your way, and a price that looks wrong asks first** (D237, the owner: "I'm going to type in the wrong price"): price boxes can take digits only, PriceCharting's way (1400 is $14.00, shown as you type; Settings > General), and a price paid far above the game's value (more than 3 times it and $50 over), or over $300 with no value known, asks "Is that price right?" before it's saved, wherever a price is typed. All three numbers are settings.
- **Check a shelf: closer at hand, unsure split in two, and each game on the photo** (D238, the owner in a store, T-406): **Shelf** in a phone's bottom bar, **Check a shelf** at the top of the menu and on Today, and **Check a whole shelf** under Store Mode's search. Unsure spines are now in two lists: **Unsure, but if it's this game you need it** right after Need it, and **Unsure, and you have it or don't need it either way**. Tap a game in any list and the photo zooms to its spine and lights it up, held at the bottom of the screen while you check one game after another. Friends' and the sign-in page's shelf checks split their unsure games the same way.
- **Every console of a game in the search** (D239, the owner in a store, T-407): a long series no longer loses a console. The header's search and Store Mode list the best games, each with every console it came out on (a search for Call of Duty showed no PS3 game, because the series' other games had filled the 30 answers first). A game shows its first three consoles' marks, a console you have it on and the ones you're most active on first, and **+n more** shows the rest; **More games** lists more of the games found, and the console chips name every console the search found. Searches are several times faster too (about 400 ms to 70-200 ms on the owner's data).

### Changed

- **The photo button under your thumb** (D235, the owner, on an iPhone: "you really have to reach it with your thumb"): on a phone, a copy just added asks for its photos at the bottom of the screen. **Take** sits low, with **Back** and **Skip** under it, near where the camera's own button is, so a pile of games is photographed without reaching for the top each time. The first page's questions stay at the top, clear of the keyboard, and a bigger screen is as it was.

### Fixed

- **A Switch 2 Edition is the game it says, on the Switch 2** (D240, the owner's Hollow Knight Nintendo Switch 2 Edition, T-409): scanning it offered Hollow Knight: Silksong's Switch 2 Edition first and Hollow Knight on the PS4 next, so Add it saved the barcode to the PS4, and Claude's connector put the same game on On the way as Silksong. A name that is a game's whole title is now that game on the console it names, ahead of that console's later games in the series, and Add it works on it before the console's catalog has it. A console's own edition ("Nintendo Switch 2 Edition") no longer counts as words of a game's title when a purchase is matched.
- **One purchase, once on On the way** (D236, the owner: "If there's one that already has it, it shouldn't add a second copy"): a game Claude's connector put on the way was added again when its order's email was read that night, so each such purchase was listed twice. An item is now checked against what's there from every source (the emails, the connector, a pasted order page, a purchases CSV): the same order number, or, when one of them has none, the same game from the same store within three days, is the same purchase, and nothing is added. The one there takes what the newcomer knows and it lacked (an email's tax and shipping, the day it's expected). A game that arrived or was dismissed isn't put back, an order said again in other words isn't added, and the same order page pasted twice adds nothing. Another order of the same game is still another copy on its way. The doubles already listed are made one when this version first starts: the earlier one stays, and one whose twin had arrived is put away.
- **A photo that couldn't be kept is asked for again**: in a new copy's walk-through, a photo that failed (one the phone couldn't read, or a lost connection) still moved on to the next photo. The step now stays, to take it again.
- **A collection named once** (D229): a game's ways to play it named one Steam collection three times, as IGDB's collection, its Collector's Edition and its Special Edition; each PC game is now named once, by the collection's own name.
- **Completion read low on consoles with cross-generation games** (D233): a console with a game counted through its neighbor (a Switch game you have on Switch 2, a PS4 game you have on PS5) worked its percent out again with other regions' releases you don't have still counted, so the Switch read 34% where its counts make 42%. Every console's completion is now its owned games out of its titles, less the excluded, the not confirmed physical, other regions' releases you don't have and the upcoming ones, as its page's counts say. The wishlist's "Near complete (N% owned)" line uses the right percent too.
- **Other regions' releases that were your own games under another name** (D234, the owner, on the PS3: "merge the duplicates"): another region's releases (IGDB's) left out a game your catalog has only when the names matched closely, so the PS3 also listed FIFA 09, 11 and 13 as "FIFA Soccer 09/11/13", seven Pro Evolution Soccer years, Quantum of Solace, Star Trek, Family Game Night 4, LEGO Dimensions and Mortal Kombat vs. DC Universe's Silver Shield Combo Pack as other regions' games. A name that holds every word of the other's ("FIFA 09" in "FIFA Soccer 09"), from within a year (or, with no date, an edition of it), is now the same game, unless the words it adds are a number ("Rock Band 2") or a subtitle of their own that isn't an edition ("Resident Evil: Revelations"). And "Tales of Graces ƒ" reads its hooked ƒ as an f, so it's Tales of Graces f, not the Wii's Tales of Graces. On the owner's catalogs this takes 16 duplicates off the PS3 and 77 editions and other names off the newer consoles.

## 1.5.1 (2026-11-08): a way to play it you have, the game of the day at once, and the cover's own console

### Added

- **A way to play it you have** (D229, the owner: "I actually do own a way to play Mega Man 2, because it appears in a Mega Man collection"): a game you don't have on its console, but can play in a collection you have (Mega Man 2 in Mega Man Legacy Collection 1 + 2 on Switch, or Mega Man Legacy Collection on Steam) or as a remaster you have (the NES and SNES Final Fantasies in the Pixel Remaster collection), on any console or on PC (owned for good). Its page says "You can play it in ... (Nintendo Switch, PC (Steam))", and the wishlist gives it 20 fewer acorns to start: **Acorns ranking > A game you can play in a collection or remaster you have** can leave it off the wishlist instead, or make no difference; remasters count to start, remakes don't (a remake is usually another game), each with its own switch. Squirrelcade learns what's in a collection from IGDB (its bundles, read with the next IGDB update) and from your compilation mappings, and finds your collection by the name on its box ("Final Fantasy I-VI Collection Pixel Remaster" is IGDB's "Final Fantasy I-VI Bundle"). The cover's chest on its page says so too ("Stash (unowned; playable in a collection you have)").

### Changed

- **The game of the day at once** (D230, the owner: "it takes like 2 or 3 seconds for the game of the day to appear above it"): the day's game is worked out once and kept, checked again in the background after a start, a collection change and every half hour, and at once when you buy it or mark it Do Not Recommend; asking for it took 1.6 s after a start on the owner's server, a few milliseconds now. Today shows it with the page, and the Wishlist page holds its place with a card-sized placeholder, so the calendar under it no longer jumps; the Biggest movers card holds its place the same way.
- **A cover shows its own console first** (D231, the owner, on Mega Man 2 for the NES showing the Wii, the Wii U and PC but not the NES): a cover of one console's version (the game of the day, a console's lists, a game's page, a copy) has that console first on its banner, in color if you have it there and grey if not, then its newest other console, then PC.
- **"(owned)" or "(unowned)"** (D232, the owner): the console marks' hover text says "Wii U (owned)" or "Wii U (unowned)" (it said "(not yours)"), and a cover's chest says "Stash (owned)" or "Stash (unowned)".

### Fixed

- **A game's page said "owned on" for a reboot's namesake** (D225's rule, now on the game's page too): 2022's Modern Warfare II no longer shows as owned on PlayStation 3 and Xbox 360 for 2009's Modern Warfare 2.

## 1.5.0 (2026-11-08): your buying rules, the collection audit, more on Roots' consoles, and what's missing from your magazines

### Added

- **Your buying rules** (D222, the owner: move the wishlist rules out of the old spreadsheet so the app is the one place they live): Acorns > **Your buying rules** keeps your own rules for buying, numbered and in your words: what a copy must have (a manual seen in the seller's photos), which consoles you buy which games on, how a deal, a shop and shipping are judged. Each is a rule (must hold) or a preference (leans one way), with what it's for and its notes; switch one off, reorder, edit or remove it. Claude reads them through the connector's new read-only tool **get_buying_rules** (and the in-app assistant), so a deal it finds follows them. How much you want each game stays in Acorns ranking.
- **Bring in a wishlist from a spreadsheet** (D223): on Your buying rules, choose a spreadsheet's tabs saved as CSV: rules (Rule ID, Rule...), games not to recommend (Title, Console, Action: not a target, hidden, snoozed until a date, only below a price), your say on games (Owner Preference, Owner Note, Review After) and games' facts (Personal Interest, Release Class, Platform Significance, Market Urgency, tie-in, offbeat Japanese, genre and style, franchise, series). A preview shows what each row would do, matched to your consoles' catalogs; bringing in only adds, so a game you've set something for keeps what you set. Games marked "Physical proof pending" are a tick of their own, since that keeps them off the wishlist.
- **A game's facts for the wishlist** (D223): beside your preference on a game you don't have, **Its facts for the wishlist**: your interest, how much it matters to its console, market urgency, release class, games left in its series, a movie or TV tie-in, an offbeat Japanese game. What you set wins over IGDB's and over a spreadsheet brought in.
- **The collection audit** (D228, the owner: "take pictures of my copies, and see if there are games that aren't logged in"): Stash > **Collection audit**, for a weekend or a month. Photograph a shelf: the phone reads the spines against that console's games (your vision model reads the rest, as in Check a shelf), the copies you've logged are ticked as seen, and the games on the shelf you haven't logged get **Add it**. Scan a barcode or tap to tick the rest. Name the shelf and it becomes those copies' place. Progress is kept; at the end, **Not seen yet** lists each copy you've logged but didn't find, to mark found, sold, lent, given away or lost. Settings > Collection > **Keep the audit's shelf photos** (on: made smaller, a few hundred KB each) and **A shelf's name becomes its copies' place** (on).
- **More on Roots' console cards** (D226, the owner: "there might need to be more information"): each card in Roots > Consoles has a picture of the console (the lead photo of its Wikipedia article, a Wikimedia Commons photo kept on your server and credited on the console's page; Squirrelcade's own mark when there's none, or with Settings > Roots > **Pictures of the consoles** off), the maker and years on sale, units sold, and how many of its Top 100 you have, with the chest.
- **Start collecting a followed console** (D227): on a followed console's Roots page, **Start collecting** shows where its list of games will come from and how your PriceCharting export names it, then builds its catalog, so it's collected before you own enough games of it. **Stop collecting** takes it back while you own none of its games. The Vectrex, the Neo Geo Pocket Color and the Bally Astrocade have a Wikipedia list now, and five followed consoles their PriceCharting names (Settings > Consoles > **Consoles you collect before you own enough games**).
- **What's missing** (D221, the owner: "fill in holes that I have with magazines"): Leaves lists the issues missing from each magazine's run, worked out from the numbers and dates of the issues you have: the gaps between your first and last issue (with each one's month when the run went one a month), the issues before your first from #1 (or the first you name), a volume's gaps for a magazine numbered by volume, and the months with no issue for one without numbers. Where the numbers jump ahead of the months (skipped numbers, or a file's number off) it says so apart instead of counting them missing. **Not an issue**, **No issues there** and the run's first and last issue are kept, and can be taken back; **Copy the list** copies them all. Each magazine's page has its own **missing** button.
- **Look for it** on each missing issue opens the places in **Settings > Magazines > Where to look for an issue**, searched for it: the Video Game History Foundation's library, the Internet Archive and eBay to start, and any you add.
- **Magazines your games' reviews are in** (D221, the owner: "additional titles I should get, based on what I collect"): with Roots on, the print magazines Wikipedia's review tables cite most for the games you have, that you don't have yet, each with how many of your games it reviews; and on each missing issue, how many of your games it reviews, with the ones that review the most at the top. English magazines only to start; **Not for me** keeps one off the list.

### Fixed

- **The wishlist's false gaps** (D225, the owner's two examples): a twin pack named with its series twice, "Final Fantasy VII & Final Fantasy VIII Remastered Twin Pack", is now the box you have, "Final Fantasy VII & VIII Remastered Twin Pack", in the catalogs, the wishlist and Claude's answers. And a reboot that shares its namesake's number is no longer taken for it on another console: 2022's "Call of Duty: Modern Warfare II" lost 20 acorns as "owned on PlayStation 3, Xbox 360" for 2009's "Modern Warfare 2" (Roman numerals are read as numbers, D21). Two such games are now told apart by IGDB's game when it knows both, otherwise by their years (more than Settings > Catalogs and matching > Cross-generation: released within) when one spells the number in Roman numerals; the same title years apart, such as Final Fantasy VII on PlayStation and on Switch, is still one game. Claude's check_ownership says "Another game of that name" for such a copy, and Modern Warfare III and 3 are two games with an id each.

## 1.4.0 (2026-11-08): getting going first, live friend links, your own wishlist, and fewer freezes

Most of this came from a tester's first install ("it took me over two hours to set this up which is about 10x longer than it should take").

### Added

- **Quick start or Everything now** (D219): the setup prompt asks first. Quick start (recommended) gets Squirrelcade installed, opened and your collection in, in about 30 minutes; Everything now goes through every integration, after a plain warning that there are many, most need an outside account, and together they take hours. Every integration stays; each can be skipped and added later.
- **Settings > Features is the features list** (D219): every optional feature and integration with what it adds, what it needs, a padded time ("about 10 minutes; give it 25"), whether it works now (from System > Status), and **Set it up with AI**: a prompt for that one feature to paste into any AI chat (also on GitHub in docs/ai/features). The welcome guide is shorter: your collection, consoles, catalogs and wishlist, then "add these any time".
- **Friends, live through a link** (D214): **Share live** with a friend and Squirrelcade writes their file into a folder (Settings > Friends > Live links; /config/friends-live to start) again a minute after each collection update. Have Google Drive for desktop, Synology Cloud Sync, rclone or Dropbox carry the folder to the cloud, share the file as Anyone with the link, paste the link on the friend's card, and send them the invite once. Their Squirrelcade reads the link every day (a setting), so comparisons and trades stay current both ways. The file says plainly what it is, and its contents are encrypted and checked with your friendship's code, which only the invite carries: a leaked link shows nothing, and a wrong, damaged or someone else's file is refused with the reason (a Google Drive page instead of the file, not found, another friendship), keeping the last good one. System > Status has a line for each friend's link. Sending the file by hand works as before.
- **YouTube without a key: Light or Deep** (D215, a tester: "I shouldn't need an api key and all that set up just to get a link to a youtube video"): Light, the start, needs no key: IGDB's trailers, each video channel's newest uploads (about 15, read from YouTube's public feed each night and kept) and Search YouTube for it. That means fewer videos; Deep, with a YouTube key, reads each channel's whole list and Find its videos. Settings > Roots > **How much of YouTube to use**; Automatic is Deep when a key is set, so an install with a key works as before.
- **Share the wishlist as a file** (D216, a tester: "I shouldn't need to give someone access to my NAS in order for them to see my wishlist"): Acorns wishlist > **Share as a file** downloads your top picks as one web page to send by email or chat, with each game's place, console, acorns, priority and a small cover inside it. It needs no link or account, works offline, and has Print / Save as PDF. How many games, and covers or not: Acorns ranking > Sharing.
- **A wishlist you pick yourself** (D217, a tester: "it should just suggest a wishlist and not add games to it automatically"): Acorns ranking > Your wishlist > **What your wishlist is**: Suggested (the ranked list, as before) or **Picked by you**, where the wishlist holds only the games you add, from **Suggestions** (the ranked list), **Want it** on a game's page, or Store Mode. Store Mode, deals, friends' files and the shared wishlist use the one you choose. A new install is asked in the welcome guide; an existing one keeps Suggested.

### Changed

- **Email accounts** (D218, a tester: "the email page is too wordy... it should support multiple accounts"): Settings > Email is only your email accounts now: add as many as you like, each with Test, Edit and Remove. Each feature that uses email chooses its accounts on its own page (one, several, or all): PriceCharting's exports, order prices and On the way on Settings > Collection, deals on Acorns ranking, and which account sends on Settings > Notifications. Nothing to do on an existing install: your one account becomes account 1 and everything reads it (a separate mailbox for exports becomes account 2); an AI settings file with the old email keys still works. System > Status shows a line for each account. Going back to 1.3 after this needs the backup the update makes (System > Backups), since the old email settings are moved, not copied.

### Fixed

- **Games you have were suggested** (D217): Squirrelcade's hardware reader took "PlayStation Move Heroes" for an accessory, so it was kept out of its console's catalog and suggested to its owner; games named after hardware ("Zapper: One Wicked Cricket!", a game with a headset bundle) are games again. And the wishlist now checks the games it shows against your copies on that console by title, so a game a catalog didn't match to your copy is never suggested.
- **An invite link for someone elsewhere** (a tester's email: his link pointed at his home address): System > Users' link uses this Squirrelcade's address from outside (Settings > General) when one is set, and says so when the link is a home-network address that opens only at home.
- **Fewer freezes** (D220, from D212's log lines): the catalogs and the wishlist are worked out a console at a time in the background, with requests answered in between, keeping the old wishlist until the new one is ready (a rebuild held the server 4.4 s after an update); titles are no longer written out again on every rebuild (catalog matching 2.5 times as fast, the wishlist almost twice); and the magazines' night reader keeps an issue's pages a few at a time instead of all at once.

## 1.3.2 (2026-11-07): a YouTube search without a key

### Added

- **Search YouTube for it** (D213, a tester: "I shouldn't need an api key and all that set up just to get a link to a youtube video"): every game's Videos tab ends with a plain YouTube search for the game and its console, opened in your browser, with no YouTube key or setup. The trailers IGDB knows play as before without one; the video channels and Find its videos still use a key.

## 1.3.1 (2026-11-07): the integrations' lights tell the truth, and the PC mark for editions

### Fixed

- **Exchange rates' light** (D210): it was grey whenever your currency was dollars, while On the way turned a UK store's pounds and a Canadian shop's dollars into yours. It's now on while **Turn other currencies into mine** is (Settings > Email > On the way), says what it does and when Frankfurter last gave a rate, turns yellow when Frankfurter didn't, and says **Not needed** (with a Settings link, not Set it up) when nothing uses it.
- **The AI model's light** (D210): a helper of your own (Settings > Sources > Vision model: a program on your server that answers with your own AI plan, such as Claude Code) counts: green while it asks for work, red when Squirrelcade is set to a helper and none is asking. A model not set up says it's optional.
- **The PC mark for a PC game named with its edition** (D211): "Grand Theft Auto IV: The Complete Edition" on Steam now lights Grand Theft Auto IV's PC mark (the game page's head, the search, covers), as the PC library already counted it; so do Game of the Year, Definitive, Complete and Remastered editions. Not when the console game of that name came out more than 12 years apart (SimCity Digital Deluxe Edition, 2013, isn't the Super Famicom's SimCity).
- **What a freeze was busy with** (D212): a request slower than a second is said in the log with its route ("A request took 3.2 s: GET /api/v1/wishlist"), the busy watch names the requests in progress, and a catalog's matching or the wishlist worked out again in more than 300 ms says how long it took.

## 1.3.0 (2026-11-07): the game page, games in their time, the magazines, and what you buy

### Added

- **A game's page and drawer, reorganized** (D202, the owner's hand test): the head (cover, name, consoles' marks), then **your collection** right under it (your copies, what you played and your note; or Get it), then three tabs with their counts: **About** (a summary with Read on Wikipedia, its facts, why it matters, its reviews of the time and since, its series, its Top 100 place, its timeline), **Videos** (Of its time first, then Looking back; this replaces the Of its time / Since / By its date switch) and **Magazines** (every issue that mentions it, with the chest, its scores and the reviews its article cites). An empty tab is faded and says why; the last tab opened is kept on the device; on a phone the tabs' bar stays at the top.
- **A big Add it, and the acorns, on a console you don't have** (D203): Get it has Store Mode's green **Add it** (the same walk-through) in its top right; the top-right circle shows the game's acorns for that console (with its wishlist place) instead of a value; a game you have elsewhere opens on your best copy's console.
- **The Stash's chest means "yours", the console marks "where"** (D197, the owner's rule): every cover's banner starts with the chest (filled when you have the game on any console or PC, grey when you don't), then two console marks (yours in color, the newest others it came out on in grey) and PC; a game you don't have shows it all in grey. Every cover in the app uses it (the game of the day, the Top 100's art view, Series, the Stash, the lists of box art). The chest is beside what you have of a console (Nutshell > Consoles' Games and Complete columns, Roots' console cards, Today's Completion, a set's Have column). Help has the legend.
- **The chest on every magazine game** (D197): on the page (at its box's corner), In this issue, Review > Magazines, a game's card and its Magazines tab: filled when you have it on a console the article is about (read from the page: "PS2", "Nintendo 64"), grey otherwise.
- **The Top 100 counts the games you can have** (D198, the owner: "measured against the physical games that I can have"): download-only games stay in the list, faded and labeled Digital only, and are left out of the count ("91 of 93 you can have (7 digital only)"); **It's physical** and **Digital only** correct a game; **Settings > Roots > Top 100 percentages count** (games with a physical release, or every game).
- **The Top 100 uses the cross-generation rule** (D199, the owner on Hades II): the same game on its other generation counts as yours, also when the console's catalog lacks it; one you have on another console or PC is left out of the count to start (**Settings > Roots > A Top 100 game you have on another console**: left out, counts, or still to get); its tile is blue with that console's mark; a remake with the same name isn't the same game (IGDB's game, else the years).
- **Nutshell > Consoles** (D200, the owner: one name, Consoles): Nutshell > Platforms is now Consoles (its address /consoles; /platforms still arrives), with a **Top 100** column ("91 of 93" and a small bar, straight to the console's Top 100) and the chest; Settings > Platforms is Settings > Consoles.
- **Roots' console cards say how much you have** (the owner's hand test): the chest, a bar and the percentage, opening the console's page; a console without a catalog says how many of its games you have.
- **Sets, most owned first** (D201): the sets are listed by games owned (the order you choose is kept); a list without a console column is read from its headings, placed by IGDB's consoles, or asks which console it's for; a set's digital-only games are left out of its count (**Settings > Catalogs and matching > Sets count only games you can have**).
- **System > Status > Integrations** (D204, the owner: "the status of all the integrations from green to red"): a light for every outside part (IGDB, the mailbox, notifications, RomM, Playnite's folder, YouTube with today's units, the achievements, PC prices, GameFly, exchange rates, the barcode lookup, Wikipedia, the AI model, Claude's keys, the magazines folder and its night reader, backups, the HTTPS address), red first, each with what it says, when it last worked, **Check now**, its setting and a help card from the new Help > Integrations; Health and the menu's System count say when one is red; **Settings > Notifications > When an integration turns red** (off to start).
- **Your hardware** (D205): consoles, controllers and accessories in a PriceCharting export ("Nintendo 64 Console") are read from their names and kept out of the game counts, the catalogs and Review; they show as Your hardware on Nutshell > Consoles and each console's page, with **This is a game** / **this is hardware** to correct one; **Settings > Collection > Hardware's worth in the collection's value**.
- **Roots > Top 20** (D206, the owner: "top 20 of the highest rated games, and then top 20 best selling"): each year from now back, folded with the chest and "you have 7 of 20", opening to its games as box art; Highest rated from IGDB's stored ratings (**Ratings a game needs**, 10), Best selling from Wikipedia's "YYYY in video games" (read in the background; **Best selling: whose sales**, the United States to start).
- **The setup prompt suits the machine** (D207, the owner: a tester's older Synology): it asks about the processor and memory (or a one-line command), sorts it into light, middle or strong, and tailors the plan: Squirrelcade itself is fine on an Atom NAS, RomM is better on another machine there, the magazines' night reading crawls without AVX2. The brief an install writes says its processor, cores, memory and AVX2. Advice only: no default changes.
- **Share the magazines' text with a friend** (D209, the owner: so a tester's older NAS never has to read the pages): Settings > Magazines > **Export the text** writes a zip of every page's words and boxes as hOCR, a folder per issue with a manifest (or only what was read since the last export); **Import a friend's text** fills only the issues without text, found by file name or by magazine and number, and says what it filled and couldn't find; their answers about the pages' games come too only when ticked. A zip left in the text folder is read once by the folder's next reading. Nothing of the collection goes in it.
- **The magazines' night reader, faster** (T-176): **Settings > Magazines > Pages read at once** reads several pages together, each with its own Tesseract (about three times as fast at 4 on 8 cores or more); a night starts within minutes of the reading hours opening (it looked once an hour); and it runs beside the other tasks, so email, the game of the day and the syncs never wait for it.

- **On the way has its own switch** (D195, the owner's hand test: "yes, give On the way its own switch"): Settings > Features > **On the way** shows or hides the page and its menu entry, on to start, so an order page, Amazon's order history, the purchases CSV and Claude's record_on_the_way all work without email set up. **Watch for games you bought: On the way** (Settings > Email) now only says whether purchase emails are read for it.
- **History, about done** (D194): **On this day** at the top of Now in (the games out on today's date, any year); Today's game history card has a **Month** side (**This month in history**); a game's timeline strip shows its re-releases on later consoles and its remakes and remasters; Store Mode's card has the game's line of its time (when it came out, a review of its day, its review in your magazines).
- **Find its videos** (D193): a button under a game's videos searches each video channel for it with YouTube's search, finding the old reviews a channel's upload list leaves out (IGN's and GameSpot's before about 2018), with the day's YouTube units left beside it and a daily budget it never goes past (Settings > Roots, 8,000 of 10,000).
- **The games in the magazines** (D191, D192, the owner: "I want to build items 2 and 3 tonight to get the history part more or less done"): a review Wikipedia cites opens in your own scan at its page (**Open your scan**; a page's printed number set once in the reader lines the issue up); the games named on the pages with text are found within the magazine's consoles and the years around its cover, outlined on the page by whether you have them, each with a card (have it, Play on RomM, this page's score, its other mentions); maybes are answered on the page or on **Review > Magazines**, and each answer is kept for those words; a game is marked by hand on a logo the text can't read; EGM's Review Crew and Nintendo Power's ratings are read as the review's score. **In your magazines** on a game's page, **In this issue** under the reader, and the reviews beside a game in Now in and the Time machine.
- **Now in and the Time machine** (D190, the owner: "I'll call this feature Now in"; "I'm going to want to use that to help me look through the magazines"): Roots > **Now in** shows today's day a decade back at a time (the 2010s to the 70s), and Roots > **Time machine** any day you pick, a day, week or month at a time: the games out from two weeks before to two weeks after (two months for the 70s), the most important first with their consoles' marks and trailers, and the magazines of yours on sale then, opening in Leaves.
- **Add it on a console you don't collect** (D188, the owner: "I want the add it button to be the same thing that's on there for if it is one"): Store Mode's Not tracked answer (a Super Rare Games release scanned as the PAL Switch's) has the same big Add it and walk-through, adding the copy on that console under PriceCharting's name for it ("PAL Nintendo Switch"), so it can go to PriceCharting.
- **The walk-through's photos follow the condition, and Notes on its first page** (D189): sealed, the box's front and back; loose, the game itself, front and back; complete, all of them; changing the condition there changes the steps. Settings > Collection > Adding copies: **A sealed copy's photo steps** and **A loose copy's photo steps**. Notes is one of the first page's questions now (on by default).
- **PriceCharting IDs checked, and fixable** (D187, the owner: "there's no way to go back and edit if I make a mistake... What I don't want to do is have something that was totally misread"): a copy's PriceCharting ID can be changed or taken back on Send to PriceCharting until the copies are marked uploaded, and each one is checked against your own exports (PriceCharting's name, console, region and value for that ID, and the pasted UPC beside the game's barcode). One that disagrees, or that no export of yours has, waits on **Check these**, out of the CSV, until you say it's right.
- **Console marks drawn after each console** (D185, the owner: "Those look good"): every place a console is named (the search's lines and Store Mode, the chips, Roots, the Nutshell, Series, the Stash's filter, a game's page, the cover banner) shows its own drawing (PlayStation's symbol with its number, the Switch's Joy-Con, the N64's pad, the Genesis pad, Atari's Fuji with its number...) for 57 consoles and PC, in the console's color where you have it and faded grey where you don't (no more dotted marks); PC's screen is lit when you have it on PC. Colors are lifted on a dark page. The cover banner is a small light card. A console without a drawing keeps its pixel mark.
- **Purchases read better** (D184, from the owner's missed Zelda pre-order): the purchases CSV and record_on_the_way decide what's a game themselves (a CSV's Video game? column only a hint), so every item of an order can be sent and only games are added (record_on_the_way answers not_a_game or digital_code otherwise). A name ending with a console is that console's game even before its catalog has it ("The Legend of Zelda: Ocarina of Time - Nintendo Switch 2" was offered only the N64's); a pre-order naming no console is the release IGDB has coming after the order; "Arriving November 5" on a pasted order page or in a CSV's shipment status is the day it's expected. Console games bought as digital codes are left out unless **Count console games bought as digital codes** is on (Settings > Email), and listed under **Left out**. A toys-to-life starter pack counts as its game (LEGO Dimensions Starter Pack is LEGO Dimensions).
- **A faster Nutshell** (D183): its statistics are kept until your copies, their prices, the catalogs or IGDB change, instead of worked out from every copy on each visit (1.7 s on a big collection).
- **Magazine pages sized for the screen** (D182): Leaves' reader asks for each page as wide as the screen needs, and the server makes it (and the cover tiles' tiny ones) once and keeps it, so a page on a phone is a fraction of the scan's size. Settings > Magazines (advanced): **Largest page sent** (1,600 pixels) and **Room for the pages made** (1,000 MB).
- **The magazine index** (D181): Leaves dates the issues whose files don't say, before you name any by hand: GameFan's volumes and issues from a table of their cover dates, and any magazine's issue whose number sits between two dated issues that came out one a month (most of Computer Gaming World's). They're listed under **Dated by Squirrelcade** on Name these, to check; a date you give always wins.
- **On the way as a tick on the plugin's download** (D180, the owner: "Yes, I agree"): Settings > Claude and AI apps has **This plugin may also put games on On the way** beside **Download the plugin**; ticked, the plugin's own key may also call record_on_the_way, with no other key to make or wire in. Unticked, the plugin only reads, as before.
- **Claude's connector can say a game is on the way** (D179, the owner: "tell Squirrelcade that a game is coming"): a key made with **It may also put games on On the way** (Settings > Claude and AI apps; the owner's only) gives its app one tool that writes, **record_on_the_way**: a game bought, with its shop, order day, price, order number, item id (Amazon's ASIN) and expected delivery, goes on On the way to check and add, as a purchase email's would; never into the collection itself. Known by its order number and item id, so an order that also came by email or a purchases CSV is one entry, and an Amazon game its email didn't name is named. On the way shows the day a game is expected. Every other key and sign-in stays read-only.
- **A purchases CSV as a source** (D178, the owner: "add the sheet reader and audit to the build", then "I'm a little bit worried about adding too many integrations": a CSV, no Google): Settings > Sources > **Purchases CSV** (off at first) reads a CSV of what you've bought, uploaded on **Stash updates > Your purchases** or saved in its folder by a task of your own, once a day, and that page shows what it would change before anything is written: the price, day, order number and ASIN for your copies of the games in it, the games you bought that aren't in your collection (to put on On the way), and the consoles you bought. Only the rows you tick are written, each once. Settings > Email > On the way: **Read Amazon's emails** (on), to turn off when the CSV has your Amazon orders. Leaves skips a magazine folder or file it can't read instead of stopping.
- **Leaves: your magazine scans** (D177, phase 2 of the History plan; the owner's own folder read first): Settings > Features > **Leaves: your magazine scans** reads a folder of CBZ issues (a folder for each magazine, read only, never changed), each named from its ComicInfo.xml (or its file name), into **Leaves** in the menu: the magazines as covers, a magazine's issues by year, **Name these** for issues without a date, a **reader** for phones and computers (two pages side by side on a wide screen, arrows, swipe, zoom, the next pages fetched ahead, your place kept), and **Search** over every page's text with the words marked, opening the reader at the page. The text that came with the scans (Tesseract's hOCR) is taken as it is; **Read the rest of their text at night** (off to start) reads the others with Tesseract, now in the image, in the reading hours at the lowest priority. Settings > Magazines has the folder, what to leave out, the text, the reader and whether people you invite may read them. Its own database (magazines.db), rebuilt from the scans, so not in backups.
- **An order page in, its games out** (D176, the owner: for Amazon, whose emails say only "Video games"): **Add from an order page** on On the way reads a shop's order page pasted (Ctrl+A, Ctrl+C) or a screenshot of it read on the device, its games on the way with their prices.
- **Amazon's orders** (D176): its order emails put each video game on On the way as "a video game, its name not in the email", with **Open the order on Amazon** and **Name it from its order page**; **Amazon's order history** (its Your Orders download, the zip or CSV) brings in years of games at once, the ones you have left out.
- **Consoles' marks** (D175, the owner's design): every console has Squirrelcade's own pixel mark in its colors (the Switch's Joy-Con, the Switch 2's with its 2, the others their short names in pixel letters, PC a screen), filled where you have the game, dotted where you don't, from one table: in the search, Store Mode, a game's page, Roots, Nutshell > Platforms and a console's page, Series and the Stash's console filter.
- **The consoles you have it on, on every cover** (D175, the owner: "a major part of Squirrelcade"): a small banner in a cover's top right corner, the two newest consoles you have the game on, one per company, and PC at the right end, filled or dotted. Settings > Interface > Appearance: **Console marks on covers** (on) and **A cover's PC mark when you don't have it on PC** (dotted, or none).
- **One line per game in the search** (D175, the owner: "just showing one game and then it shows next to it the symbols for the different consoles"): the header's search lists a game once with its consoles' marks (a mark opens it there), and Store Mode shows one card per game, a tap on a mark showing that console's answer; the console chips stay.
- **GameFly as a place to buy** (D174, the owner: "I really like buying things from GameFly, if they're good prices"): Settings > Sources > **GameFly's prices on the wishlist** (off to start) reads GameFly's new and used prices for the wishlist's first games on the consoles it sells, once a day in the background, and the Acorns wishlist and a game's Get it show them ("GameFly $7.50 used · $14.99 new"), each opening GameFly's page.
- **Several games, one price** (D173, the owner: a Mercari lot of four "takes the overall price that I paid and divide it by four"): a lot, a pack or a bundle on **On the way** has **Split it into its games**, the games its title names already listed and matched, the price shared evenly to the cent or typed per game, the tax and shipping shared too; each game then arrives on its own.
- **Other currencies in your own** (D173): a purchase in pounds or euros gets its price paid in your currency at the order day's rate (the European Central Bank's, from Frankfurter: free, no account), its own price beside it. Settings > Email > On the way: **Turn other currencies into mine** (on).
- **GameFly's and Super Rare Games' order emails** are read (GameFly's items each with its price; Super Rare's packs, their names wrapped over two lines); add their addresses to Purchase emails from.
- **One look for a game** (D165, the owner's ask: "consistent with the game of the day... anywhere else"): a game's page, Game of the Day and Store Mode share one header: the console, **Have it** (and on how many consoles) or its wishlist place, **Play on RomM** when RomM has the game, the game's name with its **stars** (its Top 100 place, "Critics' favorite" at reviews of 90 or more, "Launch title" for a game out the day its console launched; three shown, the rest under "+n": Settings > Interface > Game pages has **Stars beside a game's name** and **Critics' favorite from**), and two circles: **Worth** for a game you have (filled by how much of your collection is worth less) or **Acorns** for one you don't, and **Reviews**.
- **Your copy first on a game's page** (the owner: "this is still primarily a collecting application"): each copy a card with its condition, what you paid, what it's worth, where it's kept, its photos, tests and tags, and its own **Edit this copy**.
- **A copy's worth over time** (the owner's ask): click its Worth (or the small line beside it) for a graph of its value at each collection update, with what you paid as a dashed line, and the same as a table.
- **A game on several consoles**: a row of every console it came out on, in release order (yours lit with how many, the others dashed: tap one to open it), PC apart at the end; the other consoles' copies a line each (Edit for one copy), and On PC with each storefront and your hours.
- **Get it**, for a game you don't have: your shops (used marketplaces first), PriceCharting, why it has its acorns, I bought it, Add a copy, Snooze, Not a target and your preference, in Your copy's place.
- **PC games open the same page**: a PC game's title in the PC library opens its page, its storefronts as its copies, with the console copies of the same game.
- **Roots in the menu** (D165): Consoles (each console's history and Top 100 list, by generation) and the Timeline. Settings > Features' "Top 100 lists and console history" is now **Roots: games in their time** (on, as before).
- **A game's Roots** (D165, the owner's ask: "the viewpoint of that game from the time of history"): read from its Wikipedia article and Wikidata the first time it's opened (and at night for the games you have and want, **Read games' Roots**): a strip of its dates; **At the time** (its first 18 months): the magazines that reviewed it with issue and page (and the scan, where the article links one), the reviews of its day, the web as it was (through the Wayback Machine), the videos of its era; **Where it came from**: the games it drew on and led to, found in your catalogs and marked owned or not; **Looking back**: later reviews and writing, its awards and best-selling place, and its pages on reference sites (MobyGames, GameFAQs, HowLongToBeat...). **Settings > Roots** has the reading, the At the time window and the reference sites.
- **A haul's prices at once** (D165, the haul flow): with order emails on (Settings > Email), Stash > Recently added says how many of its copies have no price yet and offers **Find their prices in my email**, which looks for all of them at once; each price found waits on its copy (**Use it** or **Not this**). After a store run, Store Mode's **Added here** card has the same button, which opens Recently added on the last 7 days.
- **Nutshell > Series** (the owner's idea: "as long as we have one copy somewhere, it counts for that game"): each series you have a game of as box art, its games counted once whatever consoles they came out on, PC apart ("+N on PC"); open one for its games, the ones you have in color, with the consoles each came out on. Sets > Series still counts each console's games apart.
- **The version at the bottom of the menu** (D170, the owner's ask): small and grey, "Squirrelcade 1.2.2 · f6b0323", to see at a glance which version the server runs.
- **Consoles you follow** (D169, the owner's ask: the metadata of the consoles they don't collect, "and have it there, and available at least the Roots area"): every console Roots knows that you don't collect (the Vectrex, the Game Boy, the Saturn, the arcade...) gets IGDB's box art and details, your RomM's games (In RomM, Play on RomM, and a count on its card), a page for each game, and its games in the search and Store Mode as Not tracked; never a checklist, percentages or acorns. On for everyone; Settings > Platforms > Consoles you follow turns it off, and each console's card has Stop following. A game of such a console said "This game couldn't be shown" before.
- **Videos in a game's Roots** (D168, phase 3 of the History plan; Settings > Roots > **Videos on a game's page**, off to start): **Videos of the day** under At the time and **Videos since** under Looking back, played right on the page in YouTube's privacy-enhanced player (the whole screen on a phone), each with Watch on YouTube; the thumbnails kept on your server. From videos you paste (Of its time, Since, or By its date), IGDB's trailers, the videos its Wikipedia article cites, and, with a free YouTube key (Settings > Sources > YouTube), the **Video channels** (IGN, GameSpot and Gaming Historian on; a dozen more listed off): **Read video channels** reads each channel's whole list once, its newest videos nightly and everything again every 30 days, keeping only the videos about your consoles' games. Help > Roots has the key's steps.
- **Viewers see a game's Roots** (its article's reviews and the rest were the owner's only by mistake).
- **The A–Z bar and box art or a table on every game list** (the owner's ask: "a letter system so I could just quickly jump... swap from this view to also have a table sort of view"): a bar of letters at the right side of a long list jumps to the first game starting with one, turning to its page (a list in another order goes A to Z first); and a **Box art · Table** switch, remembered on each device, on Series and a series' games, a console's games, the Acorns wishlist, a set's games, the PC library (with Steam's own box art for Steam games), the PC wishlist, Copies, Upgrades, the Backlog and For sale (Past releases and Coming soon have box art by year and by month, without the bar); the Stash has the bar beside its List and Grid. Settings > Interface > Tables: **A–Z bar from** (40 games) and **Game lists open as**. A console's page buttons keep the sort now.
- **A game's series on its page**: **Its series**, beside At the time, Where it came from and Looking back, shows the series it's in with how many of each you have, and the chosen one's games as box art (yours in color), each opening its page (the owner's ask).
- **Fix a spine in Check a shelf** (D147's next steps): tap a box on the photo (or **Not it?** in the list) and say which game it is, or **Not a game**; the checklist changes at once, and the fix is remembered for that console, in Store Mode's copy, so it works with no signal. Unsure spines have **It is** and **It's another**.
- **Check a shelf knows every game on the console** (Settings > Interface > Store Mode, on): with IGDB set up, the console's full list joins its checklist on the phone, so a game off your checklist is named "Not on your list" instead of taken for one on it.
- **Metacritic in the Reviews circle**, for the console, when the game's article has it (IGDB's rating otherwise); **best-selling** and **award** stars beside a game's name, from Wikipedia's best-selling lists and Wikidata.

### Fixed

- **A locked magazines folder** (D196): a magazines folder Squirrelcade can't enter is said plainly (the scan fails, so System > Status shows it red) instead of failing the whole read or each issue in turn; the night's reading counts the issues it couldn't open apart from ones it couldn't read, marks its run failed or with a warning (it logged "1361 issues read" as a success), stops after ten in a row, and the issues go back in line once the folder opens. A run with something worth a look now shows "Needs a look" on System > Tasks.
- **The magazines' game-finding held the whole server** (D196): on a big library its check for series' names compared every title with every other on every page; the server didn't answer for more than half an hour after the owner's answers changed. The candidates are now made ready once per issue, and the work gives way between pages.
- **The reading hours with no time zone set** stopped the night's reading with an error.
- **System > Status > Integrations:** a part without a task of its own (notifications, the barcode lookup, the address) showed yellow instead of its own light.
- **What holds the server, in its log** (D208, from the owner's logs): each task's start, a "still running after N min" line every 10 minutes with its progress, and its finish; any stretch of a second or more the server couldn't answer is logged (once a minute at most) with the tasks running then. The health check answers before sign-in looks anything up.
- **Steam's reviews** (D208): Steam now answers its reviews address with a redirect to its store page, which filled the log with 229 warnings a week; a web page or a busy answer now pauses that reading (a day, 6 hours when busy, doubling up to two weeks) with one warning, and a good answer clears it.

### Changed

- **A game's page, tidied** (D175, the owner on Azur Lane: Crosswave): its head's chips (the console, Have it, "not yet") are its consoles' marks; Your copies no longer repeats the other consoles' copies and PC's under the chosen copy (their chips above have them), and **Add a copy** is a button beside **Edit this copy**.
- **A better Add a game** (D172, the owner, typing games in by hand): a copy just added (Add a game, a game's Add a copy, Store Mode's Add it) opens its **walk-through** at once, instead of a message and a search for it: its condition, what you paid and the day first, then a step for each of its standard photos (front, back...), each with **Take** and **Skip**, and **Save and close** at the end; **Open the whole form** and **Undo: I didn't buy it** are a tap away. Settings > Collection > Adding copies: **A short walk-through for a copy just added** (on), **The walk-through's questions** (Condition, Price paid, Bought on; Notes too if you like) and **The walk-through's photo steps** (on). Store Mode's Add it opens it before the page refreshes its answers (on a slow server it seemed not to open). Store Mode's box has a **Go** button (Enter still works). A copy's window has **Save and close** at the bottom, under its last field.
- **RomM's purple button everywhere** (the owner's ask: "I would much rather have the purple button... across the entire project"): the Stash, a console's games, the Top 100 lists and Start here games show **Play on RomM** (or Open in RomM) as the same purple button as a game's page, small and right under the title, in place of the RomM and Play links; the Top 100's RomM column is gone (its In RomM filter stays).
- **Roots has its own console pages** (the owner found Roots' consoles opened the Nutshell's page): /roots/playstation-3 has the console's History and Top 100 with Roots lit in the menu, and Roots' cards, the timeline, a game's Top 100 star and Today's Top 100 line go there; the console's checklist stays in the Nutshell (Platforms keeps its History and Top 100 tabs too). Consoles Squirrelcade has no catalog for show their names ("Bally Astrocade", "Sega SG-1000"), not their keys, and their Top 100 opens (the Arcade's said "No such platform"). A console's whole card opens it (its History, or its Top 100 when it has no history), and Roots' own Consoles/Timeline switch is gone: the menu has both. **Consoles you don't collect too** moved to Roots › Consoles and is remembered on each device (the timeline follows it); the timeline is year by year only, the generations being Consoles'.
- **Series are complete** (the owner found Mario without its Switch games, then without Super Mario Bros. 2 and 3): a game counts in each of IGDB's franchises for it (a crossover in its main one only), IGDB's older "Mario Bros." joins "Mario", and IGDB's collections (Super Mario, Mario Kart, Mario Party) are series too (Settings > Collection > Series). A game two catalogs spell differently ("Judgement", "Judgment") counts once when IGDB says it's one game. It takes IGDB's next weekly download.
- **Edit this copy moved into each copy** (D165, the owner's ask: "move that edit my copy to the actual copy"): the Edit my copy button beside Have it (and Edit a copy, with several) is gone; every copy has its own. **Play on RomM** moved to the top of the page from the links at the bottom.

- **The PC library is in the Stash, its wishlist and deals in Acorns** (D165, the owner's idea): Stash > PC library, Acorns > PC wishlist and Acorns > PC deals, as the menu's rule says (the games you have; games coming in and going out). The Stash page counts your PC games beside your consoles' ("on consoles · 4,900 more on PC, apart"), never added to them. Their addresses stay.

## 1.2.2 (2026-10-21): Recently added, the Nutshell, search by console, the camera, and quieter failures

### Added

- **The camera stays ready between scans** (D162, the owner's ask: the iPhone asked for the camera at every scan): for 90 seconds after a scan (Settings > Interface > Store Mode), so the next one starts at once and the browser asks once; it turns off when the time is up or you leave the page. Help > Store Mode says how to make an iPhone always allow it.
- **Scanning is upright** (D162): turned sideways, the scanner pauses and says "Turn your phone upright to scan", then picks up the right way up, which also mends the picture an iPhone could leave turned a quarter after a turn.
- **Each standard photo says how to hold the phone** (D162): upright for the box and the disc, sideways for Inside (Settings > Collection > Standard photos taken sideways); a photo taken the other way gets a note offering to retake it.

- **Searches filter by console** (the owner's ask): when a search's games are on several consoles, chips above them name each console with how many ("PlayStation 4 2"); tap one to see that console's only, and again (or All) to see them all. In the header's search, a console tapped asks for its best matches, beyond the first page; Store Mode's search filters its answers in place, with or without a connection.
- **Stash > Recently added** (D161, the owner's ask): the copies added lately (the last 7, 30 or 90 days), newest first, each finished right there: its condition, what you paid, the rip and where it's kept, in the order you'd do them, each saved as you go. The rip is **Read fully** in one tap, with an arrow for **Read with errors** or **Couldn't be read**. **Edit this copy** opens its window for the rest.

### Changed

- **A failing task tells you only when it keeps failing** (D164, the owner's ask, after an email for RetroAchievements answering 502 once): a task that fails tries again on its own half an hour later (Settings > Tasks > **Try a failed task again after**), and you hear about it once it has failed 3 times in a row (Settings > Notifications > **Tell me after a task fails this many times in a row**; 1 is as before). A failure that sorts itself out sends nothing, nor a "works again" after it.

- **The Almanac is now the Nutshell** (D163, the owner's ask): your collection in a nutshell, with its own pixel mark (a peanut in its shell) and its line under its name, "Your collection, by the numbers", as the Stash and Acorns have theirs. Platforms, Sets, Statistics and Report are under it as before, at the same addresses.

- **Stash updates is under Acorns** (the owner's ask), with the rest of what comes into your collection and goes out of it: PriceCharting's exports come in there, and your new copies go out to PriceCharting. The menu says the rule under each section's name: **Stash**, the games you have; **Acorns**, games coming in and going out.

## 1.2.1 (2026-10-16): games wrongly counted as owned, and a copy's buttons

### Added

- **Find what a copy is missing** (D160, the owner's ask): a copy that isn't complete in its box has a line under it in **Your copies**, "Find its manual: eBay · Mercari · FB Marketplace", searching your used marketplaces (Settings › Interface › Shop links, the "Used marketplaces" group) for exactly what it lacks: the manual, a disc's or card's case, a cartridge's box, or the game itself.

### Changed

- **Edit this copy** (the owner's ask): each copy under a game's **Your copies** has a button like **Edit my copy** at the top, in place of the small "Change it, where it is, lending, photos..." link. It opens the same window.
- **Save and close** (the owner's ask): a copy's window has one kind of save, which saves everything changed in it (the copy, where it's kept, tags, selling) and closes it, in place of "Save the copy" and "Save", which each saved half and left it open.

### Fixed

- **On the way: one entry per item, and new releases named** (D186): record_on_the_way no longer adds a second entry for an item already on the way from a pasted order page or an email (no item id there); it fills that entry in (its console, the day it's expected) instead. A shop's name with a trademark sign ("The Legend of Zelda™: Ocarina of Time - Nintendo Switch 2") is now named, even when the console's catalog has a close other game but not this one yet.
- **The search and barcode scans were slow** (D171): since Consoles you follow, each search read every followed console's whole IGDB list, so a search took about 3 seconds and a new barcode could take more than Store Mode's 10-second wait, then answer "This barcode isn't one you saved" as if offline. IGDB's lists are now kept in memory, a barcode's answer leaves the followed consoles out, and a console you collect no longer shows its games twice (once as Not tracked). On the owner's server a search now takes 0.25 to 0.6 seconds and the slowest barcode 1.6.
- **Games counted as owned through an unrelated game** (D159): with cross-generation games on (the default), a game with another name in Japanese, Korean or Chinese (IGDB gives many) could count as owned through any game on the console before or after it that also had one: on one collection, 746 games, such as 173 Switch games "owned" as a Wii U copy of Zumba Fitness World Party. They showed as owned on their console's checklist and in Store Mode, and were left off the wishlist. Names in other scripts are now told apart by their own letters, so only the same name matches. Your completion percentages can go down after this update: the games that come back as missing were never yours.

## 1.2.0 (2026-10-15): Add it, prices from your order emails, On the way, places and numbered sets

### Added

- **Sets: release numbers, their own consoles, and what they're worth** (D152, the owner's ask, looking at Super Rare Games): a set's games carry their release numbers from its list (Wikipedia's "Release No.", Limited Run's "Limited run #", or a No. column in your CSV; Read again brings them to a set made before), and a numbered set opens on **All**, every game in number order with Have it or Need it and the value of your copies (the summary adds them up; a missing game links to its PriceCharting prices). **Consoles** on a set's page chooses which consoles count: Switch and Switch 2 only for one collector, PlayStation for another. The CSV download gains Number and Value.
- **Add it, and the whole copy at once** (D153, the owner's ask): in Store Mode, a game you can buy has a big **Add it** beside its answer, as tall as it, in place of the small "I bought it". It adds the copy and opens its window (the whole screen on a phone) for what you paid, the day, notes, where it's kept and photos, saved together with one **Done**, or taken back with **Undo**. A new barcode you scanned is linked to the game you add. Check a shelf keeps its quick "I bought it" for lists.
- **A haul, filled in later** (D153, the owner's way: twenty games scanned in a row, then the prices, photos and rips in one sitting): the new copy's window has **Scan the next one** and **Later** at its top, and Store Mode's **Added here** card has **Fill in their details**, which opens Stash › Improve on just the copies added here (its new **Added here** filter); **Go through them** opens each one in turn, and **Next copy** now saves what was typed before going on.
- **Send to PriceCharting: a PriceCharting ID in a tap** (D154): for a copy PriceCharting doesn't know yet, **Find it on PriceCharting** opens the game's own page there when Squirrelcade knows its barcode (one you scanned and linked), and **Paste** beside the ID box reads what you copied there and saves it ("PriceCharting ID: 12345", or Item Details copied whole, works too; an iPhone asks with its own Paste button first). The next copy waiting for its ID then comes up, so a run through the list is Find it, copy, back, Paste. The box takes a paste with the label too. Squirrelcade still fetches nothing from PriceCharting: these are links your browser opens.
- **What you paid, from your order emails** (D155, the owner's ask; off until turned on in Settings > Email): **Find in my email** under a copy's Price paid searches your mailbox (only read, never changed) for the game's order or receipt, on Gmail with Gmail's own search, and shows what it found: the store, the day, the item's price, its share of the tax and shipping, the listing or order. The best one fills in the price and the day; nothing is saved until you save the copy. **Look up prices in my email** on Stash > Improve does the same for the copies still missing a price (after a store haul, with Added here), each one found waiting beside its copy to use or turn down. **What counts as the price paid**: the item price only (to start with), with its share of the tax, or with its share of the tax and shipping, shared out by price in an order of several. The AI model reads the emails when one is set up (any store's; with an outside service, the email's text goes to it, with addresses and phone numbers taken out), else Squirrelcade's own reader, which knows eBay's, Mercari's, Amazon's, GameStop's, Target's, Walmart's, Best Buy's, Limited Run Games', Super Rare Games', Fangamer's and Play-Asia's emails as well as it can. Only the amounts and items are kept, never an email.
- **On the way** (D156, the owner's idea; off until turned on in Settings > Email): Squirrelcade looks through your eBay and Mercari purchase emails (and the stores you add) once a day, or as often as you set, and lists each game bought on Acorns > On the way with the store, the day, the price paid and the listing: not in your collection, not counted, never sent to PriceCharting. **It's here** adds it with that filled in and opens its window, as Add it does; **Not coming** takes it off. Store Mode says when a game you scan or search is on the way, and Add it then uses what the email said. A message when something new is on the way, if you like.
- **On the way: your stores in a tap, or found in your email** (D158, the owner's ask): under **Purchase emails from**, the stores Squirrelcade reads (Amazon, GameStop, Target, Walmart, Best Buy, Limited Run Games, Super Rare Games, Fangamer, Play-Asia) are one tap each, and **Find my stores in my email** lists every store your purchase emails of the last year came from (their senders and subjects only), to tick and add.
- **Places: where each game is kept, filled in quickly** (D157, the owner's ask: "I have a lot of bags that have a lot of games in them... it's in bag blah, blah, blah, under master bed... or it's in the black case number seven"): a copy's **Storage location** (it was "Where it is") has quick ways in. **Store Mode > Pack a place**: choose a place, then scan each game's barcode or type its title, one after another; a game with several copies asks which, one that was elsewhere moves (with Undo), and a barcode Squirrelcade doesn't know yet is matched by title and remembered. **Labels**: Stash > Places prints a sheet of QR labels for your bags and cases; scanning one on Pack a place switches to that place (a phone's own camera opens it there too). **A photo of a bag's games**: after Check a shelf, **Put the games I have here in a place** puts them all there at once. **Stash > Places** lists each place with its games; renaming a place changes every copy in it, and a note says where the place itself is ("Bag 7 · under the master bed"), shown beside it everywhere, so moving a bag is one change.

### Changed

- **Scan** (D153): the phone's bar at the bottom, and the camera button at the top on a computer, say Scan instead of Store Mode: they open the camera. The page and its menu entry are still Store Mode, with Check a shelf and Check a list.
- **A copy's window fills a phone's screen**, wherever it opens.
- **Where it is is now Storage location**, in a copy's window, the Stash's filter, Improve, the report and the CSV download. The Stash filter's counts leave out copies sold or removed.

### Fixed

- **Reading order emails without an AI model** (D155, checked against real ones from eBay, Mercari, Amazon, GameStop, Limited Run Games and Super Rare Games): it finds each item's price and title, the whole tax (a county's and a state's, or duties), shipping and total in the stores' real emails, where it used to split labels from their amounts, take eBay's suggested listings and a footer for items, read Mercari's price as its tax and miss GameStop's and Limited Run's items. An eBay title the subject cuts short is read whole from the email, Mercari's listing is linked, and Amazon's new confirmations, which don't name the game, are left alone. On the way counts "Order #123 confirmed" as a purchase, and what goes to an AI model leaves out more phone numbers and addresses without losing the item after them.

## 1.1.0 (2026-10-12): Check a shelf, Talk, PriceCharting with what you paid, and ARM

### Added

- **Grading and a folder, for PriceCharting's CSV** (D151): a graded copy's window takes who graded it and its certificate number, and the Send to PriceCharting card a folder on PriceCharting; both go in the CSV, both optional.
- **Send to PriceCharting with what you paid** (D150, the owner's plan): the copies added here whose PriceCharting product is known (any game an export of yours ever brought, or one you give its PriceCharting ID) go in a CSV for PriceCharting's CSV importer, with their condition, what you paid, the day bought and your notes, after a look at the list. The rest go by title, as before.
- **Edit my copy, beside Have it** (the owner's ask): at the top of a game's drawer, as easy to find as Have it, it opens your copy's window (condition, what you paid, photos, where it is); with several copies, a list to pick which.
- **Talk to Squirrelcade** (D148): with an AI model set up (the one Check a shelf uses) and Talk on in Settings > Features, a speech bubble at the top of every page opens a conversation about your collection: "Do I have Pac-Man?", "What's top of my wishlist for the PS3?", "I just bought Halo 3". It looks things up before it answers. Small changes (I bought it, a note) happen at once with Undo; excluding a game or making it a target again waits for you to tap the button. Viewers can ask, not change. A microphone beside Send dictates (D149).
- **Check a shelf** (D147): Store Mode > Check a shelf takes a photo of a shelf of one console's games and gives a checklist: Need it (the wishlist's first, with I bought it), Have it, Have it on another console, Not on your list, and Unsure, with the photo boxed where each game was read. The phone reads the spines itself, with open text models that come with Squirrelcade (about 30 MB the first time, then kept, so it works with no signal), and a game is never called Need it on a doubtful read. Optional: a vision model of your choosing (Settings > Features: OpenAI, Google Gemini, Anthropic's Claude, OpenRouter, or one at home with Ollama or LM Studio) reads pieces of the photo too, from your server, and its titles are matched the same way. Or a helper of your own (tools/shelf-helper: Claude Code signed in on your server, on your own Claude plan). Family on the sign-in page can check a shelf too ("Or check a whole shelf"), with their own phone reading it.
- **The search finds PC games, and numbers either way** (D146): with the PC library on, the search at the top lists your PC games too (Mafia II: Definitive Edition, a download with no disc of its own, was missing), and one opens in the PC library. "Mafia 2" finds "Mafia II" and "Final Fantasy VII" finds "Final Fantasy 7", there, in Store Mode and in the PC library's search.
- **Exclude it, with a warning** (D145): a game that isn't something to collect (a store kiosk, a demo disc) can leave a console's checklist from the bottom of its drawer: Exclude it says what will happen first, then the game moves to the Excluded tab and stops counting, so the console can show 100%. Opening it there, Make it a target brings it back, after a warning too. Neither is in a console page's row menu any more, where a slip of the mouse did it.
- **Tables sort by their headings** (D144): click a column's heading to sort by it, click again for the other way (words A to Z first, numbers and dates most or newest first: one click on the Stash's Added shows your newest games). Across the Stash, Copies, the wishlists, Coming soon and Past releases, sales, loans, notes, upgrades, sets, series, the Top 100 lists, a friend's comparison, Check a list, Stash updates, the report and System's pages. The choice stays in the address, so the back button keeps it.
- **Runs on 64-bit ARM** (D143): the image is built for Intel/AMD and for 64-bit ARM (a Raspberry Pi 4 or 5 with a 64-bit system, ARM NAS models, a Mac with Apple silicon), each on its own kind of machine and checked before it's published; Docker picks the one that fits by itself. A 32-bit system isn't supported.
- **The Stash's chest** (D142): a pixel treasure chest for what you have, as the acorn is for what you want. It's the Stash's mark in the menu (in the gamepad's place) and on the phone's tab bar, after the Stash page's title, and before whatever says you have a game: "Have it" on Today and in the game drawer, "You own it" and "Owned" in Coming soon, Past releases, Series, Deals, Check a list and the page friends check, the Owned tile and tab of a console and of a set, Store Mode's "You own this", and each side's copies when you compare with a friend. The Acorns wishlist's title has its acorn.

## 1.0.0 (2026-10-06): the first public release

Squirrelcade's code is public on GitHub, free under the AGPL-3.0 license, and its image can be pulled by anyone. PriceCharting supports the way Squirrelcade uses its values (each person's own export, credited and linked). The versions below are how it got here.

### Changed

- **Two labels for the image** (D141): `latest` moves only with a release; `edge` gets each change as soon as it passes its tests, for an install that wants it first. A release is also tagged with its version (`1.0.0`, `1.0`). See [Keep it running](docs/guide/maintain.md).
- **PriceCharting credited wherever its values show:** "Values from PriceCharting", linked to its site, at the bottom of the menu on every page and under the Stash's value (PriceCharting's one condition, 2026-10-06), and on squirrelcade.com.

## 0.60.1 (2026-10-06): deals without the manuals, and the green acorn

### Changed

- **Deals leave out a manual, a case or a box listed alone** ("Manual Only", "Case Only", "No Game"; a reproduction or a strategy guide too), judged by the listing's own title: PriceCharting's deal emails compare such a listing with a whole game's market value, so it looked like a bargain. A disc or a cartridge alone is the game, and stays. It's a setting, on by default (Settings > Email > PriceCharting's deal emails), and Deals says how many were left out.
- **The acorn is green again** (D140), with a dark brown cap, as the first logo had it: in the logo and the app's icons, beside every count of acorns, and on the website.

## 0.60.0 (2026-10-06): Add a game, the Stash and the Almanac

### Added

- **Add a game** (D137): type a game in by hand, from **Acorns > Add a game**, the Collection page's button, or the welcome guide. Pick the console (any console Squirrelcade knows, even one nothing was imported for), start typing the title (it suggests titles from that console's catalog, from IGDB when it's set up, and from the games you have), and add its condition, what you paid, when and a note. It stays on the console for the next game. Values stay empty until a PriceCharting export has the game. Opened from the welcome guide, it has **Back to the welcome guide**; on a console without a catalog yet, it says why only your own games are suggested (6 different games give a console its catalog: Settings > Platforms).
- **Ask for a feature, with your AI's help** (D138): paste docs/ai/request-prompt.md into Claude, ChatGPT or another AI; it asks a few questions, checks what Squirrelcade does already, and gives you GitHub's idea or problem form already filled in, which you look over and send. Ideas are labeled for review, and the approved ones go into a future version.

### Changed

- **Stash and Almanac** (D139, the owner's names): the menu's Collection is the **Stash** (what a squirrel keeps for winter; Collection updates is **Stash updates**), and Data is the **Almanac**, which now also holds **Statistics** and **Report** (with Platforms and Sets). Their addresses stay the same. The help keeps saying "your collection" in sentences, and the Settings page called Collection keeps its name.
- **Today is the home page** (D139): the squirrel and the name at the top left lead to Today from every page, and a new install opens on Today (Settings > Interface > Start page still chooses).
- **Turning the week from the calendar** (D139): where the whole week fits (a wide screen), the arrows sit on the calendar's left and right sides, so a click on the week itself turns it; on a phone they stay beside the title.
- **Squirrelcade works on its own** (D137): with no export, the Collection page shows the games added by hand (it said "Your collection is empty" until an export came), Today says "No export yet" with Add a game, values show as not known yet rather than $0, and the welcome guide offers **Add games one at a time** next to the upload. A console tracked through games added here gets its catalog a few minutes later, as after an export, not at the next daily run.
- **First-run setup from outside your home network asks for a setup code** (D136), which Squirrelcade writes in its log when it starts ("No account yet: ... setup code: ABCD-EFGH"), so nobody who finds a new install on the internet can claim it. From your home network, nothing changes.
- **The README, the install guide and the help** rewritten for newcomers: what Squirrelcade needs (and doesn't), three ways to install it (the guide, an AI walking you through it, or the short version), numbered steps with the words explained, how to find your server's address, Add a game, the setup code, ARM processors not supported yet, updating on each NAS (Synology's Container Manager keeps the old image unless it's deleted first), and automatic updates with tools that are still maintained (the original Watchtower was archived in December 2025). The webhook's fields are a table the in-app help can show.
- The upload boxes name spreadsheets too ("Drop your export or spreadsheet here").
- **The AI setup prompt** (docs/ai/setup-prompt.md, also Help > AI-assisted setup) works with smaller AI models on free accounts: a step-by-step interview that checks Squirrelcade can run on your machine first, then installs it, brings your collection in, and suggests extras such as an automatic updater.
- For sale and Sales are named under Acorns everywhere (messages and help), as the menu has them since 0.58.0.

### Fixed

- **A password manager can't fill a key box any more.** A password manager (LastPass) ignored every "leave this box alone" mark on the settings pages: it could fill a Squirrelcade sign-in password into key boxes and the sign-in name into the email username, and saving the page saved them, so the daily PC price check would send that password to IsThereAnyDeal as its key. Now a key or text box on the settings pages and in the welcome guide changes only when you type, paste, drop or dictate into it, and Squirrelcade refuses to save a key that's an account's password ("That's a Squirrelcade sign-in password, not this service's key"), from the settings pages, a settings file, or the API.

## 0.59.2 (2026-10-05): the wishlist's order, explained to Claude

### Changed

- get_wishlist says what the main list is ordered by: each game's acorns minus the variety in the top picks (games of the same console or series above it), as the Wishlist page shows. Cowork had noticed a game with 100 acorns ranked sixth, below games with 91 to 94, without a reason. The connector's instructions to Claude name get_wishlist and what acorns are.

## 0.59.1 (2026-10-05): one game's acorns, and why

### Added

- Ask Claude for one game's acorns: get_wishlist takes a title ("halo reach") and answers with the game's acorns on each console where it's on your wishlist, and the rules behind them. check_ownership's acorns for a game you don't have say why too.

## 0.59.0 (2026-10-05): acorns for Claude

### Added

- **get_wishlist** for Claude and other AI apps: your Acorns wishlist, best first, each game with its acorns (how much you want it, 0 to 100), its priority, its place on the main list and the rules that gave it the most acorns; for all consoles, one console's whole list, or one priority. ("What should I hunt for on the Switch?")

### Fixed

- **Cowork could read nothing:** every tool's description said its answers followed JSON Schema draft-07, and Cowork checks answers against 2020-12, MCP's own dialect, so it refused them all. The descriptions now leave the dialect to MCP's default, and a test checks every tool's answer with a 2020-12 validator.

## 0.58.0 (2026-10-05): the menu, rearranged

### Changed

- **The menu, in the owner's order** (D134): Today; **Collection** (your games and their pages, now with Collection updates under it); **Acorns** (games coming in and going out: the **Acorns wishlist**, as the wishlist is called now, Coming soon, Past releases, Deals, For sale and Sales, and **Acorns ranking**, the rules that give acorns); **Data** (Platforms and Sets); Friends; PC library; Settings; System; Help. On a phone, the bar at the bottom has Acorns in the wishlist's place.
- **Friends in the menu** (D135): All friends, then each friend by name (the eight most recently active; All friends has the rest), and Add a friend. **Each friend has a page** with their file, yours for them, and **Compare** and **Trades** as its tabs; the friend picker on those is gone.

## 0.57.0 (2026-10-05): Squirrelcade in Cowork

### Added

- **The plugin for Claude Code and Cowork** (D133): Settings › Claude and AI apps › **Download the plugin** makes a key and a plugin for the Claude app, uploaded in Customize › Plugins › Add › Upload plugin. Cowork and Claude Code on your computer then read your collection, with no command line: the plugin's small relay runs on the computer (it needs Node.js), so it reaches Squirrelcade on your home network, where Claude's own servers can't. It brings a skill that tells Claude when to use Squirrelcade. Its key is listed with the others, and revoked like them.
- The page warns when the address Claude would use is an address on the internet rather than your home network's.

### Changed

- The command for Claude Code adds Squirrelcade for every folder (`--scope user`), not only the one it's run in.

## 0.56.0 (2026-10-05): Friends

### Added

- **Friends** (D131, D132): a new item in the menu, to see your collection next to a friend's and find trades that come out even. Each of you keeps your own Squirrelcade, and you swap files that say what you have: **Your file for …** on your friend's card (send it by email, in a message, on a USB stick), and theirs dropped on the page (the .json, or a zip with it) or pasted. A file from someone new adds them as a friend once you've seen whose it is. Every file between two friends carries the same code, so a file from someone else asks first.
- **Compare:** one console at a time, the games you both have, only you have, and only they have, with each side's conditions and values, what they'd trade, and the games on your wishlist or theirs. Two copies are the same game by their PriceCharting entry, or by title on the same console (0.55.0's title matching: "Demon's Souls" is "Demons Souls").
- **Trades:** even trades by PriceCharting value, within 20% (a setting): something of theirs you want (on your wishlist, or missing on a console you collect) for one of your games, or two or three together, what they want first. **Pick any game of theirs** and see what of yours evens it out. Each side's games for trade that the other wants, and **Copy as a message** for each trade. What you'd trade: copies marked for sale or trade, and your spare copies (all but the best copy of each game).
- **Settings › Friends:** what your file shares (your collection, what your copies are worth, your wishlist's top 50, what you'd trade, your spare copies) and the name it gives you. It never has what you paid, your notes, where copies are kept, loans, photos or what you played. Also the margin for an even trade, and how long a friend's file counts (60 days).
- Help: **Friends**; the API's friends addresses and the file's format.

## 0.55.0 (2026-10-05): Squirrelcade in Claude

### Added

- **Claude and AI apps** (D127, D130): Squirrelcade is an MCP server, so Claude and other apps that speak MCP can read the collection, read-only. **Claude Code on your home network connects with a key** (Settings › Claude and AI apps › Make a key, shown once with the command to run; read-only, answering as your account, from the home network only unless a setting says otherwise, revoked in one click): nothing is opened to the internet. **Claude's own apps** (claude.ai, the desktop and phone apps) call from Anthropic's servers, so they need the sign-in from the internet, an opt-in that's off by default. Four tools: **check_ownership** (up to 50 titles at once: owned, subscription, possible or not owned, with a confidence, how the titles differ, near misses, the consoles it's on, and a missing game's wishlist place and acorns), **search_games** (title words, console, physical or digital, PC storefront, condition; a page at a time), **get_game** (each copy's condition, sealed, box, manual, region, grading and value; PC storefronts; reviews; Top 100 place) and **list_platforms**. Off until turned on in **Settings › Claude and AI apps**; its address is Settings › General's followed by /mcp.
- **Title matching for questions from anywhere** (D127): editions ("Yakuza 0 Director's Cut" against "Yakuza 0": owned, a different edition), printings ("[Platinum Hits]"), generic subtitles ("Cars 2: The Video Game"), franchise names ("Sid Meier's"), punctuation, accents, ™ and Roman numerals; a different number is always a different game, and near misses (a real subtitle, a remaster, a spelling) are listed, never counted.
- **Its own sign-in for apps on the internet** (D127, off by default): OAuth 2.1 as the MCP authorization spec describes (resource and server metadata, PKCE, tokens for this address only, refresh tokens rotated and a second use ending the connection, codes and tokens kept only as hashes). Apps: Claude by its published description, others by registering, only for the addresses allowed (claude.ai and apps on your own computer by default). Each answer is the signed-in person's view; what you paid and your notes stay out unless you let them in.
- **Guests** (D128): people without an account you name, with their email, who connect their own Claude; they prove the email with a one-time code (Cloudflare Access's, or one Squirrelcade emails), get a viewer's view without prices paid or notes, and every call shows their name.
- **Keys, connected apps and the latest calls** on Settings › Claude and AI apps, with Revoke and Disconnect; calls per key and per person per minute and per day (60 and 2,000), and a list of calls kept 90 days.
- **A digital copy claimed with a disc** (D129): in a copy's details, Claimed (with the day and the store), Not claimed yet, or Not offered for this one (Xbox's disc-to-digital, a code in the box). A claimed license outlives the disc: sold, the game still counts as owned, digitally. The Collection page filters by it.
- Help: **Claude and AI apps**, with the Cloudflare Access setup; the README's "Use Squirrelcade from Claude"; the API's MCP and sign-in addresses.

## 0.54.0 (2026-10-05): Today, rearranged

### Changed

- **Today's cards, rearranged** (D126): the game of the day beside the biggest price changes; the week; deals beside this week in game history; your collection beside completion, their tops in line, with the last update and loans under completion.
- **Out this week looks ahead:** arrows go a week at a time, up to 12 weeks ahead ("Out next week", "Out the week of Oct 19").
- **A game out on several consoles is one tile**, its consoles listed and their makers' colors stacked on its edge (blue PlayStation, green Xbox, orange Nintendo), the tile the same size as the others.
- **Acorns on deals and in game history:** each deal's game shows its acorns and reviews beside its name; a game in this week's history you don't have shows its acorns (and its place on your wishlist).
- The card with Review's first question is gone from Today: the "questions for you" chip at the top opens Review.

## 0.53.0 (2026-10-05): box art on the Top 100, reviews beside acorns, a smaller preference

### Changed

- **The Top 100 board shows the games' box art** (D123): each square keeps its color (green when you own the game, a dashed gold square when you don't), with the box in the middle and the rank in the top left corner. Games you don't have show their box in gray. On a phone, the squares keep just the rank.
- **Reviews beside acorns** (D124): wherever a game's acorns show, its reviews show too: IGDB's rating out of 100 with a small star (how many ratings on hover). A Reviews column next to Acorns on the wishlist, a console's missing games (sortable), Coming soon and Past releases; in Store Mode's verdict, Deals, Today's releases and game history, and the game drawer. The game of the day has a second ring for its reviews, in gold, beside its acorns.
- **Your preference as a small pill** (D125): the mark and the acorns it adds (🔥 +20, with the acorn), opening the levels with theirs. It's the new default; Settings > Interface > "Your preferences shown as" still offers the name or the mark alone.

## 0.52.0 (2026-10-05): acorns, and Today after your first look

### Changed

- **Acorns instead of a score** (D121): how much you'd want a game is counted in acorns now, so it's never taken for a review score. The pixel acorn shows beside the number everywhere it appears (the game of the day's ring, the wishlist, a console's missing games, Coming soon, Past releases, Store Mode, the game drawer, the PC wishlist), the tables' columns say Acorns, and every rule says how many acorns it gives ("Acorns by platform", "Acorns for a series you collect"...). Spreadsheets and messages say acorns too.
- **Acorns in the menu:** the page of rules (Wishlist > Scoring before) is Acorns now, a menu item of its own after Wishlist, and opens by saying what acorns are. It takes Store Mode's place in the menu: Store Mode is the button at the top (and the bar at the bottom on a phone).
- **The game of the day** shows its reviews (IGDB's rating out of 100, and how many ratings), says where its acorns come from, and its buttons fit on one line: smaller, your preference as its mark, and "FB Marketplace" for Facebook Marketplace (in the shop links you start with).
- **Deals on Today and Wishlist > Deals:** the best deals first (the biggest saving against the market value), across every console; pick one console, switch to your wishlist's games first, or show only new or sealed copies (as the listing's own title says). Before, Today showed only the wishlist's three highest, which for you were all PlayStation 3.
- **Your collection on Today** says unique games, and your goal is one small line ("84% of your 5,000-copy goal"); Statistics keeps the bar and the pace. The Collection page's tile says Unique games too.
- Today answers faster: game history and completion are kept for a few minutes.

## 0.51.0 (2026-10-05): a bar at the bottom on phones

### Changed

- **On a phone, a bar at the bottom** (D120): Today, Collection, Store Mode, Wishlist, and More for the menu, the way the mockup draws it. The menu button at the top still works too, and Today's own Scan a game button on phones gives way to the bar's Store Mode.

## 0.50.0 (2026-10-05): Store Mode's verdicts

### Changed

- **Store Mode answers as a verdict** (D119): the answer in large type on its color (green when you need it, a green tint when it's yours, gold to check, blue when it's on another console), with the one thing that matters most under it: its place on your wishlist, what yours is worth, or where you have it.
- **The game drawer's status tags:** HAVE IT ×2, TOP 100 · #1, WISHLIST #3 or MISSING at its top; with two copies or more, **List one for sale** under your copies.
- **The new squirrel everywhere:** the browser tab's icon and the phone home screen's are the brand kit's squirrel, on deep green.

## 0.49.0 (2026-10-05): a console's page, redesigned

### Changed

- **A console's page, as your mockup draws it** (D118): who made it, its generation and its launch in your region; its name large; how complete its catalog is as one bar in three parts (owned, missing, to review); its counts as tiles that open their tab; and how many games and copies you have, with their worth and its change over about a month.
- **The Top 100 as a board** of ten by ten: owned squares filled green, the rest dashed gold, a dot for RomM; a square opens its game, and the filters dim the others. Beside it, the **hunting list**: the games you don't have, best first, with where each one is. **List** shows the list with why each game matters, as before.
- **History:** the facts as tiles, and the launches and the end along a line.

## 0.48.0 (2026-10-05): Today, redesigned

### Changed

- **Today, as your mockup draws it** (D117): a greeting with what's waiting (deals below market, releases this week, questions for you); the game of the day with its box, its score as a ring and the points that count most, the price and shop buttons and "Another one" (it says which pick of the day it is); this week in game history beside it; the next seven days' releases on your consoles side by side, in their maker's color (blue PlayStation, green Xbox, orange Nintendo); deals by game, each listing's price against the market value as a bar, with All, Wishlist only and 25%+ off; a question from Review, answered right there; the last update, and the copies added here that PriceCharting doesn't have yet; the collection's pulse (copies, games and worth, your goal, copies added each year, copies by console); the biggest price changes; and the catalogs, Top 100 lists and sets closest to done.
- The game of the day on the Wishlist page is the same new card.
- The header's Store Mode is a green button with its name on a computer (still the camera on a phone), and your account shows its initial.

## 0.47.0 (2026-10-05): the new look

### Changed

- **The look from your brand kit** (D116, docs/design/redesign.md): a charcoal ground in dark mode (the header and menu a step darker, cards a step lighter than the page), the arcade green for what's yours and for going ahead (buttons with dark words on it), acorn gold for what's wanted, missing or to check, and the squirrel's brown. The squirrel holds an acorn now, and the wordmark is a little bolder. Light mode has the same colors on warm light neutrals, with darker shades wherever words are colored, so they stay readable. Silkscreen, a pixel typeface, is in for labels, scores and big numbers on the pages that come next.

## 0.46.0 (2026-10-05): games you own that your list lacks

### Added

- **Games you own that your list lacks come in** (D115, a setting, on): under your own list, Wikipedia and the other sources add only games released after the list; now they also bring in an older game they list when you own a copy of it, so the copy counts instead of waiting on Not in catalog. Nothing you don't own is added. Settings > Catalogs and matching turns it off.

## 0.45.2 (2026-10-04): fewer doubles still

### Fixed

- **A note in brackets or a bare edition** no longer keeps another region's release apart from a game the catalog has: "Grand Theft Auto: San Andreas" beside "Grand Theft Auto: San Andreas (GH only)", "Destiny: The Taken King - Legendary Edition" beside "Destiny: Taken King Legendary Edition".

### Changed

- Statistics' **Games** says it counts each game once, however many copies, as the Collection page does.

## 0.45.1 (2026-10-04): no doubles on Other regions

### Fixed

- **Other regions' releases no longer repeat a game the catalog has** under a title a few small words, punctuation or an edition apart ("The Walking Dead: The Final Season" beside "The Walking Dead: Final Season", "Mortal Shell: Enhanced Edition - Game of the Year Edition" beside "Mortal Shell: Enhanced Edition"): 13 such doubles left the owner's Other regions tabs. The same goes for a list you add whose games count once owned. Your own lists and Wikipedia match as before.

## 0.45.0 (2026-10-04): the PC library's pages together, Review under System

### Changed

- **The PC library's pages in one place** (D113): the menu's PC library opens to its pages, like Collection and Wishlist: the library, the **PC wishlist** (moved from under Wishlist; its old address leads to it) and **PC deals**, the PC wishlist's games on sale now (with PC game prices on; also **On sale now** on the PC wishlist). The PC deals email's button and the PC library's link to the PC wishlist led to a page that didn't exist; they open the PC wishlist now.
- **Review under System** (D113): one of System's pages now, at the top of them; the count of questions waiting shows beside System too, so it's seen with the menu folded.
- **A copy is a physical item** (D113): on Collection > Copies, a game's line counts its copies apart from the PC game ("1 copy, sealed, and on PC"; "2 copies, 1 sealed"), the column is **Copies and PC games**, and **More than one copy** is **More than once** (several copies, copies on several consoles, or a copy and the PC game).
- **RomM as an oval:** on Copies, playing a sealed game in RomM is an oval like the others, opening the game in RomM.

### Fixed

- **"Your collection on PriceCharting"** (Collection updates > Send to PriceCharting, beside the copies sold or removed here) opened a PriceCharting page that doesn't exist; it opens your collection there now. Found by the new monthly check of every outside address the app and its help point to.

## 0.44.0 (2026-10-04): games you have more than once

### Added

- **Duplicates under Copies:** the Collection page's Copies says in small type how many of them are duplicates: the second, third and further copies of the same item (two complete copies of a game, or a sealed one and an open one). The game itself still counts once among your games, so games plus duplicates make the copies, and copies match PriceCharting's Count. The number links to them: Collection > Copies > **Same item more than once**. Statistics' Copies says it too.

## 0.43.2 (2026-10-04): other names that tell games apart

### Fixed

- **An edition's name stays its game's:** 0.43.1 left out every other name two IGDB games share, so "Mother 2" stopped counting as EarthBound because "Mother 2: Perfect Edition" goes by it too. A name another game shares is kept now when that game is only an edition of it. A name in two alphabets ("Tomb Raider: Хроники", read as plain "Tomb Raider") is left out, so a Tomb Raider copy no longer counts as Tomb Raider Chronicles.

## 0.43.1 (2026-10-04): a copy counts only for its own game

### Fixed

- **A copy no longer counts for another game through a name IGDB gives both:** IGDB has a file name, "Game.exe", as another name of hundreds of games, and some names belong to two games. Taken as the games' other names, they made two games one, so a copy could count for a game you don't have: a Rune Factory: Guardians of Azuma copy counted as Marvel Cosmic Invasion through the cross-generation rule. Such names are left out now, from IGDB's data and from the catalogs' games (the other regions' games kept them; the next build drops them).

## 0.43.0 (2026-10-04): remakes beside their originals

### Changed

- **Remakes beside their originals in a series:** an opened series in release order (or missing first) puts each remake or remaster right after the game it remakes, marked "remake of ..." (a remaster of a remake: "a version of ..."), from IGDB's links between games; in a story order, a remake you didn't place takes its original's place. IGDB's links come with each console's next IGDB download (System > Tasks > Update IGDB data does it now).

## 0.42.0 (2026-10-04): publishers' lists as sources, box art in the deals emails

### Added

- **Web pages of publishers' releases as catalog sources:** an online list can now be a page with a table for each console, the console in the heading over it (Wikipedia's page of Super Rare Games' releases), or a table whose cells name each release's consoles on their lines, such as "105 (PS4)" (Wikipedia's list of Limited Run Games' releases): each console gets its games, each with its own date. Columns named "Date released", "Release date(s)" or "Platform(s)" are understood too.

### Changed

- **Box art in the deals emails:** the PC deals email shows each game's box art beside its price and badges, and a message about a deal on your wishlist's top games (PriceCharting's deal emails) comes as a card with the game's box art, its console and place on your wishlist, the price and a link to the listing.

### Not added

- **CheapShark as a third PC price source** (D112): its API is meant to answer a person's own searches, and its documentation warns that automated requests keeping a store of its prices meet rate limits, up to a permanent block. Checking the PC wishlist's prices on a schedule is that, so IsThereAnyDeal and GG.deals stay the sources.

## 0.41.0 (2026-10-04): your review, part 5: catalog sources you add

### Added

- **Catalog sources you add** (D111): Settings > Sources > Catalog sources > **Add a source** takes an online list (a CSV file's address, a Google sheet shared with anyone who has the link, or a web page with a table of games) or a CSV file, and shows what it found before anything changes: its games by console, regions, years, the columns it read, and consoles it doesn't know. Added, it's a source of its own in the order, at the bottom until you move it, so you can add several lists, each with its own place. A list with a Platform (or Console, or System) column covers several consoles; one without is for the console you choose. Its games count toward completion, or only once you own one, as other regions' releases do. Its details rename it, change how its games count, read an online list again or remove it (its games leave the catalogs; those you answered about stay). An online list is read again whenever catalogs are refreshed; one that can't be read keeps its games and says why.

### Changed

- "Switch" alone and "Xbox Series" are recognized as console names, in lists and elsewhere.

## 0.40.2 (2026-10-04): other regions' releases only add games

### Fixed

- **Other regions' releases no longer change the games already in a catalog:** IGDB's entry for a game your list or Wikipedia already has gave that game its names and its evidence of a physical release from any region, so 'not confirmed physical' games turned missing and some copies matched differently. The IGDB (other regions) source now only adds new games.

## 0.40.1 (2026-10-04): your lists keep their copies

### Fixed

- **A game on your list keeps its copy when IGDB names it differently:** with other regions' releases in, a copy whose title matched IGDB's name for a game went to that other-region entry, and the game on your list (matched by its edition or another name) turned missing: about 166 games on the region-free consoles. Another region's entry now takes only copies no other catalog game claims.

## 0.40.0 (2026-10-04): your review, part 5: other regions' releases

### Added

- **Other regions' releases in your catalogs** (D110): on a console that isn't region-locked (Settings > Platforms > Region-locked consoles; by default the Switch, PlayStation 3 to 5, Xbox One and Series, the Game Boys and the DS aren't), IGDB's PAL, Japanese and Asian physical releases that your other sources don't list join the catalog, at the bottom of the source order (Settings > Sources: "IGDB (other regions)", on for every install, yours included). Each counts once you own a copy, so your PAL Super Rare Games stop sitting in "Not in catalog"; one you don't own waits on the console's "Other regions" tab, neither missing nor recommended, and your percentages don't drop. A region-locked console keeps other regions apart, as before (the Super Famicom beside the Super Nintendo). Add-ons, bundles and download-only games stay out. Needs IGDB.

## 0.39.0 (2026-10-04): your review, part 4: more places to shop

### Added

- **More places to shop, in groups:** 18 shop links to start with (Settings > Interface > Shop links, up to 40): used marketplaces (eBay, Mercari, Facebook Marketplace, OfferUp), game stores (eStarland, DKOldies for older consoles, GameStop), new games (Amazon, Best Buy, Walmart, Target for current consoles, Deku Deals for Switch), imports and PAL (Play-Asia, Solaris Japan), limited releases (Limited Run Games, Super Rare Games) and off the beaten path (Whatnot, ZenMarket for Japanese auctions). A link's fourth part names its group. In a game's drawer they fold under "Shop for it", by group; lists, Store Mode, the game of the day, a shared wishlist and a game check show the first three. An install that changed its shop links keeps its own.
- **GG.deals prices, beside IsThereAnyDeal's** (Settings > Sources > GG.deals, with your free key): its best price now and lowest ever for the PC wishlist's Steam games, in retail stores and key shops, read with the PC prices check. "Which prices come first" picks the source the PC wishlist shows where both have one; the other fills in. GG.deals is credited with a link wherever its prices show, as its terms ask. Deal messages still come from IsThereAnyDeal's prices.
- **The PC library's views are tabs**, as on a console's page: every PC game, on PC and a console, only on PC, and play it on PC, keep it sealed.
- **Play it on PC, keep it sealed** (PC library, the view that was "Sealed on a console, not on PC"): each game you keep sealed on a console and don't own on PC shows its PC version from the PC wishlist, with today's price, how much off and whether it's the lowest ever (with PC game prices on), so you can buy it on PC, play it there and keep the box sealed. A price drop already sends a message.
- **Nicer emails:** every email has Squirrelcade's look (the wordmark on forest green, the message on a white card, an Open Squirrelcade button), and the sender shows as Squirrelcade (the install's name) rather than the bare address. The PC deals email lists each game on its own row: its price and store, a badge for how much off and one for its lowest ever, and a link to the deal.

## 0.38.0 (2026-10-04): your review, part 3: your series, story order

### Added

- **Set up your series** (Sets > Series > Set up): choose which series show, with a check box for each, a search, and all or none; and add series of your own, each a name and the words its games' titles have ("Yakuza" with "Yakuza, Like a Dragon"). Your own series come from your consoles' catalogs, show with the others marked "Yours", and are listed whatever you own of them. Both are settings too (Settings > Collection > Series).
- **Story order:** an opened series can have its story's order ("Set its story order": move each game up or down, Yakuza 0 first and a remake right after its original). Set, the series opens in story order, each game's versions on different consoles together by release year; "Remove the story order" goes back to release order.

## 0.37.0 (2026-10-04): your review, part 2: one home for each service, email in one place, cross-generation games

### Added

- **Cross-generation games count for both consoles** (D108; Settings > Catalogs and matching, on by default): a game you have on one console counts on the console before or after it in its family when the two came out within two years of each other (a setting). Silksong on Switch 2 covers its Switch version, and the same goes for PlayStation 4 and 5, Xbox One and Series X|S, and the generations before them. The game shows where you have it ("Other generation"). Off, each version counts only on its own console.
- **Series show what you have on PC** (Sets > Series): after the green part of a series' bar, a blue part counts its games you don't have on a console but do have on PC (the PC library), with "+N on PC"; an opened series says which ones.
- **An opened series has an order of your choosing:** release year (the default), missing first, or A to Z, remembered on that device. Story order (Yakuza 0 before Yakuza 1) is still to come.

### Changed

- **One home for each service** (D106): every outside service has one card on Settings > Sources with its switch, its steps, its keys and its test together, whether it's on or off, so there's no more "turn it on in Features first". Settings > Features keeps the same switches, each with a link to its card and no key boxes. The PC library is set up on its own page (Settings > PC library) and the email account on Settings > Email. A service's task on System > Tasks links to its card, and so does the page of a part that's off.
- **Step-by-step setup, with links:** each service's card has "Set it up, step by step", folded until you open it: numbered steps, every outside page linked, with a web search for when a page moves. The steps for notifications and email providers fold the same way.
- **Email in one place** (D107): the new Settings > Email holds your email account once (provider, address, app password) and one test that checks sending and reading. Under it are switches for what uses it: notifications by email, collection updates from PriceCharting's export emails, and PriceCharting's deal emails. Your settings carried over as they were; a different mailbox for exports stays under Show advanced.
- "Find a setting" goes to a part's card even while the part is off.
- **Review in plain words:** Review's "Marked in the catalog" tab and each console's "Needs review" tab say what they ask and what each answer does, and the old system's reasons get a line in plain words.
- **Calmer tasks** (D109): the frequent checks (the watched folder, your email, reminders, the game of the day, the health check) still look as often, so a new export shows up within minutes, but a look that finds nothing stays out of the history; System > Tasks says when each last looked. How often achievements are read is now a setting (Settings > Tasks > "Read achievements every", once a day by default).
- **A list can mark a game as not confirmed:** a row of your own list whose status is Unconfirmed (or "not confirmed") waits for evidence of a physical release, as any unconfirmed game does, instead of counting at once.

## 0.36.0 (2026-10-04): your review, part 1: password managers, alerts once, backups in days

### Fixed

- **Password managers leave Squirrelcade's boxes alone** (D104): LastPass took any page with a key box for a sign-in. It filled your name into the game search, put a password into a key box on Settings > Sources (the "1 unsaved change" nobody made), and showed its button on dropdowns. Every box is now off-limits to password managers, except the sign-in, first-account and password boxes, which they still fill. Nothing was saved from those fills unless Save was clicked.
- **A failing task alerts once** (D105): every failed run sent an alert, so a broken email check alerted every half hour. Now it alerts when a task starts failing, at most once a day while it keeps failing, and once when it works again.
- **"Write why it matters" lines up** under each game on a console's Top 100: it moved around with the length of the developers' names. The same fix holds for every link that works as a button.

### Changed

- **Backups are counted in days** (D103): Settings > Tasks > "Back up the database every", from 1 to 30 days. New installs back up weekly; an install's schedule carries over (every 24 hours becomes every day). "Backups to keep" still counts backups, so weekly with 14 kept reaches back about three months, and the warning about an old backup follows the schedule (it shows a day past it).
- **A check mark beside a saved key:** every key, token and password box in Settings shows a big check mark next to its name when one is saved, and the box still says "Saved".
- **Games and copies, explained** on Collection: Games counts each game once, however many copies; Copies counts every copy, as PriceCharting does.

## 0.35.3 (2026-10-01): Squirrelcade's own GitHub organization

### Changed

- **The repository and the image moved to the squirrelcade organization:** github.com/squirrelcade/squirrelcade and ghcr.io/squirrelcade/squirrelcade (the old addresses forward to the repository). An install that pulls the image by its old name changes the image line of its compose file once: the update checker can't follow a new name.
- **No purple left from the old look:** the badges and charts that were still purple take the new look's colors. Sealed copies, a console's Top 100 rank and the Condition chart are in the squirrel's brown (a color from the logo); "Not out yet" and a copy moved to another title in blue; a Game-Key Card, "Need it if physical" deals and "On the shelf" in cyan; the Genres chart in pink; a console's completion bar in forest green.
- The Pushover icon in docs/brand is now 128 × 128 pixels on a transparent background (pushover-128.png), the size Pushover asks for.

## 0.35.2 (2026-10-01): the header fits a phone

### Fixed

- **The header stays one line on a phone:** the name Squirrelcade is longer than the old one, so on an iPhone's width the header broke onto a second line, with the squirrel hanging over its green edge. Now the name gets a little smaller where room is short, and the narrowest phones show the squirrel alone.

## 0.35.1 (2026-10-01): the new logo at once, and only Squirrelcade's names

### Fixed

- **The new logo at once:** after 0.35.0 a browser could keep showing the old controller icon in the header and on the sign-in page, because the copy of the files kept for opening with no signal answered before the server did. The squirrel is now part of the page itself; the icons and the manifest come fresh whenever there's a connection (the kept copy only without one); and that copy is renewed when any file changes, its name or what's in it.
- **What you type in a copy's window stays typed** (where it is, the asking price, a note): a refresh of the game's drawer could empty the window in Safari before it was saved.
- **Long folder paths wrap on a phone** (Collection updates' watched folder, System > Backups' folders): a long one pushed the page sideways.

### Changed

- **Only Squirrelcade's names** (D102): the sign-in cookie (everyone signs in once more), the calendar file's event ids (a calendar that imported the coming releases sees each one replaced once), what the browser keeps (the copy for no signal, recent games, the views you chose), the image (ghcr.io/zebshine/squirrelcade) and the repository (github.com/Zebshine/squirrelcade).
- **The names from before 0.35.0 are no longer read.** An install from then renames its files before updating: the database gamefolio.db to squirrelcade.db, its backups gamefolio-... to squirrelcade-..., GAMEFOLIO_ variables to SQUIRRELCADE_, and a settings file's format to "squirrelcade-settings" (the one such install was moved on 2026-10-01).
- `scripts/make-icons.mjs` draws every logo file from the squirrel's grid (it still drew the controller).

## 0.35.0 (2026-10-01): Gamefolio is now Squirrelcade

### Changed

- **A new name: Squirrelcade** (D99). Another app was already called Gamefolio, so before going public this one got a name of its own: a squirrel stashes for winter, and "-cade" is for the arcade. Everything you see says Squirrelcade: the pages, Help, the messages it sends, the files you download and the AI-assisted setup prompt.
- **A new look** (D100, D101): the pixel squirrel hugging its acorn is the icon everywhere (the browser tab, your phone's home screen, the header, the sign-in page), and the colors are forest green with the squirrel's orange. Headings and the name are set in Fredoka, a rounded typeface Squirrelcade serves itself (nothing is fetched from elsewhere). On a phone, add it to your home screen again to get the new icon.
- **Nothing to do on an install from before:** your collection, settings, sign-in and backups stay as they are. The database keeps its file name (gamefolio.db) where it already exists, backups named gamefolio-... are listed, kept and restored like the new squirrelcade-... ones, settings files exported as Gamefolio still import, and the environment variables still work under their old names (GAMEFOLIO_*) beside the new ones (SQUIRRELCADE_*). What your phone keeps for Store Mode with no signal, including purchases waiting to be sent, stays too.

## 0.34.1 (2026-09-30): wrong barcode links undone, whole backups, and directions that match the menus

### Fixed

- **A barcode linked to the wrong game can be unlinked:** nothing in the app could undo a mis-tap on **This is it**, so Store Mode kept naming the wrong game for that barcode. Store Mode now has **Not this game?** under a barcode linked before, and Scan my shelf has **Undo** beside each game linked on the visit and **Not this game?** on one Already known. A barcode saved before with the zeros some phones add in front is replaced by a new link rather than left beside it, and an export's barcode never takes the place of one you linked, in either form.
- **Each backup a file whole by itself:** 0.34.0's check opened each new backup in a way that left two small files beside it ("-shm" and "-wal"), two more every day and never cleared. A backup is now one file that needs nothing beside it (copy it anywhere), and checking it leaves nothing behind.
- **IGDB's steps, as IGDB gives them:** Help, the IGDB setting and the AI-assisted setup prompt now say what IGDB's own instructions do: a Twitch account with two-factor sign-in, and the application's client type **Confidential** (a Public one has no client secret, so the keys couldn't be made). The welcome guide already said so.
- **Directions to the wishlist's settings:** Help's Sharing page and the welcome guide sent you to "Settings > Wishlist", which isn't in the Settings menu. Those settings are on **Wishlist > Scoring**.
- **Two settings pages by their names in the menu:** "Settings > Catalogs" is now written **Settings > Catalogs and matching**, and "Settings > Storage" **Settings > Storage and backups**, in Help, the install guide, the AI prompt and the app's own hints and messages.
- **A test keeps these directions right:** it checks every "Settings > page > section" in Help, the install guide, the AI prompt, the README and the settings' own descriptions against the pages and sections the app has.

## 0.34.0 (2026-09-30): backups checked

### Added

- **Every backup is checked** (D98): a new backup counts only once SQLite's own check says it's sound (about a second for a collection of thousands). One that fails is set aside (never listed, never restored), the older ones are kept rather than pruned for it, and the backup task fails, so you get the problem message. Its copy in the second backup folder must come out whole too (a share that filled up or dropped mid-copy leaves a short file).

## 0.33.1 (2026-09-30): no zooming into fields on an iPhone

### Fixed

- **On an iPhone, tapping a field zoomed the page in** (and left it zoomed): Safari does that for any field whose text is smaller than 16px, as most of Gamefolio's were (Settings, a copy's window, the drawer, what you paid...). On a touch screen, every field's text is now at least 16px. Store Mode's search was already big enough.
- Scan my shelf leads with a full-width **Scan a game**, the typed barcode below it.
- Sales' three totals (this month, this year, every sale) sit side by side on a phone too, instead of a screenful of cards.

## 0.33.0 (2026-09-30): scan my shelf

### Added

- **Scan my shelf** (D97; Store Mode > Scan my shelf): teach Gamefolio your own games' barcodes, at home at an easy pace. Choose the console on the shelf, scan a game (or type its barcode): one Gamefolio knows says so at once; for a new one, a few letters of its title find it among your games on that console, and "This is it" saves it. Each console shows how many of its games have their barcode. Store Mode then knows your games at once in a store, even with no signal, and never asks the barcode service about them: this page never asks it either. The first of the next steps in GitHub issue 1 (naming barcodes without depending on an outside service).

## 0.32.1 (2026-09-30): the welcome guide points to AI-assisted setup

### Added

- **The welcome guide points to AI-assisted setup:** after its five steps, it says an AI you use can take you through connecting everything else, with a link to **AI-assisted setup**: from the first visit, as the owner imagined it.

## 0.32.0 (2026-09-30): what you paid, right in the store

### Added

- **What you paid, in Store Mode** (D96): right after **I bought it**, the game's row says **Bought here, not on PriceCharting yet**, with **undo** and **what you paid?**, which takes the price there and then, saved on the copy (the list of copies added here has it too, for later). Sales then knows what each sale made over its cost, and Improve your collection has one fewer copy to ask about.

## 0.31.2 (2026-09-30): ready by the time you look, and the Super Famicom's achievements

### Fixed

- **Right after a copy changes** (I bought it, Add a copy, a sale), Gamefolio works out the wishlist again in the background, while your phone shows the change, so the next search or page finds it ready (on the server's data: 0.05 s instead of 1.6).
- **RetroAchievements on the Super Famicom** (and the other regions' consoles of their own: the Famicom, the PC Engine, the Japanese and PAL Mega Drive, the Nintendo 64 (Japan)...): a game RetroAchievements lists as "SNES/Super Famicom" went on the Super Nintendo only, so a Super Famicom copy's drawer never showed its progress. It now goes on the console you have the copy on, as Xbox's and PlayStation's do.

## 0.31.1 (2026-09-30): a search right after I bought it, fast again

### Fixed

- **Store Mode right after "I bought it"**: since copies became Gamefolio's own (0.19.0), any copy added or changed made every console's catalog count again, so the next search took about 11 seconds on a collection of 4,000 copies and 26 consoles. Now only that console counts again, the counting itself is about four times faster, and your tastes (for the wishlist) are learned again after an update or once an hour rather than after every copy: the search takes a second or two. The first page after Gamefolio starts waits about 3 seconds instead of 11, and each console keeps only its latest results (every change used to leave the old ones in memory). What counts as owned is the same as before, game for game.

## 0.31.0 (2026-09-30): settings an AI can write

AI-assisted setup, one step further: the AI can set Gamefolio up itself, by writing the settings, and you load them.

### Added

- **A settings file from your AI** (D95): the setup prompt tells the AI how to write the settings you chose into a file (never a password, key or token), and you load it with **Settings > Import**. The prompt with every guide ends with every setting's key, what it takes and its default, so the AI writes only settings Gamefolio has.
- **Settings > Import shows what a file changes** before it's applied: each setting, its value before and after (a password or key only as "replaced"), and any name in the file that isn't a setting.
- The Unraid template has the optional Playnite and second backup folders, and the README's list of what Gamefolio does covers 0.14 to 0.31.

## 0.30.0 (2026-09-30): one in, one out

For the owner's plan to hold the collection at its goal, then play a game and sell it.

### Added

- **One in, one out** (D94): with a goal set (Settings > Collection > Your goal), a copy that puts the collection at or over it (I bought it, in Store Mode or a game's drawer, or Add a copy) says so as it's added, and that Collection > Sales has what to sell.

### Fixed

- The PC library's Steam achievements filter shows its whole choice ("With Steam achievements").

## 0.29.0 (2026-09-30): AI-assisted setup

The owner's idea: setting up everything Gamefolio connects to is the hard part for anyone installing it, so let their own AI take them through it.

### Added

- **AI-assisted setup** (D93), first in Help: a prompt to paste into the AI you use (Claude, ChatGPT, Gemini, Grok...), or to attach as a file. The AI interviews you first (your server, your collection, your phone, the services you use or would install), writes a plan, then takes you through it one step at a time, checking each part with its test. The prompt is made for your Gamefolio: what's set up already (the version, the collection, which parts are on and whether they work, messages, sign-in, backups, what needs attention) and a link to each setting on it. It never includes passwords, keys or tokens, and it tells the AI never to ask for one: you type each into Gamefolio yourself. **Download it with every guide** puts the prompt and all the guides in one file. Before Gamefolio is installed, the same prompt is in the repository (docs/ai/setup-prompt.md), and the AI starts with the install.
- The setup checklist (System > Status, and Today while it's unfinished) links to it.
- A link to an advanced setting (in the prompt, say) shows the advanced settings, instead of landing where the setting is hidden.

### Fixed

- **Copy buttons on plain http://** (the selling helper's listing, the list for PriceCharting's importer, invite and share links, the API key): browsers let a page use the clipboard only over HTTPS (or on the server itself), so at home over http:// they did nothing. They now copy there too, and say so if a browser still won't.
- Store Mode's camera, on a page that isn't HTTPS, says what would make it work for any install (Tailscale, a tunnel or a reverse proxy), instead of naming the owner's own Cloudflare address.

## 0.28.0 (2026-09-30): Steam achievements

The last of the achievements step, the owner's request.

### Added

- **Steam achievements** (D92): Settings > Features > Steam achievements reads your achievements through Steam's own Web API, with a free key and your Steam profile (its address, custom name or ID). In the PC library, each Steam game shows its achievements beside it (34/50, or All with a trophy), and a filter shows the games completed on Steam, or with any achievement. The first read asks about each game you've played; after that, once a day, only about the games played since. Your profile's game details must be public, and the Test button says if they aren't. Viewers see them when Settings > Security shares what you played with them, as with the consoles' achievements.
- **Checked against bad input**: each of the server's 205 routes is tested with wrong ids, queries and bodies, and must answer with what was wrong, never fail.

## 0.27.0 (2026-09-30): services and tools, in Help

### Added

- **Help › Services and tools** (D91, the owner's request): every outside service, program and tool Gamefolio works with or recommends, in one place, each linked to its own site or official project. For each: what it does for you, what you need (an account, a key, a drive), what it costs, and where it's set up in Gamefolio. It covers your collection's sources, game information, barcodes, what you play, selling, ripping, messages, running and reaching Gamefolio, and programs that read it. Optional parts and Settings › Features point to it. A test fails when a new optional part, a way to send messages or a barcode service has no entry, so the page keeps up.

## 0.26.0 (2026-09-30): ripped, where a PC can rip

### Changed

- **Ripped** (D90, the owner's request) is offered, to start with, on the consoles whose discs a PC can rip in full. That's a Blu-ray drive flashed with [OmniDrive](https://github.com/RibShark/OmniDrive) (an ASUS BW-16D1HT, or one of several LG drives) and [redumper](https://github.com/superg/redumper), Redump's dumper. It covers PlayStation 1 to 5, Xbox, Xbox 360, Xbox One, Series X, GameCube, Wii, Wii U, Sega CD, Saturn and 3DO. PSP and Dreamcast are left out: their discs need their own console. Settings > Collection > Consoles whose games you rip still takes any console: with a cartridge reader, add its consoles, and a listing then says "The cartridge was read in full". Selling your games (in Help) says how to rip.

## 0.25.0 (2026-09-29): sell while it's worth more

### Added

- **Worth more lately** (D89): Collection > Sales' **Ready to sell?** also lists the copies whose value rose the most since about a year ago (or since the first price Gamefolio kept, when that's more recent), with how much and since when ("up $12.50 (+25%) since 9/1/2026"), to sell while the price is up. Keepers and copies already for sale are left out, as on the other lists.

## 0.24.0 (2026-09-29): Xbox achievements and PlayStation trophies

The next step of the hub: where you play, beside what you own.

### Added

- **Xbox achievements** (D88): Settings > Features > Xbox achievements reads your achievements every day through OpenXBL, with a free key you make at xbl.io by signing in with your Microsoft account. Under Played, each game's drawer shows how many achievements you have, the gamerscore, how far you are and when you last played. A game on several consoles (Smart Delivery) goes on the one you own a copy on.
- **PlayStation trophies**: the same for PS3, PS4, PS5 and Vita, with the platinum. It signs in with a token you copy from your browser, which lasts about two months (Settings says until when). It's unofficial: it uses the PlayStation App's API, through psn-api.
- Both can mark the games you completed as **Completed** in What you played, when they have no status of yours. Completed games then show on Sales' **Ready to sell?**.

### Fixed

- **Links to a setting land on it**: Go to Settings › Features and Find a setting scroll to the setting even when the settings take a moment to load (before, the page stayed at its top).

## 0.23.0 (2026-09-29): a goal for your collection

### Added

- **Your goal** (D87, for the owner's plan to hold at about 5,000): Settings > Collection > Your goal takes how many copies (or games) you mean to have. Today and Statistics show how far you are, the change over the last 12 months (copies that came, by the day bought, less the ones that left) and when you'd get there at that pace ("about May 2027"). Once you're there, they show how many are over it, with a link to what to sell.

### Fixed

- **A copy's place, tags and sale kept as typed:** in a copy's window, where it is, its tags and whether it's for sale could be typed before the saved ones had come, and then were overwritten by them (on a slow connection, a place typed at once was lost). Those fields now wait for the saved ones.
- A dialog opened to type something (a share link's name, why a game matters, a copy's price paid) starts with the cursor in that field: typed at once, the first letters could go to the dialog's close button, which took the focus a moment later.
- The words of the messages in the corner ("IGDB: ...") were a gray too faint to read easily on their card, in both themes; they're the readable gray of the rest of the app now.

## 0.22.0 (2026-09-29): selling your games

For the owner's plan: play a game, then sell it for enough for a lunch.

### Added

- **Ready to sell** (D86, the owner's idea): a copy's listing for **eBay** or **Mercari**, written from what Gamefolio knows about it. The title has up to 80 characters, with its condition in buyers' words ("CIB Complete", "Disc Only", "New Sealed") and "Tested" when it works. The description says what comes with it, when it was tested and ripped, your note for buyers and the end you give every listing. eBay's item specifics include the UPC when a barcode was scanned. Each part has a Copy button, and there's the marketplace's condition. Its price: PriceCharting's value, your asking price (**Mark it for sale**) and what a sale leaves you after the marketplace's fees and shipping, with the game's sold listings a click away. Its photos: the ones taken, the standard ones still to take, and **Download the photos** in a zip named by place. It opens from a game's drawer, a copy's window, For sale and Sales. Nothing is posted: you copy it into the marketplace's form.
- **Ripped** (the owner's idea, for PS3 and Xbox 360 above all): on the consoles whose games you rip (Settings > Collection > Your copies; the disc consoles by default), a copy's window records a full read of its disc (**Read fully**, **Read with errors** or **Couldn't be read**), shown as a badge of its own. A full read puts "The disc was read in full and verified without errors" in the listing.
- **Collection > Sales**: this month's, this year's and every sale's money after fees and shipping, in meals too (15.00 a meal, a setting), and what they made over what the copies cost. **Ready to sell?** suggests games you've finished and extra copies of games you own twice (never a keeper: tag a copy "Keeper"). Each sale has **take back**, and **Download** gives them all.
- Settings > Collection > Selling: the fees, shipping, a meal's price, the keeper tag, the end of every listing, and your country's eBay. A new help page, Selling your games.

### Changed

- **Sold** in a copy's window asks what it sold for, where and when, so the sale counts on Sales. **Take it out without a sale** works as before.

## 0.21.0 (2026-09-29): tests, standard photos, estimates, and Improve your collection

### Added

- **Tested** (D84, the owner's idea): a copy's window records a test (**It works**, **Works, with problems**, **Doesn't work**, and a note), each kept with its day and time; the drawer shows the last one and records **tested: it works** in a tap; the Collection page shows it with the copy.
- **Standard photos** by what a copy has and what its console plays games from: a disc game complete in its box has Box front, Box back, Inside, Disc front and Disc back; a sealed copy only its box; a loose cartridge its front and back (Card for Switch, DS, 3DS and Vita). Each is a button in the copy's window (the phone's camera), and the photo takes that place. The names are settings (Settings > Collection > Your copies).
- **Estimated prices** (D85), for a copy whose price you don't know: a field of its own in the copy's window, empty unless you fill it in (Gamefolio estimates nothing on its own). **Suggest** proposes one (with its box, the console's usual price for a new game; without, half of it), to keep or change. Shown in grey in the drawer and on the Collection page, and added up beside what you paid on Statistics; never a price paid, never in a download or sent to PriceCharting. The usual prices (US by default), the share, and the Suggest switch are in Settings > Collection > Suggested estimates.
- **Collection > Improve**: what copies are missing (a price paid or your estimate, the day bought, a standard photo, a test, where it's kept), by tab and console, filled in one copy at a time with **Next copy**. What counts is a setting; **Test a copy again after** brings old tests back onto the list.

### Changed

- A price paid of 0 (how PriceCharting writes one it wasn't given) shows as not known in a copy's window.

## 0.20.0 (2026-09-29): add games in Gamefolio, and send them to PriceCharting

### Added

- **Add a copy** (D83): a game's drawer adds a copy of it (a second copy, or a game no export has), with its condition, what you paid, when, and a note. It counts at once.
- **Change a copy:** under each copy, its condition, price paid, day bought and notes, for any copy (one from PriceCharting too), and **Sold** or **Remove**. What you change stays yours: no export overwrites it, and the export still finds the copy.
- **Send to PriceCharting** (Collection updates): the copies added in Gamefolio as lines for PriceCharting's importer, with **Copy the list**, **Open PriceCharting's importer** and **I've added them there**. The next export brings each one's value to the same copy (no second one), keeping what you paid. Copies sold or removed here that PriceCharting still lists are there too, to remove on PriceCharting; the export doesn't bring them back.

### Changed

- **I bought it** (Store Mode and a game's drawer) adds a real copy, bought today, in the condition set in Settings > Collection > Adding copies (complete in box unless you change it), instead of marking the game owned until an export had it. Store Mode's list under the answers is the copies added here that aren't on PriceCharting yet, each with undo; bought without a connection, it's added once the connection is back. Games marked bought before this version become such copies at the first start.

## 0.19.0 (2026-09-29): Gamefolio keeps your collection

The first step toward Gamefolio as the hub of your collecting, with the other services around it.

### Changed

- **Every copy you own is a record of its own in Gamefolio** (D81), and a collection update (PriceCharting's export, your spreadsheet, another app's export) updates those copies instead of replacing the collection. Two copies of the same game in the same condition are two copies now, each with its own place, tags, loans and photos.
- **A copy an update no longer has waits on Review** (D82), still counted, until you say: **I still have it** (it's your own copy from then on, and no export removes it), **Sold**, or **Gone**. They're on Review > Copies, counted on the Review menu; the Collection page and the game's drawer mark them; each update's report says how many copies it matched, added or left waiting. To have them leave with the update as before: Settings > Collection > Safety > A copy the next update no longer has.
- **A spreadsheet beside PriceCharting:** your own list (or another app's export) adds the games PriceCharting doesn't have and doesn't double the ones it has; a later PriceCharting export takes over the spreadsheet's copy of the same game, with its prices.
- The Collection page lists each copy on its own row (no Qty column), and Statistics' most valuable copies list a game in a condition once.

### For existing installs

- At the first start, the current collection becomes Gamefolio's copies, with the same totals: a row of 2 copies becomes 2 copies, and the details, loans and photos you kept for a game in a condition stay with its first copy. The database is copied first, as before every update.

## 0.18.0 (2026-09-29): RetroAchievements

### Added

- **RetroAchievements** (D80, from the ideas list): Settings > Features > RetroAchievements, with your username and its free web API key, reads your progress every day: each game's drawer shows your award and achievements ("Mastered · 72 of 72 achievements"), linked to the game there. Games are matched by console (RetroAchievements' names, "SNES/Super Famicom", "Genesis/Mega Drive"...) and title ("Legend of Zelda, The - A Link to the Past" is The Legend of Zelda: A Link to the Past); hacks, homebrew and subsets are left out. Optionally (Settings > Sources > RetroAchievements > In What you played), games you've beaten are marked Beaten and mastered ones Completed, when they have no status of your own.

## 0.17.0 (2026-09-29): an upgrade list

### Added

- **Collection > Upgrades** (D79, from the ideas list): the games whose best copy isn't complete (loose, or without its box or its manual), the ones you like best first: your rating, then IGDB's, then what your copy is worth. Each has **Price on PriceCharting** (the game's own page for a PriceCharting export's copy, with what a complete copy costs). Filters for what's missing and the games you rated. Viewers see it too, as gift ideas, without your ratings unless you share what you played.

## 0.16.0 (2026-09-29): a second barcode service

### Added

- **UPC Database** (upcdatabase.org) as a second barcode service (D78, the owner's find): Settings > Sources > Barcodes chooses UPCitemdb, UPC Database (with a free account's key), or UPCitemdb then UPC Database for barcodes UPCitemdb doesn't know (and on its own once UPCitemdb's lookups are used up for today). A barcode UPCitemdb didn't know before is asked of UPC Database once it's chosen; each kept name notes which service gave it, and the log says which answered. A key UPC Database doesn't take is said as such, with where to change it.

## 0.15.0 (2026-09-29): other apps' exports, as they come

### Added

- **Exports from other collection apps** (D77): CLZ Games, GAMEYE and VGCollect exports go in as they come, on Collection updates. Their console names become Gamefolio's ("Super Nintendo (SNES)", "SNES", "Microsoft Xbox", "Nintendo 64 [EU]" with its region tag), only the games you own come in (no wish list, sold or on-order rows, no systems or accessories), and their columns are read by their own names (GAMEYE's Ownership, Your price and Created at; CLZ's Collection Status and Completeness; VGCollect's Cart, Box and Manual marks, its price as what you paid). The report says how many rows were left out and why.
- **Barcodes from an export:** a file with a Barcode (UPC, EAN) column, such as CLZ's, gives Store Mode those games' barcodes: scanned, they answer at once, with no barcode service. A barcode you linked by hand keeps its game.

### Changed

- **Consoles by their common names:** a spreadsheet's console written another common way ("SNES", "PS4", "Game Boy Advance") becomes PriceCharting's name for it instead of a console of its own, and a CSV separated by semicolons or tabs is read too. Dates written day first (25/04/2022) are read that way when the file writes them so.

## 0.14.0 (2026-09-29): barcodes remembered, and paced

### Changed

- **Every barcode name is kept for good** (D76): what the barcode service calls a barcode is saved in Gamefolio's database, not for a day in memory, so each game costs one of its lookups, ever, for everyone who scans it (the family check too), past a restart, and even with the service turned off later. A code it didn't know is asked about again after a week. A barcode you link to a game still wins.
- **Scanning fast in a store no longer fails:** UPCitemdb's free use takes 6 lookups a minute (and 100 a day). Gamefolio never asks faster: a new barcode over the limit waits its turn and is looked up in the background, and Store Mode (and the family check) says so, counts down and asks again by itself. When the service itself asks to slow down, Gamefolio waits; when today's lookups are used up, it stops asking until they come back.
- **Lookups left today:** under a new barcode's answer, Store Mode shows how many lookups the service has left today (its own count), in bold once 10 or fewer are left, with when more come.

## 0.13.1 (2026-09-29): what's new, in better words

### Changed

- **Collection updates from your email** says when it uses your email notifications' account (its own fields left empty), with the address and server: nothing to type twice. Its fields and their "Not set" looked like they needed the app password again.
- **What's new's short view** (after an update that skipped several versions) says what each change is: a bold lead-in only when it labels the line, else the line's first sentence without its asides, shortened at a comma or between words. Before, a bold word in the middle of a line ("recommended") or a file name could stand for the whole change, and long lines were cut mid-word.

## 0.13.0 (2026-09-29): each console's value over time

### Added

- **Value by platform over time** (Collection > Statistics, D75): each console's value at every collection update, for the 12 most valuable: a small line, the value now and the change since the first update, in green or red. Each applied update now keeps its platforms' totals with it, so they outlive the pruning of old updates' rows; an existing install fills them in at start-up from the updates it still keeps (usually the last few). `GET /api/v1/collection/history` gives them with each update (`platforms`).

### Also

- The setup guide (docs/guide) has pictures: eleven screenshots from a new install with a made-up collection, retaken by `scripts/guide-shots.mjs`. docs/BETA.md lists tonight's features for testers and what the browser keeps for offline use, and GitHub issue templates ask testers what they did, what happened, the version and where it runs.

## 0.12.3 (2026-09-29): a setup checklist that shows

### Fixed

- **System > Status's setup checklist** never showed on a new install: it waited for the PC library's and IGDB's pages, which answer only while those parts are on (the PC library starts off). It now shows either way, with a part that's off pointing to Settings > Features.

### Changed

- **Today** lists the setup steps first while a new install still has essential ones left (the collection, its catalogs, the first backup), for the owner only.
- **PC game sale messages** name the first 10 games (the PC wishlist's order) and count the rest. A first price check can find dozens of games on sale, and one message listing them all was cut off partway.
- **Barcodes the barcode service doesn't know** are noted in the log (System > Logs), as the ones it names already were, so a scan that finds nothing can be looked into.

## 0.12.2 (2026-09-29): scans that spare the barcode service

### Changed

- **A barcode scanned again** (twice in a store, or by family on the phone check) no longer asks the barcode service again: what it said is kept for a day (an hour for a code it didn't know). UPCitemdb's free use allows about 100 lookups a day, and a store trip can use a lot of them.

## 0.12.1 (2026-09-29): what's new, in a few words

### Changed

- **What's new** after an update that skipped several versions (a browser away for a while) lists each version's changes in a few words first, with **Show all the details** for the rest, instead of every paragraph at once.
- **Groundwork for ARM** (a Raspberry Pi, ARM NAS models): the image's JavaScript and its Playnite reader are built on the builder's own processor for the image's, and a hand-started workflow ("Try an ARM image") builds and starts an ARM image without publishing it. Published images stay Intel/AMD until that's checked.

## 0.12.0 (2026-09-29): Gamefolio opens with no signal at all

### Added

- **Opening with no connection** (D73): Store Mode already answered from the phone's copy when Gamefolio couldn't be reached, but only while the page was open; a phone that had closed the tab, in a store with no signal, couldn't open Gamefolio at all. Now its own files stay on the phone after a visit with a connection (a service worker keeps the page and the build's files, never the API's answers), and with no connection it opens with the last sign-in on that phone, saying only Store Mode works until Gamefolio answers again. Only while Store Mode's copy is on the phone (signing out removes both), and only with Settings > Interface > "Answer without a connection" on (off removes the files too). After an update, the first visit with a connection swaps in the new files.

### Fixed

- With no connection, the sign-in check waited for one instead of failing, so a page could stay on its spinner.

## 0.11.1 (2026-09-29): steadier email, and notes for going public

### Fixed

- **No burst of deal messages** when a mailbox is first connected: its first look reads a week of PriceCharting's deal emails, and a message now goes out only for deals from the last 24 hours (older listings have usually sold).
- The mailbox search leaves out a sender or subject left empty in Settings, instead of searching for nothing.

### Added

- **A license for the shipped histories** (`apps/server/data/NOTICE.md`): the console histories and "why it matters" texts that ship with Gamefolio were drafted from Wikipedia, so they're shared under its license (CC BY-SA 4.0), apart from the code (AGPL-3.0); the README credits say so.
- **A design for adding games in Gamefolio itself** (`docs/design/adding-games.md`): to discuss; the roadmap's biggest item.
- Tests for downloading an export (an expired link, a moved one, one too large) and for what the email check says when the mail server can't be found or reached.

## 0.11.0 (2026-09-29): Today

### Added

- **Today** (at the top of the menu; Settings > Interface > Start page can open it first): what matters today on one screen, built for a phone as much as a computer: the game of the day, the three best new deals on games you don't have, what comes out in the next 7 days on your consoles, lent games overdue or due within the week, and how old your collection's last update is (with **Export on PriceCharting** once it's a week old). On a phone it starts with **Scan a game**.

## 0.10.2 (2026-09-29): deals worth a message, and an easier start

### Added

- **Deals worth a message:** Settings > Collection > "Tell me about deals on my wishlist's top" (0, off, by default): a message when a new deal from PriceCharting's emails is on one of your top games here, with its rank, price and listing. PriceCharting emails every deal on its own wishlist; this picks the ones your Gamefolio wishlist ranks highest.
- **An Unraid template** ([docs/unraid/gamefolio.xml](docs/unraid/gamefolio.xml)) until Gamefolio is in Community Applications; the guide says where to save it.

### Changed

- The welcome guide calls IGDB **recommended** instead of optional, and says what happens without it (the wishlist guesses from series names; on the Switch, PlayStation 4 and 5, Xbox One and Series X most games wait as "not confirmed physical").
- The game of the day's "biggest points" are the game's own, never the lines that fit or cap the total ("Fitted to the scale").

## 0.10.1 (2026-09-29): what a new owner sees first

Found by walking through a new owner's install with a made-up collection and no IGDB keys (`scripts/demo.mjs`, below).

### Fixed

- **A console that read 100% complete** when most of its catalog isn't known to be physical: the Nintendo Switch's Wikipedia list mixes in download-only games, and without IGDB 4,383 of its 4,402 games waited as "not confirmed physical", so the 19 owned were all of it. Platforms now says "4,383 not confirmed" beside such a console, with a link to them and what tells them apart (IGDB's keys, a copy on the shelf, It's physical, your own list).
- **A wishlist guessing without saying so:** without IGDB's reviews and genres, scores lean on the series and consoles you collect, so games sharing a name with yours rose to the top ("Mario Paint", "Mario's Early Years! Fun with Letters"). The Wishlist page now says so to its owner, with where the free keys go.

### Added

- **A demo install for screenshots** (`scripts/demo.mjs`): a made-up collection (75 well-known games on 4 consoles), and screenshots of its main pages at computer and phone sizes, for the README, the guide and a video's storyboard.

## 0.10.0 (2026-09-29): deals from PriceCharting's emails

### Added

- **Wishlist > Deals** (D72): PriceCharting emails you when a game of your wishlist there is listed on eBay below the market value. With collection updates from your email on, Gamefolio reads those emails too (the same read-only look, the same sender) and lists the last 7 days' deals: the price and how far below the market value, whether you have the game, and its place on your Gamefolio wishlist, with links to the listing and to PriceCharting. Games on your wishlist come first.
- **The game of the day** gives a game with a fresh deal 15 more points in its draw (a setting), and shows the deal with **See the deal**: the "good value" the old recommender looked for, from PriceCharting's own analysis rather than an AI's.
- The phone check for family credits PriceCharting, with a link, beside what a copy is worth (its terms ask that of anyone showing its prices).

## 0.9.0 (2026-09-29): the game of the day

### Added

- **The game of the day** (the user's idea, for discussion; D71; Settings > Notifications > Game of the day, off until you turn it on): each day, one game you don't have from the top of your wishlist, at the top of the Wishlist page and, if you like, as a message at an hour you choose, with why it's there (its biggest points, and why it matters from its console's history), a link to its price, your preference, and **Another one**. Picked by Gamefolio's own rules, with no AI and no outside service: a draw weighted by score, a few more points for a game that came out around this date in a past year, no repeat of a game for 30 days nor of a series for 5, the same pick all day.

## 0.8.1 (2026-09-29): a guide to install and set up, and a way back in

### Added

- **Install and set up Gamefolio** ([docs/guide](docs/guide/README.md), the user's request): step by step from nothing to daily use: installing on Synology, Unraid, Portainer, TrueNAS, any Linux server or Docker Desktop; the first visit; reaching it from a phone over HTTPS (Tailscale, Cloudflare Tunnel with Access, or a reverse proxy) so the barcode camera works; connecting each service; updates, backups, moving and troubleshooting.
- **Locked out?** `docker exec -it gamefolio node server/dist/reset-link.js` prints a link that works once to choose a new password for the owner (the same kind of link System > Users makes for others). There was no way back in before.

## 0.8.0 (2026-09-28): collection updates from your email

### Added

- **Collection updates from your email** (the user's request, D69; Settings > Features, off until you turn it on): PriceCharting emails a link to your export when you ask for one, and Gamefolio now watches your mailbox for that email and updates your collection from it, with the same safety checks as an upload. It signs in with an app password (the email notifications' account works), looks only at PriceCharting's export emails from the last 7 days, never marks, moves or deletes mail, and downloads only from PriceCharting's storage. **Save and test** under the switch signs in and says what it found; **Collection updates** shows the last look, with **Check now** and **Export on PriceCharting**.
- **Remind me to export** (Settings > Collection > Reminders, off until you set it; D70): a message with PriceCharting's collection page when your newest export is that many days old, once per export.

### Changed

- Each email provider on Settings > Notifications also knows its incoming mail server, for collection updates from email.

## 0.7.2 (2026-09-28): scanning that finds the game, and its price one tap away

### Fixed

- **Scanning a game in Store Mode** (the user's report: about half the scans found nothing). A barcode service names a product with more than its title: a publisher ("Microsoft Halo 5: Guardians"), an edition ("Mafia III Deluxe Edition"), notes in brackets, the console. Gamefolio searched with all of it, so any extra word meant "Nothing found". Now it looks for the game's title inside the name, on the console the name gives first; failing that, that console's games with the name's words, then the ones sharing most of them (D67). Tried on 59 names written the way barcode services write them, against a whole collection: all 59 found the right game, on the right console.
- A UPC read with a zero in front (as some phones read them) is the same barcode as without, so a barcode you linked is known however the camera reads it next time.

### Added

- **Price on PriceCharting** with every game you don't have, in Store Mode and on the phone check for family ("Shopping for them?"). For a scanned game it goes by the barcode, straight to that edition's page. It opens PriceCharting in the browser: Gamefolio doesn't fetch PriceCharting's prices, which their terms keep for their site and paid plans (D68).
- **Store Mode in the header:** a camera button on every page opens Store Mode with the camera on, and **Scan another** under the answers opens it again. Store Mode's icon is a camera.
- **When a barcode finds nothing:** **Search by title** with the name already typed (tap "This is it" on the game, and Gamefolio remembers the barcode), and **Look it up on PriceCharting** (it knows most games' barcodes).
- **A steadier camera:** a sharper picture, refocusing where the phone allows it, the same code read twice before it answers (a misread seldom repeats), a tip about glare, and a **Light** button where the browser can switch the phone's light (Chrome on Android).

## 0.7.1 (2026-09-28): your preference wherever a game you don't have is listed

### Added

- **Your preference everywhere** (the user's request, D66): the picker (🔥 Must Have ... 🚫 Do Not Recommend) now sits with every game you don't have, not only on the wishlist, its drawer, Coming soon and Past releases: a console's page (a "Your preference" column on its missing games and its other tabs; under the title on a phone), the Top 100 and History tabs' Start here games, Platforms > Timeline (as a mark), sets, series, Store Mode's answers and Check a list. A change shows everywhere at once, and the wishlist's scores follow.

## 0.7.0 (2026-09-28): more ways to be told, and email set up for you

### Added

- **Email providers:** Settings > Notifications > Email provider fills in the mail server and port for Gmail, Yahoo Mail, iCloud Mail, AOL Mail, Zoho Mail, Fastmail, GMX and Microsoft 365, with the steps to get the app password each wants. "Another provider" is for any other server. Outlook.com, Hotmail and Live are listed only to say they can't work: Microsoft stopped letting programs send from them with a password in September 2024 (D64).
- **Setup steps with a way out:** each step links to the page it's done on, with "Search the web" beside it for when that page moves; Settings > Interface > Web searches picks Google, DuckDuckGo, Bing or Startpage (D64).
- **More ways to send messages** (D63), each with its own switch: **Pushbullet**, **ntfy** (ntfy.sh or your own server), **Gotify**, **Discord**, **Telegram** (with "Find my chat" for the chat ID), **Slack**, a **webhook** with each message as JSON (for n8n, Home Assistant, Node-RED...), and **Apprise** (which passes messages on to 100+ more services).
- The importance of summaries, held updates and problems now applies to ntfy and Gotify too, and goes with the webhook and Apprise.

### Changed

- A service's fields show under its switch once it's on, so Settings > Notifications stays short (D63).

## 0.6.2 (2026-09-28): Super Rare Games

### Fixed

- **A set from Super Rare Games' Wikipedia page** said the page had no table of games: the page has a table per console, under a heading such as "Nintendo Switch", with no console column. A table's heading now gives its games' console when their rows don't name one.

### Added

- **Ready-made sets:** Sets > New set offers Limited Run Games and Super Rare Games in one click.

## 0.6.1 (2026-09-28): setting up an optional part where you turn it on

### Fixed

- **PC game prices couldn't be set up:** its key's field was on Settings > Sources, which hides a part's settings while the part is off, and the switch said to enter the key first. Now, turning on a part in Settings > Features shows what it needs right under its switch (PC game prices: the key and store country; RomM: its address and token; IGDB: its keys; the PC library: its folder), saved with the page, with a test button (D62). RomM had the same trouble in new installs.
- A page whose settings are hidden because their part is off now says which part, with a link to its switch, and the settings search leads to the switch too.

### Added

- **Test the key** for IsThereAnyDeal, under the key.

## 0.6.0 (2026-09-28): what you played, your copies, share links and the workbook

The first ideas from other collection apps (docs/IDEAS.md), a spreadsheet export with everything, and a license.

### Added

- **What you played:** a status for each game you own (not played yet, playing, beaten, completed, dropped, just for the shelf) and your rating from 1 to 10, in its drawer. **Collection > Backlog** lists your games by status, with **What to play next**, which picks a game from your backlog, leaning toward the ones IGDB rates well. The Collection page filters by it, and the Top 100 lists show it and how many you've finished (D52).
- **Your copies' details:** where each copy is kept, your own tags, and whether it's for sale or trade, from its drawer; the Collection page shows them and filters by them (D54).
- **Loans:** lend a copy to someone with the day it's due back; **Collection > Loans** lists what's out, and a message comes when a game is overdue (D54).
- **Photos of your copies,** made smaller in your browser and kept in Gamefolio's database, so backups have them (D54).
- **Collection > For sale:** the copies you'd sell or trade, with asking prices, a download, and the games you own more than once to choose from (D59).
- **Share links:** a link anyone can open without signing in, to your wishlist's top picks with where to buy them (for gifts), or to your games for sale. One per person, with how often each was opened, and removable (D53).
- **A spreadsheet of your own** works as your collection, for people without PriceCharting: a CSV with a Title and a Console column (D55).
- **PC game prices** (optional, Settings > Features): the PC wishlist shows each game's best price now, how much off, and its lowest ever, from IsThereAnyDeal, with a message when one drops (D56).
- **Collection > Statistics:** the collection counted every way, with bars: by console, value, condition, region, decade, genre, year added, spending and play status, and the most valuable copies (D57).
- **Collection > Report:** every copy by console with values and totals, to print or save as a PDF (D57).
- **Download > Everything (Excel workbook):** one file with a tab for each part: summary, collection, wishlist, missing games, played, loans, for sale, notes, PC library and Top 100 (D58).
- **The license:** Gamefolio is free software under the GNU AGPL v3.0 (D60).
- The dashboard stats (`/api/v1/stats`) add `backlog`, `lent` and `forSale`.

### Changed

- The game drawer names each copy's condition in words ("Complete in box").
- Settings > Features lists share links among what Gamefolio can use.

## 0.5.0 (2026-09-28): help, and ready for testers

The audit's first part: help in the app, a readme for people who've never seen Gamefolio, and tests with no route left out.

### Added

- **Help in the app:** **Help** in the menu, and a **?** beside each page's title that opens its guide: getting started, your collection and Copies, catalogs, how matching works, the wishlist, Store Mode, sets, Top 100 and history, optional parts (with IGDB keys and what leaves your server), the PC library, RomM, sharing, notifications, backups and updates, and what to do when something goes wrong. The same guides are in docs/help for GitHub.
- **Setup asks for the date format,** and a region's usual currency and date format are filled in when you pick it (euros and day/month/year for Europe, say), until you choose otherwise.

### Changed

- The readme is written for someone installing Gamefolio for the first time: what it does, what you need, a compose file, updating, privacy and credits; CONTRIBUTING.md and SECURITY.md are new, and docs/PUBLISHING.md lists what's left before the repository opens to everyone.
- The currency setting says what it does: the export's amounts are shown as they are, never converted.
- Copies' buttons each name their game, for screen readers.

### Tests

- Every API route is now called by a test (revoking an invite, calling off a restore, forgetting a barcode, discarding a held PC reading, the PC wishlist's hidden games, starting a PC search or a RomM update, were missing), with more for Copies and the Top 100. The server's tests cover about 96% of its lines, the core's about 98%.
- The browser walk-through also writes why a game matters, marks a console's history verified, corrects a copy on the Copies page, switches the PC library off and on, and opens a page's guide: 123 checks.

## 0.4.0 (2026-09-28): Top 100 lists, console history, Copies, and parts you can switch off

Each console's best games in ranked order with what you have of them, the history of the consoles, a page for every copy of each game (sealed games you can play another way first), and a switch for every part of Gamefolio that needs something outside it. Everything below is tested and runs on the owner's server.

### Added

- **Top 100 lists** (D48): each console's page has a Top 100 tab: its best games in rank order (a consensus of critics' and retrospective best-of lists, for 45 consoles), each with its cover, year, developer and publisher, why it matters, and what you have of it (owned, with each copy's condition: CIB, sealed, loose...; to review; or not owned, with the other consoles you have it on, a PC copy, its place on your wishlist and your preference). Filter to the ones you own or the ones you don't (a hunting list), or to the ones in RomM; the top says "Own 63 of 100 · 58 of them in RomM". Another region's console of its own counts with its console: a Super Famicom copy counts on the Super Nintendo's list, and the Super Famicom's page has the same list.
- **Console history** (D49): each console's History tab: who made it, its generation, launch days and prices by region, units sold, key hardware, what it competed with, how it did and why, its firsts and its end, with "Start here", a handful of games that show what the console was about. The PlayStation 3 and the Super Nintendo have it all; 52 other consoles have their facts, for now. Every text shows its sources and whether it's a draft (written with Claude's help from Wikipedia) or checked: the owner can mark it verified, rewrite it, or write one for a console that has none, and their version is kept apart from Gamefolio's (and flagged when Gamefolio's changes).
- **Why a game matters:** a sentence or two on the Top 100 tab and in the game's drawer, with its rank ("#1 in the console's Top 100"): for every game of the PlayStation 3's and the Super Nintendo's lists so far. The owner can write one for any game, from its drawer.
- **A timeline** (Platforms > Timeline): the console generations side by side, then year by year, each console's launch and its landmark games (the best of its Top 100, and its Start here games, marked when you have them). How many games per console is a setting (Settings > Interface).
- **Copies** (Collection > Copies, D51): each game you have with every copy of it, on each console and on PC. "Sealed, playable another way" finds the games you keep sealed that you can still play: owned on PC (Steam, GOG...), another copy that's open, or in RomM; "Sealed, no other way", "More than one copy" and "Everything" are the other views. Games are put together by title; a copy's menu says it's the same game as another (a different name) or a different game, and puts it back.
- **Settings > Features** (D50): a switch for each optional part: covers and details from IGDB, the Top 100 lists and history, the PC library (Playnite) and RomM links. Off, a part leaves the menus, its settings hide (keeping their values), its tasks stop and its API answers as if it weren't there. The page also lists the other outside services, each with its own switch (email, Pushover, barcode lookups, catalog sources, the check without signing in). Only a PriceCharting export is required.
- **RomM links for games you don't own** (Settings > Sources > RomM, off by default): the Top 100, Start here and the game drawer can link to RomM for games that aren't in your collection. Gamefolio doesn't endorse piracy: turning it on assumes you own those games.
- **Developers and publishers** from IGDB, for the Top 100 lists (after the next IGDB update).

### Changed

- **New installs start with the PC library and RomM links off** (Settings > Features); an install that already reads Playnite or has RomM's address keeps them on.
- The Collection entry in the menu opens its pages, Collection and Copies, as the Wishlist's does.
- Sets find a game's catalog game by its own title before its other names ("Journey" is Journey, not the first game that also goes by "Journey Collector's Edition").

### Fixed

- After joining through an invite link, a new viewer landed on "Page not found" until they clicked something; now they land on the start page.

## 0.3.0 (2026-09-28): other people, and shopping

Other people can look at the collection, and someone shopping for its owner can check a game without an account. Everything below is tested and runs on the owner's server.

### Added

- **Viewers** (D46, D47): other people can sign in to look at the collection (its games and value, each console's gaps, the wishlist, Coming soon, Past releases, sets and series, and the PC library) but change nothing; the server refuses them anything else. The owner invites them from **System > Users** with a link that works once: they choose a username and password. The same page makes a link for someone to choose a new password, removes a viewer, or hands the collection to another account. What you paid, your notes and the PC library are shared with viewers only if you say so (Settings > Security > Viewers). A viewer's menu has no Settings, System, Review or updates; their account menu changes their password.
- **Check a game without signing in** (D47): when Settings > Security turns it on (off unless you do; on phones and tablets, or everywhere), the sign-in page leads with "Shopping for them?": scan a game's barcode or type its title, and it says whether the collection has it or needs it, with the cover, the wishlist's priority and links to its prices, and what the owner's copy is worth if the owner shows that. A limited number of checks per address, nothing private. On a computer (with "On phones and tablets"), the ordinary sign-in.
- **Past releases** (Wishlist > Past releases): the games that came out around this time of year in each of the last four years on the consoles you collect, since a game a year or more old often costs less than at release. The ones you don't have (or every game), by date or by wishlist score, by console, each with links to its prices. How many years back and how wide "around this time" is are settings (Settings > Interface).
- **Shop links in the drawer:** each game's drawer links to a search for it in the shops you choose (Settings > Interface > Shop links: a name and the shop's search address with {title} and {platform} in it, and optionally the consoles it's for). eBay is there to start with, and Deku Deals (every seller's price) for the Nintendo Switch and Switch 2. Past releases shows them beside PriceCharting's link.
- **The collection as a grid:** Collection > Grid shows each copy as its cover art with its title (a game without art as its title on a plain tile), with the page's filters, sort and pages; List goes back to the table. Each browser remembers the last one.
- **Your preference with a mark, wherever a game is listed:** the wishlist, Coming soon, Past releases and a game's drawer each have the preference picker (Must Have, Do Not Recommend...), and each level has a mark that follows its points: 🔥 your top level, ⭐ the next, 👍 the others above zero, 👎 below zero, 🚫 Do Not Recommend. Settings > Interface > "Your preferences shown as" can make it the mark alone, to take less room.
- **Covers open the game:** clicking a game's cover (Collection, a console's page, the wishlist, Store Mode, Past releases) opens its drawer, as its title does.

## 0.2.0 (2026-09-28): beta candidate

The first version meant for other people to try. Everything below is tested and runs on the owner's server.

### Added

- **A game's page in a drawer:** click a game's title (Collection, a console's page, the wishlist, Sets, Coming soon, Store Mode, a console copy on the PC library, a Review question, or a price move) for everything about it in one place: the console catalog's answer and where it came from, your copies with their value and price paid and how each counts as the game, other consoles and PC storefronts you have it on, your sets, the wishlist's points, and links to its console page, RomM and IGDB. The answers other pages take work there too: "It's physical", "It's a target" or "Not a target", "I bought it" (with Undo), "Same game" or "Different" for a look-alike, "not the same" for a copy counted by a similar title, the wishlist's preference and snooze, and "Add to a set" (or "take out" of one).
- **Find a game from any page:** the search box in the header (press / to jump to it) finds a game on every console with Store Mode's answer beside it, and opens it in the drawer; empty, it lists the games you opened lately (kept in the browser). On a phone the header's search button opens Store Mode.
- **Release reminders:** a message by email and Pushover when games you don't have yet come out on the consoles you collect, on the day or up to 30 days before, each game once for its date (again if the date moves). Games you own, said aren't a target, snoozed or marked Do Not Recommend are left out, and a least wishlist score can leave out more. Off until you turn it on: Settings > Notifications > Release reminders.
- **Store Mode without a connection** (D45): Store Mode keeps a copy of its answers in the browser it opens on (updated each time it opens, downloaded again only when it changed) and answers from it when Gamefolio can't be reached: no signal in a store, no answer within a few seconds, or a Wi-Fi sign-in page answering instead. It says when it does. "I bought it" works there too: the purchase is kept in the browser and counts as soon as Gamefolio answers again (Store Mode lists what's waiting). Saved barcodes work too; notes and new barcodes wait for the connection. Signing out removes the copy, and Settings > Interface > "Answer without a connection" turns it off.
- **Your notes on games:** write a note on any game in its drawer ("Your note": the edition you're after, what to check at a store). Store Mode shows a game's note with its answer, a small mark beside the game's title on every page shows it on hover, and Your notes (from the Collection page or the drawer) lists them all with a search. The wishlist's and the collection's downloads have a "Your note" column. Backups keep them with the rest of the database.
- **A game's summary in its drawer:** IGDB's description of the game, asked for the first time its drawer opens and kept (a whole console's summaries would be megabytes in every backup).
- **Price history:** each copy's value is kept from every collection update that changed it (dated by the export's date in its file name), even after old updates' rows are cleared out. The game drawer shows a copy's value as a small line with its change since the first update, and every value on hover. An install from before starts its history from the updates it still keeps.
- **Dashboard stats:** `GET /api/v1/stats` also gives `valueChange` (since the previous update) and `pricesAsOf` (the export's date), for Homepage and similar start pages.
- **Each console's change in value:** the Platforms page shows under each console's value how much it moved since the previous update (copies added or removed, and prices).
- **The collection as a spreadsheet:** Collection > Download: every copy with its console, region, condition, value, price paid, dates, the catalog game it counts as and its series, as a CSV that Google Sheets or Excel opens as it is. It follows the page's filters: one console, a region, a condition, a search, or the games you own more than once.
- **Spending:** the Collection page shows what your copies cost by the month you bought them (PriceCharting's purchase date, or the day added), the last 12 months by console, and a monthly budget if you set one (Settings > Collection).
- **Coming soon** (Wishlist > Coming soon): the games not out yet on the consoles you collect, soonest first by month, with whether you already have a copy, Game-Key Cards marked, and the wishlist's score. "Calendar file" downloads the dated releases as all-day events for Google Calendar, Outlook or Apple Calendar. The update summary lists the games out in the next 30 days (Settings > Notifications).
- **Series** (Sets > Series): every series IGDB knows that you own a game of, with how many of its games in your consoles' catalogs you have, sorted by the most owned or the fewest missing; open one for its games, the ones you don't have first.
- **Sets** (D41): your own sets of games beyond consoles, such as a publisher's releases (Limited Run Games), a series or any theme. Make one from a Wikipedia list or from a CSV with Title and Platform columns. Each has its completion, a filter by console, its missing and owned games and a download of what's missing. Whether you own a set's game is its console catalog's answer, your review answers included. Store Mode says which sets a game is in, and the wishlist can give a set's missing games points (Wishlist > Scoring, off by default). An owned look-alike of a set's game can be answered ("Same game" or "Not it") on the set's page, games can be added by hand or taken out (kept when the list is read again), and a missing game says which other consoles you have it on.
- **Check a list** (Store Mode > Check a list): paste a store's list or a lot for sale, one game per line with its console if you like ("Chrono Trigger (SNES)"), and see which you own, which you need and which you have on another console. Barcodes work too, one per line, as a handheld scanner types them.
- **PC library** (D37): your PC games from Playnite's library backups, read in place from a mounted folder (the backups' artwork is never copied). Every storefront is in one list, each game shown with how it's owned (owned, subscription, not verified), its playtime and its console copies. An ownership audit settles storefronts that mix in subscription games. A reading that would lose an unusual share of the games waits for your confirmation. "Download" there gives the games it shows as a spreadsheet (storefronts and how each counts, playtime, console copies), like the old PC Library tab.
- **Owned on PC** (D38): a console game you own on PC shows a PC badge on its console page, "You have it on PC" in Store Mode, and its own line on the wishlist. It never counts as owning the console game.
- **PC wishlist** (D39): PC games worth buying, found through IGDB: the genres you like, the series you collect, and the PC versions of console games you keep sealed. They're ranked with Steam's review scores, and everything you own on PC is left out.
- **Health checks for the PC library:** a Playnite folder that went empty or whose newest backup is old shows on System > Status and sends an alert. A held reading sends a message, and the dashboard stats (`GET /api/v1/stats`) include PC games.
- **Region-locked consoles** (D32): on consoles that can't play other regions' games, copies from other regions are consoles of their own (the Super Famicom beside the Super Nintendo), each with its own catalog and completion.
- **Catalog sources in your order** (D35, D36): Settings > Sources lists where catalogs come from (your lists, Nintendo Life, Wikipedia), most trusted first. When sources disagree, the higher one wins and the console's page shows the difference. A source can be trusted first for one fact, such as release dates.
- **Upcoming games and Game-Key Cards** (D33): whether games not out yet count as missing, and whether Nintendo Switch 2 Game-Key Cards count. Both are settings.
- **Japanese titles romanized differently** (D40): on consoles of Japan's own, "Jikkyou" and "Jikkyō" (long vowels, n or m, "wo" or "o") are the same title. Elsewhere such pairs are Review questions, and Store Mode finds a title typed either way.
- **Titles without their subtitle** (D42): a setting, off by default, that counts "Doraemon 2" as "Doraemon 2: Nobita no Toys Land Daibouken" when exactly one catalog game fits.
- **Review by reason:** the look-alikes can be filtered by why they look alike (one title contains the other, romanized differently...), with the reason shown on each, and a filtered list answered "Same game" at once where each question has one suggestion (after a confirmation with examples).
- **How matching works, in the app:** a page on when a copy counts for a catalog game and what to do when one is counted wrong, linked from Review and every game's drawer.
- **Welcome guide, wishlist step:** put the consoles and genres the wishlist learned from your collection in your own order, and pick the styles you like.
- **Wishlist scores fit the scale** (D43): when a collection's top ten land far from 90 to 100 (a new owner's tastes add up differently), every score is multiplied so the tenth best lands at 90, shown as its own line in each score; the order never changes. Wishlist > Scoring > "Fit scores to the scale" turns it off (an install updated from 0.1.0 may want to: it can move scores you tuned); the place it looks at and where that game lands are settings too.
- **Ownership for other tools:** `POST /api/v1/owned` answers for up to 100 games at once (or `GET /api/v1/owned?title=` for one) whether each is owned, on which consoles and PC storefronts, with the same title rules as the catalogs, for a recommender or any automation (docs/API.md).
- **What's new:** after an update, the first visit shows what the new version brought (from this changelog), once; System > Status shows it again.
- **Support file:** System > Status > "Support file" downloads what someone helping with a problem needs: the version, health, settings (never passwords or keys), recent tasks and log lines.
- **Second backup folder:** Settings > Storage copies each backup to another folder, such as a NAS share.
- **A warning before the disk fills up:** System > Status (and the health check's alerts) warn when the disk with the database or its backups has less room than a few more copies of the database (at least 500 MB).

### Changed

- Easier to read and to use with a screen reader: gray text, links and badges have enough contrast on every background, in dark and light mode, links are underlined, and every button, field and progress bar has a name. Checked with axe-core on every page in both modes, now part of CI.
- The web interface loads each page the first time it's opened and its files are sent compressed (about a quarter of their size), so Store Mode on a phone starts faster. A page left open over an update reloads itself once.
- Sets, Store Mode's search and Review answer faster (sets about 20 times, search about 3 times on the owner's server).
- Release dates show as precisely as the source gives them ("2026", "Oct 2026").

### Fixed

- A task that a restart (an update, say) interrupted waited for its next regular time, a month for the catalog build. It runs again two minutes after Gamefolio starts.
- A game's drawer showed its wishlist points only when the game was in its console's top 20. Every missing game shows them now, and a game kept off the wishlist says why (hidden, a price limit, a preference, its release class, a Review question).
- Store Mode, the search and the consoles' pages showed a top pick's master-list score (its score less the wishlist's variety penalties, which only order that list and can fall below 0) instead of its own score. They show its own score now, with its place on the list.
- Zelda games as PriceCharting writes them ("Zelda Twilight Princess") didn't count as the catalogs' "The Legend of Zelda: Twilight Princess"; they were Review questions, and Store Mode could call a Zelda game you own needed. They're the same title now (D44).
- The collection's value over time and the biggest price moves were dated by when each export was imported, so an export imported late looked like a change on the import day. They go by the export's date now (from PriceCharting's file name).
- A page that failed to draw left a blank screen. Now it says so, with Reload and a support file to download, while the menu keeps working, and the problem goes into the log (so into the support file too).
- A list's Release column kept any text as a date ("Game Cartridge"); only dates and words such as "TBA" count now.
- The PC wishlist's search looked up only the first 150 sealed console games by title, the same ones every week. Now it looks up every sealed game once and remembers each for a month.
- Two backups made in the same second could share a name, so the newer one could be removed right away.
- A folder Gamefolio only reads (the watched folder when files stay put) said "isn't writable" when it couldn't be read.

## 0.1.0 (2026-09-27): first version

Deployed on the owner's server on 2026-09-27, replacing the n8n and Google Sheets system's console workflows (D34).

- Collection updates from PriceCharting's export (the CSV or its zip, uploaded or dropped into a watched folder), with safety checks, held updates, reports of what was added and removed, and history. The collection's value over time.
- Catalogs for each tracked console, built from Wikipedia's lists with your own lists on top, physical releases first (D24 to D26). Also: completion, review of look-alike titles, ownership mappings, and owned games outside the catalog to link, add or ignore.
- The wishlist, with every point explained on a 0 to 100 scale (D30). Its Scoring page lets each ranked list follow a curve.
- Store Mode for phones: title search or barcode scan, "Need it", "You own this" and "I bought it".
- Covers and game details from IGDB, links to your RomM, and notifications by email or Pushover.
- A welcome guide, settings pages generated from one list of settings, background tasks, backups with restore, logs, a health check, and an API (`docs/API.md`).
