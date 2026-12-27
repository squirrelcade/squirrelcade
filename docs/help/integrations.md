# Integrations

Squirrelcade works on its own: you can type in a collection by hand and nothing else is needed. Every outside part below is optional and makes it better. **System > Status > Integrations** shows a light for each one:

- **Green:** it's on and its last check worked.
- **Yellow:** it needs a look soon: a token about to run out, today's units nearly used, not run lately, or some items failed.
- **Red:** it's on and failing; the line says what went wrong in plain words.
- **Grey:** it's off or not set up.

Each line says when it last worked, links to its setting, and has **Check now**, which runs its check at once (System > Tasks shows it running). The card only shows what Squirrelcade already recorded, so it opens at once. Health at the top of the page says when a light is red, and the menu's System count includes the red ones. To get a message when a light turns red, turn on Settings > Notifications > When an integration turns red.

The **?** beside each line shows its part of this page.

## IGDB

The Internet Game Database: box art, genres, release dates, ratings, the consoles a game came out on, and which games had a disc or cartridge. It makes catalogs, covers, the Top 100's art, Top 20 and much of Roots better.

- **Needs:** free keys from Twitch's developer site (Settings > Sources > IGDB).
- **Leaves your server:** the names of the consoles it reads, never your collection.
- **Red?** The keys were refused (paste them again) or IGDB was down (it tries again).

## The mailbox (PriceCharting exports, purchase emails)

A mailbox Squirrelcade reads for PriceCharting's export emails (your collection's updates) and, if you turn it on, emails about games you bought (On the way).

- **Needs:** an email account's IMAP address and an app password (Settings > Email). Each account has its own line here: its name, when it last read or sent, and why it's failing.
- **Leaves your server:** nothing; Squirrelcade only reads.
- **Red?** The sign-in was refused (a new app password), or the server couldn't be reached.

## Notifications

Messages from Squirrelcade: a summary after an update, a task that keeps failing, loans due, a game you want going on sale. By email, Pushover, Pushbullet, ntfy, Gotify, Discord, Telegram, Slack, a webhook or Apprise.

- **Needs:** the service's token or address (Settings > Notifications).
- **Leaves your server:** the message itself.
- **Red?** The service refused the last message: the line says what it answered. Send a test from Settings > Notifications after fixing it.

## RomM

Your RomM server's games, for the purple Play on RomM buttons.

- **Needs:** RomM's address and an API token (Settings > Sources > RomM).
- **Leaves your server:** nothing but the requests to your own RomM.
- **Red?** RomM can't be reached at its address, or the token was refused.

## Playnite's folder (the PC library)

Playnite's backups, read for your PC games (the PC library and PC wishlist).

- **Needs:** the folder Playnite backs up to, mounted into Squirrelcade (Settings > PC library).
- **Leaves your server:** nothing.
- **Red?** The folder can't be found or read, or a backup couldn't be opened.

## YouTube

Videos of each game's time and since, from the video channels you choose. **Light** (the start) needs no key and gives fewer videos; **Deep** needs a key and gives whole channels and Find its videos.

- **Needs:** Settings > Roots > Videos on a game's page on. Light needs nothing more: it reads each channel's newest uploads (about 15) from YouTube's public feed each night, and they're kept as they're found. Deep (Settings > Roots > How much of YouTube to use) also needs a free YouTube Data API key (Settings > Sources > YouTube); Automatic, the start, is Deep when a key is set.
- **Leaves your server:** Light: the channels' ids (asked of YouTube's public pages and feeds). Deep: the channels' names and the games searched for.
- **Yellow?** Light: nothing to run out of, so green. Deep: today's units are nearly used (they come back at midnight, Pacific time), or Deep is chosen with no key set.

## RetroAchievements

What you beat and mastered, from RetroAchievements.

- **Needs:** your username and web API key (Settings > Sources > RetroAchievements).
- **Leaves your server:** your username.
- **Red?** The key was refused, or the site was down.

## Xbox achievements

Your Xbox achievements, through OpenXBL.

- **Needs:** an OpenXBL API key (Settings > Sources > Xbox achievements).
- **Leaves your server:** your key, to OpenXBL.

## Steam

Your Steam achievements and play.

- **Needs:** a Steam Web API key and your Steam ID (Settings > Sources > Steam achievements).
- **Leaves your server:** your Steam ID.

## PlayStation trophies

Your PlayStation trophies and platinums.

- **Needs:** a token from PlayStation's site (Settings > Sources > PlayStation trophies). It runs out every few months.
- **Yellow or red?** The token is running out or ran out: get a new one the same way and paste it.

## IsThereAnyDeal and GG.deals (PC prices)

PC game prices and deals, for the PC wishlist.

- **Needs:** free API keys (Settings > Sources).
- **Leaves your server:** the PC games on your wishlist.

