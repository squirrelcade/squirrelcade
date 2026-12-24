import { baseTitle } from './catalog.js';
import { EDITION_WORDS } from './sources.js';
import { matchKey, matchTokens } from './text.js';
import { TitleMatcher } from './titleMatch.js';

/**
 * Strategy guides (docs/design/guides.md): what a guide's file name and folder say about it, so it can be tied to the
 * game it covers. Names in the wild follow no one pattern ("Dino Crisis - Official Strategy Guide (1999) [PSX].cbz",
 * "Official Battle Arena Toshinden 2 Fighter's Guide.cbz"), so this takes off what's about the book and keeps the game.
 */
export interface GuideInfo {
  /** The guide's name as it's shown: the file name without its extension, tags and year. */
  name: string;
  /** The games it covers, as far as the name says; none for a book about no one game. */
  titles: string[];
  publisher: string | null;
  year: number | null;
  /** Console keys (marks.ts), in the order the name gives them. */
  consoles: string[];
  /** A book of codes or tips for a whole console or for games at large. */
  general: boolean;
}

/** The short tags and full names guides use for consoles. Null: a known tag that isn't one of our consoles. */
const CONSOLE_TAGS: Record<string, string | null> = {
  pc: 'pc', windows: 'pc', dos: 'pc', mac: null, card: null, arcade: null, arc: null,
  psx: 'playstation', ps1: 'playstation', playstation: 'playstation', 'playstation 1': 'playstation',
  ps2: 'playstation-2', 'playstation 2': 'playstation-2',
  ps3: 'playstation-3', 'playstation 3': 'playstation-3',
  ps4: 'playstation-4', 'playstation 4': 'playstation-4',
  psp: 'psp',
  xbox: 'xbox', x360: 'xbox-360', 'xbox 360': 'xbox-360', xone: 'xbox-one', 'xbox one': 'xbox-one',
  nes: 'nintendo-entertainment-system', snes: 'super-nintendo', 'super nes': 'super-nintendo', 'super nintendo': 'super-nintendo',
  n64: 'nintendo-64', 'nintendo 64': 'nintendo-64',
  gc: 'nintendo-gamecube', gcn: 'nintendo-gamecube', gamecube: 'nintendo-gamecube', 'nintendo gamecube': 'nintendo-gamecube',
  wii: 'wii', nds: 'nintendo-ds', ds: 'nintendo-ds', 'nintendo ds': 'nintendo-ds',
  gb: 'game-boy', 'game boy': 'game-boy', gbc: 'game-boy-color', 'game boy color': 'game-boy-color',
  gba: 'game-boy-advance', 'game boy advance': 'game-boy-advance',
  gen: 'sega-genesis', genesis: 'sega-genesis', 'sega genesis': 'sega-genesis',
  scd: 'sega-cd', 'sega cd': 'sega-cd', '32x': 'sega-32x', sat: 'sega-saturn', saturn: 'sega-saturn', 'sega saturn': 'sega-saturn',
  dc: 'sega-dreamcast', dreamcast: 'sega-dreamcast', 'sega dreamcast': 'sega-dreamcast',
  gg: 'sega-game-gear', 'game gear': 'sega-game-gear', '3do': '3do',
};

