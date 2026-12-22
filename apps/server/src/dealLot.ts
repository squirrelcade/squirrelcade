import { randomUUID } from 'node:crypto';
import { KNOWN_PLATFORMS, readListing } from '@squirrelcade/core';
import type { FastifyInstance } from 'fastify';
import type { DealCheckAnswer, DealCheckItem, DealCheckService } from './dealCheck.js';
import type { SettingsService } from './settings.js';

/**
 * Lot check (D-lot, 2026-12-08): a listing that sells several games at once, opened from Deal check's purple lot badge.
 * The games are read out of the listing's title, its description and its item specifics, each answered from the
 * collection like any other listing (without keeping anything in the unsure log), and the lot is judged: how many of
 * its games are new to the owner on that console, what the ones they have are worth, and what each new game costs.
 * It runs only when the owner opens a lot, never in the first scan of a page. Nothing is fetched from PriceCharting.
 * The last few checks are kept in memory, each under an id, so the lot has a page of its own (/lot/<id>).
 */

/** At most this many games read out of one lot (the rest are left out and said so). */
export const LOT_MAX = 50;

/** At most this many lot checks are kept for their pages; the oldest goes first. A restart forgets them. */
export const LOT_KEPT = 30;

export interface LotInput {
  title: string;
  /** The listing's description, as text (the extension reads eBay's description frame). */
  description?: string | null;
  /** The item specifics (eBay's "Game Name", "Platform", ...). */
  specifics?: Record<string, string> | null;
  /** The price and the shipping, in cents, when the page shows them. */
  priceCents?: number | null;
  shippingCents?: number | null;
  /** The console the page names around the listing, when the title doesn't. */
  platform?: string | null;
  /** An eBay listing's item number: without a description, Squirrelcade reads eBay's description page for it. */
  ebayItemId?: string | null;
  /** The listing's own address, for the lot page's link back to it. */
  url?: string | null;
}

/** A kept lot check: what its page shows. */
export interface KeptLot extends LotResponse {
  id: string;
  title: string;
  priceCents: number | null;
  shippingCents: number | null;
  url: string | null;
  checkedAt: string;
}

export interface LotGame {
  /** The words read out of the listing for this game. */
  words: string;
  /** Where they came from. */
  from: 'title' | 'description' | 'specifics';
  answer: DealCheckAnswer;
}

export interface LotVerdict {
  verdict: 'worth-a-look' | 'maybe' | 'skip';
  /** One sentence on why. */
  why: string;
  /** Games new to the owner on their console (not had there), and of those, the ones on the wishlist. */
  newGames: number;
  wishlistGames: number;
  /** Games they already have there (duplicates), and what their copies are worth. */
  dupes: number;
  dupeValueCents: number | null;
  /** Games Squirrelcade couldn't be sure of. */
  unsure: number;
  totalCents: number | null;
  /** The total over the new games. */
  perNewGameCents: number | null;
}

export interface LotResponse {
  games: LotGame[];
  verdict: LotVerdict;
  /** A prompt the owner can paste into Claude to look the lot over with prices. */
  prompt: string;
  /** Lines left out past LOT_MAX. */
  leftOut: number;
}

