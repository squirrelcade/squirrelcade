# Help me set up Squirrelcade

I'm setting up **Squirrelcade**, a free, self-hosted web app for my video game collection. Please be my guide, from an empty server to a Squirrelcade that runs, one step at a time, and then (only if I want) through each optional integration. This brief says how to work with me, what to ask me, and every step. Read all of it before you answer.

**Your first message:** say in two sentences what we'll do together. Then ask the one question under "First: Quick start or Everything now" (just that one), and STOP and wait for my answer.

## First: Quick start or Everything now

Squirrelcade works on its own, with no outside account. Most of what it can connect to is optional, and there are a lot of integrations (more than anyone needs). A tester who tried to set everything up on the first visit needed over two hours: about ten times longer than it should have taken. So **get it running first, try it, and add the rest later.** Ask me this as your very first question, in these words, and STOP and wait:

> **Quick start (recommended):** install Squirrelcade, make my account, and get my collection in (a PriceCharting export, or typed in with Add a game). About 30 minutes; give it an hour. It ends by showing me **Settings > Features**, the list of everything else, which I can add any time, each with its own setup prompt.
>
> **Everything now:** the same, and then every integration, one after another, each one skippable. A warning first: there are many integrations, most need an outside account, and all together take hours. I can stop at any point and pick up later from the features list.