## GameFly

GameFly's prices for the games on your wishlist, as a place to buy.

- **Needs:** nothing; turn it on in Settings > Sources.
- **Leaves your server:** the wishlist's game names.

## Exchange rates (Frankfurter)

The European Central Bank's rates, from Frankfurter, for two things: a purchase in another currency (a UK store's pounds, a Canadian shop's dollars) gets its price paid in yours, at the rate of its order's day (On the way); and when your currency isn't dollars, prices in dollars are shown in it.

- **Needs:** nothing. It's on while Settings > Collection > On the way > **Turn other currencies into mine** is on (it is to start), or Settings > General > Currency isn't USD.
- **Grey, "Not needed"?** Your prices are in dollars and purchases keep their own currency: nothing to set up.
- **Yellow?** Frankfurter didn't give a rate the last time it was asked: a purchase waiting for its rate gets it on a later look.
- **Leaves your server:** the two currencies' names and the order's day.

## The barcode lookup

Barcodes Squirrelcade doesn't know yet (Store Mode, Add a game) are asked of a barcode database.

- **Needs:** nothing for UPCitemdb; a key for others (Settings > Sources).
- **Leaves your server:** the barcode.

## Wikipedia and Wikidata

The catalogs (each console's list of games), the sets, Roots' articles, reviews of the time and awards, Top 20's best sellers, and the games of the year (with acorns for them).

- **Needs:** nothing.
- **Leaves your server:** the names of the pages read.
- **Red?** Wikipedia was busy or down: it tries again.

## The AI model (Check a shelf, Talk)

A vision model for Check a shelf (the spines a phone can't read in a photo of your shelf), for Intake's photo of a stack of new games, and for Talk.

- **Needs:** either a model's address and model name (and a key, if the service wants one) in Settings > Sources > Vision model, or **a helper of your own**: a program on your server that asks Squirrelcade for work and answers with your own AI plan, no API key in Squirrelcade (Help > Store Mode has one that uses Claude Code).
- **Green** with a helper means it asked for work in the last minute and a half; **red** means Squirrelcade is set to a helper but none is asking: is it running?
- **Grey, "Optional, not set up"?** Check a shelf still reads with the phone alone; Talk needs a model.
- **Leaves your server:** the photo or what you asked, to the model or helper you chose.

## Claude's plugin keys

Keys for Claude's plugin and other AI apps to read your collection (Settings > Sources > Vision model).

- **Needs:** a key made in Settings > Claude and AI apps.
- **Leaves your server:** the answers to what the app asks.

## The magazines folder and its night reader

Leaves: your magazine scans, read from a folder (never changed), their text read at night with Tesseract, and the games on their pages found.

- **Needs:** the folder mounted into Squirrelcade, readable by its account (Settings > Magazines). For Japanese magazines, the optional Japanese reader ([Leaves](magazines.md#japanese-magazines)).
- **Leaves your server:** nothing, unless you run the Japanese reader on another machine: pictures of pages go to the address you gave it. With **Download Japanese titles** on, Squirrelcade downloads title lists and sends nothing about you.
- **Red?** Usually the folder's permissions: Squirrelcade's account needs to read the folder and every file in it. Help > Magazines says how. Issues that couldn't be opened go back in line by themselves once they can.

## Your live friend files

Friends > Live link: your Squirrelcade's live files for friends (**Your live friend files**), and each friend's live link that yours reads (**<friend>'s live link**). Help > Friends > Live links has the steps.

- **Needs:** Share live turned on for a friend, a folder that a syncing tool carries to the cloud (Settings > Friends > Live links), and the file shared as Anyone with the link. For a friend's file, the invite they sent.
- **Leaves your server:** your live file is encrypted with the friendship's code; whoever has the link and the invite can read what your file shares.
- **Green:** your files were written (rewritten a minute after each collection update), or the friend's link was read lately.
- **Yellow:** a file hasn't been written yet (press Write now on the friend's card; check the folder is writable), or a friend's link hasn't been read yet or lately (Check now, or Read now on their card).
- **Red:** a friend's file was refused, and the line says why (a web page: share it as Anyone with the link; not found: ask for a new invite; another friendship or doesn't check out: ask for a fresh invite). The last good file is kept.

## Backups

Squirrelcade's own backups of its database, on a schedule.

- **Needs:** a folder with room (Settings > Storage and backups).
- **Yellow?** The newest backup is older than the schedule says, or the disk is nearly full.

## The HTTPS address

The address you open Squirrelcade at from outside, used in notifications' links. Over https, a phone keeps Store Mode for when there's no connection.

- **Needs:** an https address (Settings > General > Address of this Squirrelcade), from a reverse proxy or a tunnel.
- **Yellow?** It's plain http: everything works except Store Mode with no connection.
