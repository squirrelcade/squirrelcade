import { baseTitle, editionBase } from './catalog.js';
import { japaneseKey } from './japanese.js';
import type { PageWord } from './magazines.js';
import { CONSOLE_MARKS } from './marks.js';
import { KNOWN_PLATFORMS, PLATFORM_SHORT_NAMES, regionalConsole } from './platforms.js';
import { platformsIn } from './sets.js';
import { latinTitle, matchKey } from './text.js';

/**
 * The games on a magazine's page (D192, D242, magazines.md "Matching"): the titles it could be about (the magazine's
 * consoles, games out around its cover date) found in the page's text, with the words' boxes, and how sure each is.
 * Squirrelcade's own rules; the owner's answers on Review > Magazines become rules over them.
 */

/** A game the page could name. */
export interface SpotCandidate {
  platformKey: string;
  title: string;
  /** Its release day, to choose between consoles that have the same title. */
  day: string | null;
  /** The other names it goes by (IGDB's): each may be what a page prints. */
  names?: readonly string[];
  /** How many people rated it, where that's known: a game from another time is only looked for when it's well known. */
  known?: number;
}

/** What a find rests on: how the title was written, and what on the page speaks for it. */
export interface SpotEvidence {
  /** Written whole, by its main title, by its subtitle, or by another of its names. */
  as: 'title' | 'main' | 'subtitle' | 'name';
  /** The words that count in what was printed (not "the", "of"...). */
  words: number;
  /** How many times the page names it. */
  times: number;
  /** In big type (a heading). */
  big: boolean;
  /** Written with capitals, as titles are. */
  caps: boolean;
  /** A console named right after it ("(PS3, 360)", "for the Genesis"). */
  console: boolean;
  /** Other candidates' titles begin with it: a series' name as much as a game. */
  series: boolean;
  /** The words around it may make it part of a longer title ("Falcon 3.0", "Gold & Silver"): nothing else settles it. */
  partial: boolean;
  /** A game of another time, or a PC game in a console magazine (spotBeyond): linked or left alone, never asked about. */
  beyond?: boolean;
  /** Written by its initials and number ("GTA IV", "CoD4"): it takes the whole name in the same issue. */
  short?: boolean;
}

/** A game found on the page. */
export interface Spotted {
  platformKey: string;
  title: string;
  /** The words on the page that named it. */
  printed: string;
  confidence: number;
  /** Its box in the scan's pixels: the named words joined (where the page names it most surely). */
  box: [number, number, number, number];
  evidence: SpotEvidence;
  /** Every console the candidates have this title on (the page may name one of them). */
  on: readonly string[];
}

const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'to', 'in', 'on', 'for', 'vs']);

/** The spotter's rules' version: an issue is looked through again when they change (D192). */
export const SPOT_VERSION = 11;

/** A sequel's number or a year in a title makes it surer ("Suikoden IV", "NCAA Football 2005"). */
const NUMBER = /^\d+$/;

/** A word as compared: lower case, accents and punctuation gone. */
export const spotWord = (w: string) =>
  w
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** A title's words as compared (its colon, dashes and slashes are breaks between words). */
export const spotWords = (s: string) => s.split(/[\s:\-–—/]+/).map(spotWord).filter(Boolean);

