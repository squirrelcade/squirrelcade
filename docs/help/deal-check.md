# Squirrelcade Saves

**Squirrelcade Saves** is Squirrelcade's browser extension for Edge, Chrome and other Chromium browsers (it used to be called Deal check). On a store's page, it puts a badge on each game listed so you can see whether you already have it, its acorns on your wishlist, and PriceCharting's prices without leaving the page.

On the stores it reads, it runs by itself as a page loads (and as more results load when you scroll). On any other site, select the game titles and use its toolbar window (`Alt+Shift+S` opens it). It reads only the page you have open: it never opens other pages or scrolls for you.

## What each badge shows

The badge's color gives the answer at a glance: **green** when it's sure (`H`) you have the game (on that console or another), **red** when it's sure (`H`) you don't, **grey** when it's medium (`M`) or low (`L`) confidence and worth a look, and **plain** when a copy is on its way to you.

Each badge has:

- **The Stash's chest and the console marks:** the chest is filled when you have the game on that console, soft red when it's on its way to you (from [On the way](orders.md#on-the-way); hover for the store and order date), half filled (its lower right) when you have it on another console or PC, and grey when you don't. Beside it are the marks of the consoles from the listing's era the game came out on (plus PC), in color where you have it (only lit as far as the chest agrees). Click the chest or marks to open Squirrelcade's game drawer over the store's page.
- **Your acorns:** its acorns and priority (or "Acorns" when it isn't on your wishlist, along with your current preference if set). Click to pick your preference (Must Have, Strong Interest... down to Do Not Recommend); Squirrelcade saves it and rechecks the badge.
- **Flags:** shown when the listing mentions a **Game-Key Card**, **Code in box**, **Digital** (digital code), **Import** (another region's release, such as "(JPN Import)", "(PAL)", an Asian cover or a non-US key) or **Marketplace seller** (a third-party seller on Amazon or Walmart; hover for the seller's name).
- **PriceCharting:** click to read PriceCharting's loose, complete (CIB) and new prices beside the listing's price (and your copy's value, if you have one), a **deal meter** comparing the listing's price against the usual price (PriceCharting's new price plus $5 typical shipping: **Overpriced**, **Pricey**, **Fair**, **Deal** or **Steal**), and a link to PriceCharting. PriceCharting is only read when you click the button, from your browser.
- **H, M or L:** how sure the answer is (**High**, **Medium** or **Low**). Click it for which game Squirrelcade takes the listing for, why it's that sure, and **Wrong game?** if it missed.

Accessories, amiibo, controllers and consoles a store lists among its games get no badge, and neither does an Amazon page outside Video Games (a book, a gadget).

## Lots (several games in one listing)

A listing of several games gets a purple **Lot** button (with a stack of boxes) on its badge. Nothing about a lot is read until you click it.

Click **Lot** and Squirrelcade reads the lot's games (from an eBay listing's description, its item specifics on an eBay item page, or else the listing's title, up to 50 games) and lists each one with whether it's yours (and what your copy is worth), on another console, maybe yours, or new to you (with its acorns if it's on your wishlist).

At the top is a verdict (**Worth a look**, **Maybe** or **Skip it**) from the price per game new to you on that console. **Acorns > Acorns ranking > Squirrelcade Saves > A lot is worth a look at** (under **Show advanced**; 500 cents / $5 per new game by default) sets where the line is. **Copy prompt for Claude** copies the lot and what Squirrelcade knows as a prompt for Claude (or any AI app) to ask for current prices and a verdict.

## The toolbar window

The toolbar button shows how many games Squirrelcade Saves found on the page. Click it (or press `Alt+Shift+S`) to see:

- counts of the games found, how many are yours, and how many are on your wishlist (plus counts for games on their way, low-confidence listings to check, and non-games left out);
- **Check again** (or **Check this page** on a site it doesn't read by itself, checking the titles you've selected: one title per line, up to 100 lines);
- **Copy for Claude**, which copies the page's games as a Markdown table to paste into any AI chat;
- **Auto: on / off**, which turns automatic checking off or on for that store;
- **Clear badges**, which removes the badges from the page;
- **Find PriceCharting IDs**, shown when copies on **Stash updates > Send to PriceCharting** still wait for their PriceCharting ID. Each click searches PriceCharting for five of them and lists the games it found under each copy on that page, for you to check and pick. It saves nothing by itself.
- **Get PriceCharting's pictures**, shown when **Show PriceCharting's picture beside a copy's cover photo** is on (Settings > Collection) and some copies with a PriceCharting ID don't have its picture yet. Each click reads a few products' pictures from PriceCharting and keeps them in your Squirrelcade, where a copy's window shows them beside your cover photo. The first click asks for permission to read PriceCharting's picture host.

## Install (unpacked)

Squirrelcade Saves isn't in the Chrome Web Store or Edge Add-ons yet, so you load it from Squirrelcade's source folder (`extension/`):

1. Download or clone Squirrelcade's repository onto the computer you browse on (Node.js 22 is needed for the next step).
2. From the repository's root, install its packages and build the game drawer once (and again after updating the web app):
   ```
   npm install
   npm run build:extension --workspace @squirrelcade/web
   ```
   This puts Squirrelcade's drawer in `extension/drawer/` (which isn't in git).
3. Open your browser's extensions page (`edge://extensions` or `chrome://extensions`) and turn on **Developer mode**.
4. Click **Load unpacked** and choose the `extension` folder.
5. Pin **Squirrelcade Saves** to the toolbar from the puzzle-piece menu.

**Updates:** because an unpacked extension isn't updated by a browser store, Squirrelcade Saves checks `manifest.json` in its folder when the browser starts and every 10 minutes. When a newer `version` lands there after you pull updates, it reloads itself and shows "Squirrelcade Saves updated itself to ..." the next time you open its window. Refresh any store tab that was already open during the update.

## Connect it to Squirrelcade

Squirrelcade Saves talks to your Squirrelcade using a key of its own, so you give it your server's address and key once in its options:

1. In Squirrelcade, open **Settings > Security**. Under **Squirrelcade Saves key**, click **Copy** to copy your key (click **New key** only if you want to replace the current one; the extension then needs the new one). It opens only what the extension uses.
2. Click the Squirrelcade Saves toolbar button and click **Open Options** (later, click **Options** at the bottom of its window).
3. Enter **Your Squirrelcade's address**: the address you open Squirrelcade at in your browser (for example `http://192.168.1.20:7575`).
4. Paste it as your **Squirrelcade Saves key** (the API key works too). It is kept in this browser only.
5. Optional: **Don't log tabs in groups named** (default `Claude`, comma-separated). Every grey badge is recorded in Squirrelcade's unsure log (up to 500 entries) so repeated misreadings can be reviewed later; tabs in a tab group with one of these names still get badges but aren't logged, so an AI assistant's browsing doesn't fill your shopping log. Leave it empty to log every tab.
6. Click **Save and test**. The browser asks once to let the extension reach your Squirrelcade's address, then tests the connection and says when you're ready.

Because Squirrelcade Saves talks to Squirrelcade from your browser, it works wherever your browser can reach that address (your home network for most installs, or over a VPN such as Tailscale). Away from home when Squirrelcade can't be reached, automatic checking stays quiet on store pages.

## Which stores it reads

Stores with dedicated readers:

- **Amazon** (`amazon.com`, `amazon.ca`): search results, featured grids, product pages, and format lines such as "Digital Code in Box". Pages outside Video Games get no badges.
- **Walmart** (`walmart.com`, `walmart.ca`)
- **eBay** (`ebay.com`, `ebay.ca`): search results, scrolling carousels, and item pages.
- **Mercari** (`mercari.com`)
- **GameStop** (`gamestop.com`)
- **Target** (`target.com`)
- **Best Buy** (`bestbuy.com`, `bestbuy.ca`)
- **GameFly** (`gamefly.com`)
- **Video Games Plus** (`videogamesplus.ca`): Canadian prices are converted to US dollars for the deal meter using the daily ECB exchange rate from Frankfurter (`api.frankfurter.dev`).
- **Nintendo eShop** (`nintendo.com`)

Stores read automatically by the general reader (which finds repeated product cards, or a product page's structured data):

- **Limited Run Games**, **Super Rare Games**, **Fangamer**, **Woot**, **Play-Asia**, **eStarland**, **DKOldies**, **PNP Games** (`pnpgames.com`, `pnpgamesonline.com`), **Square Enix Store**, **Deku Deals**, **PlayStation Store**, **Xbox Store** and **Microsoft Store**, and **Kinguin**.

To turn automatic checking off for one store, open the toolbar window on that store and click **Auto: on**. On any site not listed above, select the titles you want checked and click **Check this page** in the toolbar window.

## When it gets a listing wrong

1. Click the **H**, **M** or **L** button on the listing's badge. The top of the window shows which game Squirrelcade thinks the listing is, followed by why it matched (or didn't).
2. Click **Wrong game?**.
3. Pick the right answer:
   - Search your games (filled in with what it read, on the listing's console; tick **Every console** to search across all consoles) and click the right game.
   - Or click **Not a game** (removes the badge and leaves that listing out from now on) or **A lot** (marks it as a lot so it gets the purple **Lot** button).

Squirrelcade saves your choice for that listing's words, rechecks the badge right away, and uses your pick on every later check. A corrected game shows as **H** (sure) and isn't logged as unsure.

To inspect or remove saved corrections, use the API (`GET /api/v1/deal-check/corrections` and `DELETE /api/v1/deal-check/corrections?listing=...`; see [the API](../API.md)).

**Adjusting the confidence cut-offs:** open **Acorns > Acorns ranking**, turn on **Show advanced**, and look under **Squirrelcade Saves** for **Green (sure) from** (default 95%), **Red (unsure) from** (default 75%), and **A lot is worth a look at** (default 500 cents).

**If a whole store stops showing badges:** store pages change their layout from time to time. Try **Check again** in the toolbar window, check that **Auto** is on, and run **Save and test** in Options to make sure Squirrelcade is reachable. If other stores work and one store finds no listings, that store's page structure likely changed.

## What leaves your browser

- Your Squirrelcade address and key stay in your browser's local storage.
- Listing titles, prices and console hints from the page you're viewing go only to your own Squirrelcade.
- **PriceCharting** (`pricecharting.com`) is only contacted when you click **PriceCharting** on a badge, **Find PriceCharting IDs** or **Get PriceCharting's pictures** in the toolbar window, directly from your browser without cookies. Its pictures come from its picture host (`storage.googleapis.com`), which is only contacted for **Get PriceCharting's pictures**.
- **Frankfurter** (`api.frankfurter.dev`) is only contacted for the day's exchange rate when a store prices in a currency other than USD, cached in your browser for the day.
- For an eBay lot, your Squirrelcade server reads that listing's description (`itm.ebaydesc.com`) only when you click the purple **Lot** button.
