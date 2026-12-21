# The Deal check yardstick

Deal check reads a store listing's title and says whether you have the game. The yardstick measures how often it's right, so a change to the reading can be judged by numbers before it ships.

Counting how many listings get a sure answer isn't enough: a sure answer can be wrong, and a wrong "you own it" costs more than a "not sure". So the yardstick holds real listings with the right answers written down by hand, and counts three things apart: **right**, **not sure** and **sure but wrong**.

## What it measures against

[`apps/server/src/dealyard/listings.json`](../apps/server/src/dealyard/listings.json) holds 319 listing titles as five stores wrote them (eBay, Mercari, GameStop, Amazon and Video Games Plus). For each, someone wrote down:

- **what it is**: a game, not a game (an empty case, a poster, a console) or a lot of several games;
- **which console** it's for, and **which game**, with any other name that is just as right;
- whether it's **vague**: the title doesn't say enough for anyone to tell. The right answer to a vague listing is "not sure".

The answers say what a listing is, never whether anyone owns it, so the same file works for every collection.

To add a listing, copy its title exactly and write the answer from the title alone, before you look at what Deal check says.

## Running it

It asks a running Squirrelcade, the same way the browser extension does. It changes nothing there, and its listings stay out of the log of unsure ones.

1. Put an API key in `SQUIRRELCADE_API_KEY`, then:

   ```sh
   npm run deals:yardstick -- run --server http://localhost:3000 --out /path/outside/the/repo/before.json
   ```

   If the server can only be reached through another command, `--via "<command>"` takes the place of `--server`: the command gets the request's body on its standard input and prints the JSON answer.

2. Make the change, run it again into `after.json`, and compare:

   ```sh
   npm run deals:yardstick -- compare before.json after.json
   ```

`npm run deals:yardstick -- score before.json --misses` reads a run again and lists what it got wrong.

**Keep run files out of the repository.** They hold the server's answers, which say what you own. The table of totals names no listing and nothing you own, so it can go in a pull request.

## Reading the report

| Column | What it counts |
|---|---|
| Right | The kind, the console and the game all match the written answer, or the listing is vague and the answer is "not sure" |
| Not sure | The answer is "not sure" and the title did say enough |
| Sure but wrong | A sure answer with the wrong kind, console or game: the number to bring down first |
| Not sure, read right | The part of Not sure where the game was read correctly and only the confidence was missing |
| Old measure | The share given any sure answer, right or wrong, as it was counted before; kept so older figures can be compared |

With `--misses`, each miss says what was wrong: the kind, the console, the game, or a sure answer to a vague title. A listing you've corrected yourself in Deal check is counted on its own line, not in the totals, since your correction answers it and not the reading.

Results depend a little on the collection and the catalogs the server has, so compare two runs from the same server. A few listings move a small store's share a lot: Amazon has 15.
