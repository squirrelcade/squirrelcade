# Order emails: what you paid, and On the way

Two optional parts read your order and purchase emails, so you type less when new games come in. Both are off until you turn them on in **Settings > Collection**, since they read more of your mailbox than PriceCharting's emails. They read the email accounts you add on **Settings > Email** (with an app password: see [Notifications](notifications.md)); each has an **Accounts to read** choice of its own: one account, several, or none chosen for all.

What they promise:

- Your mailbox is only read: nothing is marked read, moved or deleted, and no email larger than 5 MB is fetched.
- Only what's found is kept: the store, the day, the items and their amounts (and, so an email is read once, a fingerprint of its Message-ID). Never an email. The logs count emails and say nothing of what's in them.
- Nothing becomes part of your collection until you say so.

## What you paid, from your order emails

Turn on **Find what you paid in your order emails**. Then:

- **Find in my email**, under a copy's Price paid (its window): Squirrelcade searches your mailbox for order or receipt emails that name the game, from the last year (**Look at order emails from the last**), reads the newest few, and shows what it found: the store, the day of the order, the item's price, its share of the tax and shipping, and a link to the listing or order where it has one. The best one fills in the price paid and the day bought; another can be used instead. **Nothing is saved until you save the copy.**
- **Look up prices in my email**, on Stash > Improve: the same for the copies still missing a price (none paid and no estimate), the newest first, up to 30 at a time. Each one found waits beside its copy: **Use it** saves it, **Not this** forgets it, and **Fill in** opens the copy's window with it filled in. After a store haul (Improve's **Added here**), it's one click for all of them.
- **Find their prices in my email**, on Stash > Recently added (and from Store Mode's **Added here** card): the same for the copies added in the days shown there, each price found waiting on its copy to use or turn down.

On Gmail, the search is Gmail's own (the game's title as a phrase, with one of the words "order", "receipt", "purchase", "purchased", "bought" or "invoice"), so it's quick and finds the right emails. On other mailboxes it's the standard IMAP text search, and the reader decides which emails are orders.

### What counts as the price paid

**What counts as the price paid** chooses, for both parts here:

- **The item price only** (to start with): what the store listed the game at.
- **With its share of the tax.**
- **With its share of the tax and shipping, less any discount**: what it cost you, all in.

When an order has several games, its tax, shipping and discount are shared out by their prices: in a $20 and $60 order, the $60 game takes three quarters. A line for two copies counts as two at half its price each.

**Offers for several games** ("3 for $90"): what the offer came to is shared evenly between its games, at any shop, whatever each was listed at. A separate coupon is still a discount on the whole order. When the email doesn't make clear which games the offer covers, the prices stay as read.

**Shops whose orders are shared out evenly** (Settings > Collection > Prices from your order emails; empty to start) is for a shop that sells sets, or adds free games, where the prices on the lines say little. For a shop listed there, every game in an order gets the same price: what the order came to before shipping, divided by the games in it, free ones included. Tax, shipping and discounts are never added in, whatever **What counts as the price paid** says. Write the shop as On the way shows it, then how many games its sets hold: `Some Shop = 3`. When only some of its lines are sets, add the code their titles carry: `Some Shop = 3 BOX#`. The number is used only for a set that's still one line; once you split it, the games you split it into are what count.

### Who reads the emails

**Read order emails with** chooses:

- **The AI model, when one is set up**: the model of Check a shelf (Settings > Sources > Vision model; [Optional parts](features.md)), or your own helper. It reads any store's emails, answering with the store, the day, each item and its price, the tax, shipping and total, which Squirrelcade checks before using. Each email is asked about once (the reading is kept, not the email), at most 100 a day (**Emails to the AI model a day**). **With an outside AI service, the text of each order email it reads goes to that service** (OpenAI, Google, Anthropic, OpenRouter...), with email addresses, phone numbers and the lines of a postal address taken out first. A helper sends it where it does (Claude Code: to Anthropic, under your own plan); a model on your own computer keeps it at home. When the model can't answer, Squirrelcade's own reader reads the email instead.
- **Squirrelcade's own reader only**: no email goes to a model. It knows the usual stores' emails as well as it can: eBay, Mercari, Amazon, GameStop, Target, Walmart, Best Buy, Limited Run Games, Super Rare Games, Fangamer and Play-Asia. It reads an email's lines for the game's title and the price beside it, and the order's subtotal, tax, shipping, discount and total. A store whose emails are laid out unusually may give it nothing; then type the price as before.

## On the way

Games get here from your purchase emails (below), an order page or Amazon's order history pasted in, a purchases CSV, or a task of your own through Claude's connector (a key made to put games on On the way: [Claude and AI apps](ai-apps.md)). One purchase is listed once, however many of them say it: an order's email adds nothing for a game the connector put there that afternoon (it fills in the tax and shipping the connector didn't have), and a game that arrived or that you dismissed isn't put back. What makes two the same purchase is the order number, or, when one of them has none, the same game from the same store within three days. A second order of a game you already have on the way is a second copy, and is listed.