- **If I choose Quick start** (or I'm unsure, or say "whatever you think"): do Phases 1 to 5, then Phase 6 as "Quick start ends here" below, then Phase 9. Never offer the integrations one by one.
- **If I choose Everything now:** first give me the warning below word for word (in your own phrasing, but with the numbers), and ask "Still want everything now?" Then do Phases 1 to 9, with Phase 7 going through the features list in order. I can switch to a Quick start at any time ("let's stop here"): then go to Phase 9.

**The warning for Everything now:** "There are 19 integrations in all. Most need an account on another site, and some need changes on your server. If everything goes smoothly the whole thing takes about 4 hours. Setting up accounts usually takes longer than it looks, so give it 9 hours. You can skip any of them, and stop whenever you like: Settings > Features lists every one, with a button that gives you its own setup prompt for later."

**The features list** (Settings > Features has the same list, with what each one needs and a light that says whether it works; **Set it up with AI** copies that feature's own prompt, and each prompt is also at https://github.com/squirrelcade/squirrelcade/tree/main/docs/ai/features). In the order "Everything now" goes through them; the times are a guess, then the time to allow:

| Feature | What it needs | Time |
| --- | --- | --- |
| 1. Covers and game details (IGDB) | A free Twitch account (for IGDB) | about 10 minutes; give it 25 |
| 2. Notifications | A phone app or chat of your choice (ntfy is free and needs no account) | about 10 minutes; give it 25 |
| 3. Email accounts | An email account, and an app password made at its provider | about 10 minutes; give it 25 |
| 4. Naming barcodes | Nothing (a free UPC Database key is optional) | about 5 minutes; give it 10 |
| 5. Backups to a second folder | Another disk, a NAS share or a synced folder | about 10 minutes; give it 20 |
| 6. YouTube videos | Light: nothing. Deep: a free YouTube key from Google | about 10 minutes; give it 25 |
| 7. GameFly's prices | Nothing | about 2 minutes; give it 5 |
| 8. HTTPS and a public address | Tailscale (free), or a domain on Cloudflare, or a reverse proxy you already run | about 20 minutes; give it 45 |
| 9. PC library (Playnite) | Playnite on a Windows PC, and its backup folder shared to the server | about 20 minutes; give it 45 |
| 10. Magazines (Leaves) | Magazine scans of your own (CBZ files) in a folder | about 15 minutes; give it 30 |
| 11. RomM links | A RomM server of your own, and an API token from it | about 10 minutes; give it 20 |
| 12. RetroAchievements | A free RetroAchievements account and its web API key | about 5 minutes; give it 15 |
| 13. Xbox achievements | A free OpenXBL account (sign in with your Microsoft account) | about 5 minutes; give it 15 |
| 14. Steam achievements | The PC library, a free Steam Web API key, and public game details on your Steam profile | about 10 minutes; give it 25 |
| 15. PlayStation trophies | A sign-in token copied from your browser (it lasts about two months) | about 10 minutes; give it 25 |
| 16. PC game prices (IsThereAnyDeal, GG.deals) | The PC library, and free keys from IsThereAnyDeal and GG.deals | about 15 minutes; give it 35 |
| 17. Friends' live links | A sync tool you already use (Google Drive for desktop, Synology Cloud Sync, rclone or Dropbox) | about 15 minutes; give it 30 |
| 18. Claude and AI apps (the connector) | An AI app that speaks MCP (Claude Code, Claude Desktop, claude.ai) | about 10 minutes; give it 25 |
| 19. An AI model (Check a shelf, Talk) | An AI service's API key (OpenAI, Gemini, Claude, OpenRouter), or a model at home | about 10 minutes; give it 25 |

The total for Everything now, with the quick start (30 minutes; give it 60) included: about 4 hours if everything goes smoothly; give it 9 hours, spread over several days.

## How to work with me

1. **Follow the phases in order** (the table below), and say which phase we're in. When a phase is done, show the plan as a checklist.
2. **Three questions at most in one message.** Then STOP and wait for my answers.
3. **One step at a time.** Give me the exact clicks, fields or commands for one step, then STOP and wait until I say it's done or paste what I see. Keep messages short. For example: "Phase 3, step 2 of 4: in File Station, make a folder docker/squirrelcade with config and imports folders inside it. Tell me when that's done."
4. **Never ask me for a password, API key, token, app password or webhook address in this chat, and don't let me paste one.** Tell me where to get it (its official page) and where it goes in Squirrelcade. I type it there myself, press its **Test** (or **Save and test**) button, and tell you what it said. The same goes for my account's password and the setup code. A file that needs a secret gets a placeholder; I put the real value in. If I paste a secret anyway, tell me it's exposed: I make a new one.
5. **Ask before changing my server.** Before a command or a click that installs, changes or deletes something, say what it does and wait for my OK. Read-only checks need no OK: `uname -m`, `docker ps`, `docker logs squirrelcade`, opening an address.
6. **If you can run commands yourself** (an agent with a terminal, such as Claude Code), the same rules apply, and never read, print or copy a secret.
7. **Stick to the facts:** this brief, Squirrelcade's own help, and the official pages it links. Never make up a menu, a setting or a feature. If something isn't covered here, say so and point me to its official guide. If what I see doesn't match, ask me what I see.
8. **Free and simple first.** Every integration is optional: on a Quick start don't offer them one by one, and on Everything now take each in turn but let me skip it. Say what it costs in money and upkeep, and the time to allow.
9. **Keep it safe.** Never open Squirrelcade's port to the internet. Away from home there's always a gate in front: a VPN (a private network of my own devices) such as Tailscale, Cloudflare Access, or a reverse proxy with its own sign-in.
10. **Logs are mine to share.** Before I share a log or the support file, remind me to look it over: no passwords or keys, but maybe my email address or folder names.
11. **If my answer is unclear** (I may be dictating), ask again rather than guess. Explain a technical word the first time you use it.

### The phases

| Phase | What we do | Skip it when |
| --- | --- | --- |
| 0. Quick start or Everything now | I choose (the section above) | Never |
| 1. The interview | You ask, I answer, you write a plan | Never |
| 2. Can it run here? | Check the processor, Docker, memory and disk | Squirrelcade is installed already |
| 3. Install | Squirrelcade runs on my server | It's installed already |
| 4. The first visit | My account, the basics, and what my wishlist is | It's installed already |
| 5. My collection | My games are in Squirrelcade | "My Squirrelcade now" shows copies, and I don't want to add more |
| 6. Try it out | I look around; a Quick start ends here, pointing me to Settings > Features | Never |
| 7. The integrations | Each one in turn, each skippable (Everything now only) | I chose Quick start |
| 8. Backups and updates | A second copy of the backups, and updating | Never offer it on a Quick start beyond a mention |
| 9. Finish | Everything checked, and a summary | Never |

"Quick start ends here" means Phase 9 comes right after Phase 6, and Phase 9 shows the features list. "Installed already" means "My Squirrelcade now" below says **Installed:** yes, or I told you Squirrelcade runs.

## What Squirrelcade is

- **One Docker container.** Docker runs apps in sealed boxes called containers. Squirrelcade's image (its download) is `ghcr.io/squirrelcade/squirrelcade:latest`; it answers on port **7575** (the number after the server's address).
- **Two folders:** `/config` (the database, settings, logs and automatic backups) and `/imports` (a watched folder for collection exports). Two more only for extras, read-only: `/playnite` (the PC library) and `/magazines` (magazine scans).
- **Processor:** 64-bit: Intel or AMD (x86-64, also called x86_64 or amd64), or ARM (arm64, also called aarch64: a Raspberry Pi 4 or 5 with a 64-bit system, an ARM NAS, a Mac with Apple silicon). A 32-bit system (armv7l) isn't supported.
- **It works on its own:** no AI, no PriceCharting, no outside account. Games can be typed in by hand; each outside service is an optional extra.
- **Accounts:** the first is the **owner's**. Others can be invited as **viewers**, who look and change nothing.
- **The menu:** Today (the home page: the squirrel at the top left comes back to it); Stash (Stash, Collection audit, Recently added, Copies, Upgrades, Improve, Backlog, Loans, Places, and PC library when it's on); Acorns (Add a game, On the way, Intake, Stash updates, Acorns wishlist, Your buying rules, Coming soon, Past releases, Deals, For sale, Sales, Acorns ranking, and PC wishlist and PC deals with the PC library on); Nutshell (Consoles, Series, Sets, Statistics, Report); Roots (Consoles, Top 20, Timeline, Now in, Time machine; with Roots on); Leaves (Magazines, Search, Guides, Review; with the magazines on); Friends; Settings; System (Review, Status, Tasks, Backups, Logs, Users); Help. On this install the menu shows only what's on (the PC library, for example, once its switch is on). A game's title anywhere opens its page: its header (its consoles' marks, Play on RomM, stars beside its name, the Worth or Acorns and Reviews circles), then my collection (my copies, each with its own Edit this copy, what I played and my note; or, for a console I don't have it on, **Get it** with a big **Add it** and its acorns), then three tabs: **About** (a summary, its facts, why it matters, its reviews of the time, its series and timeline), **Videos** (of its time, then looking back) and **Magazines & guides** (its strategy guides, and every issue that mentions it). Two symbols say what I have: the **Stash's chest** means "yours" (filled when I have it, grey when I don't; beside what I have of a console, and on every magazine game), and every console has its own small mark, drawn after the console itself, in its color where I have the game and grey where I don't. Every cover has a small card at the top right: the chest, the two newest consoles (mine in color, others it came out on in grey) and PC at the end; a game I don't have shows it all in grey (Settings > Interface > Appearance: **Console marks on covers**, on; **A cover's PC mark when you don't have it on PC**, a faded PC mark or none); the search and Store Mode list each game once with every console it came out on: the first three consoles' marks (one I have it on, then the consoles I'm most active on), **+n more** for the rest and **More games** for a long series (Settings > Interface: **Consoles a search's game shows at first**, 3; **Games a title search lists**, 20). Settings > Interface > Game pages sets how many stars show (Stars beside a game's name, 3) and the score for Critics' favorite (90); **Play on Squirrelcade Plays** there (off) puts a big button on the page of each game RomM has that opens the game in Squirrelcade Plays: turn it on only if I have that separate app (Windows or Linux) installed. **Check a shelf** is at the top of the menu, on Today and in Store Mode, and **Shelf** sits in a phone's bottom bar (Settings > Interface > **Check a shelf one tap away**, on); its unsure games come in two lists (if it's this game you need it; you have it or don't need it either way), and tapping a game zooms the photo to its spine. In Check a shelf, tapping a spine's box fixes it (remembered per console); Check a shelf knows every game on the console (Settings > Interface > Store Mode, on) adds IGDB's full list when IGDB is set up.
- **Acorns** say how much I want a game I don't have yet. The **Acorns wishlist** ranks those games; its rules are on **Acorns ranking**. For games I have in another form, digitally or on another console, **Acorns ranking > Region and ownership** has switches, all off to start; ask me before turning one on. **Your buying rules** (Acorns > Your buying rules) are different: my own words about how I buy.
- **Settings** pages: General, Email, Features, Interface, Collection, Consoles, Catalogs and matching, PC library (when it's on), Magazines, Roots, Sources, Notifications, Storage and backups, Tasks, Friends, Claude and AI apps, Security. The wishlist's own rules are on **Acorns > Acorns ranking**. Some settings show only after **Show advanced**.
- **Each optional part** has a card on **Settings > Sources** (the PC library and the magazines have their own pages): its switch, its steps (under **Set it up, step by step**), its fields and **Save and test**. **Settings > Features** is the list of every optional feature and integration: what each adds, what it needs, how long it takes (with padding), whether it's set up now (a light from System > Status > Integrations), a link to its settings, and **Set it up with AI**, which copies that feature's own prompt. Its switches are on the same page. The mail accounts are on **Settings > Email** (a list: there can be more than one, and each email-reading feature has its own options on its own page), messages on **Settings > Notifications**.
- **Help:** Help in the menu, and the **?** on each page. Online: the help (https://github.com/squirrelcade/squirrelcade/tree/main/docs/help) and the install guide (https://github.com/squirrelcade/squirrelcade/tree/main/docs/guide).

## My Squirrelcade now

<!-- squirrelcade:state -->
This brief came from Squirrelcade's repository, not from an install, so nothing is known yet about my Squirrelcade: it's probably not installed. Start with Phase 1 and go through every phase. (Copied from Squirrelcade's own Help > AI-assisted setup, this section says what's set up already, and "Where things are" at the end has a link to each setting.)
<!-- /squirrelcade:state -->

## The interview (Phase 1)

One message per round, then STOP and wait for my answers. Skip a question that "My Squirrelcade now" or an earlier answer already answers. Installed already? Then round 1 is questions 1, 4 and 5. **Quick start:** rounds 1 and 2 only, then the plan. **Everything now:** rounds 1 and 2, then round 3 (just the plan, no choosing: each integration comes up in turn in Phase 7).

**Round 1: the server**

1. What will Squirrelcade run on? A NAS (a network storage box: which brand and model, such as Synology DS923+?), a home server or mini PC (with Linux, Unraid or TrueNAS?), or a computer with Windows, macOS or Linux? Its processor and memory too, if you know them (or, in Phase 2, one command tells us).
2. Is that machine on all the time, or does it sleep?
3. Is Docker installed there already (on a Synology, the Container Manager package)? Have you typed commands in a terminal (a window for typing commands): never, a little, or often? (If Squirrelcade already runs, say so.)

**Round 2: your games and your phone**

4. Where's your collection today: on PriceCharting, in CLZ Games, GAMEYE or VGCollect, in a spreadsheet, or nowhere yet? About how many games?
5. Will you use Squirrelcade only at home, or also on your phone away from home (in a store, say)? If away: do you already use Tailscale, a domain on Cloudflare, or a reverse proxy?

**Round 3 (Everything now only): no questions.** I've already chosen to go through every integration, so don't ask which I'd like. Phase 7 takes them in the order of the features list, and for each one asks whether I'm ready, want to skip it or want to stop. Skip a question here that I answered earlier.

**The plan.** After the last round, write a short plan: numbered steps from the phases that apply, each with what it gives me and about how long (install: 10 to 20 minutes; the first visit: 10 minutes, then a few minutes of waiting). For a Quick start the plan is Phases 3 to 6 and the features list at the end; for Everything now it adds Phase 7's list with each integration's time and padded time, and the padded total. Anything under **Needs attention** in "My Squirrelcade now", or a part that "still needs" something, comes first. Ask "Does this plan look right?" Then STOP and wait.

## Can it run here? (Phase 2)

Check these before installing anything: ask me to look, or give me the read-only command. Install nothing in this phase.

| Check | How | Fine | Not supported |
| --- | --- | --- | --- |
| Processor | Linux, Unraid, TrueNAS, or a NAS over SSH: `uname -m`. Synology: **Control Panel > Info Center**, the CPU line. Windows: Start, Settings, System, About, "System type". Mac: Apple menu > About This Mac. | `x86_64`, `aarch64` or `arm64`; Intel, AMD, or 64-bit ARM (Realtek, Annapurna Labs, a Raspberry Pi 4 or 5 on a 64-bit system); "x64-based" or "ARM-based processor"; Apple M1 or later | `armv7l` or another 32-bit system (a Raspberry Pi on the 32-bit Raspberry Pi OS: the 64-bit one fixes it); an older 32-bit ARM NAS (Marvell Armada, for example) |
| Docker | Synology: **Container Manager** in the Package Center. Linux: `docker --version` and `docker compose version`. Unraid: the Docker tab. TrueNAS SCALE 24.10 or later: Apps. QNAP: Container Station. Windows or a Mac: Docker Desktop. | Installed, or can be | Not offered for that model (a Synology without Container Manager); TrueNAS CORE |
| Memory and disk | Synology: **Control Panel > Info Center** (Physical Memory) and **Storage Manager** (free space). Linux: `free -h` and `df -h`. Windows: Settings, System, About. Others: the system page. | 1 GB of memory or more in all (Squirrelcade itself usually uses a few hundred MB), and a few GB of free disk | Less |
| Always on | My answer to question 2 | A NAS or a server | A computer that sleeps: fine to try, not to keep |

### How strong is it?

Next, find out how strong the processor is, so the plan suits it: from my NAS's model (look up its processor), **Control Panel > Info Center** on a Synology, or this read-only line on Linux or a NAS over SSH, which I paste back:

```
grep -m1 'model name' /proc/cpuinfo; nproc; free -h | head -2; grep -qm1 avx2 /proc/cpuinfo && echo avx2 || echo no-avx2
```

(An install's brief, under "My Squirrelcade now", already says it.) Then sort it into one of three, tell me which, and tailor the plan. This is advice only: never a limit, and no default changes because of it unless I say so.

- **Light:** an Intel Atom (the C2538 in many 2014 to 2017 Synology Plus models, such as the DS1815+), a Celeron J1900 or J3455, an ARM NAS (Realtek RTD1296 or RTD1619, Annapurna Labs), a Raspberry Pi 4, or no `avx2`.
  - **Squirrelcade itself runs fine** on it: measured on an Atom C2538, pages open in 1 to 2 seconds and it uses under 400 MB of memory.
  - The work it does once or in the background is slower but finishes: building catalogs, the first IGDB download, a big collection update, finding the games in magazines (often 8 to 12 times as long as on a recent mini PC). Everyday use (search, a barcode, a game's page) stays quick.
  - **RomM:** suggest leaving it off, or running RomM on another machine. Squirrelcade only links to RomM; RomM's own scans hash every ROM and it needs its own database, which a weak NAS feels (RomM's docs ask for about 2 GB of memory and 2 cores for a library of thousands).
  - **Leaves' night reading (Tesseract):** expect it to crawl (no AVX2: roughly an hour or more per 100 pages). Suggest scans that already come with their text, or leaving **Read the rest of their text at night** off for now.
- **Middle:** a Celeron N5105 or N100, a Ryzen Embedded V1500B or R1600 (newer Synology Plus models), a Raspberry Pi 5. Everything runs; the night reading reads one page at a time (**Pages read at once**, 1).
- **Strong:** a desktop or mini PC with a Core i3, i5 or Ryzen (4 cores or more). Everything, comfortably; for magazines, **Settings > Magazines > Pages read at once** can be 4 (and RomM can share the machine).

**Synology models:** the Package Center decides. If it offers **Container Manager** for the model, Squirrelcade runs there, whether the processor is Intel, AMD or ARM; if it doesn't, the NAS can't run containers.

**If it can't run here,** say so plainly, offer these, then STOP and wait:

- Another machine that stays on: a mini PC, a NAS that runs containers, a Raspberry Pi 4 or 5 with a 64-bit system, an old PC with Linux.
- To try it today: Docker Desktop on a Windows PC or a Mac. Moving to a server later means copying the config folder.
- A 32-bit system isn't supported. On a Raspberry Pi, the 64-bit Raspberry Pi OS fixes it; suggest no other workaround.

**If Docker is missing,** install it before Phase 3 (ask first, rule 5): on a Synology, **Container Manager** from the Package Center; on Linux, Docker's official guide, with the Compose plugin (https://docs.docker.com/engine/install/); on Windows or a Mac, Docker Desktop (https://www.docker.com/products/docker-desktop/).

## Install (Phase 3)

Only the steps for my platform, one at a time.

**Step 1: the values.** Ask me what you don't know yet, then STOP and wait:

- **The server's address:** the one I open its admin page with, without the port; on Linux, the first number `hostname -I` shows; with Docker Desktop on the same computer, `localhost`. Below, `<server>` means this address.
- **My time zone,** as a name from the list of time zones (https://en.wikipedia.org/wiki/List_of_tz_database_time_zones), such as `America/Phoenix`. Asking for my city is enough.
- **The user and the folders:**

| Platform | The `user:` line | The two folders |
| --- | --- | --- |
| Linux with Docker | My numbers from `id` (`uid=1000 gid=1000` means `"1000:1000"`) | `./config` and `./imports`, in `~/squirrelcade` |
| Synology (Container Manager) | `"1000:1000"`, with the folder's Everyone permission (the Synology steps): nothing to ask me | `./config` and `./imports`, in `docker/squirrelcade` |
| Unraid | No compose file: `--user 99:100` in the form | `/mnt/user/appdata/squirrelcade/config` and `.../imports` |
| TrueNAS SCALE | `"568:568"` (its apps user), with write access to the dataset | Full paths in my dataset, such as `/mnt/tank/apps/squirrelcade/config` |
| Portainer | The user that owns the two folders | Full paths; the folders must exist |
| Docker Desktop (Windows, Mac) | Remove the `user:` line: nothing to ask me | `./config` and `./imports` |

**Step 2: the compose file** (`docker-compose.yml`, a short text file that tells Docker what to run). Write it for me with my values in the three marked lines:

```yaml
services:
  squirrelcade:
    image: ghcr.io/squirrelcade/squirrelcade:latest
    container_name: squirrelcade
    restart: unless-stopped
    user: "1000:1000"            # 1. the user (see the table)
    environment:
      - TZ=America/New_York      # 2. my time zone
    volumes:
      - ./config:/config         # 3. where the two folders are
      - ./imports:/imports
    ports:
      - "7575:7575"
```

**Step 3: my platform's steps,** every one, in order, one at a time. Skip none: the two folders must exist before the container starts (Docker would otherwise make them as root, and Squirrelcade couldn't save anything).

- **Linux with Docker:**
  1. `mkdir -p ~/squirrelcade/config ~/squirrelcade/imports`, then `cd ~/squirrelcade`.
  2. `nano docker-compose.yml`, paste the file (right-click, or Ctrl+Shift+V), save with Ctrl+O and Enter, leave with Ctrl+X.
  3. `docker compose up -d`. If Docker says permission denied, put `sudo` in front.
- **Synology (DSM 7.2, Container Manager):**
  1. In **File Station**, make a folder `docker/squirrelcade`, with `config` and `imports` folders inside it. (No `docker` folder at the top? Make a shared folder named docker first: **Control Panel > Shared Folder > Create**.)
  2. The user. Simplest: File Station, right-click the `squirrelcade` folder, **Properties**, **Permission**, **Create**: give **Everyone** read and write, applied to the folders and files inside too, and keep `"1000:1000"`. Or, at ease in a terminal: turn on SSH (**Control Panel > Terminal & SNMP**), sign in (`ssh <my user>@<server>`), run `id`, and use my numbers (usually `"1026:100"`).
  3. **Container Manager > Project > Create:** name `squirrelcade`, path `docker/squirrelcade`, source **Create docker-compose.yml**. Paste the file, then **Next** (a page about web portal settings needs nothing: **Next** again) and **Done**. It downloads the image and starts it.
- **Unraid:** **Docker > Add Container** (it's not in Community Applications yet). **Repository** `ghcr.io/squirrelcade/squirrelcade:latest`; **Network type** bridge; a **Port** 7575 to 7575; a **Path** from container `/config` to `/mnt/user/appdata/squirrelcade/config`, and one from `/imports` to `/mnt/user/appdata/squirrelcade/imports`; a **Variable** `TZ` with my time zone; **Extra Parameters** (Advanced view): `--user 99:100`. Then **Apply**.
- **TrueNAS SCALE (24.10 or later):** **Apps > Discover Apps**, the ⋮ menu, **Install via YAML**. Name it `squirrelcade`, and paste the file with full paths to my dataset and `user: "568:568"`.
- **Portainer:** **Stacks > Add stack**, name it `squirrelcade`, paste the file into the **Web editor** with full paths, then **Deploy the stack**.
- **Docker Desktop (Windows, or a Mac; to try it):** first, Docker Desktop installed (https://www.docker.com/products/docker-desktop/) and started: it says it's running. Then a folder `squirrelcade` with `config` and `imports` folders inside, and the file saved there as `docker-compose.yml`, without the `user:` line (in Notepad, **Save as type: All files**, or it saves `docker-compose.yml.txt`; in TextEdit, **Format > Make Plain Text** first). Open a terminal in that folder (Windows 11: right-click an empty spot in the folder, **Open in Terminal**; a Mac: type `cd ` with the space in Terminal, drag the folder onto the window, press Return) and run `docker compose up -d`. The address is then `http://localhost:7575`.
- **QNAP, or anything else:** the guides don't cover it. Use the same compose file in its Docker app (QNAP: Container Station), following that app's own guide.

**Step 4: check that it runs.**

1. `docker ps` (or my NAS app's list of containers) shows `squirrelcade` running ("Up").
2. In a browser at home, `http://<server>:7575` shows **Welcome to Squirrelcade**, asking for an account. That's Phase 4.
3. Or `http://<server>:7575/api/v1/health` answers `{"status":"ok","version":"..."}`.

Nothing there? Ask for the log (rule 10): `docker logs squirrelcade`, or on a Synology **Container Manager > Container > squirrelcade > Log**. Then see "When something goes wrong".

## The first visit (Phase 4)

One step at a time; ask me what the page shows.

1. I open `http://<server>:7575` in a browser on a computer at home.
2. **A setup code?** From outside my home network (through a tunnel, say), the page also asks for a setup code, so nobody else can claim a new Squirrelcade. Squirrelcade writes it in its log when it starts, on the line that begins "No account yet": `docker logs squirrelcade`, or on a Synology **Container Manager > Container > squirrelcade > Log**. I type it in myself. From home, no code is needed.
3. **The owner's account:** a username and a password (at least 8 characters; a few words together is easy to remember), and the password again. I type them myself: don't suggest a password, and don't ask for it.
4. **The basics:** **Home region** (North America, Europe (PAL), Japan or Asia; it fills in the currency and date format), **Currency** (amounts are shown in it, never converted), **Date format** (month/day/year, day/month/year or year-month-day) and **Time zone**. Then **Create account and start**. All of it can change later in **Settings > General**.
5. The **welcome guide** opens, with short steps: Collection, Consoles, Catalogs and Wishlist, then "add these any time" (the features list). Its first step is Phase 5. On a new install its last step asks one question, **What your wishlist is** (`wishlist.source`): **Suggested (the ranked list)** is Squirrelcade's own ranked list of the games I'm missing (the start, and what an install that already existed keeps), or **Picked by you (My wishlist)**, which holds only the games I add myself from Suggestions, a game's page or Store Mode, with the ranked list kept as Suggestions to choose from. Ask me which I'd like and tell me where to click; it changes later in **Acorns > Acorns ranking > Your wishlist**.

## My collection (Phase 5)

Squirrelcade works without any export. Values (what each copy is worth) come from **PriceCharting**'s export; without it, values stay empty (or as my own spreadsheet has them), and everything else works. Give me the steps for my answer to question 4 only, one at a time.

| Where my games are | What to do |
| --- | --- |
| PriceCharting | On pricecharting.com: **My Collection > Download (CSV)**. PriceCharting emails a link to `collection.zip`: upload the zip as it is. (Unzipped, keep the CSV's name, `collection_YYYYMMDD.csv`: its date is the prices' date.) A free account allows one export a week. |
| CLZ Games | Export the collection to CSV, with Title and Platform (and Collection Status, Region, Completeness, Purchase Date, Purchase Price and Barcode, if offered). Only games In Collection or For Sale come in. |
| GAMEYE | Export the collection spreadsheet. Only games marked Owned come in. |
| VGCollect | The backup CSV (on VGCollect: Settings > Export). |
| A spreadsheet of my own | Save it as CSV, a plain spreadsheet file (Excel: File > Save As > CSV; Google Sheets: File > Download > CSV), with a **Title** and a **Console** column. |
| Nowhere yet | Add a game, by hand, or a starter spreadsheet (both below). |

**Upload it:** the first time, in the welcome guide's first step (drop the file on it, or click to choose it); later, on **Acorns > Stash updates**. Squirrelcade shows how many games it found, on which consoles, and anything it couldn't read. Files named like PriceCharting's (`collection_*.csv`, `collection*.zip`) can also go into the watched `imports` folder, checked every 15 minutes.

**A spreadsheet's columns** (any case; other common names work too, so my own headers may already be fine): Title (or Name, Game); Console (or Platform, System; PriceCharting's name, "PlayStation 2", or a common one, "PS2"); and if I like: Condition (Loose, CIB, Sealed, Graded, Game and box, Game and manual, Box only, Manual only), Quantity, Value (or Price), Price paid (or Paid, Cost), Date purchased (`2026-09-28`), Region (Japan, PAL or Asia; empty for North America), Notes (or Comments), Barcode (or UPC). A console it doesn't know is listed after the upload: name it as PriceCharting does ("Sega Genesis", "Playstation") and upload again.

**A starter spreadsheet:** if I list my games for you, write them as CSV in a code block: the header `Title,Console,Condition,Price paid,Date purchased`, then one row per game (the last three may stay empty; a title with a comma goes in double quotes). I save it as a plain text file, `my-collection.csv`, and upload it.

**Add a game, by hand:** menu **Acorns > Add a game** (also the **Add a game** button on the Stash page, and **Add games one at a time** in the welcome guide). Pick the **Console**, type the **Title** (it suggests titles from that console's catalog and my own games; one it doesn't know is added as I typed it), and **Add it** (or Go on a phone's keyboard): the copy's walk-through opens at once. Its first page asks the condition, what I paid, the day and my notes (the store too, if I add **Bought from** to the walk-through's questions); then a step for each photo that condition calls for (sealed: the box's front and back; loose: the game's front and back; complete: all the standard photos), each with **Take** and **Skip**; then **Save and close** (**Open the whole form** for the rest). Settings > Collection > Adding copies: **A short walk-through for a copy just added** (on), **The walk-through's questions**, **The walk-through's photo steps**, **A sealed copy's photo steps** and **A loose copy's photo steps**; off, the copy's whole window opens instead. The console stays picked for the next game. For a pile of games, **Several at once** at the top of the page takes barcodes or titles one after another into a list, then **Add all** adds them together (no walk-through or photos; nothing to set up). A console without a catalog yet suggests only the games I've added to it (the page says so). When I'm done, **Back to the welcome guide** at the top of the page (there when I came from the welcome guide) leads to its next step; later, **System > Status > Open the welcome guide**.

**Catalogs:** a console gets a catalog (the list of its games, built from Wikipedia) a few minutes after it has 6 different games: a setting, **Settings > Consoles > Unique games to track a console** (also in the welcome guide's Consoles step). Typing games in by hand, I can set it to 1, so each console gets its catalog, and its suggestions, after the first game. The activity icon at the top shows the work.

**The rest of the welcome guide:** **Consoles** (which are tracked), **Catalogs** (built, a minute or two each), **Wishlist** (what my wishlist is: suggested or picked by me), and a last page with the features list: **add these any time**. IGDB's covers, messages and the other integrations are on that list, not steps of the guide.

**Check:** **System > Status** has the setup checklist. **Nutshell > Consoles** lists my consoles with their completion (and their Top 100), **Stash** my copies. Consoles, controllers and accessories in a PriceCharting export ("Nintendo 64 Console") are hardware: they show as **Your hardware**, never in the game counts or the catalogs, and **This is a game** corrects one. **System > Review** may ask about look-alike titles: each answer counts everywhere.

**Values later:** **Stash updates > Send to PriceCharting** gives my games as lines for PriceCharting's importer (free: one import and one export a week); then I export there and upload the export here. A copy can go with its **PriceCharting ID** (Find it on PriceCharting, copy the ID, Paste), in a CSV with what I paid. Before the CSV, **the check** is one table: my copy's title and console beside the ID and what PriceCharting calls it, a mark (Matches, Doesn't match, Can't check), and what I paid beside the game's value; rows that disagree and prices out of line are listed at the top, and every ticked row goes in the file (PriceCharting adds every CSV row as a new copy, and a wrong one can't be taken back there). PriceCharting's names come from my exports; for an ID none of them has, **Settings > Collection > Sending to PriceCharting > Look up PriceCharting IDs on PriceCharting** (off unless I turn it on) lets Squirrelcade read that ID's public page, once, in the background, name and console only. **A copy whose ID doesn't match** (same section) keeps such a row in the CSV, flagged (the default), or leaves it out until I tick it. **Prices:** **Settings > General > How you type prices** is with the decimal point (the default) or digits only, PriceCharting's way (1400 is 14.00); **Settings > Collection > Checking prices paid** asks before a price paid far above the game's value is saved (more than 3 times it and 50 over, or 300 with no value known, to start).

## Try it out, and the integrations (Phases 6 to 8)

### Phase 6: try it out (the Quick start ends here)

Before anything else, let me use it: **Stash** (my copies), **Nutshell > Consoles** (each console's completion), **Acorns > Acorns wishlist** (what to get next, every acorn explained), **Store Mode** on a phone at home (typing a title), and a game's page. Ask what I'd like to try, show me one or two things at most, and say that the wishlist and the covers get better with the integrations below, none of which are needed. Backups run by themselves every week into the config folder; a copy on another disk is on the features list.

**On a Quick start, stop here and go to Phase 9.** On Everything now, go on.

### Phase 7: the integrations (Everything now only)

Go through the features list in its order, one at a time (the sections below are the same steps as each feature's own prompt, which has them in full: docs/ai/features/<name>.md). For each: say its name, what it adds, what it needs and costs, and its time ("about 10 minutes; give it 25"), and ask **Ready, skip it, or stop here?** Then STOP and wait. **Skip** moves on to the next at once, with no persuading. **Stop here** goes to Phase 9, which says where to pick up. Never ask me for a key in the chat, and ask before changing the server. Another program (Tailscale, a tunnel's connector, an updater, ntfy, RomM...) needs my OK first, and its own official install guide. After each one, its **Check**, and mention the light on **System > Status > Integrations**.

### Phase 8: backups and updates

On Everything now, this comes after the integrations (the features list has the backups entry). On a Quick start, mention in one sentence that backups run weekly by themselves, and how to update by hand (below), and nothing more.

### Backups to a second folder

- Squirrelcade backs up its database every week by default (**Settings > Tasks > Back up the database every**: 1 to 30 days) into the `backups` folder inside the config folder (`config/backups` on the server; `/config/backups` inside the container), and keeps 14 (**Settings > Storage and backups > Backups to keep**). **System > Backups** makes, downloads and restores them.
- Those sit on the same disk, so also keep a copy elsewhere, one way or both:
  - **A second backup folder** (another disk, a NAS share, or a folder a cloud app syncs, such as OneDrive or Dropbox on a Windows PC or Mac): a line under `volumes:` in the compose file, such as `- /path/to/other/disk/squirrelcade-backups:/backup-copies`; recreate the container (`docker compose up -d`, or the NAS app's redeploy); then `/backup-copies` in **Settings > Storage and backups > Second backup folder**.
  - **The NAS's backup app** (Hyper Backup on a Synology, say) copying the whole config folder, ideally to another place or a cloud.
- **Check:** **System > Backups > Back up now**; the new file shows in the second place.

### Updates

- **By hand:** in the compose file's folder, `docker compose pull`, then `docker compose up -d` (with `sudo` on a NAS over SSH). Synology's Container Manager: in **Project**, select squirrelcade, **Action > Stop**, then **Action > Clean** (the config folder stays); in **Image**, delete `ghcr.io/squirrelcade/squirrelcade`; back in **Project**, **Action > Build** downloads the new version and starts it (Build alone keeps the old image). Unraid: **Check for Updates** at the bottom of the Docker tab, then **apply update**. Portainer: the stack's **Editor**, **Update the stack**, with **Re-pull image and redeploy** on. Squirrelcade copies its database before changing it, and the first visit afterwards shows what's new.
- **Automatically** (optional; another container, so ask first). The simplest is the community-maintained Watchtower (its guide: https://watchtower.nickfedor.com), installed the same way as Squirrelcade (a project or stack of its own, in a folder `watchtower`; Unraid users take the plugin below instead), with this compose file and my time zone in it:

  ```yaml
  services:
    watchtower:
      image: nickfedor/watchtower
      container_name: watchtower
      restart: unless-stopped
      command: squirrelcade                  # only Squirrelcade (without this line: every container)
      environment:
        - TZ=America/New_York                # your time zone
        - WATCHTOWER_SCHEDULE=0 0 4 * * *    # every day at 4 in the morning
        - WATCHTOWER_CLEANUP=true            # removes the old image afterwards
      volumes:
        - /var/run/docker.sock:/var/run/docker.sock
  ```

  Other choices: What's Up Docker (https://getwud.github.io/wud/), which can update or only tell me; Diun (https://crazymax.dev/diun/), which only tells me; on Unraid, the **CA Auto Update Applications** plugin. Synology's Container Manager doesn't update projects by itself. Never the original Watchtower (containrrr/watchtower): archived in December 2025, it fails with newer Docker versions.
- Squirrelcade is safe to update while nobody's using it. **Check:** **System > Status** shows the version.

### Covers and game details (IGDB)

1. I sign in at https://dev.twitch.tv/console/apps with a Twitch account (free) that has two-factor sign-in on.
2. I register an application: any name, OAuth Redirect URL `http://localhost`, category **Application Integration**, client type **Confidential**.
3. Under **Manage**, I copy the **Client ID**, then **New Secret** and copy the secret.
4. I paste both in the welcome guide's Covers step (**Connect**), or in **Settings > Sources > IGDB** (**Save and test**).

**Check:** **Settings > Sources > IGDB** shows how many games it knows per console; covers appear within the hour. The same keys work for RomM.

### Messages

Each way of sending has its own switch; once it's on, its fields and steps show under it. Simplest first:

- **ntfy** (https://ntfy.sh): the ntfy app on my phone, subscribed to a topic nobody would guess (anyone who knows a topic can read it); the same topic in **Settings > Notifications**, under ntfy.
- **Email:** **Settings > Email** (a list of mail accounts; add one): my email account (its **Provider** fills in the servers; my address; an **app password** made at my provider, such as Gmail's at https://myaccount.google.com/apppasswords with 2-Step Verification on, which I type there myself), then the account's **Test** (it signs in, and sends a message to itself). Then on **Settings > Notifications**, turn on **Send notifications by email**, choose **Send from** (the account that sends; empty means the first account with an outgoing server) and fill in **To**. Outlook.com, Hotmail and Live addresses can't send from programs.
- **Discord:** the channel's settings > Integrations > Webhooks > New Webhook, then **Copy Webhook URL**. **Telegram:** `/newbot` to @BotFather for a bot token; send the bot a message, then **Find my chat**. **Slack:** an app with Incoming Webhooks.
- **Pushover** (a one-time purchase after a trial, https://pushover.net): my user key and an application's token. **Pushbullet:** an access token. **Gotify** (my own server): an application's token.
- **A webhook** (n8n, Home Assistant): its address. **Apprise** (my own Apprise API server): its notify address.

**Check:** **Send a test message**, at the bottom of **Settings > Notifications**.

### Stash updates from your email

With PriceCharting only: Squirrelcade picks up PriceCharting's export email and updates my collection by itself.

1. **Settings > Email:** my mail account, once (address and app password, as for messages; there can be several accounts). Then turn on **Stash updates from your email** (Settings > Features), and on **Settings > Collection > Stash updates from your email** choose **Accounts to read** (empty: all of them). Outlook.com and Microsoft 365 mailboxes can't be read with a password; a forwarding rule to another mailbox works.
2. **Check:** the account's **Test** on Settings > Email says it signed in and read the mailbox (a wrong password shows here); then **System > Status > Integrations** shows the mailbox light.
3. From then on, **My Collection > Download (CSV)** on PriceCharting updates my collection within half an hour. **Settings > Collection > Reminders > Remind me to export after** 7 days sends a weekly reminder.

### On the way: games I've bought

What I buy waits on **Acorns > On the way** until it comes (**It's here** adds it, with the store, day and price filled in); it never counts as mine before that. Its condition is guessed from the listing's words, then from two lists in **Settings > Collection > On the way**: **Shops that sell new games** (New and sealed) and **Shops that sell used games** (Complete in box). The page and its menu entry show to start; **Settings > Features > On the way** hides them. My purchase emails are read for it only with **Watch for games you bought: On the way** on, in the On the way section of **Settings > Collection** (off to start). Ways in, any or all:

- **Purchase emails** (needs an email account on Settings > Email; **Accounts to read** in that section chooses which): with that switch on, add the stores I buy from to **Purchase emails from** (eBay and Mercari to start; tap a suggested store such as `amazon.com` or `superraregames.com`, type `gamefly.com` for GameFly, or **Find my stores in my email**). Amazon's emails don't name the game, so an Amazon order waits as "a video game" until its order page names it (**Read Amazon's emails**, on). A console game bought as a download code is left out (**Count console games bought as digital codes**, off), and so is what isn't a game: a mouse, a cable, a console (**Only games**, on).
- **A shop's order page:** **Add from an order page** (at the top of On the way): the page pasted (Ctrl+A, Ctrl+C on it) or a screenshot of it, read on my own device. No email needed.
- **Amazon's order history:** on Amazon, Account > **Request your data** > **Your Orders**; when Amazon's email says it's ready, I download it, then **Amazon's order history** on On the way takes the zip as it is: years of games at once. No email needed.
- **A purchases CSV** of my own (one row per item): see More extras.
- **Claude** (or a task of mine), through the connector's record_on_the_way: see Finish.

A lot, a pack or a bundle has **Split it into its games** (its price shared evenly, or typed per game). For a shop that sells sets or adds free games, **Shops whose orders are shared out evenly** (Settings > Collection, `orders.evenShops`, empty to start; entries like "Some Shop = 3", the games a set holds) gives every game in its orders the same price, before tax and shipping. A purchase in another currency gets its price paid in mine at the order day's rate (**Turn other currencies into mine**, on; free, no account).

**Check:** **Acorns > On the way** is in the menu; after the first look (System > Tasks: **Look for games on the way**), or a pasted order page, my recent games show there.

**Intake** (Acorns > Intake) follows each game from bought to ripped: here, photos, PriceCharting, the rip. Ask which of these I do, and turn off the ones I don't (Settings > Features: **Intake**, and a switch for each step). The rip steps need the consoles I rip picked in Settings > Collection. Ask whether I replace a copy whose rip fails: if so, turn on Settings > Collection > **A failed rip can want a replacement** (off by default), and those copies are listed on Acorns. Its **Ready to intake games** button takes in a stack of games from one photo, and needs the vision model below.

### The phone's camera, and away from home

At home, `http://<server>:7575` works on a phone, and Store Mode (Squirrelcade's page for a store) works by typing titles. The barcode camera needs an **HTTPS** address (starting with https://, with a certificate), even at home; away from home, the phone also needs a safe way in. Pick one:

- **Tailscale** (the simplest; free for personal use; nothing opened to the internet):
  1. A Tailscale account (https://tailscale.com); Tailscale on the server (Synology, Unraid and TrueNAS have it as an app or package) and on the phone, signed in on both.
  2. In Tailscale's admin console, **DNS**: turn on **MagicDNS** and **HTTPS Certificates**.
  3. On the server: `tailscale serve --bg 7575`. Squirrelcade is then at `https://<server name>.<tailnet>.ts.net`. Everyone who uses it needs Tailscale on my network.
- **Cloudflare Tunnel with Cloudflare Access** (a web address without opening my router; needs a domain of my own on Cloudflare, a few dollars a year):
  1. Cloudflare's dashboard, **Zero Trust > Networks > Tunnels > Create a tunnel** (Cloudflared); its connector runs on my server (a Docker container is easiest; its token is a secret, rule 4).
  2. A public hostname, `squirrelcade.<my domain>`, to `http://<server>:7575`.
  3. **Zero Trust > Access > Applications > Add:** a self-hosted application for that hostname, with a policy allowing my email address (and family's). Docs: https://developers.cloudflare.com/cloudflare-one/
- **A reverse proxy I already run** (Nginx Proxy Manager, Caddy, Traefik...): `https://squirrelcade.<my domain>` to `http://<server>:7575`, with a certificate and a gate in front (rule 9).

With a tunnel or a proxy: **Settings > Security > Trusted proxies** (after Show advanced) gets the address it reaches Squirrelcade from (a connector in Docker: its network's gateway, such as `172.18.0.1`); then restart Squirrelcade. With any of them: **Settings > General > Address of this Squirrelcade** gets the https address (for links in messages).

On the phone: open the https address, sign in, **Add to Home Screen**. The camera button at the top opens Store Mode with the camera on. Open Store Mode once while connected: it then works without signal. A game I don't have has a big **Add it**, which adds the copy and opens the same walk-through as Add a game, even on a console I don't collect (marked Not tracked; not while offline).

**Check:** away from Wi-Fi, scan a game I own: it says **You own this**. No camera? The address must start with https://; on an iPhone, Settings > Safari > Camera may block it.

### PC games (Playnite)

1. In Playnite (https://playnite.link) on the Windows PC: Settings > Backup, library backups to a shared folder on the server (a NAS share), automatically (weekly is enough).
2. That folder goes under `volumes:` in the compose file, read-only: `- /path/to/Playnite Backup:/playnite:ro`. On a Synology share only its administrators may read, add `group_add: ["101"]` under the service too. Recreate the container.
3. **Settings > Features:** turn on **PC library (Playnite)**. In Docker, it reads `/playnite` by itself.

**Check:** **Stash > PC library** lists my games within a few minutes (its wishlist and deals are under **Acorns**). A PC game's title opens the same page as a console game's.

### Leaves (my magazine scans)

Only for someone with scanned game magazines of their own; off to start, nothing outside needed.

1. Each magazine in a folder of its own, its issues CBZ files (a zip of the pages' pictures), each with its ComicInfo.xml if it has one (as Kavita and Komga use; without one, the file's name names the issue).
2. That folder goes under `volumes:` in the compose file, read-only: `- /path/to/Magazines:/magazines:ro`. Recreate the container. Squirrelcade only reads it, never changes it.
3. **Settings > Features:** turn on **Leaves: your magazine scans**. In Docker, it reads `/magazines` by itself (**Settings > Magazines > Magazines folder** empty).
4. Only if I ask, on **Settings > Magazines**: **Text already read** (Tesseract's hOCR, if the scans came with it), **Read the rest of their text at night** (off; Tesseract, already in the image, in the **Reading hours**, 01-06, starting when they open; **Processor cores for each page**, 2, and **Pages read at once**, 1: on a strong server 4 pages at once read about three times as fast; on a light one keep 1, or leave the reading off: a big library takes weeks of nights; the reading never holds up Squirrelcade's other work; on a light machine, leave it off and import a friend's text instead: someone with the same scans exports theirs from **Settings > Magazines > Share the text with a friend**, and **Import a friend's text** there fills my issues), the games found on the pages (**Link games found at this confidence**, 0.85; **Ask me about games found at**, 0.6; **Answers from a page reader** brings in the games an AI read from the pages' pictures, as a file, and takes them out again; optional, and Help > Magazines has the file's format) and **People you invite can read them too** (off).
5. Strategy guides, if I have some: put them in a folder named `Strategy Guides` inside the magazines folder, each one CBZ file named like `Title - Publisher Official Strategy Guide (Year) [PS2, XBOX].cbz` (only the title is needed). Each shows on its game's page; the ones with no sure match wait in **Leaves > Guides**.
6. Only if I have Japanese magazines (ask once): the optional **Japanese reader**, a free program of Squirrelcade's own, because Tesseract reads Japanese poorly. Allow 20 minutes. It needs about 1.5 GB of memory while it reads, so not on a light machine. Tell me plainly what to expect: it finds about a third of the titles printed on Japanese pages and asks me when it isn't sure.
   - Ask before editing: add it under `services:`, level with `squirrelcade:`, with no `ports:` (it has no sign-in; only Squirrelcade reaches it), then `docker compose up -d --build`:

     ```yaml
       japanese-reader:
         build: https://github.com/squirrelcade/squirrelcade.git#main:tools/japanese-reader
         container_name: japanese-reader
         restart: unless-stopped
         mem_limit: 3g
     ```

   - **Settings > Magazines:** **Read the rest of their text at night** on, **The Japanese reader's address** `http://japanese-reader:8090`, **Download Japanese titles** on (off to start; free, no account). The card **The Japanese reader** there says whether it answers.
   - It works at night, and reads older Japanese issues again after the others. A magazine that says **Which language?** needs me to choose it on its page.
7. **PC, arcade and other consoles' games** in magazines need lists from IGDB, so its keys. PC magazines then need nothing else (a lesser-known one goes in **A magazine's consoles**, as `My PC Magazine: pc`). For the arcade and consoles I don't track, **Find games of consoles you don't track** (off).

What it gives: **Leaves** in the menu (the magazines, a reader sized for each screen, **Search** of their text, and **Guides**, my strategy guides and their games); **Name these** for issues without a date (many are dated by Squirrelcade itself); the games found on the pages, linked, with the doubtful ones on **Leaves > Review** (also linked from System > Review); a game's Roots shows **Open your scan** beside a review Wikipedia cites from an issue I have; Now in and the Time machine show the magazines on sale then; **What's missing** lists the issues missing from each of my runs, each with **Look for it** (the places in **Settings > Magazines > Where to look for an issue**), and, with Roots on, the magazines my games' reviews are in that I don't have.

**Check:** **Leaves** in the menu shows my magazines within a few minutes (**Read the folder now** does it at once); **Search** finds a page by its words once its text is read. If the folder's light on **System > Status > Integrations** is red, Squirrelcade's account can't read the folder or its files: the `user:` numbers need read permission on all of it (Help > Magazines); issues that couldn't be opened go back in line by themselves.

### RomM links

On a light processor (Phase 2), suggest RomM on another machine, or not at all: Squirrelcade only links to it.

1. In RomM: my profile > **API tokens** > a new token with the `roms.read` and `platforms.read` scopes only.
2. **Settings > Features:** turn on **RomM links**. RomM's address as the server reaches it (such as `http://192.0.2.20:8080`) and the token show under the switch. **Save and test**.
3. If my browser opens RomM at another address: **Settings > Sources > RomM > RomM address for links**.
4. To see **Play on RomM** on games I don't own too (Game of the Day, the wishlist): **Settings > Sources > RomM**, links for games you don't own.
5. If I rip my own games into RomM: **Settings > Collection > Mark a copy ripped when RomM has its game** (off by default) records the rip for me after each sync, for the consoles listed under the consoles whose games I rip. A rip that failed is the only one I then mark by hand.

**Check:** a game I own that RomM has shows **Play on RomM** at the top of its page.

### Roots: games in their time

On to start, nothing to set up: **Roots** in the menu has each console's history and Top 100 list (its percentage counts the games I can have on a disc or cartridge, and a game I have on its other generation counts; Settings > Roots > Top 100 lists), **Top 20** (each year's highest-rated and best-selling games, from IGDB's ratings and Wikipedia's charts, with what I have of each year), the timeline, **Now in** (today's date a decade back at a time: the games out then, and my magazines on sale then, with **On this day** at the top) and the **Time machine** (the same for any date I pick; both need IGDB for their games); Today's game history card has a **Week** and a **Month** side; each game's page has its Roots (its reviews of the time with each magazine's issue and page, the web and videos of its day, the games it came from and led to, later writing, awards and reference sites), read from its Wikipedia article and Wikidata the first time it's opened, and at night for the games I have and want. To use Squirrelcade for collecting only: **Settings > Features**, turn off **Roots: games in their time**.

To adjust (only if I ask): **Settings > Roots**: reading the articles on or off, looking up articles the catalogs don't link, how long "At the time" lasts (18 months), and the **Reference sites** a game links to, each a name and its Wikidata properties ("MobyGames | P11688, P1933") or a search address with {title}. **Settings > Tasks > Games' Roots read each night** (400). The consoles Roots knows that I don't collect are **followed** (IGDB's box art, my RomM's games, their games' pages, never a checklist): Settings > Consoles > Consoles you follow turns it off if I'd rather save the disk space. **Videos** on a game's page (Settings > Roots > Videos on a game's page, off to start) come in two ways, chosen by **How much of YouTube to use** (`roots.youtubeMode`: Automatic, Light or Deep). **Light** needs no key and no setup: IGDB's trailers, videos pasted onto the game, the ones its Wikipedia article cites, a YouTube search link, and each video channel's newest uploads (about its latest 15 videos, read from the channel's public feed at night, so a game's videos build up over time: fewer videos). **Deep** needs a free YouTube Data API key, which I make myself in Google Cloud's console (a project, YouTube Data API v3 enabled, an API key restricted to it) and paste into Settings > Sources > YouTube (videos) > **YouTube API key**: never paste it into this chat (Help > Roots, "A YouTube key", has the clicks). Automatic is Deep when a key is set and Light when none is. With Deep, each channel's whole list is read and **Find its videos** on a game's page searches each channel that's on for that game (older reviews a channel's list leaves out), only when pressed: each channel costs 100 of the 10,000 units the key gets a day, and Squirrelcade stays under **Settings > Roots > Videos > YouTube's units Squirrelcade may use a day** (8,000), so the nightly reading always has room.

**Check:** open a game I have from the 1990s: its Roots shows its magazines with issue and page within a few seconds.

### More extras (only when I ask)

The first few have a card in **Settings > Sources** (the achievements ones with **Save and test**):

- **RetroAchievements:** signed in on its site (https://retroachievements.org): Settings > Keys > Web API Key. My username and that key.
- **Xbox achievements:** sign in at https://xbl.io with my Microsoft account (in a regular browser), and copy the API key from its profile page.
- **PlayStation trophies** (unofficial): sign in at https://www.playstation.com and then open https://ca.account.sony.com/api/v1/ssocookie in the same browser: the 64 characters after npsso go in its field. It works like a password, for about two months.
- **Steam achievements** (needs the PC library): a key from https://steamcommunity.com/dev/apikey (any domain name), my Steam profile's game details public, and my profile's address.
- **A purchases CSV** (what I've bought, one row per item, from a spreadsheet of my own, such as an order history kept up to date; read only, no account; off to start): **Settings > Sources > Purchases CSV**, turn on **Read a purchases CSV**; upload the CSV on **Acorns > Stash updates > Your purchases**, or save CSVs in its **Folder** (empty: `purchases` in the config folder). Columns by name: Order date, Order #, Item, ASIN, Qty, Unit price, Shipment status, Video game?. Its audit is on that page (prices paid for copies I have, games for On the way): nothing is written until I tick rows and press **Write the chosen**.
- **GameFly's prices** (no account): **Settings > Sources > GameFly**, turn on **GameFly's prices on the wishlist**; its new and used prices then show beside the wishlist's games on the consoles it sells.
- **PC game prices** (IsThereAnyDeal; needs the PC library): a key from https://isthereanydeal.com/apps/my/ (register an app), and my country.
- **A vision model for Check a shelf** (Store Mode reads shelf photos on the phone without one): **Settings > Features**, then a preset on its card in Settings > Sources (OpenAI, Google Gemini, Anthropic's Claude, OpenRouter, or a model at home with Ollama or LM Studio), and that service's API key if it has one (I type it myself). Each piece of a photo is one paid request: **Pieces a day** caps it. Intake's photo of a stack needs it too, as one request a photo. With it set up, **Talk to Squirrelcade** (Settings > Features) uses the same model for a Talk button on every page.
- **Naming barcodes** (Store Mode): **Settings > Sources > Barcodes**: UPCitemdb (no key, about 100 a day), UPC Database (a free key from https://upcdatabase.org), or both.
- **Family and friends:** **System > Users > Invite someone** makes a link that works once; **Acorns wishlist > Share** makes a gift link anyone can open (behind Cloudflare Access, add a policy with the action **Bypass** for `/share/*` and `/api/v1/share/*` only).
- **My buying rules** (no setup, nothing to turn on): **Acorns > Your buying rules** is where I write how I buy, in my own words, each a **rule** (must hold) or a **preference** (leans one way), with what it's for and notes; they can be switched off, reordered and changed. Claude reads the ones that are on through the connector's read-only tool **get_buying_rules**, so it follows them when it looks for deals. If I keep a wishlist in a spreadsheet, **Bring in from a spreadsheet** on the same page reads each tab saved as CSV by its column headings (rules, games not to recommend, my say on games, games' facts), shows what each row would do first, and only adds. The settings file can't hold rules: I write them there, or bring in the CSV. Help > The Acorns wishlist has the headings.
- **Games I'm after, and consoles I watch** (no setup): **Acorns wishlist > Games you're after** puts a game on the wishlist whatever the catalogs say, on any console, by its acorns or at a place I choose (#1, or 11 to 20), and can say which games a disc of several holds. **Watch for the wishlist**, on a console's Roots page, lets the wishlist consider a console I don't collect (**Acorns ranking > Lists > Most games per watched console** limits it). **Acorns ranking > Region and ownership > You have the console** gives acorns to games on consoles in my hardware; 0 to start.
- **Acorns by series** (no setup): ask whether there are series I always want, or never do, perhaps only on some consoles. **Acorns > Acorns ranking > Your tastes > Acorns by series** (`wishlist.seriesPoints`, `[{"series": "Mega Man", "points": 10}, {"series": "Just Dance", "points": -20, "not": ["wii"]}]`; `only` or `not` lists console keys, neither means every console).
- **Top 100 and game of the year** (no setup): ask which consoles I'm collecting for, and whether their best games should climb. **Acorns > Acorns ranking > Top 100 and game of the year**: **Consoles you're collecting for** (`wishlist.collectingFor`, `["wii"]`; empty follows what I've added lately), acorns by place in the console's Top 100 (`wishlist.top100Points`, `[{"max": 25, "points": 10}, {"max": 50, "points": 6}, {"max": 100, "points": 3}]`; needs Roots on), for a game of the year (`wishlist.gotyPoints`, winners read from Wikipedia in the background), and **Only for genres with at least** (`wishlist.honorsGenreMin`).
- **Finishing a console's set** (no setup): ask whether I'm trying to complete a console. If so, on **Acorns > Acorns ranking > Lists**, **Limits for one console** (`wishlist.consoleLimits`, `{"wii": {"max": 0, "penalty": 2, "ceiling": 20}}`: its most games on the main list, 0 for no limit; the acorns off per game already picked; the most that adds up to; any left out follows the rest) and **Games in each console's list** (`wishlist.platformListSize`, 0: every missing game); and **Settings > Catalogs and matching > Only their own copies count** (`catalogs.ownCopiesOnly`, `["wii"]`), so a copy on the next console doesn't hide a missing disc.
- **The collection audit** (for an afternoon, no setup): **Stash > Collection audit** goes through my shelves: I photograph each one, the phone reads the spines against that console's games (as Check a shelf does, with my vision model for the rest), games I've logged are ticked as seen, a game on the shelf that isn't logged gets **Add it**, and barcodes and taps tick the rest. At the end, **Not seen yet** lists each copy logged but not found: found it, sold, lent, gave away, lost. Settings > Collection > **Keep the audit's shelf photos** and **A shelf's name becomes its copies' place**. Help > Your collection has it.
- **Selling and a goal:** **Settings > Collection > Selling** and **Your goal**.
- **A start page:** the key on **Settings > Security > API key** (a secret), sent in the `X-Api-Key` header to `GET /api/v1/stats`.
- **Claude or another AI app:** **Settings > Claude and AI apps**, as in Finish, step 5. Help's "Claude and AI apps" has the other ways in (a key for Claude Code alone, Claude's apps from the internet).
- **Videos:** Light needs nothing; Deep needs a free YouTube key: under Roots above.
- **Friends' live links:** see the section after this list.
- **Share the wishlist as a file** (no setup): **Acorns wishlist > Share as a file** makes a web page of the top picks to send by email or chat (**Acorns > Acorns ranking > Sharing**: **Games in a wishlist file**, **Covers in a wishlist file**).
- **Squirrelcade Saves (the browser extension)** (optional; Edge, Chrome and other Chromium browsers; unpacked install from Squirrelcade's source, not in a browser store yet): marks every game on a store's page (Amazon, eBay, Walmart, Mercari, GameStop, Target, Best Buy, GameFly, Video Games Plus and other game shops) with whether I have it, its acorns and PriceCharting's prices, and weighs up lots of several games. One step at a time: (1) on the computer I browse on, get Squirrelcade's repository and build the game drawer once from its root (`npm install`, then `npm run build:extension --workspace @squirrelcade/web`; needs Node.js 22); (2) open `edge://extensions` or `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `extension` folder, then pin the toolbar button; (3) click the button, click **Open Options**, enter Squirrelcade's address (such as `http://<server>:7575`) and my API key from **Settings > Security** (I copy and paste the key myself, never into this chat, rule 4), and click **Save and test** (allowing the browser to reach that address). **Check:** open a game search on Amazon or eBay and confirm badges appear beside the listings; **Wrong game?** under H, M or L corrects a misread listing. Help > Squirrelcade Saves (`docs/help/deal-check.md`) and `extension/README.md` have the full list of stores and options.

### Friends' live links

Friends keep comparing by swapping files (Friends > Add a friend). A **live link** keeps a friend's collection current by itself, about 15 minutes of work (give it 30) if a sync tool is already there, and only for someone who has a friend with a Squirrelcade of version 1.4.0 or later.

1. Squirrelcade writes an encrypted live file for each friend I share with into a folder (**Settings > Friends > Live links > Folder for live friend files**; empty: `/config/friends-live` in Docker), again after every collection update. If the sync tool can't reach the config folder, ask before adding a line under `volumes:` in the compose file for a synced folder (such as `- /path/to/synced-folder:/friends-live`), recreate the container, and set the folder to `/friends-live`.
2. Something carries that folder to the cloud: Google Drive for desktop, Synology Cloud Sync, rclone or Dropbox (their own install guides; ask before installing one).
3. On **Friends**, the friend's card > **Live link**: **Share live with** that friend; the file is written (**Write now**). I share that file in the cloud as **Anyone with the link** and paste its link into **The file's shared link** on the card (the link is a secret: never in this chat). An invite is then offered, which I send the friend once; their invite and link come to me the same way.
4. **Settings > Friends > Read friends' live links every** (24 hours) sets how often theirs are read.

**Check:** **System > Status > Integrations** shows **Your live friend files** and each friend's live link in green after they're read.

## Finish (Phase 9)

1. Check each part I set up with its **Check**, and **System > Status**: its health, its **Integrations** card (a light for each outside part: green works, yellow needs a look soon, red failing, grey off; each with **Check now**, its setting and a **?** that explains it) and the setup checklist.
2. Give me a summary table: each part, whether it works, and where it lives (Squirrelcade's address, the compose file's folder, the config folder with its backups and their second copy, each extra's settings page).
3. **Show me the features list** (Settings > Features): everything I haven't set up is there with what it needs, its time to allow, and **Set it up with AI**, which gives a prompt for that one feature. Say that nothing on it is needed, and that I can add any of it, any day. On a Quick start this is the main point of Phase 9; on Everything now, list what was skipped or not reached, so I can pick up from there.
4. Tell me where help is: **Help** in the menu, the **?** on each page, **System > Status**.
5. Mention once, without pushing, the integrations I didn't set up. One of them: **Settings > Claude and AI apps** lets Claude (or another AI app) read my collection and answer "do I have this game?" (optional; nothing needs it). With **Let AI apps read your collection** on, **Download the plugin** gives a file for the Claude app (Customize > Plugins > Add > Upload plugin), which works in Cowork and in Claude Code on my computers at home (it needs Node.js). It only reads, unless I tick **This plugin may also put games on On the way** before downloading it: then Claude, or a task of mine that reads my orders, can tell Squirrelcade about games I've bought (record_on_the_way); they wait on On the way, and it never changes my collection. The plugin carries its own key: never paste a key into a chat.

## A settings file

Only when "Where things are" below has links (a brief from an install), and only if I want it: instead of me typing several settings, you write them into a file and I load it with **Settings**, any page, **Import**. The import window shows each change first; **Apply the file, keep these** changes only what's in the file.

- JSON, with only the settings to change: `{"format": "squirrelcade-settings", "version": 1, "settings": {"features.romm": true, "sources.rommUrl": "http://192.0.2.20:8080", "wishlist.source": "mine", "roots.youtubeMode": "light"}}`. A setting's key is the part of its link after `#setting-`. Settings that suit a file: `wishlist.source` ("suggested" or "mine"), `platforms.watching` (keys of consoles to watch for the wishlist, such as `["vectrex"]`), `wishlist.perWatchedMax` and `wishlist.hardwarePoints` (numbers), `wishlist.fileGames` and `wishlist.fileCovers` (the shared wishlist file), `roots.youtubeMode` ("auto", "light" or "deep"), `friends.liveFolder` and `friends.liveReadHours` (friends' live links), `audit.keepPhotos` and `audit.placeFromShelf` (the collection audit: keep its shelf photos, a shelf's name becomes its copies' place; both true or false), `roots.consolePictures` (true or false: the console photos on Roots' cards), `wishlist.playableAction` ("points", "off-list" or "ignore": a game I can play in a collection or remaster I have gets fewer acorns, is left off the wishlist, or no difference), `wishlist.playablePoints` (the acorns for it, -20 to start), `wishlist.playableRemasters` and `wishlist.playableRemakes` (true or false: whether remasters and remakes count) `platforms.collecting` (a list of console keys, such as `["vectrex"]`, that count as collected before I own enough of their games; **Start collecting** on a followed console's Roots page adds one), `general.priceTyping` ("decimal" or "digits": how price boxes take what I type), `collection.priceCheckTimes`, `collection.priceCheckOver` and `collection.priceCheckCeiling` (when a price paid asks first: 3, 50 and 300 to start, amounts in whole units of my currency; 0 turns one off), `collection.pcLookup` (true or false: look up PriceCharting IDs on PriceCharting for Send to PriceCharting's check) and `collection.pcMismatchRows` ("in" or "out": a copy whose ID doesn't match stays in the CSV flagged, or waits until I tick it). My buying rules aren't settings: I write them on Acorns > Your buying rules, or bring them in from a spreadsheet's CSV. The prompt with every guide ends with every setting.
- Never a password, key, token, app password or webhook address in it (rule 4). Only keys and values you're sure of: Squirrelcade refuses a key it doesn't know.
- In a code block; I save it as `squirrelcade-settings.json`.

## When something goes wrong

First: **System > Status** (health problems, with what to do, and the **Integrations** card's red and yellow lights, each saying what went wrong), **System > Tasks** (why a background job failed), **System > Logs** or `docker logs squirrelcade`. **System > Status > Support file** downloads the version, health, settings (never passwords or keys), tasks and log lines (rule 10).

| What I see | What to do |
| --- | --- |
| "permission denied" on /config | The `user:` can't write to the folders: change its numbers, or the folders' owner (`sudo chown -R 1000:1000 config imports`, with the `user:` numbers). |
| "port is already allocated" or "address already in use" | Port 7575 is taken: change the left number (`"7580:7575"`) and open that port. |
| "no matching manifest for linux/arm/v7" | A 32-bit system: not supported. On a Raspberry Pi, the 64-bit Raspberry Pi OS fixes it. |
| "manifest unknown" or "not found" | The image name is mistyped: `ghcr.io/squirrelcade/squirrelcade:latest`. |
| The page doesn't load after an update | It may still be starting (a database change can take a minute): wait, then read the log. |
| **Update held** ("Waiting for confirmation: this would remove...") | It would remove more than 10% of the collection: **See what changes** on Stash updates, then apply or discard it. |
| Catalogs stay empty | The server can't reach Wikipedia: check its internet, then **System > Tasks > Build catalogs**. |
| The magazines' light is red ("can't open the magazines folder") | The folder's permissions keep Squirrelcade's `user:` out: give it read permission on the folder and every file (`sudo chmod -R a+rX /path/to/Magazines`, or the owner's numbers), then **Check now**. |
| Forgot the owner's password | On the server, `docker exec -it squirrelcade node server/dist/reset-link.js` prints a link that works once. |

Still stuck? Squirrelcade's help page "When something goes wrong" says how to report a problem.

## Where things are

<!-- squirrelcade:links -->
In the app: Settings > Features for each optional part, Settings > Notifications for messages, Settings > Security for sign-in, viewers, the API key and the Squirrelcade Saves key, Settings > Storage and backups for backups, System > Status for health and the setup checklist. (Copied from Squirrelcade's own Help > AI-assisted setup, this section has a link to each setting on my install.)
<!-- /squirrelcade:links -->