/** Sellers' shorthand for games, by the words as written (lower case). */
const ALIASES: [RegExp, string][] = [
  [/\bp4u\s*2\b|\bp4u\s+ultra\s+[sd]uplex\s+hol[do]\b|\bultra\s+suplex\s+hold\b/i, 'Persona 4 Arena Ultimax'],
  [/\bp4u\b|\bp4\s*arena\b/i, 'Persona 4 Arena'],
  [/\bp5r\b/i, 'Persona 5 Royal'],
  [/\bp4g\b/i, 'Persona 4 Golden'],
  [/\bp3p\b/i, 'Persona 3 Portable'],
  [/\bp3fes\b/i, 'Persona 3 FES'],
  [/\bsf4\b/i, 'Street Fighter IV'],
  [/\bssf4\b/i, 'Super Street Fighter IV'],
  [/\bmgs\s*4\b/i, 'Metal Gear Solid 4'],
  [/\bmgs\s*3\b/i, 'Metal Gear Solid 3'],
  [/\bmgs\s*2\b/i, 'Metal Gear Solid 2'],
  [/\bgta\s*(iv|4)\b/i, 'Grand Theft Auto IV'],
  [/\bgta\s*(v|5)\b/i, 'Grand Theft Auto V'],
  [/\bgta\s*sa\b|\bgta\s+san\s+andreas\b/i, 'Grand Theft Auto: San Andreas'],
  [/\bgta\s*vc\b|\bgta\s+vice\s+city\b/i, 'Grand Theft Auto: Vice City'],
  [/\bcod\s*(\d)\b/i, 'Call of Duty $1'],
  [/\bff\s*(x{0,3}(?:ix|iv|v?i{0,3})|\d{1,2})\b/i, 'Final Fantasy $1'],
  [/\bkh\s*(\d|i{1,3})\b/i, 'Kingdom Hearts $1'],
  [/\brdr\s*2\b/i, 'Red Dead Redemption 2'],
  [/\brdr\b/i, 'Red Dead Redemption'],
  [/\bloz\b/i, 'The Legend of Zelda'],
  [/\bmk\s*(\d{1,2}|x{1,2}l?)\b/i, 'Mortal Kombat $1'],
];

/** The words of a lot (and of the store's page) that aren't any game's: dropped before the title is split. */
const LOT_WORDS =
  /\b(?:video\s*games?|games?|lots?(?:\s+of)?|bundles?(?:\s+of)?|trilogy|collection|set(?:\s+of)?|x?\d+\s*(?:games?|titles?|pcs?|pieces?)|(?:pre-?owned|used|tested|untested|working|cib|complete|loose|disc(?:s)?\s+only|discs?|cases?|manuals?|with\s+manuals?|w\/?\s*manuals?|japanese|japan|jp|ntsc-?[ju]?|pal|import|holo|free\s+shipping|fast\s+shipping|ships?\s+fast|great\s+condition|good\s+condition|mixed|assorted|various|misc)|[a-z]*\s*edition)\b/gi;

/** A description line that's about the sale, not a game. */
const NOISE =
  /\b(?:ship(?:s|ping|ped)?|deliver(?:y|ed)|return(?:s)?|refund|payment|paypal|money\s+order|condition|scratch(?:es)?|tested|untested|working|smoke|pet|please|thank(?:s| you)|feel\s+free|questions?|message|offer|bundle\s+deal|pictures?|photos?|pictured|shown|see\s+(?:all|photos?|pictures?)|description|item\s+specifics|seller|buyer|feedback|international|combined|discount|warranty|as[\s-]is|sold\s+as|no\s+(?:returns?|manual)|includes?\s+(?:case|manual)|good|great|excellent|fair|poor|mint|clean|wear|sticker|label|price|\$\d)/i;

const PLATFORM_WORDS = (() => {
  const words = new Set<string>();
  for (const p of KNOWN_PLATFORMS) {
    words.add(p.name.toLowerCase());
    for (const l of (p as { labels?: readonly string[] }).labels ?? []) words.add(l.toLowerCase());
  }
  for (const w of ['ps1', 'ps2', 'ps3', 'ps4', 'ps5', 'psx', 'psp', 'vita', 'ps vita', 'xbox', 'xbox 360', 'x360', 'xbox one', 'xbox 1', 'xb1', 'pc', 'atari', 'atari 2600', 'atari 5200', 'atari 7800', 'wii', 'wii u', 'gamecube', 'gc', 'ngc', 'n64', 'snes', 'sfc', 'nes', 'famicom', 'gba', 'gbc', 'gb', 'ds', 'nds', '3ds', 'switch', 'nsw', 'genesis', 'mega drive', 'saturn', 'dreamcast', 'sony', 'nintendo', 'sega', 'microsoft', 'playstation']) words.add(w);
  return [...words].sort((a, b) => b.length - a.length);
})();

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PLATFORM_RE = new RegExp(`(?<![a-z0-9])(?:${PLATFORM_WORDS.map(escapeRe).join('|')})(?![a-z0-9])`, 'gi');

