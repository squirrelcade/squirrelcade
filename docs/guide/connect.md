# 4. Connect what you use

Each of these is optional, and each has one home: its card on **Settings > Sources** (your email accounts on **Settings > Email**, which is only that list; what reads or sends with them is chosen on each feature's own page; messages on **Settings > Notifications**). The card has the switch, the steps (open **Set it up, step by step**), the keys it needs and a **test** button; Settings > Features has the same switches, each with a link to its card. Do them in any order, any day. **Settings > Features** lists every one of them (and a few more) with what it needs, a padded time ("about 10 minutes; give it 25": setting up outside accounts usually takes longer than it looks) and whether it works now, and **Set it up with AI** copies a prompt for that one feature (also at [docs/ai/features](https://github.com/squirrelcade/squirrelcade/tree/main/docs/ai/features)). Nothing here is needed to use Squirrelcade.

| What | What it gives you | What it needs | Time |
| --- | --- | --- | --- |
| [Covers and game details](#covers-and-game-details-igdb) | Box art, genres, series, developers; a much better wishlist | A free Twitch developer application | 5 minutes |
| [Messages](#messages) | A summary after each update, alerts, release reminders | Email, or a phone or chat app | 5 minutes |
| [Exports from your email](#exports-from-your-email) | Your collection updated by itself after you export on PriceCharting | An email account and its app password (Settings > Email) | 5 minutes |
| [On the way](#on-the-way) | The games you bought, waiting to be checked and added when they arrive | Nothing, or an email account (for purchase emails) | 5 minutes |
| [Family and friends](#family-and-friends) | Viewers, a gift link for your wishlist, a game check without an account | Step 3 done | 10 minutes |
| [PC library](#pc-library-playnite) | Your PC games from every store, next to your console copies | Playnite on a Windows PC, a shared folder | 15 minutes |
| [Leaves](#leaves-your-magazine-scans) | Your magazine scans, read on any screen, searched and linked to their games | A folder of CBZ scans | 10 minutes |
| [Videos](#videos-youtube) | A game's reviews and trailers on video, from YouTube channels | Light: nothing. Deep: a free YouTube key | 2 minutes (Light), 10 (Deep) |
| [PC game prices](#pc-game-prices) | Prices and lows for the PC wishlist | The PC library, a free key | 5 minutes |
| [RomM](#romm) | Links from your games to your RomM, to play them | A RomM server | 5 minutes |
| [RetroAchievements](#retroachievements) | What you beat and mastered in classic games, in each game's drawer | A free account's key | 5 minutes |
| [Xbox, PlayStation and Steam achievements](#xbox-playstation-and-steam-achievements) | Your achievements and trophies, in each game's drawer (Steam's in the PC library) | A free key, or a sign-in token (PlayStation) | 5 minutes each |
| [Barcodes](#barcodes) | Store Mode naming barcodes it hasn't seen | Nothing, or a free key | 2 minutes |
| [GameFly's prices](#gameflys-prices) | GameFly's new and used prices beside the wishlist's games | Nothing | 1 minute |
| [Claude](#claude) | Ask Claude about your collection; if you like, tell it what you bought | The Claude app, Node.js | 10 minutes |
| [Selling, a goal, tests and rips](#selling-a-goal-tests-and-rips) | Listings written for eBay and Mercari, a goal, tested and ripped copies | Nothing | 5 minutes |
| [A start page or automation](#a-start-page-or-automation) | Your totals on Homepage; other tools asking what you own | The API key | 5 minutes |

Rather be walked through it? [AI-assisted setup](../help/ai-setup.md) gives a prompt, made for your Squirrelcade, for the AI you use: it asks which of these you'd like and takes you through each.

## Covers and game details (IGDB)

Free with a Twitch account: [IGDB keys](../help/features.md#igdb-keys) has the steps. **Check:** Settings > Sources > IGDB shows how many games it knows per console, and covers appear on the Stash page's grid within the hour.

## Messages

**Settings > Notifications:** each way of sending has its own switch, and shows its fields and setup steps once on. Email sends from one of your accounts on **Settings > Email** (add it there: its provider, Gmail, Yahoo, iCloud..., fills in the servers, and you make an **app password** at your provider; the steps link to the page), then choose **Send from** and **To** under Notifications > Email. Phones: Pushover, Pushbullet, ntfy, Gotify. Chats: Discord, Telegram, Slack. For automations: a webhook (n8n, Home Assistant) or Apprise. **Check:** an account's **Test** on Settings > Email, then **Send a test message**. See [Notifications](../help/notifications.md).

![Pushover turned on: its two setup steps, each linking to its page, then its two fields](img/notify-pushover.jpg)

## Exports from your email

PriceCharting emails a link to your export when you ask for one; Squirrelcade can pick it up from your mailbox and update your collection by itself. **Settings > Email:** add your email account once (**Add an account**: its provider, your address and an app password, which you type yourself; the provider's steps show there), and press its **Test**. Then turn on **Stash updates from your email** (Settings > Features) and, on **Settings > Collection > Stash updates from your email**, pick **Accounts to read** (none chosen: all of them). **Check:** the account's **Test** says it signed in and read the mailbox, and **System > Status** shows the mailbox light. Then **Settings > Collection > Reminders > Remind me to export after** 7 days sends a message with PriceCharting's page each week. See [Your collection](../help/collection.md#from-your-email).

![Stash updates from your email turned on, with its options](img/features-mail.jpg)

## On the way

**Acorns > On the way** keeps the games you've bought until they arrive (**It's here** adds each one, with the store, the day and the price filled in). It's in the menu to start (**Settings > Features > On the way** hides it); your purchase emails are read for it only with **Settings > Collection > On the way > Watch for games you bought: On the way** on (off to start). Ways in, any or all:

- **Purchase emails** (with an email account on Settings > Email, and **Accounts to read** in the On the way section choosing which): add your stores to **Purchase emails from** (eBay and Mercari to start; tap Amazon, Super Rare Games and the others, type `gamefly.com`, or **Find my stores in my email**). Amazon's emails don't name the game, so it waits as "a video game" until its order page names it.
- **A shop's order page:** **Add from an order page** on On the way: paste the page (Ctrl+A, Ctrl+C) or a screenshot of it.
- **Amazon's order history:** on Amazon, Account > **Request your data** > **Your Orders**; then **Amazon's order history** on On the way takes the zip.
- **A purchases CSV** of your own: **Settings > Sources > Purchases CSV** (off to start), then **Stash updates > Your purchases**. Nothing changes until you tick rows and press **Write the chosen**.
- **Claude**, with the plugin's On the way box ticked ([Claude](#claude)).

For a shop that sells sets or adds free games, **Settings > Collection > Shops whose orders are shared out evenly** gives every game in its orders the same price (`Some Shop = 3`: the shop, and the games a set holds).

See [Order emails](../help/orders.md).

## Family and friends

- **Viewers:** **System > Users > Invite someone** makes a link that works once; they choose their own password and can look at everything but change nothing. What you paid and your notes stay yours unless you share them (Settings > Security).
- **A gift link:** **Acorns wishlist > Share** makes a link to your top picks that anyone can open without an account (with Cloudflare Access, add the bypass in [step 3](phone.md#cloudflare-tunnel-with-cloudflare-access-a-web-address-behind-a-sign-in)).
- **"Shopping for them?"** Settings > Security > "Check a game without signing in": the sign-in page on a phone scans a game and says whether you have it, with its price.

See [Sharing your collection](../help/sharing.md).

## PC library (Playnite)

1. In [Playnite](https://playnite.link) on your Windows PC: **Settings > Backup**, and set the backup folder to a shared folder on your server (a NAS share), with automatic backups on.
2. Add that folder to the compose file, read-only, and recreate the container:

   ```yaml
       volumes:
         - /path/to/Playnite Backup:/playnite:ro
   ```

   On a Synology share only its administrators may read, add `group_add: ["101"]` (the administrators group) under the service.
3. **Settings > Features:** turn on **PC library (Playnite)** and save. In Docker, Squirrelcade looks in `/playnite` by itself (its own page, **Settings > PC library**, appears in the menu once it's on).

**Check:** **PC library** lists your games within a few minutes. See [PC library](../help/pc-library.md).

## Leaves (your magazine scans)

1. Each magazine in a folder of its own, its issues CBZ files (with their `ComicInfo.xml`).
2. Add the folder to the compose file, read-only, and recreate the container:

   ```yaml
       volumes:
         - /path/to/Magazines:/magazines:ro
   ```

3. **Settings > Features:** turn on **Leaves: your magazine scans** and save. In Docker, Squirrelcade looks in `/magazines` by itself (**Settings > Magazines** has the rest: the text that came with the scans, **Read the rest of their text at night** with Tesseract, already in the image, and who may read them).
4. Strategy guides, if you have some: put them in a folder named `Strategy Guides` inside the magazines folder, each one CBZ file named like `Title - Publisher Official Strategy Guide (Year) [PS2, XBOX].cbz` (only the title is needed). Each shows on its game's page; the ones with no sure match wait in **Leaves > Guides**.

**Check:** **Leaves** shows your magazines within a few minutes. The games found on their pages are linked (the doubtful ones on **Leaves > Review**), and a review a game's Roots cites from an issue you have shows **Open your scan**. See [Leaves](../help/magazines.md).

### Japanese magazines (optional)

Tesseract reads Japanese pages poorly. A second, free program, the Japanese reader, does it better. Skip this without Japanese magazines: everything else works the same. Allow 20 minutes, and about 1.5 GB of free memory while it reads.

1. Add the reader to the compose file, under `services:`, level with `squirrelcade:`. Give it no `ports:`: it has no sign-in, and only Squirrelcade needs to reach it.

   ```yaml
     japanese-reader:
       build: https://github.com/squirrelcade/squirrelcade.git#main:tools/japanese-reader
       container_name: japanese-reader
       restart: unless-stopped
       mem_limit: 3g
   ```

2. Run `docker compose up -d --build`. Docker builds the reader from Squirrelcade's source code, which takes a few minutes the first time. It stops and starts by itself every 50 pages, to give memory back: that's normal.
3. **Settings > Magazines:** turn on **Read the rest of their text at night**, put `http://japanese-reader:8090` in **The Japanese reader's address**, turn on **Download Japanese titles** and save.

**Check:** the card **The Japanese reader** on Settings > Magazines says it answers. After the first night, it says how much is left. Japanese issues that already have text are read again too, after the others, and a large library takes many nights.

It finds about a third of the titles printed on Japanese pages, and asks on **Leaves > Review** when it isn't sure. If a magazine says **Which language?**, open it and choose. [Japanese magazines](../help/magazines.md#japanese-magazines) has the rest.

**Can't build in your NAS app, or no Docker?** The reader also runs on another computer at home with Node 22 or newer ([its own steps](../../tools/japanese-reader/README.md)). Then use that computer's address.

### PC magazines, the arcade and other consoles

These games have lists of their own, which come from IGDB, so they aren't found without [its keys](../help/features.md#igdb-keys) or before its next scheduled download. PC magazines need nothing else (name a lesser-known one in **Settings > Magazines > A magazine's consoles**, as `My PC Magazine: pc`). For the arcade and consoles you don't track, turn on **Find games of consoles you don't track** there.

## Videos (YouTube)

**Settings > Roots > Videos on a game's page** (off to start) shows a game's videos. **Light** (**How much of YouTube to use**: Light, or Automatic with no key) needs nothing: pasted videos, IGDB's trailers, the ones Wikipedia cites, and each **video channel's** (IGN, GameSpot, Gaming Historian to start) newest uploads, about its latest 15, read from its public feed at night. **Deep** reads each channel's whole list, and adds **Find its videos** (a search of each channel for one game, when you press it); it needs a free YouTube Data API key: [A YouTube key](../help/roots.md#a-youtube-key) has the steps, and it goes in **Settings > Sources > YouTube (videos)**. **YouTube's units Squirrelcade may use a day** (Settings > Roots, 8,000 of the key's 10,000) keeps the searches from using up the nightly reading's room.

## PC game prices

Needs the PC library. A free key: sign in at [isthereanydeal.com](https://isthereanydeal.com), open its [apps page](https://isthereanydeal.com/apps/my/) and register an app. **Settings > Sources > IsThereAnyDeal (PC game prices):** paste the key, pick your store country, **Save and test**.

## RomM

In your [RomM](https://github.com/rommapp/romm): your profile > **API tokens** > a new token with the **roms.read** and **platforms.read** scopes only. **Settings > Sources > RomM (your ROM library):** RomM's address and the token, **Save and test**. See [RomM](../help/romm.md).

## RetroAchievements

On [retroachievements.org](https://retroachievements.org), signed in: **Settings**, then copy your **Web API Key** from the Keys section. **Settings > Sources > RetroAchievements:** your username and the key, **Save and test** (it says how many games you have progress in). See [What you played](../help/playing.md#retroachievements).

## Xbox, PlayStation and Steam achievements

- **Xbox:** sign in at [xbl.io](https://xbl.io) with your Microsoft account and copy the API key from its profile page. **Settings > Sources > Xbox achievements:** paste it, **Save and test**.
- **PlayStation** (unofficial): sign in at [playstation.com](https://www.playstation.com), then open [ca.account.sony.com/api/v1/ssocookie](https://ca.account.sony.com/api/v1/ssocookie) in the same browser and copy the 64 characters after npsso. **Settings > Sources > PlayStation trophies:** paste them, **Save and test**. The token lasts about two months; Squirrelcade tells you when it needs a new one.
- **Steam** (needs the PC library): a free key at [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey), and your profile's game details public (Steam, your profile, Edit Profile, Privacy Settings). **Settings > Sources > Steam achievements:** the key and your profile, **Save and test**.

**Check:** each read says how many games it found; the progress shows in each game's drawer (Steam's beside each game in the PC library). See [What you played](../help/playing.md#xbox-achievements-and-playstation-trophies) and [PC library](../help/pc-library.md#steam-achievements).

## Barcodes

Store Mode names a barcode it hasn't seen by asking a barcode service: **Settings > Sources > Barcodes**. UPCitemdb needs nothing (about 100 lookups a day); [UPC Database](https://upcdatabase.org) needs a free account's key, alone or after UPCitemdb. Every name is kept for good, so each barcode is asked once.

## GameFly's prices

**Settings > Sources > GameFly:** turn on **GameFly's prices on the wishlist**. Its new and used prices then show beside the wishlist's games on the consoles it sells, read once a day. No account.

## Claude

**Settings > Claude and AI apps:** turn on **Let AI apps read your collection**, check **Squirrelcade's address on your home network**, and **Download the plugin**; in the Claude app, **Customize > Plugins > Add > Upload plugin**. It works in Cowork and Claude Code on your computers at home (it needs Node.js) and only reads, unless you tick **This plugin may also put games on On the way** before downloading: then Claude, or a task of yours, can note a game you bought; it waits on On the way. Claude can also read your own buying rules, which you write on **Acorns > Your buying rules**. See [Claude and AI apps](../help/ai-apps.md).

## Selling, a goal, tests and rips

Nothing to connect, only your own numbers, in **Settings > Collection**: **Selling** (eBay's and Mercari's fees, what shipping costs you, what a meal costs, the tag of a copy you keep), **Your goal** (how many copies or games you're aiming for), and **Your copies** (the consoles whose games you rip). See [Selling your games](../help/selling.md).

## A start page or automation

**Settings > Security > API key** shows the key. [Homepage](https://gethomepage.dev)'s customapi widget can show your totals from `GET /api/v1/stats`; any tool can ask whether games are owned with `POST /api/v1/owned`. Send the key in the `X-Api-Key` header. See [the API](../API.md).

## Friends' live links

Friends' collections that stay current by themselves (for a friend with a Squirrelcade of version 1.4.0 or later): Squirrelcade writes an encrypted live file for each friend you share with into a folder (**Settings > Friends > Live links**; `/config/friends-live` in Docker), something you already use carries that folder to the cloud (Google Drive for desktop, Synology Cloud Sync, rclone or Dropbox), you share each file as **Anyone with the link**, paste its link on the friend's card, and send the friend an invite once. About 15 minutes if a sync tool is already there: give it 30. The prompt for it is [docs/ai/features/friends-live.md](https://github.com/squirrelcade/squirrelcade/blob/main/docs/ai/features/friends-live.md).