/** Publishers told by a word in the name or the folder, in the order they're tried. */
const PUBLISHERS: [RegExp, string][] = [
  [/\bbrady\s?games\b/i, 'BradyGames'],
  [/\bprima(?:'?s)?\b(?=.*\bguide)/i, 'Prima'],
  [/\bsybex\b/i, 'Sybex'],
  [/\bpiggyback\b/i, 'Piggyback'],
  [/\bgamefan books\b/i, 'GameFan Books'],
  [/\bnintendo player'?s'? guides?\b/i, 'Nintendo'],
  [/\bversus (?:books|guides?)\b/i, 'Versus Books'],
];

/** Folders that sort guides and don't name who published them. */
const NOT_A_PUBLISHER = /^(?:misc(?:ellaneous)?|others?|unsorted|unknown|various|.*\blanguage guides|(?:strategy )?guides|\d+|[a-z#])$/i;

// What stands before the word that says it's a guide ("- Prima's Official Strategy Guide").
const QUALIFIER =
  "(?:the|complete|official|offical|unofficial|authorized|unauthorized|totally|ultimate|mini|expert|bradygames|brady games|gamefan books|prima(?:'?s)?|sybex|sierra|nintendo|piggyback|versus|signature series|(?:collector'?s|limited|special|preview) edition|preview|combat|game|strategy|perfect|fighter'?s|player'?s?'?|trainer'?s|insider'?s|cheater'?s|survival|companion|hint|clue|pocket|arcade)";
const NOUN = "(?:guide ?book|guide|hint ?book|clue ?book|pok[eé]dex|inside moves|scrapbook|game rule book|strateg(?:y|ies) (?:&|and) secrets|(?:secrets|secrest) (?:&|and) solutions)";
// "Secrets" alone can end a game's own title, so it needs a word before it.
const PHRASE = `(?:(?:${QUALIFIER}\\s+)*${NOUN}|(?:${QUALIFIER}\\s+)+(?:secrets|strategies))`;
const VOLUME = '(?:[\\s,-]+(?:volume|vol\\.?)\\s*\\d+)?';
const AT_END = new RegExp(`(?:^|[\\s:,-]+)${PHRASE}${VOLUME}$`, 'i');
const IN_MIDDLE = new RegExp(`^(.+?)[\\s:,-]+${PHRASE}\\s+-\\s+(.+)$`, 'i');
const MAGAZINE = "(?:brady\\s?games|prima|gamefan(?: books)?|gamepro)(?:'?s)?";
// "Some Game - The Official Guide to ...", but not "Brady Games - Unauthorized Guide to Some Game".
const GUIDE_TO = new RegExp(`(?<!^${MAGAZINE})\\s+-\\s+${PHRASE}\\s+to\\s.*$`, 'i');
const AT_START = new RegExp(
  `^(?:${MAGAZINE}(?:\\s+-)?\\s+)?(?:totally unauthorized\\s+|(?:the )?(?:official|unofficial|authorized|unauthorized|ultimate unauthorized)\\s+)?(?:(?:complete |strategy )*guide to (?:the )?)?`,
  'i',
);
// What's left at the end once the guide's own words are gone: "Quake Unauthorized Map", "Soulblade GameFan's".
const LEFT_OVER = /\s+(?:unauthorized map|komplete|exclusive|unofficial strategies (?:&|and) secrets|gamefan's)$/i;
// A part after " - " made only of these is about the book: "Revised Edition - Volume 27", "Official Mission Handbook".
const BOOK_WORD =
  "(?:the|and|&|-|official|unofficial|unauthorized|complete|completely|revised|expanded|updated|special|limited|collector'?s|signatures?|series|edition|volume|vol\\.?|\\d+|prima'?s?|sybex|brady\\s?games|gamefan'?s?|gamepro'?s?|art|book|handbook|mission|adventure|advanced|strategies)";
const BOOK_PART = new RegExp(`^(?:${BOOK_WORD}(?:\\s+|$))+$`, 'i');
const BOOK_TAIL = new RegExp(`\\s+-\\s+(?:${BOOK_WORD}(?:\\s+|$))+$`, 'i');

/** Words that name no game: a name made only of these is a book about games at large. */
const GENERAL_WORDS = new Set(
  ('a an and at the of to for in on more most best new updated hot cool coolest greatest all your how beat mastering win winning winner winners '
    + 'official unofficial authorized unauthorized totally ultimate complete book books guide guides edition volume vol series gamepro '
    + 'game games gaming videogame videogames video secret secrets code codes cheat cheats tip tips trick tricks hint hints power '
    + 'strategy strategies playaction overload pocket action adventure arcade rpg role playing companion '
    + 'gamemaster conquering masters classic gamer gamers bible compute player players handbook directory e3 3d gameboy '
    + 'nintendo super nes snes sega genesis saturn dreamcast playstation ps psx xbox gamecube boy color advance gear wii ds pc cd system entertainment').split(' '),
);
const CODES_FOLDER = /\b(?:secret|cheat) codes?\b/i;

const plain = (s: string) => s.toLowerCase().replace(/['’]s?\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const tidy = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s:,-]+|[\s:,-]+$/g, '').trim();

function isGeneral(title: string): boolean {
  const words = plain(title).split(' ').filter(Boolean);
  return words.every((w) => GENERAL_WORDS.has(w) || /^\d+(?:st|nd|rd|th)?$/.test(w)) && words.some((w) => !/^\d+$/.test(w));
}

/**
 * The games of a guide that covers two: "Pokemon Gold & Silver Versions", "Tomb Raider I and II", "Metroid Prime &
 * Metroid Fusion". Only where both sides clearly name a game, so "Beavis and Butt-Head" stays whole.
 */
function eachGame(title: string): string[] {
  const version = /^(.+?)\s+(\S+)(?:\s+version)?\s+(?:&|and)\s+(\S+)\s+versions?$/i.exec(title);
  if (version) {
    const series = version[1]!.replace(/\s*-$/, '');
    return [`${series} ${version[2]} Version`, `${series} ${version[3]} Version`];
  }
  const numbers = /^(.+?)\s+([ivx]+|\d)\s+(?:&|and)\s+([ivx]+|\d)$/i.exec(title);
  if (numbers) {
    // The first of a series rarely has a number of its own.
    const first = /^(?:i|1)$/i.test(numbers[2]!) ? numbers[1]! : `${numbers[1]} ${numbers[2]}`;
    return [first, `${numbers[1]} ${numbers[3]}`];
  }
  const firstWord = (s: string) => plain(s).replace(/^(?:the|a|an) /, '').split(' ')[0];
  for (const m of title.matchAll(/\s+(?:&|and)\s+/gi)) {
    const sides = [title.slice(0, m.index), title.slice(m.index + m[0].length)];
    if (firstWord(sides[0]!) && firstWord(sides[0]!) === firstWord(sides[1]!)) return sides;
  }
  return [title];
}

/**
 * What a guide's file name says, with the folder it's in (the path under the guides folder, "/" between folders), whose
 * first part is often the publisher.
 */
export function guideFromFileName(fileName: string, folder = ''): GuideInfo {
  let base = fileName.replace(/\.(cbz|cbr|pdf|zip)$/i, '').replace(/[’‘`]/g, "'").normalize('NFC');
  if (!base.includes(' ')) base = base.replace(/_/g, ' ');

  let year: number | null = null;
  const consoles: string[] = [];
  const addConsoles = (text: string): boolean => {
    const parts = text.split(/[,/;]/).map((p) => p.trim().toLowerCase()).filter(Boolean);
    if (!parts.length || !parts.every((p) => p in CONSOLE_TAGS)) return false;
    for (const p of parts) {
      const key = CONSOLE_TAGS[p];
      if (key && !consoles.includes(key)) consoles.push(key);
    }
    return true;
  };
  // Everything in brackets is about the book: its year, its consoles, its publisher, who scanned it.
  let name = tidy(
    base.replace(/\[([^\]]*)\]|\(([^)]*)\)/g, (_all, square?: string, round?: string) => {
      const text = square ?? round ?? '';
      const y = /\b(19[789]\d|20\d\d)\b/.exec(text);
      if (y && year === null) year = Number(y[1]);
      else addConsoles(text);
      return ' ';
    }),
  );

  const folders = folder.split(/[\\/]/).map((f) => f.trim()).filter(Boolean);
  const top = folders[0] ?? '';
  const known = (text: string) => PUBLISHERS.find(([re]) => re.test(text))?.[1] ?? null;
  const publisher = known(base) ?? known(top) ?? (top && !NOT_A_PUBLISHER.test(top) ? top : null);

  const offConsole = (text: string): string => {
    const on = /^(.+?)\s+for\s+(?:the\s+)?(.+)$/i.exec(text);
    return on && addConsoles(on[2]!) ? on[1]! : text;
  };
  let title = offConsole(name.replace(GUIDE_TO, ''));
  let titles: string[] = [];
  const middle = IN_MIDDLE.exec(title);
  if (middle && !AT_END.test(title)) {
    // "Final Fantasy Chronicles BradyGames Guide - Chrono Trigger": the collection, and the game in it.
    titles = [middle[1]!, middle[2]!].filter((t, i) => i === 0 || !BOOK_PART.test(t));
  } else {
    for (let before = ''; before !== title; ) {
      before = title;
      title = tidy(title.replace(AT_END, '').replace(BOOK_TAIL, '').replace(LEFT_OVER, ''));
    }
    titles = [title];
  }
  titles = titles.map((t) => {
    let s = tidy(t.replace(AT_START, '')).replace(/^how to win at\s+(.+?)(?:\s+games)?$/i, '$1');
    s = offConsole(s).replace(/^winning tips for\s+/i, '');
    return tidy(s);
  });

  const general = folders.some((f) => CODES_FOLDER.test(f)) || isGeneral(titles.join(' ')) || titles.every((t) => !t);
  if (!name) name = base.trim();
  return { name, titles: general ? [] : [...new Set(titles.filter(Boolean).flatMap(eachGame))], publisher, year, consoles, general };
}

/** A game a guide could be about: one title, on any number of consoles. */
export interface GuideGame {
  title: string;
  /** Its other names (another region's title, a short one). */
  names: string[];
  /** Console keys it's known on. */
  consoles: string[];
}

/** A game a guide goes with: linked for sure, or only suggested, for the owner to say. */
export interface GuideLink {
  titleKey: string;
  title: string;
  state: 'linked' | 'suggested';
}

/** The key a title is known by everywhere: its editions' brackets dropped. */
const keyOf = (title: string) => matchKey(baseTitle(title));

/**
 * Whether a game's own title bears out a guide that uses another of its names: one is the other with words added at one
 * end ("Age of Empires 2" and "Age of Empires II: The Age of Kings", "Sega Sports NFL 2K2" and "NFL 2K2"), and those
 * words name no other number or edition. Lists of other names hold loose and wrong ones (a sequel's, a series'), so
 * without this a name isn't enough to link by.
 */
function sameGame(guide: string, title: string): boolean {
  const added = (long: string[], short: string, end: 'front' | 'back'): string[] | null => {
    for (let i = 1; i < long.length; i++) {
      const kept = end === 'back' ? long.slice(0, i) : long.slice(i);
      // Joined, so "O.D.T" is "ODT".
      if (kept.join('') === short) return end === 'back' ? long.slice(i) : long.slice(0, i);
    }
    return null;
  };
  const g = matchTokens(baseTitle(guide));
  const t = matchTokens(baseTitle(title));
  const words = added(t, g.join(''), 'back') ?? added(g, t.join(''), 'front');
  return !!words && !words.some((w) => /\d/.test(w) || w === 'hd' || EDITION_WORDS.has(w));
}

/** How many near titles are worth suggesting for one name. */
const MOST_SUGGESTED = 3;

interface KnownGame {
  titleKey: string;
  title: string;
  names: Set<string>;
  consoles: Set<string>;
}

const allNames = (g: KnownGame): string[] => [g.title, ...g.names];

/**
 * Finds the games guides are about, among the games given. Making one reads every title once, so make it once and ask
 * it about each guide. `build` makes the same one a bit at a time.
 */
export class GuideMatcher {
  private readonly games = new Map<string, KnownGame>();
  /** Other names' keys, each with the games (title keys) that go by it. */
  private readonly otherNames = new Map<string, Set<string>>();
  private near: TitleMatcher<KnownGame>;

  constructor(games: Iterable<GuideGame>) {
    for (const g of games) this.add(g);
    this.near = new TitleMatcher([...this.games.values()], allNames);
  }

  /** `pause` is asked after each game, and what it gives is waited for, so a server can answer in between. */
  static async build(games: Iterable<GuideGame>, pause: () => Promise<void> | undefined): Promise<GuideMatcher> {
    const matcher = new GuideMatcher([]);
    for (const g of games) {
      matcher.add(g);
      const wait = pause();
      if (wait) await wait;
    }
    matcher.near = await TitleMatcher.build(matcher.games.values(), allNames, pause);
    return matcher;
  }

  private add(g: GuideGame): void {
    const titleKey = keyOf(g.title);
    if (!titleKey) return;
    let known = this.games.get(titleKey);
    if (!known) this.games.set(titleKey, (known = { titleKey, title: baseTitle(g.title), names: new Set(), consoles: new Set() }));
    for (const c of g.consoles) known.consoles.add(c);
    for (const n of g.names) {
      const key = keyOf(n);
      if (!key || key === titleKey) continue;
      known.names.add(n);
      const same = this.otherNames.get(key);
      if (same) same.add(titleKey);
      else this.otherNames.set(key, new Set([titleKey]));
    }
  }

  /** The games a guide goes with. `suggest`: whether near titles are offered when none is exactly the guide's. */
  match(info: Pick<GuideInfo, 'titles' | 'consoles' | 'general'>, { suggest }: { suggest: boolean }): GuideLink[] {
    if (info.general) return [];
    const found = new Map<string, GuideLink>();
    for (const title of info.titles) {
      for (const link of this.matchOne(title, info.consoles, suggest)) {
        if (found.get(link.titleKey)?.state !== 'linked') found.set(link.titleKey, link);
      }
    }
    return [...found.values()];
  }

  private matchOne(title: string, consoles: string[], suggest: boolean): GuideLink[] {
    const key = keyOf(title);
    if (!key) return [];
    const link = (g: { titleKey: string; title: string }, state: GuideLink['state']): GuideLink => ({ titleKey: g.titleKey, title: g.title, state });
    const onIts = (g: { consoles: Set<string> }) => consoles.some((c) => g.consoles.has(c));

    // The game's own title is sure, whatever console the guide names: the list of consoles may not be complete.
    const exact = this.games.get(key);
    if (exact) return [link(exact, 'linked')];

    // Another name can belong to several games ("Final Fantasy III"): the guide's console says which.
    // It links only when the game's own title agrees; a wrong link is worse than one more suggestion.
    const named = [...(this.otherNames.get(key) ?? [])].map((k) => this.games.get(k)!);
    if (named.length) {
      const fits = consoles.length ? named.filter(onIts) : named;
      if (fits.length === 1 && sameGame(title, fits[0]!.title)) return [link(fits[0]!, 'linked')];
      return suggest ? (fits.length ? fits : named).slice(0, MOST_SUGGESTED).map((g) => link(g, 'suggested')) : [];
    }

    if (!suggest) return [];
    const nearOnIts = consoles.length ? this.near.find(title, { limit: MOST_SUGGESTED, filter: onIts }) : [];
    const near = nearOnIts.length ? nearOnIts : this.near.find(title, { limit: MOST_SUGGESTED });
    return near.map((m) => link(m.item, 'suggested'));
  }
}