/** The console a piece of text names, by its key (and name), or null. */
function consoleOf(text: string): { key: string; name: string } | null {
  const key = readListing(text, KNOWN_PLATFORMS).platformKey;
  const p = key ? KNOWN_PLATFORMS.find((k) => k.key === key) : null;
  return p ? { key: p.key, name: p.name } : null;
}

/** A seller's shorthand turned into the game's name ("P4U" is Persona 4 Arena), or the words as they were. */
export function expandAlias(words: string): string {
  for (const [re, name] of ALIASES) {
    const m = words.match(re);
    if (m) return name.replace('$1', (m[1] ?? '').toUpperCase());
  }
  return words;
}

/**
 * A lot title's words around a shorthand name, as their own pieces: "God of War GTA V Black Ops" is three, not only
 * Grand Theft Auto V. A few words beside it ("P4U Ultra Suplex Hold") are taken as that game's own subtitle.
 */
function aliasSplit(words: string): string[] {
  for (const [re] of ALIASES) {
    const m = re.exec(words);
    if (!m) continue;
    const sides = [words.slice(0, m.index), words.slice(m.index + m[0].length)].map((s) => s.replace(/^[\s\-–:]+|[\s\-–:]+$/g, ''));
    const count = (s: string) => s.split(/\s+/).filter(Boolean).length;
    const [before, after] = sides as [string, string];
    const split = (count(before) >= 3 && !summaryLine(before)) || count(before) + count(after) >= 5;
    const rest = (s: string) => (split && count(s) >= 2 && !bare(s) && !summaryLine(s) ? aliasSplit(s) : []);
    return [...rest(before), expandAlias(m[0]), ...rest(after)];
  }
  return [words];
}

/** Words a seller sums the lot up with ("Includes: 8 games total", "All complete with disc and manual", "*CLEAN*"). */
const SUMMARY_WORDS = new Set(
  (
    'a all and are as both comes each every everything has have in is it its of on or the these this to with without you your will ' +
    'include includes included including contains total only game games title titles lot bundle set disc discs disk disks cd cds manual manuals case cases ' +
    'box boxes boxed booklet booklets insert inserts artwork cover covers original authentic genuine complete cib clean cleaned excellent good great nice mint very ' +
    'shape works work fully played plays perfectly used preowned sealed'
  ).split(' '),
);

/** A description line that only sums the lot up: every word of it is one of those, or a number. */
function summaryLine(words: string): boolean {
  const all = words.toLowerCase().replace(PLATFORM_RE, ' ').match(/[\p{L}\p{N}]+/gu) ?? [];
  return all.every((w) => SUMMARY_WORDS.has(w) || /^\d{1,3}$/.test(w));
}

/** Words that are only a console, a count, the lot's own words or punctuation: no game in them. */
function bare(words: string): boolean {
  const rest = words.replace(PLATFORM_RE, ' ').replace(LOT_WORDS, ' ').replace(/[^a-z0-9]+/gi, ' ').trim();
  // Only numbers ("1 360" of "XBOX 1 360") name no game; a lone four-digit one may ("1942").
  if (/^[\d\s]+$/.test(rest) && !/^\d{4}$/.test(rest)) return true;
  return rest.length < 3;
}

/**
 * Splits words that name several games ("Uncharted 1 Drakes Deception, 2, & 3") into one per game: on "/", ",", "+",
 * "&", " and ", " | ", with a bare number taking the series name of the game before it ("Uncharted 2", "Uncharted 3").
 */
