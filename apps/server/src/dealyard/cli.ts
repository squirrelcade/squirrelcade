import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ask, scoreAll, totalsMarkdown, type Answer, type Listing, type Scored } from './score.js';

/**
 * The Deal check yardstick (docs/deal-yardstick.md): asks a running Squirrelcade about a fixed set of real listings
 * and counts how many answers are right, against answers written down by hand.
 *
 *   npm run deals:yardstick -- run --server <url> [--out <file>]     (the API key in SQUIRRELCADE_API_KEY)
 *   npm run deals:yardstick -- run --via "<command>" [--out <file>]  (a command that takes the body and prints the answer)
 *   npm run deals:yardstick -- score <file> [--misses]
 *   npm run deals:yardstick -- compare <before> <after>
 *
 * A run file holds what the server's owner has: keep it out of the repository.
 */

type Args = Record<string, string | true>;
type Post = (body: unknown) => Promise<{ results?: Answer[] }>;
interface Saved {
  title: string;
  store: string;
  hint?: string;
  answer: Answer;
}

function parseArgs(argv: readonly string[]): { rest: string[]; args: Args } {
  const rest: string[] = [];
  const args: Args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) rest.push(a);
    else if (argv[i + 1] === undefined || argv[i + 1]!.startsWith('--')) args[a.slice(2)] = true;
    else args[a.slice(2)] = argv[++i]!;
  }
  return { rest, args };
}

const listings = JSON.parse(readFileSync(fileURLToPath(new URL('./listings.json', import.meta.url)), 'utf8')) as Listing[];
/** npm runs this from apps/server; a file named on the command line is relative to where the person typed it. */
const fromHere = (file: string): string => resolve(process.env.INIT_CWD ?? process.cwd(), file);
const keyOf = (l: { store: string; title: string; hint?: string }): string => JSON.stringify([l.store, l.title, l.hint ?? '']);

function viaCommand(command: string): Post {
  return (body) =>
    new Promise((done, fail) => {
      const p = spawn(command, { shell: true, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
      const out: Buffer[] = [];
      p.stdout.on('data', (d: Buffer) => out.push(d));
      p.on('error', fail);
      p.on('close', (code) => {
        if (code !== 0) return fail(new Error(`the command ended with ${code}`));
        try {
          done(JSON.parse(Buffer.concat(out).toString('utf8')) as { results?: Answer[] });
        } catch {
          fail(new Error('the command did not print Deal check\'s answer (JSON)'));
        }
      });
      p.stdin.end(JSON.stringify(body));
    });
}

function viaServer(server: string): Post {
  const key = process.env.SQUIRRELCADE_API_KEY;
  if (!key) throw new Error('Put the API key in SQUIRRELCADE_API_KEY');
  return async (body) => {
    const res = await fetch(new URL('/api/v1/deal-check', server), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Deal check answered ${res.status}`);
    return (await res.json()) as { results?: Answer[] };
  };
}

/** A saved run, scored against the answers as they're written now (a listing added since the run is left out). */
function load(file: string | undefined): Scored[] {
  if (!file) throw new Error('Which run file?');
  const saved = new Map((JSON.parse(readFileSync(fromHere(file), 'utf8')) as Saved[]).map((s) => [keyOf(s), s.answer]));
  const have = listings.filter((l) => saved.has(keyOf(l)));
  return scoreAll(have, have.map((l) => saved.get(keyOf(l))!));
}

function printMisses(rows: readonly Scored[]): void {
  for (const outcome of ['wrong', 'not-sure'] as const) {
    console.log(`\n${outcome === 'wrong' ? 'Sure but wrong' : 'Not sure'}:`);
    for (const { listing: l, answer: a, verdict: v } of rows.filter((r) => r.verdict.outcome === outcome))
      console.log(`- [${v.reason ?? 'read right'}] ${l.title}${l.hint ? ` {${l.hint}}` : ''}\n    said ${a.kind ?? `${v.read} / ${a.platformKey}`}; right is ${l.kind === 'game' ? `${l.game ?? '(can\'t tell)'} / ${(l.consoles ?? []).join(', ')}` : l.kind}`);
  }
}

async function main(): Promise<void> {
  const { rest, args } = parseArgs(process.argv.slice(2));
  const [command, a, b] = rest;
  if (command === 'run') {
    const post = typeof args.via === 'string' ? viaCommand(args.via) : typeof args.server === 'string' ? viaServer(args.server) : null;
    if (!post) throw new Error('--server <url> or --via "<command>" is needed');
    const answers = await ask(listings, post);
    if (typeof args.out === 'string') {
      const saved: Saved[] = listings.map((l, i) => ({ store: l.store, title: l.title, ...(l.hint ? { hint: l.hint } : {}), answer: answers[i]! }));
      writeFileSync(fromHere(args.out), JSON.stringify(saved, null, 1));
    }
    const rows = scoreAll(listings, answers);
    console.log(totalsMarkdown(rows));
    if (args.misses) printMisses(rows);
  } else if (command === 'score') {
    const rows = load(a);
    console.log(totalsMarkdown(rows));
    if (args.misses) printMisses(rows);
  } else if (command === 'compare') {
    const before = load(a);
    const after = new Map(load(b).map((r) => [keyOf(r.listing), r]));
    console.log(`Before\n\n${totalsMarkdown(before)}\n\nAfter\n\n${totalsMarkdown([...after.values()])}\n`);
    for (const r of before) {
      const now = after.get(keyOf(r.listing));
      if (now && now.verdict.outcome !== r.verdict.outcome) console.log(`- ${r.verdict.outcome} to ${now.verdict.outcome}: ${r.listing.title}`);
    }
  } else throw new Error('run, score or compare (docs/deal-yardstick.md)');
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
