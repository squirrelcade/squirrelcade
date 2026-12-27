# Your collection

Squirrelcade keeps your collection: every copy you own is a record of its own, with what only you know about it (where it is, tags, loans, photos). Type your games in (**Add a game**, below), or keep them up to date from an export: PriceCharting's brings each copy's value and its history, and a spreadsheet of your own or another collection app's export works too. Both together work as well.

The Stash's mark is a little treasure chest. Wherever Squirrelcade says you have a game ("Have it", "You own it", "Owned"), the chest is beside it, as the acorn is beside what you want.

## Updating it

1. On PriceCharting, **My Collection > Download (CSV)**. Keep the file's name (`collection_YYYYMMDD.csv`): its date is the date of the prices.
2. In Squirrelcade, open **Acorns > Stash updates** (or click **Update** on the Stash page) and drop the file on the box, or click the box to choose it. The `collection.zip` PriceCharting sends works as it is.

Other ways in: let Squirrelcade pick it up from your email (below), or save the file into the watched folder (the `imports` folder of a Docker install). Squirrelcade checks that folder every 15 minutes (Settings > Tasks), and **Settings > Collection** has its switch and its file name pattern.

Squirrelcade matches the export's copies to the ones it keeps (the same game in the same condition), adds the new ones, and shows what was added and removed. An export that would remove an unusual share of your games (10% by default) is **held** until you confirm it on Stash updates, in case the export was cut short.

A copy the new export no longer has isn't removed: it waits on **Review > Copies**, still counted, until you say what happened. **I still have it** keeps it as a copy of your own that no export removes (add it back on PriceCharting if you want its value there); **Sold** or **Gone** takes it out of your collection. The Review menu counts them, and the Stash page and the game's drawer mark them. To have such copies leave with the update instead (as before 0.19.0): Settings > Collection > Safety > **A copy the next update no longer has**.

## Adding a game by hand

**Add a game** (in the menu under **Acorns**, and a button on the Stash page) adds a game you have, typed in:

**Have the box?** Scan its barcode first: the **Barcode** box at the top takes it from a handheld scanner, typed, or with the camera button. A barcode Squirrelcade knows fills in the console and title; one that fits several games lists them to pick from; one it doesn't know lets you pick the console and type the title as below, and the barcode is saved with the game, so the next scan of it knows it at once.

1. **Console:** pick it. Your consoles come first; every console Squirrelcade knows is there.
2. **Title:** start typing. Squirrelcade suggests titles from the console's catalog (with IGDB's too, when its keys are set up) and from your own games ("You have 1"). Pick a suggestion to match the game the catalog knows, or keep your own title: it's added as you typed it.
3. **Add it.** The copy is in your collection, and its **walk-through** opens at once (Settings > Collection > Adding copies): first a few questions (**Condition**, **Price paid**, **Bought on** and **Notes** unless you choose others, such as **Bought from**, the store; the notes go to PriceCharting with the copy), then a step for each photo its condition calls for, with **Take** and **Skip**: a sealed copy's box, front and back; a loose copy's game itself, front and back (a disc's two sides, a cartridge's front and back); a complete one's every standard photo. On a phone the photo steps' buttons are at the bottom of the screen, under your thumb. Change the condition on the first page and the photo steps change with it; Settings > Collection > Adding copies sets a sealed copy's and a loose one's photo steps. and **Save and close** at the end. **Open the whole form** shows everything instead, and **Undo: I didn't buy it** takes the copy back. Turn the walk-through off there, and its whole window opens instead.

**What each add did.** After **Add it** (and the walk-through), a card shows the game's cover, title and console, with a tick for each step: matched to the catalog (or added as you typed it), added to your collection, its barcode saved, and its photos. It stays until you press **Next** (or **Scan the next one**), so a run of games can be checked one at a time; **Open it** opens the game's page. Settings > Collection > Adding copies > **Show what each add did** turns it off.

The form stays on the console for the next game, and **Added just now** lists what you added, each opening its page. Its value stays empty until a PriceCharting export has the game (see **Sending to PriceCharting** below). A console gets its catalog a few minutes after it has 6 different games (Settings > Consoles), and then suggests every one of its games. Until then, it suggests only the games you've added to it, and the page says so. Typing a collection in? Set that number to 1, and each console gets its catalog after its first game.