export function splitGames(words: string): string[] {
  const parts = words
    .split(/\s*(?:[,/+|;]|&|\band\b|\bplus\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  let series: string | null = null;
  for (const part of parts) {
    const num = part.match(/^(\d{1,2}|i{1,3}|iv|v|vi{1,3}|ix|x)$/i);
    if (num && series) {
      out.push(`${series} ${part}`);
      continue;
    }
    // The series is the words before a game's number ("Uncharted" of "Uncharted 1 Drakes Deception").
    const m = part.match(/^(.*?[a-z].*?)\s+(?:\d{1,2}|i{1,3}|iv|v|vi{1,3}|ix|x)\b/i);
    series = m?.[1] ?? null;
    out.push(part);
  }
  return out;
}

/** The lot's title with its console, counts and lot words taken out. */
function titleWords(title: string): string {
  return title
    .replace(/[™®©]/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(PLATFORM_RE, ' ')
    .replace(LOT_WORDS, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The names a title might list, for a listing that may be several games: the whole of it (a compilation is one game),
 * and for each part the names to look it up by: as it reads, without a first game's "1", and with the series of the
 * part before it ("Grand Theft Auto III, Vice City": "Grand Theft Auto Vice City").
 */
export function titleParts(title: string): { whole: string; parts: string[][] } {
  // The last "Game" goes first: "1 and 2 Xbox 360 Game" isn't a count of two games.
  const whole = titleWords(title.replace(/\s+games?\s*$/i, '')).replace(/[\s\-–:]+(?:for|on)?[\s\-–:]*$/i, '');
  let series: string | null = null;
  const parts = splitGames(whole).map((words) => {
    const part = words.replace(/^[\s\-–:]+|[\s\-–:]+$/g, '');
    const names = [part];
    const first = part.match(/^(.*[a-z].*?)\s+(?:1|i)$/i);
    if (first) names.push(first[1]!);
    if (series) names.push(`${series} ${part}`);
    series = part.match(/^(.*?[a-z].*?)\s+(?:\d{1,2}|i{1,3}|iv|v|vi{1,3}|ix|x)\b/i)?.[1] ?? series;
    return names;
  });
  return { whole, parts };
}

/** The lot's title split into its games. */
function gamesInTitle(title: string): string[] {
  return splitGames(titleWords(title))
    .map((w) => w.replace(/^[\s\-–:]+|[\s\-–:]+$/g, ''))
    .filter((w) => !bare(w) && !summaryLine(w))
    .flatMap(aliasSplit);
}

/**
 * The games a description lists: numbered or bulleted lines, lines under a console's heading ("PS1 (discs only):"),
 * and comma lists after one. A line about the sale (shipping, condition, payment) is skipped.
 *
 * A store wraps its list in a page of its own (greeting, warranty, specifications, other things it sells), so a
 * list of three or more with bullet points (●, •) is taken alone. Without one, far more lines than the lot's title counts
 * aren't a list of its games, and none of them are taken.
 */
function gamesInDescription(text: string, fallback: { key: string; name: string } | null, count: number | null): { words: string; platform: string | null; listed: boolean }[] {
  const out: { words: string; platform: string | null; listed: boolean }[] = [];
  let heading = fallback;
  // A bullet starts a line of its own, though a store may run them all together.
  for (const raw of text.replace(/[•●▪◦‣]/g, '\n\u0001').split(/\r?\n|<br\s*\/?>/i)) {
    let line = raw.replace(/\s+/g, ' ').trim();
    if (!line || line.length > 200) continue;
    // A heading: a console's name, with a colon or alone on its line.
    const head = line.match(/^([^:]{2,40}):\s*(.*)$/);
    if (head) {
      const label = head[1] ?? '';
      const c = consoleOf(label);
      if (c && label.replace(PLATFORM_RE, '').replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/gi, '').length <= 12) {
        heading = c;
        line = head[2] ?? '';
        if (!line) continue;
      }
    } else if (line.length <= 30) {
      const c = consoleOf(line);
      if (c && bare(line)) {
        heading = c;
        continue;
      }
    }
    // A ticked line is a store's promise, not a game.
    if (/^[✓✔✅]/.test(line)) continue;
    // What's in brackets is about the copy ("with case, no manual"), not the game's name.
    line = line.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
    if (NOISE.test(line) || summaryLine(line)) continue;
    const listed = line.startsWith('\u0001');
    const marker = /^(?:\u0001|\d{1,3}[.)\]:-]|[-*–—>]|#\d+)\s*/;
    line = line.replace(marker, '');
    if (!line) continue;
    const pieces = /,|\//.test(line) ? splitGames(line) : [line];
    for (const piece of pieces) {
      const words = piece.trim();
      if (words.length < 2 || words.length > 90 || bare(words)) continue;
      const c = consoleOf(words);
      out.push({ words: expandAlias(words), platform: c?.name ?? heading?.name ?? null, listed });
    }
  }
  const list = out.filter((g) => g.listed);
  const games = list.length >= 3 ? list : count && out.length > count * 2 ? [] : out;
  return games;
}

/** The games the item specifics name ("Game Name", "Game Title", "Title"), split where they list several. */
function gamesInSpecifics(specifics: Record<string, string>): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(specifics)) {
    if (!/^(?:game\s*(?:name|title)s?|titles?|games? included|included games?)$/i.test(k.trim()) || typeof v !== 'string') continue;
    for (const w of splitGames(v)) if (!bare(w)) out.push(expandAlias(w.trim()));
  }
  return out;
}

const key = (s: string) =>
  s
    .toLowerCase()
    .replace(PLATFORM_RE, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Reads the games out of a lot: the description's list when it has one (it's the fullest), then the item specifics,
 * then the title's own words. Each game once, with the console it's on (its line's, its heading's, or the lot's).
 */
export function splitLot(input: LotInput): { items: (DealCheckItem & { from: LotGame['from']; words: string })[]; leftOut: number } {
  const lotConsole = consoleOf(input.title) ?? (input.platform ? consoleOf(input.platform) : null) ?? (input.specifics?.Platform ? consoleOf(input.specifics.Platform) : null);
  const platform = lotConsole?.name ?? input.platform ?? null;
  const found: { words: string; platform: string | null; from: LotGame['from'] }[] = [];
  // "Lot of 10" or "12 games": how many the title says there are.
  const stated = input.title.match(/\blot\s+of\s+(\d{1,3})\b|\b(\d{1,3})\s*(?:video\s*)?(?:games|titles)\b/i);
  const count = Number(stated?.[1] ?? stated?.[2]) || null;
  const described = input.description ? gamesInDescription(input.description, lotConsole, count) : [];
  for (const g of described) found.push({ words: g.words, platform: g.platform, from: 'description' });
  // A bulleted list of as many games as the title counts is the whole lot, so the title is only its summary.
  const wholeList = count != null && described.filter((g) => g.listed).length >= count;
  if (input.specifics) for (const w of gamesInSpecifics(input.specifics)) found.push({ words: w, platform, from: 'specifics' });
  // The title's games count only when the description and specifics named none, or for a game the title alone names.
  for (const w of wholeList ? [] : gamesInTitle(input.title)) found.push({ words: w, platform, from: 'title' });
  const seen = new Set<string>();
  const items: (DealCheckItem & { from: LotGame['from']; words: string })[] = [];
  const fromList = found.some((f) => f.from !== 'title');
  const listWords = new Set(found.filter((f) => f.from !== 'title').flatMap((f) => key(f.words).split(' ')));
  for (const f of found) {
    const k = key(f.words);
    if (!k || seen.has(k)) continue;
    // With a list in the description, the title's words are mostly a summary of it ("Uncharted Trilogy"): keep a title
    // game only when the list has nothing of its words.
    if (f.from === 'title' && fromList && ([...seen].some((s) => s.includes(k) || k.includes(s)) || k.split(' ').every((w) => listWords.has(w)))) continue;
    seen.add(k);
    items.push({ title: f.words, platform: f.platform, words: f.words, from: f.from });
  }
  return { items: items.slice(0, LOT_MAX), leftOut: Math.max(0, items.length - LOT_MAX) };
}

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/**
 * Judges a lot from its games' answers: worth a look when each new game costs no more than the owner's limit (or a
 * wishlist game is in it at no more than twice that), maybe up to twice the limit, skip past that or with nothing new.
 */
export function judgeLot(games: LotGame[], totalCents: number | null, perGameLimitCents: number): LotVerdict {
  const answers = games.map((g) => g.answer);
  const isNew = (a: DealCheckAnswer) => a.kind !== 'not-game' && (a.answer === 'need' || a.answer === 'elsewhere') && a.chest !== 'coming';
  const newOnes = answers.filter(isNew);
  const dupes = answers.filter((a) => a.answer === 'own' || a.chest === 'coming');
  const unsure = answers.filter((a) => a.answer === 'maybe' || (a.sure !== 'sure' && !a.known)).length;
  const wishlist = newOnes.filter((a) => a.wishlist && a.wishlist.acorns > 0);
  const dupeValueCents = dupes.reduce<number | null>((n, a) => (a.valueCents == null ? n : (n ?? 0) + a.valueCents), null);
  const perNew = totalCents != null && newOnes.length > 0 ? Math.round(totalCents / newOnes.length) : null;
  const base = { newGames: newOnes.length, wishlistGames: wishlist.length, dupes: dupes.length, dupeValueCents, unsure, totalCents, perNewGameCents: perNew };
  const counts = `${newOnes.length} new to you${wishlist.length ? ` (${wishlist.length} on your wishlist)` : ''}, ${dupes.length} you have`;
  if (games.length === 0) return { ...base, verdict: 'maybe', why: "Couldn't read the games out of the listing: open it and look at the photos." };
  if (newOnes.length === 0 && unsure > 0)
    return { ...base, verdict: 'maybe', why: `Nothing new among the games it could read, but it isn't sure of ${unsure}: check the photos.` };
  if (newOnes.length === 0) return { ...base, verdict: 'skip', why: `Nothing new: you have all ${dupes.length} it lists${dupeValueCents ? ` (worth ${dollars(dupeValueCents)} to you)` : ''}.` };
  if (perNew == null) return { ...base, verdict: wishlist.length ? 'worth-a-look' : 'maybe', why: `${counts}; no price to judge it by.` };
  const each = `${dollars(perNew)} per new game (${dollars(totalCents!)} in all)`;
  if (perNew <= perGameLimitCents || (wishlist.length > 0 && perNew <= perGameLimitCents * 2))
    return { ...base, verdict: 'worth-a-look', why: `${counts}: ${each}, within your ${dollars(perGameLimitCents)} a game.` };
  if (perNew <= perGameLimitCents * 2) return { ...base, verdict: 'maybe', why: `${counts}: ${each}, over your ${dollars(perGameLimitCents)} a game but not by much.` };
  return { ...base, verdict: 'skip', why: `${counts}: ${each}, well over your ${dollars(perGameLimitCents)} a game.` };
}

/** A prompt for Claude: the lot, its games and what Squirrelcade knows, asking for prices and a verdict. */
export function lotPrompt(input: LotInput, games: LotGame[], verdict: LotVerdict): string {
  const lines = games.map((g) => {
    const a = g.answer;
    const where = a.platform ? ` (${a.platform})` : '';
    const state =
      a.answer === 'own' ? `have it${a.valueCents != null ? `, my copy is worth ${dollars(a.valueCents)}` : ''}` : a.answer === 'elsewhere' ? `have it on ${a.ownedOn.join(', ')}, not this console` : a.answer === 'maybe' ? `not sure (close to my ${a.match?.title ?? 'games'})` : 'new to me';
    const wish = a.wishlist ? `, ${a.wishlist.acorns} acorns on my wishlist` : '';
    return `- ${a.title}${where}: ${state}${wish}`;
  });
  const price = input.priceCents != null ? `${dollars(input.priceCents)}${input.shippingCents != null ? ` + ${dollars(input.shippingCents)} shipping` : ''}` : 'not shown';
  return [
    'Is this game lot worth it for me? Check my Squirrelcade collection and buying rules, look up current loose prices for the games I don\'t have, and give me a verdict (worth a look, maybe or skip) with a price to stop bidding at.',
    '',
    `Listing: ${input.title}`,
    `Price: ${price}`,
    '',
    'Games Squirrelcade read out of it:',
    ...lines,
    '',
    `Squirrelcade's verdict: ${verdict.verdict.replace(/-/g, ' ')}. ${verdict.why}`,
    'Check the photos too: the list may miss games or name ones without their disc.',
  ].join('\n');
}

/** A page's HTML as plain text, one line per block, for reading games out of it. */
export function htmlText(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h[1-6]|td)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(x?)([0-9a-f]+);/gi, (all, hex: string, n: string) => {
      const code = parseInt(n, hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * An eBay listing's description, read from eBay's own description page (the frame its item page shows it in), which a
 * store's page can't read across. Only that address, only an item number of digits; null when it can't be had.
 */
export async function ebayDescription(itemId: string, fetcher: typeof fetch = fetch): Promise<string | null> {
  if (!/^\d{9,15}$/.test(itemId)) return null;
  try {
    const res = await fetcher(`https://itm.ebaydesc.com/itmdesc/${itemId}`, { signal: AbortSignal.timeout(8000), headers: { accept: 'text/html' } });
    if (!res.ok) return null;
    const body = htmlText((await res.text()).slice(0, 500_000));
    return body ? body.slice(0, 20_000) : null;
  } catch {
    return null;
  }
}

/** Reads a lot's games, answers each from the collection (not logged) and judges the lot. */
export async function checkLot(input: LotInput, deals: DealCheckService, settings: SettingsService, fetcher: typeof fetch = fetch): Promise<LotResponse> {
  if (!input.description && input.ebayItemId) input = { ...input, description: await ebayDescription(input.ebayItemId, fetcher) };
  const { items, leftOut } = splitLot(input);
  const answers = items.length ? await deals.check(items.map(({ title, platform }) => ({ title, platform })), null, false) : [];
  const games: LotGame[] = items.flatMap((it, i) => {
    const answer = answers[i];
    return answer ? [{ words: it.words, from: it.from, answer }] : [];
  });
  const total = input.priceCents != null ? input.priceCents + (input.shippingCents ?? 0) : null;
  const limit = Number(settings.get('dealCheck.lotPerNewGameCents'));
  const verdict = judgeLot(games, total, limit);
  return { games, verdict, prompt: lotPrompt(input, games, verdict), leftOut };
}

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const cents = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 100_000_00 ? v : null);

/** A listing's web address, or null for anything that isn't one. */
function webAddress(v: unknown): string | null {
  const raw = text(v, 1000);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Reads a lot check's body; null when it has no title. */
export function parseLot(body: unknown): LotInput | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const title = text(b.title, 400);
  if (!title) return null;
  let specifics: Record<string, string> | null = null;
  if (b.specifics && typeof b.specifics === 'object' && !Array.isArray(b.specifics)) {
    specifics = {};
    for (const [k, v] of Object.entries(b.specifics as Record<string, unknown>).slice(0, 60)) {
      const value = text(v, 2000);
      if (value && k.length <= 80) specifics[k] = value;
    }
  }
  return { title, description: text(b.description, 20_000), specifics, priceCents: cents(b.priceCents), shippingCents: cents(b.shippingCents), platform: text(b.platform, 100), ebayItemId: typeof b.ebayItemId === 'string' && /^\d{9,15}$/.test(b.ebayItemId) ? b.ebayItemId : null, url: webAddress(b.url) };
}

export function registerDealLotRoutes(app: FastifyInstance, deals: DealCheckService, settings: SettingsService): void {
  const kept = new Map<string, KeptLot>();
  app.post('/api/v1/deal-check/lot', async (request, reply) => {
    const input = parseLot(request.body);
    if (!input) return reply.code(400).send({ error: 'Send {"title": "..."}, with "description", "specifics", "priceCents" and "shippingCents" when the page has them.' });
    const result = await checkLot(input, deals, settings);
    const lot: KeptLot = {
      ...result,
      id: randomUUID(),
      title: input.title,
      priceCents: input.priceCents ?? null,
      shippingCents: input.shippingCents ?? null,
      url: input.url ?? (input.ebayItemId ? `https://www.ebay.com/itm/${input.ebayItemId}` : null),
      checkedAt: new Date().toISOString(),
    };
    kept.set(lot.id, lot);
    for (const id of kept.keys()) {
      if (kept.size <= LOT_KEPT) break;
      kept.delete(id);
    }
    return lot;
  });
  app.get<{ Params: { id: string } }>('/api/v1/deal-check/lot/:id', async (request, reply) => {
    const lot = kept.get(request.params.id);
    if (!lot) return reply.code(404).send({ error: "That lot check isn't kept any more: open the listing and click its lot badge again." });
    return lot;
  });
}