The page shows to start, email or not; **Settings > Features > On the way** hides it and its menu entry. To have your purchase emails read for it, turn on **Watch for games you bought: On the way** (Settings > Collection > On the way). Squirrelcade then looks through your purchase emails every 24 hours (**Look every**, from 1 hour to a week), from eBay and Mercari to start with. To add more stores to **Purchase emails from**:

- **Tap a store** under the list (Amazon, GameStop, Target, Walmart, Best Buy, Limited Run Games, Super Rare Games, Fangamer, Play-Asia): the stores whose order emails Squirrelcade's own reader knows.
- **Find my stores in my email** looks through your purchase emails from the last year (**Look at order emails from the last**) and lists every store they came from, with how many and the newest one's subject, the stores Squirrelcade reads first. Tick the ones you buy games from and **Add the ticked**. Only the emails' senders and subjects are read for this, and nothing is kept.
- **Type** any other store's web address and press Enter: a domain (such as `fangamer.com`) takes any address there.

Then **Save changes**. A purchase email is one whose subject says so ("Order confirmed", "You purchased", "Thanks for your order", a receipt), and not a shipping or delivery notice, a refund or a sale of yours: both lists are under **Show advanced**.

**Only games are listed.** What a purchase email or a pasted order page has that isn't a game (a mouse, a cable, a console, a membership) is left out. A game Squirrelcade is sure of always counts; for the rest it takes the AI model's word when one reads your emails, and otherwise goes by the item's name, so a game no catalog has still waits for you to say which it is. Amazon's order emails name only departments, so one with no Video Games in it lists nothing. To have everything bought from those stores listed, for you to dismiss, turn off **Only games** (Settings > Collection > On the way).

