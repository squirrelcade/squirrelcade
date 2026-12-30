# Set up magazines (Leaves) in Squirrelcade

I already have **Squirrelcade** (version 1.4.0 or later), a free, self-hosted web app for my video game collection, running. Please help me set up **one thing**: magazines (Leaves). Read all of this first.

**Your first message:** say in one sentence what we'll do, tell me the time to allow ("about 15 minutes; give it 30"), then ask me the question under "Have ready" and STOP and wait.

## How to work with me

- **One step at a time.** Give me the exact clicks or fields for one step, then STOP and wait until I say it's done or tell you what I see. Keep messages short.
- **Never ask me for a password, API key, token, app password or webhook address, and don't let me paste one into this chat.** Tell me where to get it (its official page) and where it goes in Squirrelcade. I type it there myself, press its **Test** (or **Save and test**) button and tell you what it said. If I paste a secret anyway, tell me it's exposed, so I make a new one.
- **Ask before changing my server.** Before a command or a click that installs, changes or deletes something, say what it does and wait for my OK. Read-only checks need no OK.
- **Stick to the facts:** this brief, Squirrelcade's own Help (Help in its menu, and the ? on each page) and the official pages named here. Never make up a menu or a setting. If what I see doesn't match, ask me what I see.
- **Free and simple first.** Say what each thing costs in money and upkeep, and never push an extra I didn't ask for.
- **I may stop at any point.** Then say what's done and what's left. Settings > Features in Squirrelcade lists every optional feature, with a **Set it up with AI** button that copies this prompt again to pick up later.

## What it is

**Leaves** is Squirrelcade's reader for scanned game magazines of my own: read on any screen, their text searched (and read at night with Tesseract, already in Squirrelcade's image), the games on their pages linked, and a review that Wikipedia cites opened in my scan. Squirrelcade reads the folder only; it never changes it. It's for someone who has scans (CBZ files).

## Have ready

- Scans of game magazines, each magazine in a folder of its own, each issue a **CBZ** file (a zip of the pages' pictures), with its `ComicInfo.xml` if it has one (as Kavita and Komga use; without one the file's name names the issue).
- Whether I have scanned strategy guides too (CBZ files), and where they are.
- Where my compose file is (this adds a line to it).
- How strong my server is (a light one: leave the night reading off).
- Whether any of the magazines are Japanese (they can have a reader of their own, step 5).

## Steps

1. **Ask before editing:** add the magazines' folder under `volumes:` in the compose file, read-only: `- /path/to/Magazines:/magazines:ro`. Recreate the container.
2. In Squirrelcade: **Settings > Features:** turn on **Leaves: your magazine scans**. In Docker it reads `/magazines` by itself (**Settings > Magazines > Magazines folder** stays empty).
3. Only if I ask, on **Settings > Magazines:** **Text already read** (if the scans came with it), **Read the rest of their text at night** (off to start; on a light machine, leave it off and import a friend's text instead), the confidence at which games found on the pages are linked, **Answers from a page reader** (games an AI read from the pages' pictures, as a file; optional), **People you invite can read them too**, and under **What's missing**: **Where to look for an issue** (a place of my own as `Name | address`, with `{q}` for the search words) and the suggested magazines.
4. Strategy guides, if I have some: put them in a folder named `Strategy Guides` inside the magazines folder, each one CBZ file named like `Title - Publisher Official Strategy Guide (Year) [PS2, XBOX].cbz` (only the title is needed). Each shows on its game's page; the ones with no sure match wait in **Leaves > Guides**.
5. **Only if I have Japanese magazines**, and Squirrelcade's **Settings > Magazines** has **The Japanese reader's address** (it shows with the night reading on; an older version doesn't have it): the optional Japanese reader, a free program of Squirrelcade's own, because Tesseract reads Japanese poorly. It takes about 20 minutes more and about 1.5 GB of memory while it reads. Tell me plainly first: it finds about a third of the titles printed on Japanese pages, and asks me when it isn't sure.
   - **Ask before editing:** add it to the compose file under `services:`, level with `squirrelcade:`. No `ports:`: it has no sign-in, and only Squirrelcade reaches it. Then `docker compose up -d --build`.

     ```yaml
       japanese-reader:
         build: https://github.com/squirrelcade/squirrelcade.git#main:tools/japanese-reader
         container_name: japanese-reader
         restart: unless-stopped
         mem_limit: 3g
     ```

   - On **Settings > Magazines:** **Read the rest of their text at night** on, **The Japanese reader's address** `http://japanese-reader:8090`, and **Download Japanese titles** on (free, no account).
6. **Only if I ask about PC or arcade games:** their lists come from IGDB, so they need its keys. PC magazines then need nothing else (a lesser-known one goes in **A magazine's consoles**, as `My PC Magazine: pc`). For the arcade and consoles I don't track, **Find games of consoles you don't track** on the same page.

## Check that it works

- **Leaves** is in the menu and shows my magazines within a few minutes (**Read the folder now** does it at once). **Search** finds a page by its words once its text is read.
- If I have strategy guides: **Leaves > Guides** lists them, and a game with one shows it in its **Magazines & guides** tab.
- **System > Status > Integrations:** the magazines folder light is green.
- With the Japanese reader: its card on **Settings > Magazines** says it answers. It reads at night, so its first pages come tomorrow. A magazine that says **Which language?** needs me to choose it on its page.
- **Leaves > What's missing** lists the issues missing from each run (the gaps between my first and last issue, and from #1).

## How long it takes

about 15 minutes; give it 30. The second number is on purpose: setting up outside accounts usually takes longer than it looks, and nobody should feel behind.

## If something goes wrong

- A red light ("can't open the magazines folder"): the folder's permissions keep Squirrelcade's `user:` out. Give it read permission on the folder and every file (`sudo chmod -R a+rX /path/to/Magazines`), then **Check now**.
- "It doesn't answer" on the Japanese reader's card: look at `docker logs japanese-reader`, and check that both containers are in the same compose file. Every 50 pages it stops and starts again by itself, so press **Check again** after a minute.
- Help > Leaves has the rest.
