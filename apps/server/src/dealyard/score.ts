import { baseTitle, matchKey, titleKeys } from '@squirrelcade/core';
import { labelOnly, sameWords } from '../dealCheck.js';

/** A real store listing with its right answer written down by hand (listings.json). */
export interface Listing {
  store: string;
  title: string;
  /** What the store's page said about its console, in its own words; sent along as the extension does. */
  hint?: string;
  kind: Kind;
  /** The consoles it can be for (platform keys): any of them is right. */
  consoles?: string[];
  game?: string;
  /** Other names for the same game that are right too. */
  names?: string[];
  /** The listing doesn't say which game or console it is: being sure about it is wrong. */
  vague?: boolean;
  /** Another kind that's right too (a pair that can be read as a lot). */
  also?: Kind;
}

export type Kind = 'game' | 'not-game' | 'lot';

/** The parts of one Deal check answer the score reads. */
export interface Answer {
  title: string | null;
  platformKey: string | null;
  answer: string;
  sure: string;
  kind: string | null;
  match: { title: string; platform?: string | null } | null;
  drawer: { platformKey?: string; title: string } | null;
  corrected?: unknown;
  known?: unknown;
  wishlist?: unknown;
}

export type Outcome = 'right' | 'not-sure' | 'wrong';
export interface Verdict {
  outcome: Outcome;
  /** What was wrong; on a "not sure", what would have been wrong had it been sure (null: the reading was right). */
  reason: 'kind' | 'console' | 'game' | 'vague' | null;
  /** The name the answer went by. */
  read: string;
}

/** The badge is grey: Deal check itself says it isn't sure (as the extension shows it). */
export function isGrey(a: Answer): boolean {
  if (a.kind) return false;
  return a.sure !== 'sure' || (a.answer === 'need' && !a.match && !a.wishlist && !a.known);
}

export function sameGame(read: string, name: string): boolean {
  if (matchKey(baseTitle(read)) === matchKey(baseTitle(name))) return true;
  const keys = new Set(titleKeys(name));
  return titleKeys(read).some((k) => keys.has(k)) || sameWords(read, name) || labelOnly(read, name, true);
}

export function scoreOne(l: Listing, a: Answer): Verdict {
  // A "need" can show a near game the owner has ("your Y is another game"), which isn't what the listing was read as.
  const reads = (a.answer !== 'need' && a.match ? [a.match.title] : [a.drawer?.title, a.title]).filter((t): t is string => !!t);
  const read = reads[0] ?? '';
  const kinds = new Set<string>([l.kind, ...(l.also ? [l.also] : [])]);
  if (a.kind) return kinds.has(a.kind) ? { outcome: 'right', reason: null, read } : { outcome: 'wrong', reason: 'kind', read };
  const grey = isGrey(a);
  if (l.vague) return grey ? { outcome: 'right', reason: null, read } : { outcome: 'wrong', reason: 'vague', read };
  let reason: Verdict['reason'] = null;
  if (!kinds.has('game')) reason = 'kind';
  else if (![l.game ?? '', ...(l.names ?? [])].some((n) => n && reads.some((r) => sameGame(r, n)))) reason = 'game';
  else if (!a.platformKey || !(l.consoles ?? []).includes(a.platformKey)) reason = 'console';
  return { outcome: grey ? 'not-sure' : reason ? 'wrong' : 'right', reason, read };
}

export interface Totals {
  n: number;
  right: number;
  notSure: number;
  wrong: number;
  /** Not sure, though what it read was right: the ones a surer check would win. */
  notSureButRight: number;
  /** The measure used until 1.7.5: the share it gave any sure answer (or "not a game", "a lot"), right or not. */
  settled: number;
}

export interface Scored {
  listing: Listing;
  answer: Answer;
  verdict: Verdict;
}

export function totalsOf(rows: readonly Scored[]): Totals {
  const count = (f: (r: Scored) => boolean): number => rows.filter(f).length;
  return {
    n: rows.length,
    right: count((r) => r.verdict.outcome === 'right'),
    notSure: count((r) => r.verdict.outcome === 'not-sure'),
    wrong: count((r) => r.verdict.outcome === 'wrong'),
    notSureButRight: count((r) => r.verdict.outcome === 'not-sure' && r.verdict.reason === null),
    settled: count((r) => !isGrey(r.answer)),
  };
}

export function scoreAll(listings: readonly Listing[], answers: readonly Answer[]): Scored[] {
  if (answers.length !== listings.length) throw new Error(`${listings.length} listings but ${answers.length} answers`);
  return listings.map((listing, i) => ({ listing, answer: answers[i]!, verdict: scoreOne(listing, answers[i]!) }));
}

/** Deal check takes this many listings at a time, all from one store. */
export const BATCH = 50;

/** Asks Deal check about every listing, a store at a time, and gives the answers back in the listings' order. */
export async function ask(listings: readonly Listing[], post: (body: unknown) => Promise<{ results?: Answer[] }>): Promise<Answer[]> {
  const out = new Array<Answer>(listings.length);
  for (const store of new Set(listings.map((l) => l.store))) {
    const mine = listings.map((l, i) => ({ l, i })).filter((x) => x.l.store === store);
    for (let at = 0; at < mine.length; at += BATCH) {
      const part = mine.slice(at, at + BATCH);
      const items = part.map(({ l }) => ({ title: l.title, ...(l.hint ? { platform: l.hint } : {}) }));
      // nolog: a measurement mustn't fill the owner's own log of unsure listings.
      const { results } = await post({ store, items, nolog: true });
      if (results?.length !== part.length) throw new Error(`Deal check gave ${results?.length ?? 'no'} answers for ${part.length} listings of ${store}`);
      part.forEach(({ i }, k) => (out[i] = results[k]!));
    }
  }
  return out;
}

const pct = (part: number, of: number): string => (of ? `${((part / of) * 100).toFixed(1)}%` : '-');

/** The totals as a Markdown table: no listing and nothing the owner has, so it can go anywhere. */
export function totalsMarkdown(rows: readonly Scored[]): string {
  const line = (name: string, t: Totals): string =>
    `| ${name} | ${t.n} | ${t.right} (${pct(t.right, t.n)}) | ${t.notSure} (${pct(t.notSure, t.n)}) | ${t.wrong} (${pct(t.wrong, t.n)}) | ${t.notSureButRight} | ${pct(t.settled, t.n)} |`;
  const own = rows.filter((r) => !r.answer.corrected);
  const fixed = rows.filter((r) => r.answer.corrected);
  const out = ['| Store | Listings | Right | Not sure | Sure but wrong | Not sure, read right | Old measure |', '|---|--:|--:|--:|--:|--:|--:|'];
  for (const store of [...new Set(own.map((r) => r.listing.store))]) out.push(line(store.replace(/^www\./, ''), totalsOf(own.filter((r) => r.listing.store === store))));
  out.push(line('**All**', totalsOf(own)));
  if (fixed.length) out.push(line('Corrected by the owner (not counted above)', totalsOf(fixed)));
  return out.join('\n');
}