Each game bought goes on **Acorns > On the way** with the store, the day, the price paid (as counted above) and the listing or order. Squirrelcade matches the listing's title to the game it is when it's sure (its console named, its title's words all there); when it isn't, the listing's own title shows with **Is it ...?** and a search, for you to say. What's on the way:

- isn't in your collection: not counted anywhere, not on your lists, never sent to PriceCharting;
- shows in Store Mode: scan or search a game that's on the way, and its answer says so ("On the way: bought on eBay for $24.99"). **Add it** then uses what the email said;
- becomes a copy with **It's here**: in the condition guessed when the order was read (the listing's own words first, then **Shops that sell new games** and **Shops that sell used games** in **Settings > Collection > On the way**; with neither, the condition a game just bought gets), with the price paid, the day of the order and the store filled in, and its window opens on the whole screen for the rest (photos, notes, where it's kept), as Add it does. Two of the same in an order arrive one at a time. One that isn't matched to a game yet asks which game it is first: pick it from the search, or type its title and console when the search doesn't find it.
- leaves the list with **Didn't buy this** (a cancelled order, not a game, or a purchase read wrong). It stays under **Removed**, below the list, for 30 days, where **Put back** returns it.

**Find a game** in the list with the search box above it: type part of its name.

**The same purchase, listed twice.** When two lines look like one purchase said twice (the same game from the same store, days apart), each asks **Same purchase?** **Same purchase** joins them into one line that keeps what both said; **No, two copies** keeps both and doesn't ask again. Any line can be joined to another by hand the same way.

**Clear old ones.** Lines that never arrived and never got a Didn't buy this pile up. **Clear old ones** (above the list) lists the games still waiting whose order is older than a number of days (60 to start: Settings > Collection > On the way > **Clear old ones: older than**), with how many and the first few titles; change the days there, then **Clear** dismisses them all at once, as Didn't buy this would, or **Keep them** leaves them.

**Several games, one price.** A lot ("Xbox One Game Lot - Avatar, Aliens, Deus Ex"), a pack (Super Rare Games' packs of three) or a bundle comes in one line with one price. **Split it into its games** lists the games its title names, each matched on its console when Squirrelcade can, and shares the price evenly ("divide it by four"); type a game's own price and the others share what's left (a set bought in another currency takes no typed price). The window shows the share each game will get. Add or remove games, then **Split it**: each becomes a game on the way of its own, with its share of the price, tax and shipping, and arrives on its own. A line Squirrelcade didn't take for several games has **It's several games** for the same.

**Other currencies.** A purchase in another currency (a UK store's pounds) shows its price paid in your currency (Settings > General), at the rate of the order's day (the European Central Bank's rates, from Frankfurter: free, no account), with the store's own price beside it. **Turn other currencies into mine** (Settings > Collection > On the way, on) turns that off; then, or while the day's rate can't be had, the price paid is left for you to type.

GameFly's and Super Rare Games' order emails are read like the others: add `gamefly.com` and `superraregames.com` to **Purchase emails from**.

**An order page in, its games out.** **Add from an order page** (at the top of On the way): on the shop's order page (Amazon's order details, GameFly's, any shop's), press Ctrl+A, then Ctrl+C, and paste it in; or **Read a screenshot** of the page, read on your phone or computer itself (as Check a shelf reads spines; nothing is sent anywhere). Its games go on the way with their prices, matched as the emails' are, to check and add; the same page twice adds nothing.

**Amazon.** Amazon's emails don't name what you bought ("Ordered 2 items: Video Games, Electronics"), so with `amazon.com` in **Purchase emails from**, an order with a video game in it puts a line on On the way for each game, **Amazon order 111-…: a video game, its name not in the email**, with **Open the order on Amazon** and **Name it from its order page** (paste or screenshot it there: the order's unnamed games give way to the page's, with their prices). Its shipped and delivered emails aren't added again.

**A purchases CSV.** If you keep your purchases in a spreadsheet, save it as a CSV (columns by name: Order date, Order #, Item, ASIN, Qty, Unit price, Shipment status, Video game?) and turn on Settings > Sources > Purchases CSV. Upload it on **Stash updates > Your purchases**, or have a task of your own save new CSVs in its folder; Squirrelcade reads every CSV there once a day (each row once, by its order number and ASIN) and works out what it would change, without changing anything. It decides which items are games itself, by matching each one's name to the catalogs and IGDB (the CSV's Video game? column is only a hint): a name that ends with a console is that console's game even when its catalog hasn't it yet, and a pre-order whose name gives no console is the release IGDB has coming out after the order, put on the way with the day it's expected. Console games bought as digital codes are left out unless **Count console games bought as digital codes** is on (Settings > Collection > On the way; PC games always count), and listed under **Left out** with anything the CSV called a game that isn't one. The page lists the games you have whose copies could get their price, day, order number and ASIN from it (a copy's own price and day are kept), the games you bought that aren't in your collection, and the consoles you bought. Tick what to write and **Write the chosen**; each row is brought in once. Cancelled and returned items are left out. With your Amazon orders in the CSV, **Read Amazon's emails** (Settings > Collection > On the way) can be turned off.

**Amazon's order history.** On Amazon: Account > **Request your data** > **Your Orders**; when Amazon's email says it's ready, download it. Then **Amazon's order history** (at the top of On the way): choose the zip (or the CSV in it). Every item whose name says its console and is a game Squirrelcade is sure of goes on the way to check and add, with the day and its price before tax and shipping; games you have on that console already are left out, and so is anything brought in before.

**Check my email now** looks at once. **Tell me when something is on the way** sends a message (Settings > Notifications) when a look finds a new purchase; it's off to start with.

The first look goes back 14 days (**The first look goes back**); each look after starts where the one before ended, and each email is read once.

## Intake

**Acorns > Intake** shows every game coming in and what it still needs, from bought to ripped. Each game has a row with its steps: here, photos, on PriceCharting, ripped, and the rip recorded. A game leaves the page when its last step is done.

- **The cards at the top** count the games waiting at each step. Click one to see only those games.
- **The button on each row** is that game's next step: say it arrived, take its photos, or say how the rip went.
- **PriceCharting** needs nothing from you on this page: a game counts as sent once it goes out from **Stash updates > Send to PriceCharting**, and as done once PriceCharting's export brings it back.
- **The menu at the end of a row** skips a step for that game (you don't want photos of it, say), and puts it back.

**A stack at once:** press **Ready to intake games** and take one photo of the stack, spines facing you and titles the right way up. Squirrelcade reads the spines and matches them to the games on On the way and the ones already on this page. It can take a minute or more.

- **Games that need a look come first**: pick the right entry when more than one fits, search for another, or leave a spine out. Any match can be changed.
- **Then go down the stack**: a game on the way opens the It's here steps. A game already on this page goes straight to its pictures, starting at the first one not taken yet (one with no pictures left to take is passed over); no second copy is added, and its notes stay as they are. **Save and close** goes on to the next one. **Skip** leaves a game for later, and a game you've done can be opened again from the list.
- **The list is kept** if the page reloads, until you take a new photo.
- **It needs a vision model**: turn on **A vision model for Check a shelf** (Settings > Features) and say which model to use (Settings > Sources > Vision model). The whole photo goes to that model as one request. Without one, find each game on On the way and press **It's here**, or press **Take photos** on its row here. The stack photo works with On the way turned off too.

Settings > Features has a switch for the page and one for each of its photo, PriceCharting and rip steps, and **Intake: days a game stays**: a game added longer ago than that no longer shows (60 days; 0 keeps every game until it's finished). The rip steps show only for the consoles you rip (**Settings > Collection**). Games on the way show here only while **On the way** is on.

## Turning them on

1. Settings > Email: add your email account, with an app password, and **Test** it.
2. In **Prices from your order emails**, turn on **Find what you paid in your order emails**; choose **What counts as the price paid** and **Read order emails with**.
3. In **On the way**, turn on **Watch for games you bought: On the way**, and add the stores you buy from to **Purchase emails from**: tap them, or **Find my stores in my email**.
4. Save. On the way's first look comes within a few minutes; Settings > Tasks has it as **Look for games on the way**.