/** Roman numbers as digits, so "Quake II" and "Quake 2" are the same words. A lone I or X stays a letter (Mega Man X). */
const ROMAN: Record<string, string> = Object.assign(Object.create(null) as Record<string, string>, { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', xi: '11', xii: '12', xiii: '13', xiv: '14', xv: '15', xvi: '16' });

/** A page's "II" or "III" as the reading often gives them: I's, l's, 1's and bars mixed ("Il", "ll", "||", "IlI"). */
const MISREAD_ROMAN = /^(?!\d+$)(?:[Il1|]{2,3}|Ii|il|iI|I[il]i)$/;

/** A "IV" whose I was read as a 1 or an l ("Auto 1V"). */
const MISREAD_FOUR = /^[1l|]V$/;

/**
 * Initials run together with their roman number ("GTAIV", "FFVII"); never a number by itself ("XVIII"), nor a word
 * that ends as one does ("HELIX", "TAXI", "TRIX"): a vowel among the initials goes with II, III and IV only.
 */
const INITIALS_ROMAN = /^(?![IVXLCDM]+$|(?:TR|ST|FL|SH|CH|SK)I[XV]$)(?:([B-DF-HJ-NP-TV-Z][B-DF-HJ-NP-TV-Zo]{1,3}?)(II|III|IV|VI{0,3}|IX|XI{1,3}|XIV|XV)|([A-Z][A-Za-z]{1,2}?)(II|III|IV))$/;

/** A possessive's end ("Halo 2's"). */
const POSSESSIVE = /['’‘`´]s[^A-Za-z0-9]*$/i;

/**
 * One printed word as the words compared (D242): its hyphens and slashes break it, "&" and "'n'" are "and", roman
 * numbers are digits, accents and marks are gone. The same for a title's words and a page's, so both meet.
 */
function wordTokens(raw: string, out: string[]): void {
  // A trademark sign isn't part of the name (NFKD would spell it out: "Steeltm").
  const plain = raw.replace(/[™®©℠]/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  if (/^[^A-Za-z0-9&]*(?:&|['’‘`][nN]['’‘`]?|[nN]['’‘`])[^A-Za-z0-9&]*$/.test(plain)) {
    out.push('and');
    return;
  }
  const spaced = plain.replace(/&/g, ' and ').replace(/([A-Za-z])['’‘`][nN](?![A-Za-z])/g, '$1 and ');
  for (const part of spaced.split(/[\s:\-–—/]+/)) {
    // "Il" and "||" are a misread II; "I'll" is not.
    const core = part.replace(/^[^A-Za-z0-9|]+|[^A-Za-z0-9|]+$/g, '');
    if (MISREAD_ROMAN.test(core)) {
      out.push(String(core.length));
      continue;
    }
    if (MISREAD_FOUR.test(core)) {
      out.push('4');
      continue;
    }
    // "Grand Theft Auto IV's": the number is still a number.
    const owner = POSSESSIVE.test(part) ? ROMAN[part.replace(POSSESSIVE, '').replace(/[^A-Za-z0-9]/g, '').toLowerCase()] : undefined;
    if (owner) {
      out.push(`${owner}s`);
      continue;
    }
    const initials = INITIALS_ROMAN.exec(core.replace(POSSESSIVE, ''));
    if (initials) {
      out.push((initials[1] ?? initials[3])!.toLowerCase() + ROMAN[(initials[2] ?? initials[4])!.toLowerCase()]! + (POSSESSIVE.test(part) ? 's' : ''));
      continue;
    }
    const w = part.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
    if (w) out.push(ROMAN[w] ?? w);
  }
}

/** A web or e-mail address: its dots are its own. */
const ADDRESS = /@|www\.|\.(?:com|net|org|edu|gov|co|uk|jp|de|fr)(?![A-Za-z0-9])/i;

/**
 * Where a page runs two words together with no space: after a line of dots ("HEDGEHOG......39.00"), before a price
 * or a bracket, at a plus or a star between words ("Attack+Mickey"), and after a comma, a full stop or the end of a
 * sentence with a capital or a number next ("Woodpecker.Crazy"). Not in a number (39.00), initials (U.S.A.), a name
 * with a mark in it (Q*bert), or where a lone letter follows (an apostrophe misread: "Mario.S").
 */
const RUN_TOGETHER =
  /(?<=[A-Za-z0-9][^A-Za-z0-9]*(?:\.\.|…))(?=[A-Za-z0-9$£€¥])|(?<=[A-Za-z0-9])(?=[$£€¥]\d)|(?<=[A-Za-z0-9]{2}[^A-Za-z0-9]?)(?=[([{][A-Za-z0-9]{2})|(?<=[A-Za-z0-9]{2}[)\]}])(?=[A-Za-z0-9]{2})|(?<=[A-Za-z0-9]{2}[+*~])(?=[A-Za-z0-9]{2})|(?<=(?:[A-Za-z0-9]{2}|\d)[.,!?;])(?=[A-Z0-9])(?!(?<=\d.)\d)(?![A-Z](?![A-Za-z0-9]))/;

/** A printed word cut where it runs two together. */
const cutWord = (text: string): string[] => (text.length < 4 || ADDRESS.test(text) ? [text] : text.split(RUN_TOGETHER));

/** What follows a word, when it matters to a title running on: 1 a full stop, 2 a comma or colon, 3 the end of a sentence (! ? ;). */
function markAfter(raw: string): number {
  const m = /([.,:;!?])["'”’)\]]*$/.exec(raw);
  if (!m) return 0;
  return m[1] === '.' ? 1 : m[1] === ',' || m[1] === ':' ? 2 : 3;
}

/** A way a candidate's title may be written on a page. */
interface Variant {
  c: SpotCandidate;
  /** Its words as compared, and run together (what a page's words are checked against, however they're spaced). */
  tokens: string[];
  str: string;
  /** How much less sure than the whole title: its main title 0.2, its subtitle 0.15, another name 0.1. */
  penalty: number;
  as: SpotEvidence['as'];
  /** Its words that count, and whether one is a number. */
  words: number;
  numbered: boolean;
  /** The marks its own writing has, by where they fall in str: a title's full stop or comma may be on the page too. */
  marks: Map<number, number> | null;
  /** One word alone that is its main title and one of its other names ("Batman"): it needs more than one passing mention. */
  alone: boolean;
  /** How many other candidates' titles begin with it. */
  stemOf: number;
  /** How many candidates share it as their main title or subtitle. */
  shared: number;
  /** Every console the candidates have its game on. */
  on: string[];
  /** Its initials and number ("gta4"). */
  short: boolean;
  /** In spotBeyond's index: every release of its game. */
  releases?: readonly SpotCandidate[];
  /** ...and whether people's ratings say it's well known (a PC game's may not). */
  counted?: boolean;
}

export interface SpotIndex {
  /** The magazine is Japanese: which region's version of a game it means (likelyVersion). */
  japanese: boolean;
  first: Map<string, Variant[]>;
  /** The titles (as words) that begin other candidates' titles: series' names. */
  startsOthers: Set<string>;
  /** The consoles (a regional one as its base) whose games are known here. */
  consoles: ReadonlySet<string>;
  /** Every version of a title that is out on more than one console, by each version's "<console>|<title>". */
  versions: ReadonlyMap<string, readonly SpotCandidate[]>;
  /** The well-known games of other times (withBeyond), and which of a game's releases an issue may mean. */
  beyond?: { first: ReadonlyMap<string, Variant[]>; pick: (releases: readonly SpotCandidate[]) => SpotCandidate | null; versions: (title: string) => readonly SpotCandidate[]; plainOf: (edition: SpotCandidate) => SpotCandidate | null };
}

/** How many other games' names one starts before it's a series' name, not a game's own ("Star Wars"). */
const SERIES_OF = 6;

/** ...and before an edition of it doesn't take the plain name ("Tomb Raider: 10th Anniversary Edition"). */
const SEVERAL = 2;

/** Names that come before a game's own title, which a page often leaves out. */
const BRANDS = [
  ['tom', 'clancys'],
  ['tom', 'clancy'],
  ['sid', 'meiers'],
  ['clive', 'barkers'],
  ['american', 'mcgees'],
  ['disney', 'pixar'],
  ['disneys'],
  ['disney'],
  ['marvels'],
  ['marvel'],
];

interface Written {
  tokens: string[];
  marks: Map<number, number> | null;
}

/** A name's words as compared, with the marks it's written with, by where they fall. */
function written(name: string): Written {
  const tokens: string[] = [];
  let marks: Map<number, number> | null = null;
  let at = 0;
  for (const raw of name.split(/\s+/)) {
    const before = tokens.length;
    wordTokens(raw, tokens);
    for (let k = before; k < tokens.length; k++) at += tokens[k]!.length;
    // A dash on its own between words is a break, as a colon is.
    const mark = /^[-–—]+$/.test(raw) ? 2 : markAfter(raw);
    if (mark && at > 0) (marks ??= new Map()).set(at, mark);
  }
  return { tokens, marks };
}

/** The words that count in a title: not "the" or "of", nor a letter alone (the X of X-Men, the U of "U-SA"). */
const meaningful = (tokens: readonly string[]) => tokens.filter((w) => !STOP.has(w) && (w.length > 1 || NUMBER.test(w))).length;

/** Words that say what a game comes on or what kind of thing it is, not which game: "CD-ROM", "The Video Game", "Episode 1". */
const NO_GAMES_OWN = new Set(
  'cd rom roms cdrom dvd disc discs disk disks diskette cartridge game games gaming video computer pc console interactive multimedia movie software edition version release original official digital classic online trial demo download episode part volume vol chapter'.split(' '),
);

/** Whether a name is only such words and numbers, so it points at no game by itself (Clueless: CD-ROM's "CD-ROM"). */
const saysNoGame = (tokens: readonly string[]) => tokens.some((t) => NO_GAMES_OWN.has(t)) && tokens.every((t) => STOP.has(t) || NO_GAMES_OWN.has(t) || NUMBER.test(t) || /^[ivx]+$/.test(t));

/** Letters and a number that mean something else on a magazine's pages (a music file, a console, a disc). */
const NOT_INITIALS = /^(?:mp[1-4]|ps\d|cd\d+|gb\d+|mb\d+|dvd\d+|usb\d+|ds\d|hd\d+|xp\d|v\d+|pg\d+|dx\d+|ie\d|rs\d+|am\d+|pm\d+|e3\d*|x\d+|mr2|mx5|rx[78])$/;

/** A numbered title's initials with its number, as magazines shorten it: "gta4", "cod4", "ut2004". Null when it has none. */
function initialsOf(tokens: readonly string[]): string | null {
  const at = tokens.findIndex((t) => NUMBER.test(t));
  if (at < 2 || at > 5) return null;
  const words = tokens.slice(0, at);
  const short = words.map((t) => t[0]!).join('') + tokens[at]!;
  return NOT_INITIALS.test(short) || NOT_A_TITLE.test(short) ? null : short;
}

/** The ways a candidate may be written on a page: whole, its main title, its subtitle, another name; each less sure. */
function variantsOf(c: SpotCandidate): Omit<Variant, 'stemOf' | 'shared' | 'on'>[] {
  const out: Omit<Variant, 'stemOf' | 'shared' | 'on'>[] = [];
  const add = (w: Written, penalty: number, as: Variant['as'], from = 0, to = w.tokens.length, alone = false, short = false) => {
    let tokens = w.tokens.slice(from, to);
    let cut = w.tokens.slice(0, from).join('').length;
    if (tokens[0] === 'the' && tokens.length > 1) {
      tokens = tokens.slice(1);
      cut += 3;
    }
    const str = tokens.join('');
    if (str.length < 2 || tokens.every((t) => STOP.has(t))) return;
    let marks: Map<number, number> | null = null;
    for (const [at, mark] of w.marks ?? []) if (at > cut && at - cut < str.length) (marks ??= new Map()).set(at - cut, mark);
    out.push({ c, tokens, str, penalty, as, words: meaningful(tokens), numbered: tokens.some((t) => NUMBER.test(t)), marks, alone, short });
  };
  const whole = written(c.title);
  add(whole, 0, 'title');
  // An edition's game ("Lollipop Chainsaw: Premium Edition" is Lollipop Chainsaw), and a title without its possessive.
  const base = editionBase(c.title);
  const edition = base !== c.title;
  if (edition) add(written(base), 0.02, 'title');
  if (/['’]s(?=\s|$)/i.test(c.title)) add(written(c.title.replace(/['’]s(?=\s|$)/gi, '')), 0.02, 'title');
  // "Lock N Chase" is also printed "Lock 'n' Chase" or "Lock and Chase".
  const and = c.title.replace(/(?<=[A-Za-z]{2} )n(?= [A-Za-z]{2})/gi, 'and');
  if (and !== c.title) add(written(and), 0.02, 'title');
  for (const brand of BRANDS) {
    if (brand.every((b, k) => whole.tokens[k] === b) && meaningful(whole.tokens.slice(brand.length)) >= 2) {
      add(whole, 0.03, 'title', brand.length);
      break;
    }
  }
  // Its main title and its subtitle, each alone. A main title is often the series' name ("Tomb Raider" for Tomb
  // Raider: Legend): much less sure.
  const parts = c.title.split(/:\s+|\s[-–—]\s/);
  if (parts.length > 1 && !edition) {
    const main = written(parts[0]!);
    const sub = written(parts.slice(1).join(' '));
    // One word alone only when it's a long one ("Castlevania", not "Halo" or "Fear").
    if (meaningful(main.tokens) >= 2 || main.tokens.join('').length >= 8) add(main, 0.2, 'main');
    if (meaningful(sub.tokens) >= 2 && !saysNoGame(sub.tokens)) add(sub, 0.15, 'subtitle');
    // A shorter word too when it's also one of the game's other names ("Batman" for Batman: The Video Game).
    const word = main.tokens.length === 1 ? main.tokens[0]! : '';
    if (word.replace(/\d/g, '').length >= 4 && !NOT_A_TITLE.test(word) && (c.names ?? []).some((n) => latinTitle(n) && written(n).tokens.join(' ') === word)) add(main, 0.1, 'name', 0, 1, true);
  }
  for (const name of c.names ?? []) {
    if (!latinTitle(name)) continue;
    const w = written(name);
    if (saysNoGame(w.tokens)) continue;
    // Another name counts when it's a name of two real words or more: IGDB's lists hold short ones that are words too.
    const real = w.tokens.filter((t) => t.length >= 3 && !STOP.has(t)).length;
    if (real >= 2 || (real === 1 && w.tokens.some((t) => NUMBER.test(t)))) add(w, 0.1, 'name');
  }
  const initials = initialsOf(whole.tokens);
  if (initials) add({ tokens: [initials], marks: null }, 0.1, 'name', 0, 1, false, true);
  return out;
}

/**
 * Whether a page names consoles and the game came out on none of them: another game of the same name, perhaps. A
 * regional console counts as its own ("super-famicom" as the Super Nintendo). It says nothing when the page names no
 * console, or one whose games aren't known here (not in `known`, by base console): the game may well be on that one.
 */
export function namesOtherConsole(on: readonly string[], named: readonly string[], known: ReadonlySet<string>): boolean {
  const base = (key: string) => regionalConsole(key)?.base ?? key;
  const its = new Set(on.map(base));
  return named.length > 0 && named.every((key) => known.has(base(key)) && !its.has(base(key)));
}

/** Every console's names and short names as printed, longest first ("PlayStation 2" isn't the first PlayStation). */
let consoleNames: { re: RegExp; keyOf: Map<string, string> } | null = null;

/**
 * Every console a page's text prints, a regional one as its base. platformsIn gives the surest of each line; this gives
 * them all, short names too, which is too loose to choose a console by but right for ruling one out.
 */
export function consolesPrinted(text: string): Set<string> {
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!consoleNames) {
    const keyOf = new Map<string, string>();
    for (const p of KNOWN_PLATFORMS) {
      const names = [p.name, ...(p.labels ?? []), ...(p.regionalLabels ?? []).map((r) => r.label), ...(PLATFORM_SHORT_NAMES[p.key] ?? [])];
      for (const name of names.map(plain)) if (name && !keyOf.has(name)) keyOf.set(name, regionalConsole(p.key)?.base ?? p.key);
    }
    const names = [...keyOf.keys()].sort((a, b) => b.length - a.length);
    consoleNames = { re: new RegExp(`(?<![a-z0-9])(?:${names.join('|')})(?![a-z0-9])`, 'g'), keyOf };
  }
  const { re, keyOf } = consoleNames;
  return new Set([...plain(text).matchAll(re)].map((m) => keyOf.get(m[0])!));
}

/** A console sold in Japan alone that is no other console's version (those are regionalConsole's). */
const ONLY_IN_JAPAN: ReadonlySet<string> = new Set(['famicom-disk-system']);

/** Machines that each hold the one game they're sold as: a title out on a real console too is far more often that one. */
const ONE_GAME_EACH: ReadonlySet<string> = new Set(['game-and-watch']);

/** Magazines show a game this long before it's out; one further off is less likely meant than one already out. */
const PREVIEW_DAYS = 120;

/**
 * The version of a game an issue means when its page doesn't say (D320), of those with the same title: one from the
 * magazine's own part of the world (the Famicom's in a Japanese magazine, the NES's in any other), then one that is out
 * or soon will be, then a console's before a Game & Watch, and of those left the one released nearest the issue's date.
 * With `pages`, on how many of the issue's pages with games on them each console (by its base) is named, the console
 * the issue writes of most comes before the nearest date (D322).
 */
export function likelyVersion<T extends SpotCandidate>(versions: readonly T[], coverDay: string, japanese = false, pages?: ReadonlyMap<string, number>): T {
  if (versions.length === 1) return versions[0]!;
  const cover = Date.parse(coverDay);
  // In a Japanese magazine a console's Japanese version stands for it, where the title has one.
  const inJapan = new Set(versions.flatMap((v) => regionalConsole(v.platformKey)?.region === 'japan' ? [regionalConsole(v.platformKey)!.base] : []));
  const rank = (v: T): number[] => {
    const regional = regionalConsole(v.platformKey);
    const elsewhere = japanese ? (regional ? regional.region !== 'japan' : inJapan.has(v.platformKey)) : regional?.region === 'japan' || ONLY_IN_JAPAN.has(v.platformKey);
    const days = v.day ? (Date.parse(v.day) - cover) / 86_400_000 : Number.MAX_SAFE_INTEGER;
    return [Number(elsewhere), Number(days > PREVIEW_DAYS), Number(ONE_GAME_EACH.has(v.platformKey)), -(pages?.get(regional?.base ?? v.platformKey) ?? 0), Math.abs(days)];
  };
  let best = versions[0]!;
  let its = rank(best);
  for (const v of versions.slice(1)) {
    const r = rank(v);
    const k = r.findIndex((x, i) => x !== its[i]);
    if (k >= 0 && r[k]! < its[k]!) [best, its] = [v, r];
  }
  return best;
}

/**
 * The version of a game a page means, when the one found is on none of the consoles the page prints and just one of
 * those has a game of the same title: that console's (the region's named, or the likeliest). When the page names the
 * found one's console but another region's version of it (the NES, with the Famicom's found), it's that one, except in a
 * Japanese magazine: platformsIn reads the word "Famicom" as the NES, so there it says nothing about the region. Nothing
 * when the page prints the found one's console, none of the title's, or two of them. `named` is platformsIn's.
 */
export function namedVersion(found: { platformKey: string }, versions: readonly SpotCandidate[], named: readonly string[], printed: ReadonlySet<string>, coverDay: string, japanese = false): SpotCandidate | null {
  const base = (key: string) => regionalConsole(key)?.base ?? key;
  const says = new Set(named.map(base));
  const its = base(found.platformKey);
  if (says.has(its) && !named.includes(found.platformKey) && !japanese) {
    const region = versions.filter((v) => base(v.platformKey) === its && named.includes(v.platformKey));
    return region.length > 0 ? likelyVersion(region, coverDay, japanese) : null;
  }
  if (says.has(its) || printed.has(its)) return null;
  const on = versions.filter((v) => says.has(base(v.platformKey)));
  if (on.length === 0 || new Set(versions.map((v) => base(v.platformKey)).filter((key) => says.has(key) || printed.has(key))).size !== 1) return null;
  const exact = on.filter((v) => named.includes(v.platformKey));
  return likelyVersion(exact.length > 0 ? exact : on, coverDay, japanese);
}

/**
 * The version of a game an issue means when its page settles on none (namedVersion): the one on the console the issue
 * writes of most (`pages`), of those the page names, else of them all (D322). By dates alone, a 1995 magazine's Mortal
 * Kombat II was the Master System's, which came out last. An arcade game stays one (no page's text names the arcade as
 * a console), and a console's version is never swapped for the PC's, unless the page names it. Null when it's the one
 * found, or when the page prints that one's console and no other the game is on.
 */
export function issueVersion(found: { platformKey: string }, versions: readonly SpotCandidate[], named: readonly string[], printed: ReadonlySet<string>, pages: ReadonlyMap<string, number>, coverDay: string, japanese = false): SpotCandidate | null {
  const base = (key: string) => regionalConsole(key)?.base ?? key;
  if (found.platformKey === 'arcade') return null;
  const says = new Set(named.map(base));
  let of = versions.filter((v) => says.has(base(v.platformKey)));
  // A name read loosely (consolesPrinted) only adds to those the page surely names: it's too loose to choose one by.
  if (of.length > 0) of = versions.filter((v) => says.has(base(v.platformKey)) || printed.has(base(v.platformKey)));
  else if (printed.has(base(found.platformKey))) return null;
  else of = versions.filter((v) => (v.platformKey === 'pc') === (found.platformKey === 'pc'));
  if (of.length === 0) return null;
  const best = likelyVersion(of, coverDay, japanese, pages);
  return best.platformKey === found.platformKey ? null : best;
}

/**
 * The candidates made ready for an issue's pages, once (not per page): each way a title may be written, kept once
 * (the surest candidate for it; between consoles with the same title, likelyVersion's), by the words it begins with,
 * and the titles that begin others' (series' names). `japanese` when the magazine is.
 *
 * Games out before nearFrom are the extra years' (spotWindow): looked for too, but they never make a nearer game's
 * name less sure. A nearer game is judged against the nearer ones alone, and has the words when both could be meant.
 */
export function spotIndex(candidates: readonly SpotCandidate[], coverDay: string, nearFrom?: string, japanese = false): SpotIndex {
  const steps = spotIndexSteps(candidates, coverDay, nearFrom, japanese);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** Names worked through between two pauses: some milliseconds' worth. */
const STEP = 1000;

function* spotIndexSteps(candidates: readonly SpotCandidate[], coverDay: string, nearFrom?: string, japanese = false): Generator<void, SpotIndex> {
  let n = 0;
  const gap = (c: SpotCandidate) => (c.day ? Math.abs(Date.parse(c.day) - Date.parse(coverDay)) : Number.MAX_SAFE_INTEGER);
  const isFar = (c: SpotCandidate) => Boolean(nearFrom && c.day && c.day < nearFrom);
  const byStr = new Map<string, Omit<Variant, 'stemOf' | 'shared' | 'on'> & { whole: string; far: boolean }>();
  // What the names are judged against: the nearer games' alone, and every game's.
  const group = () => ({ sharers: new Map<string, Set<string>>(), aloners: new Map<string, Set<string>>(), consoles: new Map<string, Set<string>>(), titles: new Set<string>() });
  const nearer = group();
  const every = group();
  const put = (map: Map<string, Set<string>>, key: string, value: string) => {
    const set = map.get(key);
    if (set) set.add(value);
    else map.set(key, new Set([value]));
  };
  // A Game & Watch named by one word of other games' titles ("Zelda") is seldom the one meant: the word is theirs.
  const alone = candidates.filter((c) => ONE_GAME_EACH.has(c.platformKey) && /^\w+$/.test(c.title));
  if (alone.length > 0) {
    const theirs = new Set(alone.filter((c) => {
      const word = new RegExp(`\\b${c.title}\\b`, 'i');
      return candidates.some((x) => !ONE_GAME_EACH.has(x.platformKey) && word.test(x.title));
    }));
    candidates = candidates.filter((c) => !theirs.has(c));
  }
  const consoles = new Set(candidates.map((c) => regionalConsole(c.platformKey)?.base ?? c.platformKey));
  const sameTitle = new Map<string, SpotCandidate[]>();
  for (const c of candidates) {
    if (++n % STEP === 0) yield;
    const all = variantsOf(c);
    if (all.length === 0) continue;
    const same = sameTitle.get(all[0]!.str);
    if (same) same.push(c);
    else sameTitle.set(all[0]!.str, [c]);
    const far = isFar(c);
    const whole = all[0]!.str;
    // An edition is its game ("Lollipop Chainsaw: Premium Edition" doesn't make Lollipop Chainsaw a series).
    const title = (all.find((v) => v.as === 'title' && v.penalty === 0.02 && v.str.length < whole.length) ?? all[0]!).tokens.join(' ');
    for (const g of far ? [every] : [nearer, every]) {
      g.titles.add(title);
      put(g.consoles, whole, c.platformKey);
      for (const v of all) if (v.as === 'main' || v.as === 'subtitle') put(g.sharers, v.str, whole);
      for (const v of all) if (v.alone) put(g.aloners, v.str, whole);
    }
    for (const v of all) {
      const had = byStr.get(v.str);
      // Initials several games share are the best known one's.
      const fame = had && v.short && had.short ? (v.c.known ?? 0) - (had.c.known ?? 0) : 0;
      const better = !had || fame > 0 || (fame === 0 && (had.far !== far ? had.far : v.penalty < had.penalty || (v.penalty === had.penalty && gap(v.c) < gap(had.c))));
      if (better) byStr.set(v.str, { ...v, whole, far });
    }
  }
  // A title that begins other candidates' titles is a series' name as often as a game ("Final Fantasy"). Sorted, a
  // title's longer titles come right after it (no word has a character before the space), so a short look each.
  const nearerSorted = [...nearer.titles].sort();
  const everySorted = [...every.titles].sort();
  const stemOf = (sorted: readonly string[], words: string) => {
    const prefix = `${words} `;
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid]! < prefix) lo = mid + 1;
      else hi = mid;
    }
    let n = 0;
    while (n < SERIES_OF && sorted[lo + n]?.startsWith(prefix)) n++;
    return n;
  };
  const first = new Map<string, Variant[]>();
  const startsOthers = new Set<string>();
  const likely = new Map<string, SpotCandidate>();
  for (const { whole, far, ...v } of byStr.values()) {
    if (++n % STEP === 0) yield;
    // The same title on several consoles: the likeliest of them, whichever came first for this name.
    const same = sameTitle.get(whole)!;
    if (same.length > 1) {
      const key = `${far}|${whole}`;
      let c = likely.get(key);
      if (!c) likely.set(key, (c = likelyVersion(same.filter((x) => isFar(x) === far), coverDay, japanese)));
      v.c = c;
    }
    const g = far ? every : nearer;
    const words = v.tokens.join(' ');
    const made: Variant = { ...v, stemOf: stemOf(far ? everySorted : nearerSorted, words), shared: (v.alone ? g.aloners : g.sharers).get(v.str)?.size ?? 0, on: [...(g.consoles.get(whole) ?? [])] };
    if (made.stemOf > 0 && made.penalty === 0) startsOthers.add(words);
    // By its first word, and by its first words run together (a page may print "Megaman" for Mega Man).
    const keys = new Set([v.tokens[0]!, v.tokens.slice(0, 2).join(''), v.tokens.slice(0, 3).join('')]);
    // And by the first part of a first word that a page's would be cut in ("MegaMan.EXE").
    const head = cutWord(v.c.title.split(/\s+/, 1)[0]!);
    if (head.length > 1) {
      const start = spotWord(head[0]!);
      if (start && v.str.startsWith(start)) keys.add(start);
    }
    for (const key of keys) {
      const list = first.get(key);
      if (list) list.push(made);
      else first.set(key, [made]);
    }
  }
  const versions = new Map<string, readonly SpotCandidate[]>();
  for (const same of sameTitle.values()) if (same.length > 1) for (const c of same) versions.set(`${c.platformKey}|${c.title}`, same);
  return { first, startsOthers, consoles, versions, japanese };
}

const SAME_DAY = '2000-01-01';

/** The well-known games of every year, by the ways a page may name them: made once, and used for every issue (withBeyond). */
export interface SpotBeyond {
  first: ReadonlyMap<string, Variant[]>;
  /** Each one's releases on every console, by its title. */
  releases: ReadonlyMap<string, readonly SpotCandidate[]>;
  /** Their titles, by the title's words. */
  titles: ReadonlyMap<string, string>;
}

/**
 * An issue also names games from long before it, ones still years away, and PC games in a console magazine: far too
 * many to look for as the window's own are. Only the well-known ones are, those rated by `known` people or more, and
 * only by their whole names (or initials and a number). A PC game has no count of its own here: its name must be a
 * long one, or a number's ("Dark Age of Camelot", "System Shock 2").
 */
export function spotBeyond(candidates: readonly SpotCandidate[], known: number): SpotBeyond {
  const steps = spotBeyondSteps(candidates, known);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** spotBeyond in short steps, for a server that answers others meanwhile. */
export function* spotBeyondSteps(candidates: readonly SpotCandidate[], known: number): Generator<void, SpotBeyond> {
  let n = 0;
  const games = new Map<string, SpotCandidate[]>();
  const counted = new Map<string, number>();
  for (const c of candidates) {
    if (++n % STEP === 0) yield;
    if (!c.day) continue;
    const id = written(c.title).tokens.join(' ');
    const had = games.get(id);
    if (had) had.push(c);
    else games.set(id, [c]);
    counted.set(id, Math.max(counted.get(id) ?? 0, c.known ?? 0));
  }
  const releases = new Map<string, readonly SpotCandidate[]>();
  const titles = new Map<string, string>();
  const one: SpotCandidate[] = [];
  for (const [id, all] of games) {
    if (++n % STEP === 0) yield;
    const tokens = id.split(' ');
    const long = meaningful(tokens) >= 3 || (meaningful(tokens) >= 2 && tokens.some((t) => NUMBER.test(t)));
    if (counted.get(id)! < known && !(long && all.every((c) => c.platformKey === 'pc'))) continue;
    const c = { ...all[0]!, names: [], day: SAME_DAY, known: counted.get(id)! || undefined };
    one.push(c);
    releases.set(c.title, all);
    titles.set(id, c.title);
  }
  // The best known first, all as if out on one day: the same initials or words are the better known game's.
  one.sort((a, b) => (b.known ?? 0) - (a.known ?? 0));
  const first = new Map<string, Variant[]>();
  const index = yield* spotIndexSteps(one, SAME_DAY);
  for (const [key, list] of index.first) {
    const whole: Variant[] = [];
    for (const v of list) {
      const own = { ...v, releases: releases.get(v.c.title)!, counted: v.c.known !== undefined };
      if (v.short) whole.push(own);
      if (v.short) continue;
      // An edition only by its whole name: the plain one is the game's. A name that starts many others' is a series'.
      if (v.as !== 'title' || v.penalty > (editionBase(v.c.title) !== v.c.title ? 0 : 0.03)) continue;
      if (!v.numbered && v.stemOf >= SERIES_OF) continue;
      whole.push(own);
    }
    if (whole.length > 0) first.set(key, whole);
  }
  return { first, releases, titles };
}

/** How long after an issue a game may be out and still be written of in it: past the window's own years. */
const BEYOND_YEARS = 3;

/** An issue's index with the well-known games of other times beside it: each as the release the issue likeliest means. */
export function withBeyond(index: SpotIndex, beyond: SpotBeyond, coverDay: string, keep: (platformKey: string) => boolean): SpotIndex {
  const last = `${Number(coverDay.slice(0, 4)) + BEYOND_YEARS}${coverDay.slice(4)}`;
  const fits = (c: SpotCandidate): c is SpotCandidate & { day: string } => c.day !== null && c.day <= last && keep(c.platformKey);
  const pick = (releases: readonly SpotCandidate[]) => {
    const of = releases.filter(fits);
    const onConsole = of.filter((c) => c.platformKey !== 'pc');
    const onPc = of.filter((c) => c.platformKey === 'pc');
    const best = onConsole.length > 0 ? likelyVersion(onConsole, coverDay, index.japanese) : null;
    const pc = onPc.length > 0 ? likelyVersion(onPc, coverDay) : null;
    // A console's before the PC's, unless only the PC's is out.
    return best && pc && best.day > coverDay && pc.day <= coverDay ? pc : (best ?? pc);
  };
  const plain = new Map<SpotCandidate, SpotCandidate | null>();
  const plainOf = (c: SpotCandidate) => {
    let own = plain.get(c);
    if (own === undefined) {
      const base = editionBase(c.title);
      const all = base === c.title ? undefined : beyond.releases.get(beyond.titles.get(written(base).tokens.join(' ')) ?? '');
      plain.set(c, (own = all?.find((x) => x.platformKey === c.platformKey && fits(x)) ?? null));
    }
    return own;
  };
  return { ...index, beyond: { first: beyond.first, pick, plainOf, versions: (title) => (beyond.releases.get(title) ?? []).filter(fits) } };
}

/** The game a whole name means, for a name read as one (a reader's answer), not found among a page's words. */
export interface NamedGame {
  platformKey: string;
  title: string;
  as: SpotEvidence['as'];
  /** Several games go by it, or it starts many others' names: a series' name as much as a game's. */
  series: boolean;
  /** Every console the candidates have it on. */
  on: readonly string[];
  /** Every version of it, to choose by the consoles a page names. */
  versions: readonly SpotCandidate[];
}

/** A name's words as compared, run together, without a "the" at its start: how two writings of a name are told the same. */
export function nameKey(name: string): string {
  const { tokens } = written(name);
  return (tokens[0] === 'the' && tokens.length > 1 ? tokens.slice(1) : tokens).join('');
}

/** The game of an issue's index (or a well-known one of another time) that goes by a name, all of it. */
export function gameNamed(name: string, index: SpotIndex): NamedGame | null {
  let { tokens } = written(name);
  if (tokens[0] === 'the' && tokens.length > 1) tokens = tokens.slice(1);
  const str = tokens.join('');
  if (str.length < 2) return null;
  const keys = new Set([1, 2, 3].map((n) => tokens.slice(0, n).join('')));
  const find = (first: ReadonlyMap<string, Variant[]>) => {
    for (const key of keys) {
      const v = first.get(key)?.find((x) => x.str === str && !x.short);
      if (v) return v;
    }
    return null;
  };
  const near = find(index.first);
  const far = near && near.as !== 'main' && near.as !== 'subtitle' ? null : index.beyond && find(index.beyond.first);
  // The part of a longer title that is another game's whole name is that game ("God of War", not God of War: Betrayal).
  const c = far && index.beyond!.pick(far.releases!);
  if (c) return { platformKey: c.platformKey, title: c.title, as: far.as, series: far.stemOf >= SERIES_OF, on: far.on, versions: index.beyond!.versions(far.c.title) };
  if (!near) return null;
  const { platformKey, title } = near.c;
  return { platformKey, title, as: near.as, series: near.stemOf >= SERIES_OF || near.shared > 1, on: near.on, versions: index.versions.get(`${platformKey}|${title}`) ?? [near.c] };
}

/** What an issue's own text says of its words: how often each is written small, as ordinary words are. */
export interface SpotContext {
  /** A word's count with a small first letter ("rampage", not "Rampage"). */
  lower: ReadonlyMap<string, number>;
  /** The same for two words in a row ("game over"). */
  lowerPairs: ReadonlySet<string>;
}

/** The context of some pages: the words (and pairs of words) they write small. */
export function spotContext(pages: readonly (readonly PageWord[])[]): SpotContext {
  const lower = new Map<string, number>();
  const lowerPairs = new Set<string>();
  for (const words of pages) {
    let before = '';
    for (const w of words) {
      const small = /^[^A-Za-z0-9]*[a-z]/.test(w.text);
      const t = small ? spotWord(w.text) : '';
      if (t) {
        lower.set(t, (lower.get(t) ?? 0) + 1);
        if (before) lowerPairs.add(before + t);
      }
      before = t;
    }
  }
  return { lower, lowerPairs };
}

/** A console's name right after a title: "(PS3, 360)", "for the Genesis", "/ SNES". */
const CONSOLE_WORD =
  /^(?:ps[1-5px]?|psone|psp|psn|vita|playstation[1-5]?|xbox|xbox360|360|x360|xbla|xb1|wii|wiiu|wiiware|gamecube|gcn?|ngc|n64|nintendo64|nintendo|snes|supernes|nes|famicom|gameboy|gba?|gbc|ds|3ds|dsi|switch|genesis|megadrive|segacd|megacd|32x|saturn|dreamcast|dc|sms|mastersystem|gamegear|gg|turbografx|turbografx16|tg16|pcengine|neogeo|jaguar|lynx|3do|atari|2600|5200|7800|vcs|colecovision|coleco|intellivision|odyssey|odyssey2|vectrex|arcade|coinop|pc|mac|amiga|c64|commodore|spectrum|amstrad|ngage|sega|sony|microsoft)$/;

/** The companies whose names fill a magazine's pages: a game's publisher far more often than a game. */
const COMPANY_WORD =
  /^(?:square|squaresoft|enix|capcom|konami|namco|taito|midway|acclaim|activision|ubisoft|eidos|interplay|sierra|thq|infogrames|psygnosis|ocean|hudson|irem|jaleco|tecmo|koei|snk|nec|bandai|mattel|parker|imagic|bally|williams|dataeast|broderbund|accolade|epyx|sunsoft|natsume|atlus|rare|rockstar|bethesda|bioware|blizzard|valve|origin|microprose|lucasarts|virgin|titus|vivendi|majesco|tengen|kemco|vic|tokai|treasure|technos|bullfrog|maxis|electronic|arts)$/;

/** Words that are consoles' and companies' names: never a game by themselves. */
const NOT_A_TITLE = { test: (word: string) => CONSOLE_WORD.test(word) || COMPANY_WORD.test(word) };

/** Ordinary words that are always written with a capital: a capital says nothing of them ("American Football"). */
const ALWAYS_CAPITAL = new Set(
  'american british english european french german italian japanese spanish russian chinese canadian australian mexican african asian america britain england europe france germany italy japan spain russia china canada australia mexico africa asia london paris tokyo york california texas vegas hollywood olympic olympics christmas easter january february march april june july august september october november december monday tuesday wednesday thursday friday saturday sunday world international national'.split(
    ' ',
  ),
);

/**
 * The candidates' titles found on a page (D192, D242): each a run of the page's words, however they're spaced or
 * hyphenated, the longest at a place winning and, between two as long, the surest. How sure rests on the title (three
 * words that count are surer than two; one word counts only when it isn't an ordinary word of the issue's text, or in
 * big type) and on the page: capitals, a heading, a console named after it, the title named again.
 */
export function spotTitles(words: readonly PageWord[], candidates: readonly SpotCandidate[] | SpotIndex, coverDay: string, context?: SpotContext): Spotted[] {
  if (words.length === 0) return [];
  const index = Array.isArray(candidates) ? spotIndex(candidates, coverDay) : (candidates as SpotIndex);
  const own = context ?? spotContext([words]);
  const found = spotRead(words, index, own);
  // D244: where a second read made something else of a word, and surely, the page is looked through that way too
  // ("Space Channel 5" where the first read made "Chanel" of it). A game found both ways is the same game once, as
  // the surer of the two found it.
  if (!words.some((w) => w.alt !== undefined)) return found;
  const byKey = new Map(found.map((f) => [`${f.platformKey}|${f.title}`, f] as const));
  for (const f of spotRead(words.map((w) => (w.alt !== undefined ? { ...w, text: w.alt, alt: undefined } : w)), index, own)) {
    const had = byKey.get(`${f.platformKey}|${f.title}`);
    if (!had || f.confidence > had.confidence) byKey.set(`${f.platformKey}|${f.title}`, f);
  }
  return [...byKey.values()];
}

/** How big a word is printed: its box's height, or the width for one printed top to bottom. */
const letterSize = (w: PageWord) => (w.down ? w.box[2] - w.box[0] : w.box[3] - w.box[1]);

/** Whether a word's neighbour is printed on the same line, or in the same column for words printed top to bottom. */
function onOneLine(neighbour: PageWord, word: PageWord): boolean {
  const start = word.down ? 0 : 1;
  return neighbour.down === word.down && Math.abs(neighbour.box[start] - word.box[start]) < letterSize(word) / 2;
}

/** One reading of a page looked through (spotTitles). */
function spotRead(words: readonly PageWord[], { first, beyond }: SpotIndex, { lower, lowerPairs }: SpotContext): Spotted[] {
  // The page's words as compared, each knowing the printed word it's from.
  const tok: string[] = [];
  const from: number[] = [];
  const starts: boolean[] = [];
  const ends: boolean[] = [];
  const mark: number[] = [];
  // A capital or a number in a hyphenated word ("Burner-style", "Master-Disk"): a name of two words or more may end there.
  const cap: boolean[] = [];
  const piece: string[] = [];
  for (let w = 0; w < words.length; w++) {
    const before = tok.length;
    // A slash or a long dash sets two names side by side ("Doom/Quake", "April—Sky Skipper"): each is a word of
    // its own. A hyphen joins.
    for (const side of words[w]!.text.split(/\/|[–—]|--+/)) {
      const parts = cutWord(side);
      for (let c = 0; c < parts.length; c++) {
        const part = parts[c]!;
        piece.length = 0;
        wordTokens(part, piece);
        const bits = part.normalize('NFKD').split('-').filter((b) => /[A-Za-z0-9|]/.test(b));
        for (let k = 0; k < piece.length; k++) {
          tok.push(piece[k]!);
          from.push(w);
          starts.push(k === 0);
          ends.push(k === piece.length - 1);
          cap.push(bits.length > 1 && bits.length === piece.length && /^[^A-Za-z0-9]*[A-Z0-9]/.test(bits[k]!));
          // A colon on the page may come where the title has none ("Zelda: Ocarina of Time"): never a break. Nor is a
          // mark inside a printed word: it may be a speck, or the title's own.
          mark.push(k === piece.length - 1 && c === parts.length - 1 && !/:["'”’)\]]*$/.test(part) ? markAfter(part) : 0);
        }
      }
    }
    // Japanese between two words sets them apart: no name in our letters runs over it.
    if (tok.length === before && before > 0 && /[\u3041-\u30ff\u4e00-\u9fff]/.test(words[w]!.text)) mark[before - 1] = 4;
  }
  const n = tok.length;
  if (n === 0) return [];
  const heights = words.map(letterSize).sort((a, b) => a - b);
  const median = heights[Math.floor(heights.length / 2)] || 1;

  /** Where a variant's run ends when the page's words from i spell it, however spaced; -1 when they don't. */
  const runEnd = (v: Variant, i: number): number => {
    const s = v.str;
    let pos = 0;
    let j = i;
    while (pos < s.length) {
      if (j >= n) return -1;
      const t = tok[j]!;
      if (s.startsWith(t, pos)) pos += t.length;
      // "GHOULS N GHOSTS": an N alone is an "and", unless it's an initial ("N.").
      else if (t === 'n' && j > i && s.startsWith('and', pos) && !/n\./i.test(words[from[j]!]!.text)) pos += 3;
      // "Halo 2's campaign": the name, and the possessive's own s.
      else if (ends[j] && t === `${s.slice(pos)}s` && POSSESSIVE.test(words[from[j]!]!.text)) return j + 1;
      else return -1;
      // A sentence doesn't end inside a title: a full stop, comma or "!" on the page must be the title's own there
      // ("Super Mario Bros. 3"; a short word's full stop is an abbreviation's).
      const m = mark[j]!;
      if (m !== 0 && pos < s.length) {
        const own = v.marks?.get(pos) ?? 0;
        if (m === 4 || (m === 3 && own !== 3)) return -1;
        if (m === 1 && own !== 1 && t.length > 4) return -1;
        if (m === 2 && own !== 2) return -1;
      }
      j++;
    }
    return ends[j - 1] || (cap[j - 1] && v.words >= 2) ? j : -1;
  };

  /** Each time the page names a candidate, in order. */
  const seen: { v: Variant; start: number; end: number; printed: string; box: [number, number, number, number]; big: boolean; caps: boolean; console: boolean; series: boolean; comesAfter: boolean; goesOn: boolean; confidence: number; inList: number | null }[] = [];
  let i = 0;
  while (i < n) {
    if (!starts[i]) {
      i++;
      continue;
    }
    /** Of two names as long, the surer: a window's game has the words, unless only a part of its title is there. */
    const surer = (v: Variant, had: Variant): boolean => {
      if (!v.releases === !had.releases) return v.penalty < had.penalty;
      if (!v.releases) return !surer(had, v);
      // Initials both go by are the better known one's.
      if (v.short && had.short) return (v.c.known ?? 0) > (had.c.known ?? 0);
      return had.penalty >= 0.15;
    };
    /** The surest, longest name at i: the window's own games, then the well-known ones beyond it. */
    const look = (): { v: Variant; end: number } | null => {
      let best: Variant | null = null;
      let end = -1;
      let key = tok[i]!;
      for (let join = 0; join < 3 && i + join < n; join++) {
        if (join > 0) key += tok[i + join]!;
        const owned = key.endsWith('s') && POSSESSIVE.test(words[from[i + join]!]!.text) ? key.slice(0, -1) : null;
        for (const map of [first, beyond?.first]) {
          if (!map) continue;
          for (const k of owned ? [key, owned] : [key]) {
            for (const v of map.get(k) ?? []) {
              // The window's games have the words, unless only a part of one's title is there.
              if (best && (v.str.length < best.str.length || (v.str.length === best.str.length && !surer(v, best)))) continue;
              const e = runEnd(v, i);
              if (e < 0) continue;
              // Initials are written in capitals ("GTA IV", "CoD4").
              if (v.short && !/^[^A-Za-z0-9]*[A-Z][A-Za-z]*[A-Z]/.test(words[from[i]!]!.text)) continue;
              const c = v.releases ? beyond!.pick(v.releases) : v.c;
              if (!c) continue;
              best = c === v.c ? v : { ...v, c, on: [...new Set(v.releases!.map((x) => x.platformKey))] };
              end = e;
            }
          }
        }
      }
      // The plain name is the game's own, not its edition's, where the console had it before ("Gears of War 2").
      const own = best && !best.releases && best.as === 'title' && best.penalty > 0 ? beyond?.plainOf(best.c) : null;
      if (best && own) best = { ...best, c: own };
      return best && { v: best, end };
    };
    let named = look();
    if (!named) {
      // A list's bullet read as a letter of the name after it ("NKILLZONE 2"): the name without it, when it's a
      // whole title and the printed word is no word of the issue's.
      const stray = /^[^A-Za-z0-9]*[NWG]([A-Z][A-Z]{2,}|[A-Z][a-z]{3,})/.exec(words[from[i]!]!.text);
      if (stray && !lower.has(tok[i]!) && tok[i]!.length > 4) {
        const had = tok[i]!;
        tok[i] = had.slice(1);
        named = look();
        tok[i] = had;
        if (named && (named.v.penalty > 0.03 || named.v.short || named.v.str.length < 4)) named = null;
      }
    }
    if (!named) {
      i++;
      continue;
    }
    const { v: best, end } = named;
    const w0 = from[i]!;
    const w1 = from[end - 1]!;
    const span = words.slice(w0, w1 + 1);
    const box: [number, number, number, number] = [Math.min(...span.map((w) => w.box[0])), Math.min(...span.map((w) => w.box[1])), Math.max(...span.map((w) => w.box[2])), Math.max(...span.map((w) => w.box[3]))];
    const big = span.some((w) => letterSize(w) >= 1.6 * median);
    // Titles are written with capitals; the little words between needn't be.
    const capital = (w: PageWord) => /^[^A-Za-z0-9]*[A-Z0-9]/.test(w.text);
    const caps = span.some(capital) && span.every((w) => capital(w) || STOP.has(spotWord(w.text)) || spotWord(w.text) === '');
    // What follows on the same line: a number or a capital (the start of a longer title), or a console's name.
    const lastWord = span[span.length - 1]!;
    const next = words[w1 + 1];
    const sameLine = next !== undefined && onOneLine(next, lastWord);
    const open = sameLine && !/[.,;:!?)"”]$/.test(lastWord.text);
    const after = next?.text.replace(/^[^A-Za-z0-9|]+|[^A-Za-z0-9|]+$/g, '') ?? '';
    // Where the name ends inside a printed word, what follows is the rest of that word.
    const inside = end < tok.length && from[end] === w1;
    const goesOn = inside ? (ends[end - 1] ? 0 : /^\d/.test(tok[end]!) ? 0.15 : cap[end] ? 0.08 : 0) : !open ? 0 : /^(?:\d|[IVX]+\b)/.test(after) || /^[IVXivxl1|]{1,4}f?$/.test(after) ? 0.15 : /^[A-Z][a-z]/.test(next.text) ? 0.08 : 0;
    // What comes before it on the line: "Super" or "New" before a title is another game's title ("Super Mario Bros.").
    const firstWord = span[0]!;
    const prev = w0 > 0 ? words[w0 - 1]! : undefined;
    const before = prev !== undefined && onOneLine(prev, firstWord) ? prev.text : '';
    // ...and so is the second name of a pair ("Gold & Silver").
    const comesAfter = (/^(?:super|ultra|mega|new|ms|mr|jr|baby)$/.test(spotWord(before)) && /^[A-Z]/.test(before)) || (before === '&' && w0 > 1 && /^[A-Z]/.test(words[w0 - 2]!.text));
    let console = false;
    for (let k = 1; k <= 3 && !console; k++) {
      const after = words[w1 + k];
      if (!after) break;
      const t = spotWord(after.text);
      if (CONSOLE_WORD.test(t)) console = k === 1 || /^[([]/.test(words[w1 + 1]!.text) || /^(?:for|on|the)$/.test(spotWord(words[w1 + 1]!.text));
      else if (!(k === 1 && /^(?:for|on)$/.test(t)) && !(k === 2 && t === 'the')) break;
    }
    // A colon or a dash and a capital after it: a subtitle follows.
    const longer = sameLine && ((/:$/.test(lastWord.text) && /^[^A-Za-z0-9]*[A-Z]/.test(next.text)) || (/^[-–—:]+$/.test(next.text) && /^[^A-Za-z0-9]*[A-Z]/.test(words[w1 + 2]?.text ?? '')));
    // A series' name, not a game: other titles begin with it, or several candidates share it as their main title.
    // (A main title with its number, "Rayman 2", is that game whatever follows the colon.)
    const sharedName = (best.as === 'main' || best.as === 'subtitle') && !best.numbered && (best.shared > 1 || best.stemOf > 0);
    const series = (best.stemOf > 0 && best.penalty === 0 && !(best.numbered && best.words > 1 && !longer)) || (best.as === 'title' && best.penalty > 0 && !best.numbered && best.stemOf >= SEVERAL) || sharedName;
    let base: number;
    // Made of the issue's ordinary words only: it needs more than its capitals to be a game.
    let plain = false;
    if (best.words >= 3) base = 0.9;
    else if (best.words === 2) {
      // Two words that count: sure when written as a title and one of them isn't an ordinary word of the issue's
      // text ("Contra Force"; "Snail Mail" and "Dead Space" need more: a heading, a console, the title again).
      const own = best.tokens.filter((t) => !STOP.has(t) && !NUMBER.test(t));
      plain = own.every((t) => (lower.get(t) ?? 0) >= 2 || ALWAYS_CAPITAL.has(t));
      base = !caps ? (plain || lowerPairs.has(best.str) ? 0.5 : 0.7) : lowerPairs.has(best.str) ? 0.72 : plain ? 0.8 : 0.86;
    } else {
      // One word: a game when the issue's text never writes it small, as "Rampage" or "Heat" are words too.
      const word = best.tokens.length > 1 ? best.str : best.tokens[0]!;
      plain = (lower.get(word) ?? 0) >= 2 || word.replace(/\d/g, '').length < 4 || NOT_A_TITLE.test(word) || ALWAYS_CAPITAL.has(word);
      base = !caps ? 0.3 : plain ? 0.4 : 0.72;
    }
    const sure = (goes: number) => {
      let c = base - best.penalty + (big ? (best.words === 1 ? 0.12 : 0.1) : 0) + (best.numbered && best.words > 1 ? 0.05 : 0) + (console ? 0.1 : 0) - goes - (comesAfter ? 0.15 : 0) - (series ? 0.15 : 0);
      // A name several games share as their main title or subtitle ("Final Fantasy", "The Video Game") names none of them.
      if (sharedName && best.shared > 1) c = Math.min(c, 0.5);
      // Another name made of ordinary words ("Super League") is those words as often as the game: never sure by itself.
      if (best.as === 'name' && plain) c = Math.min(c, 0.8);
      // Several games go by this one word: the nearest is asked about, never linked by itself.
      if (best.alone && best.shared > 1) c = Math.min(c, 0.7);
      // An ordinary word in a heading ("One", "Up", "Wanted") is a heading: a game only with its console named.
      if (best.words === 1 && plain && !console) c = Math.min(c, 0.5);
      // Initials and a number are the game's only where the issue names it whole (spotIssue).
      if (best.short) c = comesAfter ? 0 : SHORT;
      // A game of another time has only its name to go by: written as a title, and not the start of a longer one
      // ("Delta Force - Black Hawk Down"). A PC game nobody's count vouches for isn't made of ordinary words either.
      else if (best.releases && !best.numbered && (!caps || longer || (plain && !best.counted))) c = Math.min(c, 0.5);
      return Math.min(1, c);
    };
    seen.push({ v: best, start: i, end, printed: span.map((w) => w.text).join(' '), box, big, caps, console, series, comesAfter, goesOn: goesOn > 0, confidence: sure(goesOn), inList: goesOn === 0.08 ? sure(0) : null });
    i = end;
  }
  const found = new Map<string, Spotted & { best: number; alone: boolean }>();
  for (let k = 0; k < seen.length; k++) {
    const o = seen[k]!;
    // In a list of titles, the capital after a title begins the next one: it says nothing of this one.
    const listed = o.inList !== null && seen[k + 1]?.start === o.end;
    const confidence = listed ? o.inList! : o.confidence;
    const partial = o.comesAfter || (o.goesOn && !listed);
    const id = `${o.v.c.platformKey}|${o.v.c.title}`;
    const had = found.get(id);
    if (had) {
      had.evidence.times++;
      had.evidence.big ||= o.big;
      had.evidence.console ||= o.console;
      if (confidence > had.best) {
        had.best = confidence;
        had.alone = o.v.alone;
        had.printed = o.printed;
        had.box = o.box;
        had.evidence.as = o.v.as;
        had.evidence.caps = o.caps;
        had.evidence.series = o.series;
        had.evidence.partial = partial;
        had.evidence.words = o.v.words;
        had.evidence.short = o.v.short || undefined;
      }
    } else {
      found.set(id, { platformKey: o.v.c.platformKey, title: o.v.c.title, printed: o.printed, confidence, best: confidence, alone: o.v.alone, box: o.box, evidence: { as: o.v.as, words: o.v.words, times: 1, big: o.big, caps: o.caps, console: o.console, series: o.series, partial, ...(o.v.releases ? { beyond: true } : {}), ...(o.v.short ? { short: true } : {}) }, on: o.v.on });
    }
  }
  return [...found.values()].map(({ best, alone, ...s }) => {
    const { times, big, console } = s.evidence;
    // One passing "Batman" is the film or the comic as often as the game: it takes a heading, a console or a second mention.
    const passing = alone && times === 1 && !big && !console;
    return { ...s, confidence: Math.round(Math.min(passing ? 0.5 : 1, best + (times > 1 ? 0.08 : 0)) * 100) / 100 };
  });
}

/**
 * A review's scores in a page's text, by the magazine's own layout (D192): EGM's Review Crew (four reviewers' scores
 * out of 10, "8.0 7.5 8.5 9.0"), Nintendo Power's ratings (graphics, play control, challenge, theme/fun out of 5). The
 * first set found, as printed; null when the page has none.
 */
export function scoresOn(text: string, magazine: string): string | null {
  const m = magazine.toLowerCase();
  if (/electronic gaming monthly|^egm/.test(m)) {
    const crew = /\b((?:10|[1-9])(?:\.\d)?)\s+((?:10|[1-9])(?:\.\d)?)\s+((?:10|[1-9])(?:\.\d)?)\s+((?:10|[1-9])(?:\.\d)?)\b/.exec(text);
    if (crew && crew.slice(1, 5).some((s) => s.includes('.'))) return crew.slice(1, 5).join(' / ');
  }
  if (/nintendo power/.test(m)) {
    const np = /\bG\s*([1-5](?:\.\d)?)\s+P\s*([1-5](?:\.\d)?)\s+C\s*([1-5](?:\.\d)?)\s+T\s*([1-5](?:\.\d)?)\b/.exec(text);
    if (np) return `G ${np[1]} · P ${np[2]} · C ${np[3]} · T ${np[4]}`;
  }
  return null;
}

/** A page of an issue, as the spotter reads it. */
export interface SpotPage {
  n: number;
  text: string;
  words: readonly PageWord[];
}

/** A game found on an issue's page, and what becomes of it: linked, or a maybe to answer. */
export interface SpotMention extends Spotted {
  page: number;
  state: 'linked' | 'suggested';
  /** review, with its scores, for the game a review page's scores go with. */
  kind: 'review' | null;
  score: string | null;
  /** The consoles the page names (for the chest on its games). */
  consoles: string[];
}

export interface SpotIssueOptions {
  magazine: string;
  coverDay: string;
  /** Link games found at this confidence; ask about them from askAt. */
  linkAt: number;
  askAt: number;
  /** The owner's answers: "<printed key>|<magazine or *>" to not, notgame:<console>|<title> or game:<console>|<title>. */
  rules: ReadonlyMap<string, string>;
  /** The games a review is cited for in this issue (their titles' keys): a maybe of one of them is that game. */
  cited?: ReadonlySet<string>;
  /** Whether the rest of the issue may settle a maybe (on unless false): see spotIssue. */
  evidence?: boolean;
  /** Whether the issue was read as Japanese: only then is a game on none of the page's consoles just asked about. */
  japanese?: boolean;
}

/** The key the owner's answer about printed words is kept by: the words as compared, run together. */
export const printedKey = (printed: string) => spotWord(printed.replace(/\s+/g, ''));

/** The owner's answers about printed words, read together. */
export interface OwnersAnswer {
  /** Whether there is any. */
  any: boolean;
  /** Not a game. */
  not: boolean;
  /** The game it is, as "console|title". */
  game: string | null;
  /** The games it isn't. */
  refused: ReadonlySet<string>;
}

/**
 * What the owner said about printed words, from the rules kept under their keys, first key first. An answer for this
 * magazine comes before one for every magazine, and a game the owner refused stays refused whatever else was answered.
 * One rule can hold several answers, a line each: the game it is, and those it isn't.
 */
export function ownersAnswer(rules: ReadonlyMap<string, string>, magazine: string, keys: readonly string[]): OwnersAnswer {
  const refused = new Set<string>();
  let any = false;
  for (const where of [magazine, '*'])
    for (const key of keys) {
      const lines = key ? rules.get(`${key}|${where}`)?.split('\n') : undefined;
      if (!lines) continue;
      any = true;
      if (lines.includes('not')) return { any, not: true, game: null, refused };
      const game = lines.find((l) => l.startsWith('game:'))?.slice('game:'.length);
      const taken = !!game && !refused.has(game);
      for (const l of lines) if (l.startsWith('notgame:')) refused.add(l.slice('notgame:'.length));
      if (taken) return { any, not: false, game: game!, refused };
    }
  return { any, not: false, game: null, refused };
}

/** The keys an answer about words the English matching found may be kept under: its own, or the one used before for words with Japanese in them. */
export const answerKeys = (printed: string) => [printedKey(printed), japaneseKey(printed)];

/** A contents page: among an issue's first pages, one that says so. */
const isContents = (p: SpotPage) => p.n <= 15 && /\bcontents\b/i.test(p.text);

/**
 * The games of one issue (D192, D242): each page's words checked for the issue's candidates, the owner's rules
 * applied, a game linked at linkAt and asked about from askAt, a review's scores given to the game they go with.
 *
 * Then the issue itself settles what a page alone leaves unsure, so less is left to ask:
 * - a maybe is sure (SURE) when a review of the game is cited for the issue, when the game is on the contents page,
 *   or when another page of the issue names it surely;
 * - it is likely (LIKELY, just under the usual bar to link: an owner who lowers the bar takes these too) when two
 *   lesser things speak for it: another page names it, this page names one of its consoles, names it twice, or in a
 *   heading;
 * - a series' name is left out when the page names a game whose title begins with it ("Final Fantasy" beside "Final
 *   Fantasy VII"), and so is the magazine's own name;
 * - two words found once, with nothing else in the issue to go on, are likely, not sure;
 * - in an issue read as Japanese, a game is asked about, never linked, when the page names consoles and the game is on
 *   none of them (a console whose games aren't known here says nothing). The owner's answer and a cited review win over
 *   this. English pages name other consoles in passing too often for it;
 * - a title out on several consoles is the version on the one the page names (namedVersion), else on the one the issue
 *   writes of most (issueVersion).
 */
const SURE = 0.9;
/** How sure a game's initials and number are by themselves: asked about by nobody, but kept for the issue to settle. */
const SHORT = 0.6;
const LIKELY = 0.82;
const BARE = 0.84;
/** How sure a page must be of a game by itself for that to settle the game's maybes on other pages. */
const SURE_ALONE = 0.85;

export function spotIssue(pages: readonly SpotPage[], index: SpotIndex, o: SpotIssueOptions): SpotMention[] {
  const steps = spotIssueSteps(pages, index, o);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/**
 * Initials are the game whose name the issue writes whole, on the console it writes it for ("SF2" beside "Street
 * Fighter II"): each found one takes that game's place, or adds to its times on a page that has both.
 */
function nameInitials(pages: { platformKey: string; title: string; on: readonly string[]; ruled: boolean; confidence: number; evidence: Spotted['evidence'] }[][]): void {
  const mainKey = (title: string) => spotWords(title.split(/:| - /, 1)[0]!).join('');
  const named = new Map<string, Map<string, { f: (typeof pages)[number][number]; sum: number }>>();
  for (const found of pages)
    for (const f of found) {
      if (f.evidence.short || f.evidence.partial) continue;
      const key = mainKey(f.title);
      const games = named.get(key) ?? new Map<string, { f: typeof f; sum: number }>();
      named.set(key, games);
      const id = `${f.platformKey}|${f.title}`;
      games.set(id, { f, sum: (games.get(id)?.sum ?? 0) + f.confidence });
    }
  for (const found of pages) {
    for (let k = found.length - 1; k >= 0; k--) {
      const f = found[k]!;
      const games = f.evidence.short && !f.ruled ? named.get(mainKey(f.title)) : undefined;
      if (!games) continue;
      const { f: as } = [...games.values()].reduce((a, b) => (b.sum > a.sum ? b : a));
      const here = found.find((x) => x !== f && x.platformKey === as.platformKey && x.title === as.title);
      if (here) {
        here.evidence.times += f.evidence.times;
        found.splice(k, 1);
      } else Object.assign(f, { platformKey: as.platformKey, title: as.title, on: as.on });
    }
  }
}

/**
 * spotIssue a page at a time: it stops after each page (a few milliseconds of work), so a server can answer its
 * requests in between (It stays snappy), and returns the issue's games at the end.
 */
export function* spotIssueSteps(pages: readonly SpotPage[], index: SpotIndex, o: SpotIssueOptions): Generator<void, SpotMention[], void> {
  const context = spotContext(pages.map((p) => p.words));
  const idOf = (f: { platformKey: string; title: string }) => `${f.platformKey}|${f.title}`;
  const otherConsole = (f: { on: readonly string[] }, named: readonly string[]) =>
    o.japanese === true && namesOtherConsole(f.on, named, index.consoles);
  const ownName = printedKey(o.magazine);
  type Found = SpotMention & { ruled: boolean };
  const byPage: { p: SpotPage; found: Found[]; named: string[] }[] = [];
  for (const p of pages) {
    const found: Found[] = [];
    for (const f of spotTitles(p.words, index, o.coverDay, context)) {
      const key = printedKey(f.printed);
      const said = ownersAnswer(o.rules, o.magazine, answerKeys(f.printed));
      if (said.not || (!said.game && said.refused.has(idOf(f)))) continue;
      // The magazine's own name on its pages is the magazine ("Next Generation investigates...").
      if (!said.any && key.length >= 6 && ownName.includes(key)) continue;
      if (said.game) {
        const [pk, ...t] = said.game.split('|');
        found.push({ ...f, platformKey: pk!, title: t.join('|'), confidence: 1, page: p.n, state: 'linked', kind: null, score: null, consoles: [], ruled: true });
      } else if (f.confidence >= o.askAt || f.evidence.short) found.push({ ...f, page: p.n, state: f.confidence >= o.linkAt ? 'linked' : 'suggested', kind: null, score: null, consoles: [], ruled: false });
    }
    // The consoles the page names: for the chest on its games, and as a word for a game that is on one of them.
    if (found.length > 0) byPage.push({ p, found, named: platformsIn(p.text.replace(/\n+/g, ', ')) });
    yield;
  }
  if (o.evidence !== false) {
    nameInitials(byPage.map((x) => x.found));
    // Where the issue names each game: on which pages, surely on which, and on its contents page.
    const pagesOf = new Map<string, Set<number>>();
    const sureOn = new Map<string, Set<number>>();
    const inContents = new Set<string>();
    const note = (map: Map<string, Set<number>>, id: string, n: number) => {
      const set = map.get(id);
      if (set) set.add(n);
      else map.set(id, new Set([n]));
    };
    for (const { p, found, named } of byPage) {
      const contents = isContents(p);
      for (const f of found) {
        const id = idOf(f);
        note(pagesOf, id, p.n);
        // Surely: by the owner's word, or sure on its own page (whatever bar the owner links at) for more than two
        // words found once, and not a piece of a longer title.
        const sure = f.confidence >= Math.max(o.linkAt, SURE_ALONE) && !f.evidence.partial && (f.evidence.words >= 3 || f.evidence.big || f.evidence.console || f.evidence.times > 1);
        if (f.ruled || (sure && !otherConsole(f, named))) note(sureOn, id, p.n);
        // On the contents page by its whole name (one word there is a word of a longer line as often as a game).
        if (contents && f.evidence.words >= 2 && !f.evidence.partial && !f.evidence.series) inContents.add(id);
      }
    }
    const other = (map: Map<string, Set<number>>, id: string, n: number) => {
      const set = map.get(id);
      return set !== undefined && (set.size > 1 || !set.has(n));
    };
    for (const page of byPage) {
      const titles = page.found.map((f) => spotWords(f.title).join(''));
      page.found = page.found.filter((f, k) => {
        if (f.ruled) return true;
        const id = idOf(f);
        if (f.evidence.short) {
          // "GTA IV" is the game the issue writes whole somewhere, this page too.
          if (!sureOn.has(id)) return false;
          f.confidence = Math.max(f.confidence, SURE);
          f.state = f.confidence >= o.linkAt ? 'linked' : 'suggested';
          return true;
        }
        const elsewhere = other(pagesOf, id, page.p.n);
        const cited = o.cited?.has(matchKey(baseTitle(f.title))) ?? false;
        const console = f.on.some((key) => page.named.includes(key));
        if (f.state === 'suggested') {
          // A series' name beside a game of the series: the page is about that game.
          const printed = printedKey(f.printed);
          if (f.evidence.series && titles.some((t, j) => j !== k && t.length > printed.length && t.startsWith(printed))) return false;
          // Part of a longer title, perhaps: nothing else on the page or in the issue says otherwise.
          if (f.evidence.partial) return true;
          const lesser = [elsewhere, console, f.evidence.times > 1, f.evidence.big || f.evidence.console].filter(Boolean).length;
          // A series' name needs more than a game's does; a main title or subtitle that is one, the surest only.
          const enough = !f.evidence.series ? lesser >= 2 : f.evidence.as === 'title' && lesser >= 3;
          if (cited || inContents.has(id) || other(sureOn, id, page.p.n)) f.confidence = Math.max(f.confidence, SURE);
          else if (enough) f.confidence = Math.max(f.confidence, LIKELY);
        } else if (f.evidence.words <= 2 && !f.evidence.big && !f.evidence.console && f.evidence.times === 1 && !(cited || elsewhere || inContents.has(id))) {
          // Two words found once and nothing else to go on: likely, not sure.
          f.confidence = Math.min(f.confidence, BARE);
        }
        f.state = f.confidence >= o.linkAt ? 'linked' : 'suggested';
        return true;
      });
    }
  }
  // The page names other consoles than the game's: asked about, never linked by itself.
  for (const { found, named } of byPage)
    for (const f of found) {
      if (f.ruled || o.cited?.has(matchKey(baseTitle(f.title))) || !otherConsole(f, named)) continue;
      f.confidence = Math.min(f.confidence, LIKELY);
      f.state = 'suggested';
    }
  // On how many of the pages with games on them each console is named: what the issue mostly writes of.
  const consolePages = new Map<string, number>();
  for (const { named } of byPage) for (const key of new Set(named.map((k) => regionalConsole(k)?.base ?? k))) consolePages.set(key, (consolePages.get(key) ?? 0) + 1);
  // The same title is out on a console the page names, not the found one's: the page means that version. When it settles
  // on none, the issue's own favourite of them.
  for (const page of byPage) {
    let printed: Set<string> | null = null;
    for (const f of page.found) {
      const versions = f.ruled ? undefined : f.evidence.beyond ? index.beyond?.versions(f.title) : index.versions.get(idOf(f));
      if (!versions) continue;
      printed ??= consolesPrinted(page.p.text);
      const to = namedVersion(f, versions, page.named, printed, o.coverDay, index.japanese) ?? issueVersion(f, versions, page.named, printed, consolePages, o.coverDay, index.japanese);
      if (!to || page.found.some((x) => x !== f && idOf(x) === idOf(to))) continue;
      if (ownersAnswer(o.rules, o.magazine, answerKeys(f.printed)).refused.has(idOf(to))) continue;
      f.platformKey = to.platformKey;
      f.title = to.title;
    }
  }
  const out: SpotMention[] = [];
  for (const page of byPage) {
    // A game of another time is linked or left alone; initials alone are nothing to ask about.
    page.found = page.found.filter((f) => f.state === 'linked' || !(f.evidence.beyond || f.evidence.short));
  }
  for (const { p, found, named } of byPage) {
    // A review's scores go to the game it's about: the one linked game, or the one in the biggest type.
    const score = scoresOn(p.text, o.magazine);
    const linkedHere = found.filter((x) => x.state === 'linked');
    const reviewed = score && linkedHere.length > 0 ? linkedHere.reduce((a, b) => (b.box[3] - b.box[1] > a.box[3] - a.box[1] ? b : a)) : null;
    for (const { ruled: _ruled, ...x } of found) {
      const itsReview = reviewed !== null && idOf(reviewed) === idOf(x);
      out.push({ ...x, consoles: named, kind: itsReview ? 'review' : null, score: itsReview ? score : null });
    }
  }
  return out;
}

/** Magazines about PC games only, as pcMagazineName writes them. Whole names, so no console magazine is taken for one. */
const PC_MAGAZINES: ReadonlySet<string> = new Set([
  'computer game review',
  'computer games magazine',
  'computer games strategy plus',
  'computer gaming world',
  'electronic entertainment',
  'games for windows',
  'games for windows the official magazine',
  'pc accelerator',
  'pc action',
  'pc entertainment',
  'pc format',
  'pc gamer',
  'pc games',
  'pc player',
  'pc powerplay',
  'pc zone',
  'strategy plus',
]);

/** A magazine's name for PC_MAGAZINES: no case, punctuation, leading "The" or edition ("PC Gamer (UK)" is "pc gamer"). */
function pcMagazineName(magazine: string): string {
  return magazine
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the /, '')
    .replace(/ edition$/, '')
    .replace(/ (uk|us|usa)$/, '');
}

/**
 * What a magazine covers: the owner's line for it, even an empty one, else PC for a well-known PC magazine, else
 * nothing. A line's last colon ends the name, as a magazine's own name can have one. knownPc false leaves out the
 * well-known ones.
 */
function magazineCovers(magazine: string, makers: readonly string[], knownPc = true): string[] {
  const name = magazine.trim().toLowerCase();
  for (const line of makers) {
    const colon = line.lastIndexOf(':');
    if ((colon < 0 ? line : line.slice(0, colon)).trim().toLowerCase() === name) return coverList(colon < 0 ? '' : line.slice(colon + 1));
  }
  return knownPc && PC_MAGAZINES.has(pcMagazineName(magazine)) ? ['pc'] : [];
}

function coverList(covers: string): string[] {
  return covers
    .split(',')
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
}

/** Whether a magazine's pages are checked for PC games, once they're here. */
export function coversPc(magazine: string, makers: readonly string[]): boolean {
  return magazineCovers(magazine, makers).includes('pc');
}

/**
 * The games an issue could be about (D192): out from so many years before its cover date to so many after ("2, 1"),
 * on the consoles its magazine covers ("Nintendo Power: nintendo"), else on every console. PC games are looked for
 * only in a well-known PC magazine or one whose line names them ("Next Generation: consoles, pc" for both). An older
 * issue looks further back (byYear, as "1989: 6, 1" for issues through 1989): games then took years to cross the
 * sea, and an early magazine wrote of the arcade games of the years before it. A third number ("2, 1, 1") adds
 * that many more years back: `near` is where the window begins without them, for spotIndex to judge names by.
 * With no list of PC games here (pcListed false), a well-known PC magazine with no line is checked for every console,
 * like any other magazine with no line: it would have nothing to match otherwise.
 */
export function spotWindow(
  issue: { magazine: string; year: number; month: number | null },
  spotYears: string,
  makers: readonly string[],
  byYear: readonly string[] = [],
  pcListed = true,
): { from: string; near: string; to: string; keep: (platformKey: string) => boolean } {
  let years = spotYears;
  let through = Number.MAX_SAFE_INTEGER;
  for (const line of byYear) {
    const m = /^\s*(\d{4})\s*[:=]\s*(.+)$/.exec(line);
    if (m && issue.year <= Number(m[1]) && Number(m[1]) < through) {
      through = Number(m[1]);
      years = m[2]!;
    }
  }
  const [before, after, more] = years
    .split(/[,\s]+/)
    .map(Number)
    .map((n) => (Number.isFinite(n) ? n : 1));
  const covers = magazineCovers(issue.magazine, makers, pcListed);
  const everyConsole = covers.length === 0 || covers.includes('consoles');
  const first = `${String(issue.month ?? 1).padStart(2, '0')}-01`;
  return {
    from: `${issue.year - (before ?? 2) - (more ?? 0)}-${first}`,
    near: `${issue.year - (before ?? 2)}-${first}`,
    to: `${issue.year + (after ?? 1)}-${String(issue.month ?? 12).padStart(2, '0')}-28`,
    keep: (key: string) => {
      const base = regionalConsole(key)?.base ?? '';
      if (key === 'pc' || base === 'pc') return covers.includes('pc');
      const company = (CONSOLE_MARKS[key] ?? CONSOLE_MARKS[base])?.company;
      return everyConsole || (company !== undefined && covers.includes(company));
    },
  };
}