**A pile of games?** Choose **Several at once** at the top of Add a game. Scan one barcode after another, with a handheld scanner, typed, or with the camera (it stays open), or type a title and press Enter. Nothing stops you: each game joins a list and is looked up while you carry on. Then review the list: pick the right game where a barcode fits several, give a title to one Squirrelcade doesn't know (its barcode is saved with it), set the condition and what you paid, and remove any you don't want. **Add all** adds them together and one summary says what was added and what wasn't; whatever wasn't stays in the list. The list is kept in this browser, so leaving the page loses nothing. A barcode read again after you've moved on counts as a second copy, and the list says how many times it's there. The walk-through and photos aren't run for a pile: open a game afterwards to add them.

## A game's page

Click any game's title or cover to open its page (the game drawer). Every game looks the same wherever it's shown large (here, Game of the Day, Store Mode):

- **At the top:** its cover (with its banner in the corner: the chest, its consoles and PC, see below); its **consoles' marks**, one for each console it came out on, in color where you have it, faded grey where you don't, the one you're on outlined, PC at the end (tap one to open it there); its place on your wishlist and its priority; **Play on RomM** when your [RomM](romm.md) has the game (Open in RomM when RomM can't play it in the browser).
- **Play on Squirrelcade Plays** (off to start): a big button under the cover and name that opens the game in Squirrelcade Plays, a separate app for Windows and Linux. Turn it on in **Settings › Interface › Game pages**. It shows on the games your [RomM](romm.md) has, whether you own them or not (a match by title alone counts). The app has to be installed on the computer you're using: your browser may ask whether to open it, and if nothing opens, the page says what's needed. Viewers never see the button.
- **Its name with its stars:** its place in its console's Top 100 ("★ #2 Top 100"), its place on Wikipedia's best-selling list for its console, its headline awards (from Wikidata, with [Roots](roots.md) on), **Critics' favorite** (reviews of 90 or more: **Critics' favorite from**, Settings › Interface › Game pages), **Launch title** (out the day its console launched). Three show (**Stars beside a game's name**, same place); the rest are under "+n". Each says where it comes from when you point at it, and the Top 100 and best-selling stars open their lists.
- **Two circles**, as Game of the Day draws them: **Worth** for a game you have (what your copies are worth together, the ring filled by how much of your collection is worth less), or **Acorns** for a game you don't; and **Reviews**: Metacritic's score when the game's Wikipedia article gives it for that console (with Roots on), IGDB's rating otherwise (it says which).

Then **your collection**, right under the head, whatever else is on (the owner's layout in 1.3):

- **If you have it:** **Your copy** first, then what you played and its rating, and your note.
- **If you don't have it on this console:** **Get it** (below), with its acorns and why, its place on your wishlist, its prices and shops.

Then three tabs, each with its count; a tab with nothing in it is faded and says why, and the one you opened last opens next time on that device (About to start):

- **About:** IGDB's summary (or Wikipedia's) with Read on Wikipedia; its facts (released on each console, developer, publisher, genres); why it matters and its Top 100 place; its reviews of the time and since, what it came from and led to, its honors; its series ("you have 2 of its 4 games"); its timeline of re-releases and remakes.
- **Videos:** **Of its time** first (reviews and trailers from around its release), then **Looking back**; **Search YouTube for it**, **Find its videos** (Deep, with a YouTube key) and **Add a YouTube video** at the bottom (its date puts it in one or the other).
- **Magazines & guides:** its strategy guides first, then every issue and page of your magazines that mentions it, with the chest (yours for what the article is about, or not), its scores, and the reviews its Wikipedia article cites, each opening your scan at its page.

On a phone the tabs' bar stays at the top while the page scrolls.

**Your copy:** each copy with its condition, what you paid, what it's worth, where it's kept, its photos (tap one for full size), its tests and tags, and its own **Edit this copy**. Click **Worth** (or the small line beside it) to see what that copy has been worth at each collection update, with what you paid as a dashed line; **Show as a table** lists the values.

**A game on several consoles** has a row of every console it came out on, in release order: the ones you have lit with how many copies, the others dashed (tap one to open that console's page and get it), and **PC apart at the end**, after a line, since owning it on PC never counts as owning it on a console. Your copies on the console you opened it from are shown in full, with **Add a copy** beside **Edit this copy**; another console's copies are a tap on its chip above.

**A game you don't have** (on the console picked) shows **Get it** in Your copy's place: your shops (the used marketplaces first; the rest under "more shops"), PriceCharting for what it sells for (Squirrelcade knows prices only for games you have), why it has its acorns, the big green **Add it** at its top right (Store Mode's, starting the same walk-through: condition, paid, date, notes, photos), **I bought it**, **Snooze**, **Not a target** and your preference, and the consoles you have it on. The circle at the top right shows its **acorns** (with its wishlist place under it) instead of a value. A game you have on another console opens on yours (your best copy's console, with its value); its marks switch to the others.

Below them: IGDB's summary, its Roots (its Top 100 place and why it matters), what you played, the sets it's in, your note, and links (its console's page, IGDB, PriceCharting, your shops).

## The Stash's chest and the consoles' marks

Two symbols say what you have:

- **The Stash's chest means "yours".** Filled when you have it, grey and empty when you don't: beside what you have of a console (Nutshell > Consoles' Games and Complete columns, Roots' console cards, Today's Completion, a set's Have column), on every magazine game (on the page, In this issue, a game's Magazines & guides tab), and first on every cover.
- **A console's mark means "where".** When a game is shown across consoles, its marks say which: in color where you have it, grey where you don't. Where a page is already about one console, its mark isn't repeated: the chest says it's yours.

Every console has its own small mark, drawn after the console itself (its pad, its shape, its symbol: the Switch's two Joy-Con with the Switch 2's 2 beside them, PlayStation's symbol with its number, the N64's pad...), wherever a console is named: the search, Store Mode, a game's page, Roots, Nutshell > Consoles and a console's page, Series, the Stash's console filter. A mark is in its console's **color** where you have the game (or the console's games) and **faded grey** where you don't; PC's screen is lit when you have it on PC. A console without a drawing yet has a small pixel mark of its short name.

**On covers:** every cover has a small banner in its top right corner: the chest (filled when you have the game on any console or PC, grey when you don't), then two console marks, then PC at the right end. The marks are the newest consoles you have it on, one per company (a game you have on the PS5, an Xbox and the Switch 2 shows the Switch 2 and the PS5), in color; a place left goes to the newest other console it came out on, in grey. A game you don't have shows the two newest consoles it came out on, all grey, with a grey chest and PC: you have it on none of them. A cover of one console's version (the game of the day, a console's list, a game's page on one console, a copy in your Stash) shows that console first, in color when you have it there and grey when you don't, then the newest other console it came out on (one you have it on first, in color), then PC: Mega Man 2 on the NES shows the NES, the Wii U and PC. On a small cover the whole banner shrinks to fit. Hover over a mark for its console and whether you have the game there ("Wii U (owned)", "Wii U (unowned)"); the chest says "Stash (owned)" or "Stash (unowned)". Settings > Interface > Appearance: **Console marks on covers** (on) and **A cover's PC mark when you don't have it on PC** (a faded PC mark, or none).

## Your hardware

Consoles, controllers and accessories you log on PriceCharting come in like games, on their console ("Nintendo 64 Console" under Nintendo 64). Squirrelcade tells them apart by PriceCharting's names: a console's name followed by Console or System (with a model or color after it), and controllers and accessories by their words (Controller, Joy-Con, Memory Card, Rumble Pak...); a game with such a word in its title (System Shock, Catan: Console Edition) stays a game.

- Hardware is never in a console's game count (or whether it's tracked), its catalog, "owned, not in the catalog" or Review.
- **Your hardware** on Nutshell > Consoles lists every piece, with its kind, condition and worth, and a console's page lists its own.
- **This is a game** (on Your hardware) and **this is hardware** (under a copy on its game page) correct Squirrelcade's reading; your word is kept through every update.
- What it's worth is in the collection's value unless **Settings > Collection > Hardware's worth in the collection's value** is off.

## Adding a copy in Squirrelcade

A game's drawer has **Add a copy**: **Add it**, and the copy's walk-through asks the rest, as on Add a game. **I bought it** in the drawer, and **Add it** in Store Mode, add one in one tap, bought today, in the condition Settings > Collection > Adding copies gives a game just bought (Store Mode's then opens the copy's window, for what you paid, notes and photos). The copy counts at once; its value comes with the export that has it (or from another copy of the same game in that condition, if you have one from PriceCharting). Under **Your copies**, a copy added here says **Added in Squirrelcade: not on PriceCharting yet**, with **send it** and, while nothing is kept on it, **take back**.

**Edit this copy**, in each copy at the top of a game's page, opens that copy's window (with where it is, lending and photos): its condition, what you paid, the day you bought it, the store it came from (**Bought from** suggests the stores you've used before) and notes, for any copy, one from PriceCharting's export too. What you change here stays yours: no export overwrites it, and the export still finds the copy. **Rename** changes the name, console or region of that one copy, for one filed under the wrong game; its photos, price, date, condition and notes stay, and a later PriceCharting import leaves the change alone. **Sold** or **Remove** takes it out of your collection (it stays in the history).

### Typing prices, and a price that's out of line

**Settings > General > How you type prices** sets how every price box takes what you type: **with the decimal point, as usual** (14 or 14.00 is fourteen), or **digits only, like PriceCharting**, where every digit counts and the last two are the cents (1400 is 14.00, 999 is 9.99). In digits-only boxes, the amount it will save shows under the box as you type ("Saves as $14.00").

**A price paid that's out of line asks first.** Wherever you type what you paid for a copy (Add a game, Add a copy, the copy's window and its walk-through, Store Mode's **what you paid?**, Recently added, On the way's **Several games, one price**), a price far above what the game is worth in that condition (its value in your PriceCharting exports) says so under the box, and saving asks **Is that price right?**: **Fix it** takes you back to the box, **Yes, that's right** saves it. With no value known, a price above a ceiling asks the same. **Settings > Collection > Checking prices paid** sets when: more than 3 times the value and more than 50 over it (so a cheap game bought new isn't questioned: a game worth 10 is questioned above 60), or more than 300 with no value known; 0 turns either check off. Send to PriceCharting's check flags such a price too.

## Sending to PriceCharting

PriceCharting keeps the prices, so a copy added in Squirrelcade gets its value once it's on PriceCharting too. **Stash updates > Send to PriceCharting** sends the copies added here two ways:

**With their details (a CSV),** for the games PriceCharting knows: any game an export of yours ever brought (another copy of it, or one you've sold), or one you gave its PriceCharting ID. They go with everything PriceCharting's CSV importer takes: the condition, what you paid, the day you bought it, your notes (up to 300 characters), and, if you filled them in, who graded a graded copy and its certificate number (in the copy's window, when its condition is Graded) and a folder on PriceCharting for all of them (the card's **Folder on PriceCharting** box; PriceCharting makes the folder if it doesn't exist).

1. Look down **the check** on the card, once (below).
2. Click **Download the CSV**, then **Open PriceCharting's CSV importer** and upload the file there. Upload it once: PriceCharting adds every row as a new copy.
3. Back in Squirrelcade, click **I've uploaded it** (it marks the rows that were ticked).

**By title (the paste list),** for the games PriceCharting doesn't know yet: lines for its paste importer ("Okami Playstation 2 CIB"). It reads CIB and Sealed, not what you paid (that stays here); a copy in another condition comes in as loose, so set its condition there after pasting (the card says which). Click **Copy the list**, **Open PriceCharting's importer**, paste and add them, then **I've added them there**.

To send one with its details instead, give it its **PriceCharting ID** on the card:

1. Tap **Find it on PriceCharting**. When Squirrelcade knows the game's barcode (one you scanned and linked to it, or one another app's export brought), it opens the game's own page there; otherwise PriceCharting's search by title, where you open the game.
2. Copy the number under Item Details, **PriceCharting ID** (the label, or all of Item Details, can come along).
3. Come back and tap **Paste** beside the box: Squirrelcade takes the ID out of what you copied and saves it, and the copy moves to the check. On an iPhone, Safari shows its own **Paste** button first; tap it.

**Paste** is there when the browser lets a page read what you copied (Squirrelcade on an https address, or on the computer it runs on). Otherwise paste into the box (it keeps just the number) or type it, then **Save**. The next copy still waiting for its ID then comes up, marked **Next**, so a run through the list is: Find it, copy, back, Paste.

**Let the extension look them up.** With [Squirrelcade Saves, the browser extension](deal-check.md), click its toolbar button and then **Find PriceCharting IDs**. Each click searches PriceCharting for five of the copies still waiting (by barcode when Squirrelcade knows it, otherwise by title and console). What it found shows under each copy here: open a game's link to check it's your edition, then click **Use this**. **None of these** clears the list, and you can always paste the ID yourself instead. Nothing is saved until you pick.

**Check the edition by its picture.** Turn on **Show PriceCharting's picture beside a copy's cover photo** (Settings > Collection; off at first), then click **Get PriceCharting's pictures** in the extension's toolbar window. A copy's window then shows your own cover photo beside PriceCharting's picture of the product its ID points to: when the two covers differ, you probably picked another edition. It only shows the two pictures; it never changes a copy.

**The check** is one table of every copy going in the CSV, so a wrong ID (the wrong line copied, another console's version) is caught in one look before PriceCharting adds it as a copy, which can't be taken back there. Each row has:

- your copy: its title, console and condition (and the day bought, your notes);
- the **PriceCharting ID** you gave it, a link to its page on PriceCharting;
- **PriceCharting says**: the name and console PriceCharting has for that ID, which Squirrelcade looks up itself;
- a mark: **Matches** (the same game, console and region), **Doesn't match** (another game, edition, console or region, another barcode than the game's when you pasted all of Item Details, no such product on PriceCharting, or your export has the game under another ID), or **Can't check** (nothing here can name the ID), with what disagrees when you point at it;
- **Paid** beside **Value** (the game's value in that condition, from your exports), with a price that's out of line marked.

The rows that don't match, and the prices out of line, are listed at the top (**To look at**). Every row is in the CSV while it's ticked: untick one to leave it out, and fix it with **Change** (another ID) or **Take it back** (the copy goes by title again), until you mark the copies uploaded. **Settings > Collection > Sending to PriceCharting > A copy whose ID doesn't match** can leave such rows unticked until you tick them instead.

**Where PriceCharting's name for an ID comes from:** your own PriceCharting exports, which name every product you have (or had). For an ID none of them has (a game new to you), **Settings > Collection > Sending to PriceCharting > Look up PriceCharting IDs on PriceCharting** (off unless you turn it on) lets Squirrelcade read that ID's public page on pricecharting.com: in the background, one page at a time with a pause, once per ID (it's kept, so the card opens at once next time), and only the name and console, never prices. A row being looked up says so and fills in by itself; one that couldn't be read says why, with **Try again**. With it off, nothing is read from PriceCharting, and such a row says it can't be checked here: open its ID on PriceCharting to check it by eye.

Then export from PriceCharting as usual, and bring the export in. It brings each copy's value to the same copy here (not a second one); what you paid, the day and your notes stay Squirrelcade's. A free PriceCharting account takes one import and one export a week.

A copy you sold or removed here that PriceCharting still lists is on the same card (**Sold or removed here, still on PriceCharting**) until you remove it there: the next export doesn't bring it back, and once an export no longer has it, it's off the list.

## From your email

PriceCharting emails you a link to your export when you ask for one. Squirrelcade can watch your mailbox for that email and update your collection from it, so an update is one tap on PriceCharting:

1. **Settings > Email:** add your email account once: **Add an account**, with your address and an **app password** (a separate password your email provider makes for one app; for Gmail, make one at Google's app passwords page). **Provider** shows the steps, and **Test** checks it.
2. Turn on **Stash updates from your email** (Settings > Features), then on Settings > Collection > Stash updates from your email, choose which account or accounts to read under **Accounts to read** (none chosen: all of them). PriceCharting's emails go to another mailbox? Add it as a second account and choose it there.
3. On PriceCharting, **My Collection > Download (CSV)** as usual. Within half an hour (**Check the mailbox every**), Squirrelcade finds the email, downloads the export from its link, and updates your collection, with the same safety check as an upload.

**Stash updates** shows the last look at the mailbox, with **Check now** and **Export on PriceCharting**.

What it does with your mailbox:

- It signs in with the app password and looks only for emails from PriceCharting's address (`vgpc.com`) with "Exported Collection: Video Games" in the subject, from the last 7 days. It never marks, moves or deletes anything, and uses each email once.
- It downloads an export only from PriceCharting's storage (Google's), so an email pretending to be PriceCharting's can't send it elsewhere.
- Gmail finds the email even when a filter keeps it out of your inbox (Squirrelcade looks in All Mail).
- Outlook.com and Microsoft 365 mailboxes can't be read with a password; a forwarding rule to another mailbox works.

With a wishlist on PriceCharting, its **deal emails** (a game listed on eBay below the market value) are read the same way and listed on **Acorns > Deals**: see [the wishlist](wishlist.md#deals).

Squirrelcade can't ask PriceCharting for the export itself: that would mean signing in to PriceCharting as you, which isn't allowed. **Settings > Collection > Reminders > Remind me to export after** (7 days, say) sends a message with PriceCharting's page when your newest export gets old, so the tap is easy to remember.

## A spreadsheet of your own instead

No PriceCharting account? Keep your collection in a spreadsheet and upload it the same way, saved as CSV (in Excel: File > Save As > CSV; in Google Sheets: File > Download > CSV). Each row is a game you own; it needs a **Title** and a **Console** column, and can have more:

| Column | Also read as | What goes in it |
| --- | --- | --- |
| Title | Name, Game, Product name | The game's title. |
| Console | Platform, System | The console: PriceCharting's name ("PlayStation 2", "Super Famicom") or another common one ("SNES", "Super Nintendo (SNES)", "Microsoft Xbox", "PS4"). A region tag after it ("Nintendo 64 [EU]", "(PAL)") counts as the region. |
| Condition | Completeness, Includes, Ownership | Loose, CIB (complete), New or Sealed, Graded, Game and box, Game and manual, Box only, Manual only. |
| Quantity | Qty, Copies | How many copies (1 when empty). |
| Value | Current value, Your price, Price | What it's worth: `12.34`, `$12.34` or `12,34 €`. |
| Price paid | Paid, Cost | What you paid. |
| Date purchased | Purchase date, Date added, Created at | `2026-09-28`, `9/28/2026` or `28.09.2026`; a file that writes the day first (`25/04/2022`) is read that way. |
| Region | Country | Japan, PAL (Europe, Australia, or a European country) or Asia; empty (or USA) for North America. |
| Notes | Comments | Anything. |
| Barcode | UPC, EAN | The game's barcode: Store Mode then knows the game when it's scanned, with no barcode service. |
| Collection status | Status, User record type | Rows on a wish list, sold or on order are left out. |
| Category | | Rows that aren't games (systems, accessories) are left out. |

Commas, semicolons or tabs between the columns all work.

## From another collection app

Exports from these apps go in as they come, on **Stash updates** like a PriceCharting export:

- **CLZ Games:** export to CSV (Title and Platform, with Collection Status, Region, Completeness, Purchase Date, Purchase Price and Barcode if you pick them). Only games **In Collection** or **For Sale** come in, and their barcodes are saved.
- **GAMEYE:** export the collection spreadsheet. Only **Games** marked **Owned** come in, with their Ownership (CIB, Loose...), your price, what you paid and when you added them.
- **VGCollect:** the backup CSV (Settings > Export). Its Cart, Box and Manual marks become the condition, its price is what you paid, and a region tag after the console ("[EU]") the region; hardware and accessories are left out. (Read from VGCollect's documented layout; tell us if your file reads wrong.)

The report after the upload says how many rows were left out and why.

The upload's report says what it couldn't read (a condition it doesn't know, an amount that isn't one...). Each upload is your whole list: its games that PriceCharting's export already brought aren't doubled, the others are added, and a game your previous spreadsheet had and this one doesn't waits on Review (with the same safety check). A later PriceCharting export takes over the spreadsheet's copy of the same game, with its value. For the watched folder, name the file like PriceCharting's (`collection_YYYYMMDD.csv`) or add your own pattern (Settings > Collection > File name pattern).

Values come from your sheet, so they're only as current as you keep them.

## The Collection page

- **List** or **Grid** (cover art and titles); your browser remembers which.
- **The A–Z bar** at the right side of a long list: tap a letter to jump to the first game starting with it (# for a number), on whichever page it's on; a list sorted another way is put in A to Z order first. Letters with no games are dimmed. Settings › Interface › Tables › **A–Z bar from** sets how long a list must be to have it (40 games; 0 for none).

**Box art or a table, everywhere.** The game lists have a **Box art · Table** switch at their top, remembered on each device: the Stash (its List and Grid), Series and a series' games, a console's games, the Acorns wishlist, a set's games, the PC library (Steam's own box art for a Steam game), the PC wishlist, Copies, Upgrades, the Backlog and For sale; Past releases and Coming soon show box art year by year and month by month. Settings › Interface › Tables › **Game lists open as** says how a list opens the first time.
- Filters by console, region, condition and title; by what you played ([What you played](playing.md)); and by where a copy is, its tags, and whether it's lent or for sale ([Your copies](your-copies.md)). Click a column's heading to sort by it, and again for the other way (titles A to Z first; value, price paid and Added most or newest first). The sort menu does the same in the grid and on a phone, with a button beside it to reverse it.
- A copy from another region has a badge (JP, PAL, Asia).
- **Download > What's shown here (CSV)** gives the copies on the page as a spreadsheet that Excel or Google Sheets open: every copy with its console, region, condition, value, price paid, dates, the catalog game it counts as, what you played of it and its storage location. It follows the page's filters.
- **Download > Everything (Excel workbook)** gives one .xlsx file with a tab for each part: a summary by console, the whole collection, the wishlist, each console's missing games, what you played, your loans, the games for sale, your notes, the PC library and the Top 100 lists of the consoles you collect.
- **Spending** shows what your copies cost by the month you bought them, with a monthly budget if you set one (Settings > Collection).

Click a title or a cover to open the **game drawer**: your copies with their value over time, where else you have the game, its catalog status, its acorns on the wishlist, your note on it, and links to its prices.

## The collection audit

**Stash > Collection audit** checks your shelves against Squirrelcade, shelf by shelf. You photograph a shelf. Squirrelcade reads the spines, ticks off the copies you've logged, and lists the games on the shelf that aren't in Squirrelcade yet. Your progress is kept, so it can take a weekend or a month.

1. **Start the audit.** Give it a name if you like, and choose all your consoles or only some. Only physical games count: no hardware, no PC.
2. **Photograph a shelf.** Pick the shelf's console (the last one is remembered). Name the shelf if you like ("Office, case 3"). Then take a photo, or several for a long shelf. The phone reads the spines as [Check a shelf](store-mode.md#check-a-shelf) does, against that console's games, so each photo is of one console's games. With a vision model on (Settings > Features), it reads more.
3. **Look over what it found, then log the shelf.**
   - **Logged**: games you have on this console. Logging the shelf ticks their copies as seen. **Undo** takes a tick back.
   - **Not logged**: games on the shelf you have no copy of. **Add it** adds the game as Store Mode does, and its walk-through opens. It counts as seen.
   - **Unsure**: spines read only partly. Say which game it is (**It's ...**, or **Pick**), or **None**.
   - **You have it on another console**: shown apart, and never ticked. If the copy on the shelf is this console's, add it.
   - **Not it?** beside a game, or a tap on its box on the photo, says which game a spine really is. The fix is remembered for the next photo.
4. **Next shelf**, or **Done**.

For the spines a photo couldn't read:

- **Tick by hand** lists a console's copies not seen yet. Tap one you're holding to tick it, and tap it again to undo.
- **Scan a barcode** ticks a game's copies on its console, or offers **Add it** when you haven't logged it. Use the camera, or type the code (a handheld scanner types it for you).

The audit's page shows how far you've got: the copies seen of all of them, each console with its own bar, the shelves done (with their photos), and the games you added along the way.

**Not seen yet** lists the copies you've logged that no shelf had, by console. Once every shelf is done, these are the ones to look for. For each one, say what happened:

- **Found it** ticks it as seen.
- **Lent** asks who has it, and puts it on Stash > Loans.
- **Sold**, **Gave away** and **Lost** take it out of your collection, as Remove does. Squirrelcade asks first.

**Finish the audit** when you're done. Finishing keeps everything, and **Pick it up again** opens it again if more shelves turn up. After that you can start a new one.

Two settings, in Settings > Collection > Collection audit:

- **Keep the audit's shelf photos**: each shelf's photos are kept, made smaller, so you can look back at a shelf. Off: they're read and not kept.
- **A shelf's name becomes its copies' place**: the copies found on a named shelf get its name as their place ([Places](your-copies.md#places)), so the audit also fills in where each game lives. You can change it for each shelf.

## Statistics and the report

Statistics' **Paid** says what you recorded paying, and beside it your [estimates](your-copies.md#estimated-prices) for the copies whose price you don't know (never part of what you paid).

- **Nutshell > Statistics** counts your collection every way: copies and value by console, condition and region; games by the decade they came out and by genre (from IGDB); copies added each year, what you spent each year, what you played, and your most valuable copies. **Value by platform over time** shows each console's value at every collection update (the 12 most valuable, with the change since the first update); it starts with the updates Squirrelcade kept when you installed 0.13.0, and every update after adds a point.
- **Your goal**: Settings > Collection > Your goal takes how many copies (or games) you mean to have. Today and Statistics then show how far you are, the change over the last 12 months (the copies that came, by the day you bought them, less the ones that left) and when you'd get there at that pace. Once you're there, they say how many are over it, with a link to [what to sell](selling.md), and each copy you add (I bought it, Add a copy) says so as it's added: one in, one out.
- **Nutshell > Report** lists every copy by console with its condition, region and value (and what you paid and where it's kept), with totals, laid out to print or save as a PDF: **Print or save as PDF**. Handy for insurance, or a record of the collection.

## Copies

**Stash > Copies** shows each game with every copy you have of it: on each console and, with the PC library on, on PC.

- **Sealed, playable another way:** games you keep sealed that you can still play without opening them: owned on PC (Steam, GOG...), another copy that's open, or in RomM. **Which way to play** narrows it to one of those.
- **Sealed, no other way:** playing them means opening one, or getting another copy.
- **Same item more than once:** games you have twice or more on one console (two complete copies, or a sealed one and an open one). They're why the Stash page has more copies than games: **Games** counts each game once (these included), **Copies** counts every copy, as PriceCharting's Count does, and the small line under Copies says how many are **duplicates**: the second, third and further copies of the same item. Games plus duplicates make the copies.
- **More than once:** several copies, copies on several consoles, or a copy and the PC game. A copy is a physical item: a sealed one and an open one are two copies; a PC game is shown beside them but isn't counted as a copy ("1 copy, sealed, and on PC").
- **Everything.**

Games are put together by title (without edition marks such as "Collector's Edition"). When that's wrong, click the copy:

- **It's the same game as...** puts it with another game (a game with two names, such as a Japanese title).
- **It's a different game** puts it on its own (two games with one name).
- **Put it back with its title** undoes either.

## Regions

On consoles that can't play other regions' games (a setting: Settings > Consoles > Region-locked consoles), copies from another region are a console of their own: a Japanese Super Nintendo game counts on the Super Famicom, with its own catalog. On region-free consoles (the Switch, say), every region counts as one console.

## Value and prices

Each copy's value is PriceCharting's price in the export, for the condition you recorded (loose, complete, new...), in the currency set in Settings > General (Squirrelcade shows the export's amounts as they are; it doesn't convert between currencies). Squirrelcade keeps each copy's value from every export that changed it, so the game drawer shows its history, and the Consoles page shows how much each console's value moved since the previous update. Prices of games you don't own aren't known: PriceCharting's export only has your own.
