import { consoleEditionIn, platformInText } from './catalogList.js';
import { MARK_DRAWINGS } from './markDrawings.js';
import { consoleMark, markInk, markPixels } from './marks.js';
import { PLATFORM_SHORT_NAMES, regionalConsole } from './platforms.js';
import { romanNumerals } from './text.js';

/**
 * Deal check (D245): a store's listing title ("WWE 2K26 - Nintendo Switch 2 Standard Edition", "Super Mario Odyssey
 * (Nintendo Switch, 2017) Brand New Sealed") read into the game's title, the console it names and what kind of copy
 * it says it is, so the browser extension and the Deal check page can ask the matcher about the game itself.
 */

/** What a listing says about the copy, beside the game. */
export type ListingFlag = 'game-key-card' | 'code-in-box' | 'digital';

export const LISTING_FLAG_LABELS: Record<ListingFlag, string> = {
  'game-key-card': 'Game-Key Card',
  'code-in-box': 'Code in box',
  digital: 'Digital',
};

export interface ListingRead {
  /** The game's title, without the console, the store's words and the copy's kind. */
  title: string;
  /** The console the listing (or the page's hint) names, when it names one. */
  platformKey: string | null;
  /** Where the console came from: the title itself, the page's hint, or nowhere. */
  platformFrom: 'title' | 'hint' | null;
  flags: ListingFlag[];
}

type PlatformLike = { key: string; name: string; labels?: readonly string[] };

const GAME_KEY_CARD = /game[\s-]*key[\s-]*card/i;
const CODE_IN_BOX = /code[\s-]+in[\s-]+(?:a[\s-]+)?box/i;
const DIGITAL = /\b(?:digital(?:\s+(?:code|download|edition|version|copy|key))?|download\s+code|e-?mail(?:ed)?\s+delivery|online\s+game\s+code)\b/i;

/** Words a store adds that aren't the game's ("Standard Edition", "Physical", "Brand New Sealed", "Rated T"). */
const STORE_WORDS = new Set(
  [
    'standard', 'edition', 'physical', 'video', 'videogame', 'game', 'games', 'version', 'disc', 'disk', 'cartridge', 'cart',
    'card', 'key', 'code', 'in', 'box', 'boxed', 'a', 'for', 'the', 'and', 'with', 'of', 'on',
    'rated', 'esrb', 'e', 'e10', 't', 'm', 'rp', 'everyone', 'teen', 'mature', '10',
    'english', 'us', 'usa', 'u', 's', 'north', 'america', 'american', 'ntsc', 'region', 'free', 'import', 'version',
    'new', 'brand', 'sealed', 'factory', 'mint', 'sealed', 'complete', 'cib', 'tested', 'works', 'great', 'condition',
    'used', 'pre', 'owned', 'preowned', 'refurbished', 'only', 'included', 'includes', 'digital', 'download', 'delivery',
    'email', 'online', 'console', 'exclusive', 'nintendo', 'sony', 'microsoft', 'sega', 'xbox', 'playstation',
    'working', 'excellent', 'japanese', 'japan', 'limited', 'unused', 'retail', 'packaging',
    'has', 'manual', 'manuals', 'inserts', 'insert', 'case', 'rental', 'w', 'w/', 'e10+', 'jpn', 'pal', 'vgc', 'authentic', 'kinect', 'tested/working', 'map', 'poster',
  ].map((w) => w.toLowerCase()),
);

const norm = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** Stores' own short names for consoles, beside PLATFORM_SHORT_NAMES ("DRAGON QUEST III HD-2D Remake (NSW)" on Amazon). */
const STORE_SHORT_NAMES: Record<string, string[]> = {
  'nintendo-switch': ['nsw', 'ns1', 'switch 1'],
  'nintendo-switch-2': ['nsw2', 'ns2', 'switch2'],
  'playstation-5': ['ps 5'],
  'playstation-4': ['ps 4'],
  'xbox-series-x': ['xbsx', 'xbox series x s', 'xbox series x|s'],
  'xbox-one': ['xb1', 'xbo'],
};

/** Every name a console goes by, longest first, for taking them out of a piece of a title. */
function consoleNames(platforms: readonly PlatformLike[]): string[] {
  const names = new Set<string>();
  for (const p of platforms) for (const n of [p.name, ...(p.labels ?? []), ...(PLATFORM_SHORT_NAMES[p.key] ?? []), ...(STORE_SHORT_NAMES[p.key] ?? [])]) {
    const w = norm(n).trim();
    if (w) names.add(w);
  }
  return [...names].sort((a, b) => b.length - a.length);
}

/** True when a piece of a listing's title is only a console's name and the store's words ("Nintendo Switch 2, 2025"). */
function storeOnly(piece: string, names: readonly string[]): boolean {
  let t = norm(piece);
  for (const n of names) t = t.split(` ${n} `).join(' ');
  return t
    .trim()
    .split(' ')
    .filter(Boolean)
    .every((w) => STORE_WORDS.has(w) || /^(19|20)\d\d$/.test(w) || /^\d+(gb|tb)$/.test(w));
}

function romanValue(r: string): number {
  const v: Record<string, number> = { I: 1, V: 5, X: 10 };
  let n = 0;
  for (let i = 0; i < r.length; i++) {
    const a = v[r[i]!]!, b = v[r[i + 1]!] ?? 0;
    n += a < b ? -a : a;
  }
  return n;
}

/** True when `letters` are the first letters of words of `title`, in order ("GTA" in "Grand Theft Auto V"). */
function initialsOf(title: string, letters: string): boolean {
  const firsts = title.split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0]!.toLowerCase()).join('');
  let i = 0;
  for (const c of firsts) if (c === letters[i]?.toLowerCase()) i++;
  return i === letters.length && letters.length >= 2;
}

/**
 * A listing's title read into the game, its console and the kind of copy. `hint` is a console the page names around
 * the listing (Amazon's "Nintendo Switch 2" under a result, a search for "switch 2 games"); a console the title itself
 * names wins over it.
 */
export function readListing(text: string, platforms: readonly PlatformLike[], hint?: string | null): ListingRead {
  const flags: ListingFlag[] = [];
  // Sellers' slips: a doubled apostrophe ("Devil''s Cartel"), emoji and bullets, a title cut off mid-console ("... PlayS").
  let t = text
    .replace(/[™®©]/g, '')
    .replace(/''/g, "'")
    // A bullet parts a title the way a "|" does.
    .replace(/\s*•\s*/g, ' | ')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}️•]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s+(?:PlayS|Play[Ss]t|Play[Ss]ta|Play[Ss]tat|Play[Ss]tati|Play[Ss]tatio|Nintend|Ninten|Xbo)(?=\s*[([]|$)/, '')
    // Sellers' spellings ("Fantays", "Plane Scape", "Hell boy", "Enhanced Ed."), a console glued to a word ("xbox360RISEN").
    .replace(/\bfantays\b/gi, 'Fantasy')
    .replace(/\bplane\s+scape\b/gi, 'Planescape')
    .replace(/\bhell\s+boy\b/gi, 'Hellboy')
    .replace(/\bbeautiful\s+katamari\s+damacy\b/gi, 'Beautiful Katamari')
    .replace(/\b(harry\s+potter\s+collection)\s+(?:video\s+)?game\s+years\s+1\s*-\s*7\b/gi, '$1')
    // Sony's and Microsoft's reprints: "Platinum" before the console is the label (Pokemon Platinum is a DS game).
    .replace(/\s+platinum(?=\s+(?:ps[1-3]|xbox|playstation|sony)\b)/gi, '')
    // "Sony PlayStation PS3" is the PS3, not the first PlayStation.
    .replace(/\bplaystation\s+(?=ps[1-5]\b)/gi, '')
    .replace(/\benhanced?\s+ed(?:\.|ition)?(?=\s|$|[),:-])/gi, 'Enhanced Edition')
    .replace(/\bxbox\s?360(?=[A-Za-z])/gi, 'Xbox 360 ')
    .replace(/\bswitch2\b/gi, 'Switch 2')
    // "Minecraft: PlayStation 3 Edition" is Minecraft on that console.
    .replace(/^minecraft:?\s+(?:playstation\s?[34]|ps[34]|xbox\s?(?:360|one)|wii\s?u|nintendo\s+switch)\s+edition\b/i, 'Minecraft')
    // A numeral twice, as Roman then Arabic ("Final Fantasy XII 12"): the second is the same number.
    .replace(/\b(II|III|IV|V|VI|VII|VIII|IX|X|XI|XII|XIII|XIV|XV|XVI)\s+(\d{1,2})\b/g, (m, roman: string, n: string) => (romanValue(roman) === Number(n) ? roman : m));
  if (GAME_KEY_CARD.test(t)) flags.push('game-key-card');
  if (CODE_IN_BOX.test(t)) flags.push('code-in-box');
  else if (!flags.includes('game-key-card') && DIGITAL.test(t)) flags.push('digital');
  // Sellers' decoration ("** Factory Sealed **") isn't words; a maker and its console before the title ("Sony PlayStation
  // 3 PS3 Yakuza 4") is the console (read below from the whole text): a game's name never starts with both.
  const whole = t;
  t = t.replace(/[*~!]{2,}|\s[*~!]+(?=\s|$)/g, ' ').replace(/(\w)!+(?=\s|$)/g, '$1').replace(/\s+/g, ' ').trim();
  // The copy's condition before the title ("Brand New SEALED Army of Two", "Mint Disc Halo 3"); "New" stays before a
  // title's own words (New Super Mario Bros., New Little King's Story).
  for (let before = ''; before !== t; ) {
    before = t;
    t = t.replace(/^(?:brand\s+new|factory\s+sealed|sealed|mint\s+disc|new(?!\s+(?:super|little|pok[eé]mon|art|star|international|tales|leaf|play|order|york|world|horizon|frontier|game|adventures|legend|vegas)\b))[\s:\-–|,]+(?=\S)/i, '');
  }
  t = t.replace(/^(?:sony\s+(?:playstation\s?[1-5]|ps\s?[1-5]|ps\s?vita|playstation\s+vita)|playstation\s?[1-5]|microsoft\s+xbox(?:\s+(?:360|one|series\s+[xs](?:\s?\|\s?s)?))?|xbox\s+(?:360|one|series\s+[xs](?:\s?\|\s?s)?)|nintendo\s+switch(?:\s?2)?(?!\s+sports\b|\s+online\b)|nintendo\s+(?:gamecube|wii\s?u|wii|3ds|ds|64))\b(?:\s+(?:ps[1-5]|x360|xb1|nsw2?))?[\s:\-–|]+(?=\S)/i, '');
  t = t.replace(/^(ps[1-5]|ps ?vita|nsw2?|ns[12]|x360|xb1|xbo|xsx)\s+(?=\S)/i, '');
  // Marketplace sellers lead with the console or the publisher: "Switch 1 Super Mario RPG", "Atari 2600 Game Concentration",
  // "Nintendo Game Cube Mario Kart", "PlayStation Mindseye PS5", "Activision Spider-Man 3 Xbox 360". A publisher goes only
  // when the listing names a console too, and not before the words of its own series (Sega Rally, Namco Museum).
  t = t.replace(/^(?:switch\s?1|nintendo\s+game\s?cube|game\s?cube|atari\s+(?:2600|5200|7800|jaguar|lynx))(?:\s+game)?\s+(?=\S)/i, '');
  if (/\bps[1-5]\b|playstation\s?[1-5]/i.test(whole.replace(/^playstation\s+/i, ''))) t = t.replace(/^playstation\s+(?![1-5]\b|vita\b|all-stars\b|move\b|home\b|classic\b)(?=\S)/i, '');
  // Publishers no game's name starts with go even without a console named.
  t = t.replace(/^(?:skybound\s+(?:switch\s+)?games|telltale(?:\s+games)?|red\s+octane|aksys(?:\s+games)?)\s+(?=\S)/i, '').replace(/^THQ\s+(?=[A-Z])/, '');
  // A publisher's name after the title ("Metal Gear Solid KONAMI", "Dead Island Deep Silver") is the box's.
  t = t.replace(/\s+(?:konami|square\s+enix|deep\s+silver|microsoft(?:\s+studios)?)(?=\s*$|\s+[-–|(\[]|\s+pal\b)/i, '');
  if (platformInText(whole, platforms))
    t = t.replace(/^(?:activision|2k\s+games|2k\s+sports|thq|sega|bandai\s+namco|namco\s+bandai|ubisoft|square\s+enix|atlus|midway|electronic\s+arts|take-two|warner\s+bros\.?(?:\s+games)?|aksys\s+games|d3\s?publisher|skybound\s+games|telltale\s+games|konami|disney\s+pixar|red\s+octane|deep\s+silver)\s+(?!(?:rally|museum|arcade|classics|collection|vs\.?|ages|superstars|all-stars|genesis|saturn|dreamcast|mega|game\s+gear|heroes|sports|vintage|soccer|marine|bass|gt|presents|treasures|origins)\b)(?=\S)/i, '');
  // Stores' slips and seller tags: "Editon", "Plus" between two names, "Title- Switch", an unclosed bracket at the end,
  // "[VGNY Exclusive]", "(PRE-ORDER)", "[Limited Run Games #004]", "Day One Edition", "Physical Deluxe".
  t = t
    .replace(/\beditons?\b/gi, 'Edition')
    .replace(/\s+Plus\s+(?=[A-Z0-9])/g, ' + ')
    .replace(/(\w)-\s+/g, '$1 - ')
    .replace(/\s*[([{][^)\]}]*$/, '')
    .replace(/\s*[([{][^)\]}]*(?:vgny|vgp|backorder|pre-?order|free shipping|foil cover|exclusive|limited run games\s*#?\s*\d+|\d+\s+discs?|revised|unused|sealed|in hand|tested|complete in box|cib)[^)\]}]*[)\]}]/gi, ' ')
    .replace(/\s+\+\s+(?:booster course pass|season pass|expansion pass)\b/gi, ' ')
    .replace(/\blimited run games?\b|\blimited edition\b|\bgame (?:cartridge|disc)\b/gi, ' ')
    // What a music or drawing game came with isn't part of its name.
    .replace(/\b(?:sunburst\s+)?with\s+strap\b(?:\s*(?:&|and)\s*game\b)?/gi, ' ')
    .replace(/(?<=\S\s+)(?:nintendo\s+)?u-?draw(?=\s+(?:wii|ps3|xbox|game)\b)/gi, ' ')
    .replace(/\bday\s+(?:one|1)\s+edition\b/gi, ' ')
    .replace(/\bphysical\s+(?=deluxe\b)/gi, '')
    .replace(/\b(edition)\s+\+\s+.+$/i, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  // "Hollow Knight - Nintendo Switch 2 Edition": that edition is the console, not the title's words.
  let platformKey: string | null = null;
  const edition = consoleEditionIn(t, platforms);
  if (edition) {
    platformKey = edition.platformKey;
    t = edition.title;
  }
  const withNs2 = platforms.map((p) => (p.key === 'nintendo-switch-2' ? { ...p, labels: [...(p.labels ?? []), 'NS2', 'NSW2'] } : p));
  platformKey ??= platformInText(t, withNs2) ?? platformInText(whole, withNs2);
  const platformFrom: ListingRead['platformFrom'] = platformKey ? 'title' : hint && platformInText(hint, withNs2) ? 'hint' : null;
  if (!platformKey && hint) platformKey = platformInText(hint, withNs2);

  const names = consoleNames(platforms);
  t = t.replace(/\b(?:standard|physical|retail)\s+(?:edition|version|copy)\b/gi, ' ').replace(/\bvideo\s*games?\b/gi, ' ').replace(/\s+/g, ' ').trim();
  // Brackets that hold only a console and the store's words go: "(Nintendo Switch, 2017)", "[Game-Key Card]".
  t = t.replace(/\s*[([{]([^()[\]{}]*)[)\]}]/g, (whole, inside: string) => (storeOnly(inside, names) || GAME_KEY_CARD.test(inside) ? ' ' : whole));
  // What comes with the game in brackets ("(with Undead Nightmare DLC)", "(Includes Season Pass)", "(+ Bonus Disc)") is
  // the same game with extras.
  t = t.replace(/\s*[([](?:with|w\/|includes?|incl\.?|including|plus|\+)\s[^()[\]]*[)\]]|\s*[([][^()[\]]*\b(?:dlc|bonus|season pass|pre-?order)\b[^()[\]]*[)\]]/gi, ' ').replace(/\s+/g, ' ').trim();
  // A nickname in brackets made of the title's initials ("Grand Theft Auto V (GTA 5)", "(BOTW)") is the same name again.
  t = t.replace(/\s*\(([A-Za-z]{2,6})\s?(\d{0,2}|[IVX]{1,4})\)/g, (whole, letters: string, _n: string, at: number) => (initialsOf(t.slice(0, at), letters) ? ' ' : whole)).replace(/\s+/g, ' ').trim();
  // A title of several commas is a store's list of facts ("LEGO Harry Potter Collection, Warner Bros, Nintendo
  // Switch, Adventure, Action"): the game is the first of them.
  if ((t.match(/,\s/g) ?? []).length >= 2) t = t.slice(0, t.search(/,\s/));
  // Pieces after a dash, a bar or a comma go when they're only a console and the store's words.
  // A lone comma is often the title's own ("Hey You, Pikachu!"): within a piece, only a part that's the store's goes.
  const dropOk = (p: string) => storeOnly(p, names) || /^\s*switch(\s*2)?\s*$/i.test(p) || GAME_KEY_CARD.test(p) || SELLER_PIECE.test(p);
  // Between bars, what follows a piece about the copy is about the copy too ("F1 2010 | Brand New | Formula 1 Racing").
  const bars = t.split(/\s*\|\s*/);
  const aboutCopy = bars.findIndex((p, i) => i > 0 && (SELLER_PIECE.test(p) || storeOnly(p, [])));
  if (aboutCopy > 0) t = bars.slice(0, aboutCopy).join(' | ');
  const pieces = t.split(/\s+[-–—|]\s+|\s*[|–—]\s*/).map((p) => {
    const parts = p.split(/,\s+/);
    return [parts[0]!, ...parts.slice(1).filter((x) => !dropOk(x))].join(', ');
  });
  // A first piece that's only a console ("NSW - PERSONA 4 GOLDEN", as eBay sellers write) goes too, when more follows.
  const first = pieces.length > 1 && storeOnly(pieces[0]!, names) ? pieces.slice(1) : pieces;
  // A console's short code before the title ("PS3 Teslagrad"): only codes no game's name starts with.
  first[0] = first[0]!.replace(/^(ps[1-5]|ps ?vita|nsw2?|ns[12]|x360|xb1|xbo|xsx)\s+(?=\S)/i, '');
  const dropped = first.slice(1).filter((p) => dropOk(p));
  // When a dropped piece named the console, a console's name left at the end is the title's (Mario Kart Wii - Wii).
  const consoleNamedApart = dropped.some((p) => names.some((n) => norm(p).includes(` ${n} `)) || /switch/i.test(p));
  const kept = [first[0]!, ...first.slice(1).filter((p) => !dropOk(p))];
  t = kept.join(' - ');
  // A console's full name in the middle of a title: what follows is a store's facts ("Pokemon Legends: Arceus Nintendo
  // Switch Role-Playing Game Cards"). A title that starts with one (Nintendo Switch Sports, Sega Genesis Classics) keeps
  // it, and short names (DS, DC) don't count here: they're words of titles too.
  const fullNames = [...new Set(platforms.flatMap((p) => [p.name, ...(p.labels ?? [])]).map((n) => norm(n).trim()).filter((n) => n.includes(' ')))];
  let cut = -1;
  for (const n of fullNames) {
    const m = new RegExp(`(^|[^a-z0-9])${n.split(' ').join('[^a-z0-9]+')}(?![a-z0-9])`, 'i').exec(t);
    if (m && t.slice(0, m.index).trim().split(/\s+/).length >= 2 && (cut < 0 || m.index < cut)) cut = m.index;
  }
  // So does a console's short code no game's name uses ("Uncharted 2: Among Thieves PS3 w/ Manual T-Teen 2009").
  const code = /(^|[\s:(\[\-–])(?:ps[1-5]|ps ?vita|nsw2?|ns[12]|x360|xb1|xbo|xsx)(?![a-z0-9])/i.exec(t);
  if (code && t.slice(0, code.index).trim().split(/\s+/).length >= 2 && (cut < 0 || code.index < cut)) cut = code.index;
  if (cut > 0) {
    // A printing's label in brackets after it stays: "[Game of the Year Greatest Hits]" is how the copy is matched.
    const label = [...t.slice(cut).matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]!).find((x) => /game of the year|greatest hits|platinum|player'?s choice|selects|essentials|playstation hits/i.test(x));
    // "Summer Games video game cartridge for the Atari 2600": the words that led into the console go with it.
    t = t.slice(0, cut).replace(/[\s:,\-–—|(]+$/, '').replace(/\s+(?:for|on|in)(?:\s+(?:the|an?))?$/i, '') + (label ? ` [${label}]` : '');
  }
  // A console's name or the store's words left at the end ("Super Mario Odyssey Nintendo Switch Brand New").
  // Capped: each pass must shorten the title, and a pass that leaves it as it was ends the loop.
  for (let changed = true, passes = 0; changed && passes < 50; passes++) {
    changed = false;
    const lower = norm(t);
    for (const n of names) {
      if (lower.endsWith(` ${n} `) && lower.trim() !== n && !consoleNamedApart && !/^\d+$/.test(n)) {
        // Trailing junk the name's pattern can't cross ("Foo Switch!") leaves the title as it was: not a change.
        const next = t.replace(new RegExp(`[\\s:,(\\[-]*${n.split(' ').join('[^a-z0-9]+')}[^a-z0-9]*$`, 'i'), '');
        if (next !== t) {
          t = next;
          changed = true;
        }
        break;
      }
    }
    if (changed) continue;
    // A seller's phrases at the end ("Fast Free Shipping", "Very Good", "PEGI 3", "Rated M").
    const phrase = /[\s,\-–—|(]+(?:same day dispatch|fast free ship(?:ping)?|free fast ship(?:ping)?|ships? fast|free shipping|very good|and works|(?:usk|pegi)\s*\d+|cero\s*[a-z]|rated\s+(?:e10\+?|e|t|m)|(?:e10\+?|e|t|m)\s+rated|ex\/nm|\*[^*]*\*|missing (?:manual|case|inserts?)|(?:no|without) (?:manual|case)|(?:brand\s+)?new\s+(?:factory\s+)?sealed(?:\s+20\d\d)?|(?:re-?)?sealed\s+20\d\d|re-?sealed|brand new|new read|likenew|like new|y-?fold|fast shipping|ex\.?\s+cond(?:ition)?|no track(?:ing)?(?:\s*-?\s*[a-z]?\d+)?|complete(?:\s+(?:w\/?|with)\s+manual)?\s*&|complete\s+(?:w\/?|with)\s+manual|&|vf\/nm|vf\+|vg\+|rare release|manual damaged|target exclusive|no promo|pal(?:\s+version|\s+(?:uk|au|aus|eu|europe|german|french|italian|spanish|spain))?|uk|(?:japan(?:ese)?|spanish|asia|asian)\s+import|multi-?lingual|region locked|gkey|overseas version.*|2 manuals.*|action rpg fantasy|forgotten realms rpg pc game|action adventure horror.*)[\s.)\]!]*$/i.exec(t);
    if (phrase && phrase.index > 0 && t.slice(0, phrase.index).trim().split(/\s+/).length >= 1) {
      t = t.slice(0, phrase.index);
      changed = true;
      continue;
    }
    const last = /(?:^|\s)([A-Za-z0-9+/]+)[\s.)\]]*$/.exec(t);
    if (last && t.trim().split(/\s+/).length > 1 && STORE_WORDS.has(last[1]!.toLowerCase()) && !/^(the|a|of|and|on|in|edition|version)$/i.test(last[1]!)) {
      const rest = t.slice(0, last.index).replace(/[\s:,\-–—|(&+]+$/, '');
      // "Transformers The Game", "Cruis'n USA": what's left would be cut mid-name, or one word that needs it.
      const midName = /(?:^|\s)(the|a|an|of|and)$/i.test(rest);
      const oneWord = rest.trim().split(/\s+/).length === 1 && /^(usa|us|game|games|online|box)$/i.test(last[1]!);
      // "The Simpsons Game", "MAG Massive Action Game", "LEGO Batman The Videogame", "Ben 10": a title's own last word.
      const ownGame = /^game$/i.test(last[1]!) && (/(?:^|\s)(?:simpsons|action|lego\b.*)$/i.test(rest) || /(?:^|\s)[A-Z][a-z]+'s$/.test(rest));
      const ownNumber = /^\d+$/.test(last[1]!) && /(?:^|\s)ben$/i.test(rest);
      if (!midName && !oneWord && !ownGame && !ownNumber) {
        t = rest;
        changed = true;
      }
    }
  }
  // An edition's words at the end are the same game's ("Valhalla Gold Steelbook", "Cyberpunk 2077 Ultimate", "Stellar Blade
  // Complete Steelbook Edition"); a bare "Ultimate" goes only after a number, since it ends titles too (Smash Bros. Ultimate).
  t = t
    .replace(/\s+(?:(?:gold|complete|limited|collector'?s|special|premium|anniversary)\s+)*steelbook(?:\s+edition)?$/i, '')
    .replace(/(?<!:)\s+(?:gold|complete|premium|anniversary|ultimate|evolved|deluxe|definitive)\s+edition(?:\s+part\s+\w+)?$/i, '')
    .replace(/(\d)\s+ultimate$/i, '$1')
    .replace(/\s+premium$/i, '');
  const title = t.replace(/\s+/g, ' ').replace(/^[\s:,\-–—|]+|[\s:,\-–—|]+$/g, '').trim();
  return { title: title || text.trim(), platformKey, platformFrom, flags };
}

/**
 * True when two titles number different games ("WWE 2K26" and "WWE 2K25", "Final Fantasy VII" and "Final Fantasy
 * VIII"): both have numbers, and not the same ones. Such a near miss is another game, not this one under another name.
 */
export function numbersDiffer(a: string, b: string): boolean {
  const numbers = (t: string) => [...(t.match(/\d+/g) ?? []).map(Number), ...romanNumerals(t)].sort((x, y) => x - y).join(' ');
  const na = numbers(a);
  const nb = numbers(b);
  return na !== '' && nb !== '' && na !== nb;
}

/** A faded mark's grey (the web's --sc-mark-off in light mode). */
const MARK_OFF = '#b4b4b9';

/**
 * A console's mark as a standalone SVG, drawn as the web app's ConsoleMark draws it (D185): its drawing in its color
 * where you have the game, grey where you don't; the pixel mark for a console without a drawing. For pages that aren't
 * Squirrelcade's own (the Deal check extension), so a store's page shows the same marks. `size` is its height.
 */
export function markSvg(platformKey: string, name: string, owned: boolean, size = 14): string {
  const label = `${name} (${owned ? 'owned' : 'unowned'})`.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const drawing = MARK_DRAWINGS[platformKey] ?? MARK_DRAWINGS[regionalConsole(platformKey)?.base ?? ''];
  if (drawing) {
    const id = `m${platformKey.replace(/[^a-z0-9]/gi, '')}${owned ? 1 : 0}`;
    const body = (owned ? drawing.svg : (drawing.faded ?? drawing.svg).replace(/fill="#(?!fff"|000")[0-9a-f]{3,6}"/gi, 'fill="currentColor"')).replaceAll('__ID__', id);
    const width = Math.round((size / 24) * drawing.width * 10) / 10;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${drawing.width} 24" width="${width}" height="${size}" role="img" aria-label="${label}" style="color:${owned ? drawing.color : MARK_OFF};overflow:visible;flex:none"><title>${label}</title>${body}</svg>`;
  }
  const mark = consoleMark(platformKey, name);
  const rows = markPixels(mark);
  // The tile fills the mark's height, as a drawn mark and the Stash's chest do (D247).
  const height = rows.length;
  const width = Math.max(...rows.map((r) => r.length));
  const ink = markInk(mark.color);
  let cells = '';
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      let fill: string | null;
      if (mark.icon) fill = owned ? (mark.icon.colors['ABCDEFGH'.indexOf(ch)] ?? mark.color) : MARK_OFF;
      else if (owned) fill = ch === '+' ? ink : mark.color;
      else fill = ch === '+' ? null : MARK_OFF;
      if (fill) cells += `<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>`;
    }),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${Math.round((size / height) * width * 10) / 10}" height="${size}" role="img" aria-label="${label}" shape-rendering="crispEdges" style="flex:none"><title>${label}</title>${cells}</svg>`;
}

/** Consoles in the order a badge shows them: the newest first, PC at the right end (the marks' rule, D175). */
export function markOrder(keys: readonly string[]): string[] {
  const year = (k: string) => (k === 'pc' ? -1 : (consoleMark(k).year ?? 0));
  return [...new Set(keys)].sort((a, b) => year(b) - year(a) || a.localeCompare(b));
}

/** How sure a deal check is of its answer: green, yellow or red on the page (D245). */
export type Sureness = 'sure' | 'likely' | 'unsure';

/**
 * How sure an answer is. Owned: by the best match's confidence (`sureAt` and up is sure). Not owned: by the closest
 * near miss on that console (none, or below `likelyAt`'s neighbour, is sure; a near miss at `likelyAt` or more could be
 * the game under another name, so unsure). Without a console to go by, never more than likely. Cut-offs are 0 to 1.
 */
export function surenessOf(a: { owned: boolean; confidence: number | null; nearMiss: number | null; consoleKnown: boolean; sureAt: number; unsureAt: number }): Sureness {
  let s: Sureness;
  if (a.owned) s = (a.confidence ?? 0) >= a.sureAt ? 'sure' : 'likely';
  else if (a.nearMiss === null) s = 'sure';
  else s = a.nearMiss >= a.unsureAt ? 'unsure' : 'likely';
  return s === 'sure' && !a.consoleKnown ? 'likely' : s;
}

/** What a listing is when it isn't one game: not a game at all, or several (a lot, a console bundle). */
export type ListingKind = 'not-game' | 'lot';

// A piece of a listing that's only the copy's condition, the seller's promise or a region ("1 Year Warranty EX Cond",
// "AUS PAL - BN & Seald", "Same Day Dispatch T48", "US Seller").
// Each piece can only be read one way, so a long run of them that ends in something else is turned down at once.
const SELLER_PIECE = /^\s*(?=\S)(?:&[\s,.&-]*)?(?:(?:\d+\s+year\s+warranty|ex\.?\s+cond(?:ition)?|aus|uk|us|eu|pal|ntsc|bn|brand\s+new|new|seald|sealed|very|good|same\s+day\s+dispatch|[a-z]?\d+(?!\d)|no\s+tracking|seller|inc\.?\s+ma\S*(?!\S)|series\s+[sx](?:\s+[sx](?!\d))?|square\s+enix|and|cond(?:ition)?)[\s,.&-]*)*$/i;
// Things that are never a game, whatever else the listing says. Each is guarded against real game titles: Funko Fusion,
// Animal Crossing: amiibo Festival, Zombicide: Tactics & Shotguns, Disney Infinity itself, The Surge and Pure.
const NEVER_A_GAME: readonly RegExp[] = [
  // A store page's own furniture read as a title (Amazon's sustainability badges).
  /^(sustainability features|global recycled( standard)?|greencircle|the forest stewardship council|forest stewardship|climate pledge)\b/,
  /\bfunko\b(?! fusion)/,
  /\b(bitty pop|jakks( pacific)?|neca|squishmallows?|pop mart|labubu)\b/,
  /\bamiibo\b(?! (festival|tap|party))/,
  /\b(gift ?cards?|e-?gift|robux|v-bucks|physical gift)\b/,
  /\beshop (card|gift|credit)\b/,
  /\b(board games?|cmon|booster (pack|box)|trading cards?|miniatures)\b/,
  /\bzombicide\b(?!.*\btactics\b)/,
  /\b(wera|tool-check|socket set|bit set|tool set)\b/,
  /\bpower discs?\b/,
  /\bboost(ing)?\b.*\b(diablo|carry|service)\b|\b(diablo|carry)\b.*\bboost(ing)?\b/,
  /\b(batteries|surge protector|battery backup|uninterruptible)\b/,
  /\bups\b.*\b(\d+ ?va|\d+ ?w(atts)?|backup|outlets?)\b|\b(\d+ ?va)\b.*\bups\b/,
  /\b(power (cords?|cables?|strips?)|extension cords?|\d+ ?awg|nema \d|iec c\d+)\b/,
  // 3D-printer filament, not the puzzle game Filament.
  /\b(pla|petg|tpu|abs|asa)\b.*\bfilament\b|\bfilament\b.*\b\d(\.\d+)? ?mm\b/,
  /\baccessor(y|ies)\b/,
  // Parts of a game sold without it: "Case & Stickers (NO GAME)", "GOODS BOX", "Sleeve + Items ONLY", a booklet.
  /\bno game\b(?! no life)|\bgoods box\b|\bcase (&|and) stickers\b|\bitems only\b|\bbooklet\b|\bstrum bar\b|\bmissing\b.*\bdongle\b/,
  /\breplacement\b(?!.*\bedition\b)/,
  // Game items and services sold for a game (Diablo's runes, uniques and power leveling).
  /\b(ladder|non-ladder|uniques?|legendary items?|power ?level(ing)?|pit runs?|virtual items?|boss mats|set charms|3os|20fcr)\b.*\bdiablo\b|\bdiablo\b.*\b(ladder|non-ladder|uniques?|items?|power ?level(ing)?|pit runs?|virtual items?|boss mats|season \d+|3os|20fcr)\b/,
  // A pre-order bonus, or the collector's box without its game.
  /\bpre-?order bonus\b/,
  // Comics, figures, print ads, label tape and case protectors that share a game's name.
  /\bcomics?( books?)?\b|\b#\s?\d+\b.*\b(dc|marvel|oni press|issue)\b/,
  /\b(con exclusive|figure vehicle|\d\W* figure|figure \d{4})\b|\bfigure\b.*\b(hasbro|four horsemen|loose)\b|\b(hasbro|four horsemen)\b.*\bfigure\b/,
  /\bprint ad\b|\bpromo art\b|\bwall art\b|\bcomic book ad\b/,
  /\b(brady|labelife|bmp21)\b|\blabel (tape|cartridge)\b|\bm21-\d{3}/,
  /\bbox protectors?\b|\bcase protectors?\b|\bsleeve box protector\b/,
  // Toys, model kits and stickers of a game's name, a film's box set, car parts.
  /\b(oni press|nacelleverse|revell|3d sticker set|color ad|vtg warren|vintage warren)\b|\bhasbro\b.*\bset\b|\b2-disc (new )?box set\b|\bclutch kit\b|\b(bmw|mercedes)\b.*\boem\b|\boem\b.*\b(bmw|mercedes)\b|^japanese version$/,
  // A made-up disc or case, and cases sold empty.
  /\bmock-? ?up\b|\(\s*empty cases?\s*\)|^(nintendo |sony |microsoft )?(switch|wii( u)?|3ds|ds|xbox( one| 360)?|ps[1-5p]|playstation( [1-5])?) (video )?games? cases\b/,
];

// Merchandise: not a game when the listing names no console. With one, it's a game's bonus ("Paw Patrol Dino World -
// Amazon Exclusive Poster - Nintendo Switch", "Collector's Edition with T-Shirt - PS5").
const MERCH = /\b(vinyl figure|action figures?|figurines?|figure set|plush(ie)?|playset|posters?|hoodie|t-shirt|tumbler|blanket|dice set|hot wheels)\b/;
const ANY_CONSOLE = /\b(nintendo|switch|playstation|ps[1-5]|psp|vita|xbox|wii|3ds|nds|gamecube|n64|sega|genesis|dreamcast|game ?boy|pc|steam)\b/;

// Several games, or a console with games: never one game's answer.
const CONSOLE_START = /^(nintendo switch( 2| oled| lite)?|switch( 2| oled| lite)|(nintendo )?(gamecube|game cube|64|wii( u)?|3ds|snes|nes)|playstation \d( pro| slim)?|ps[2345]( pro| slim)?|xbox (series [xs]( ?\/ ?s)?|one( [xs])?|360( [se])?)|slim console)\b(?!(\s\S+)?\s(edition|version)\b)/;
const LOT: readonly RegExp[] = [
  /\b(job )?lots?\b(?! of (fun|love))/,
  /\bbulk\b/,
  /(?<!xbox )\b\d+ ?-?games\b(?! ?-? ?in ?-? ?(1|one)\b)/,
  /\b(choose|pick) (your|a|any) games?\b|\byou (pick|choose)\b/,
  /\b\d+ ?-?pack bundle\b/,
  // Pick-your-own listings: never one game.
  /\bbuy \d+,? get \d+\b|\bb\dg\df\b|\bu ?pick\b|\bchoose your own\b|\bmulti(-| )listing\b|\bpick and combine\b|\bvarious\b.*\bgames\b|\bbuy (1|one) or bundle\b|\bgames - variety\b|\b(refurbished|resurfaced) (video )?games\b|^[a-z] - [a-z]\b|\bgames\b.*\bresurfaced\b/,
  // Several games named as one listing: a trilogy lot, a 2 pack, "Collection 1-3", a 2-gun bundle.
  /\btrilogy lot\b|\bgames \d+ ?-?pack\b|^games \d+ ?pack$|\bcollection \d+ ?- ?\d+\b|\b\d+-gun bundle\b/,
];
// "Games" that is a title's own word (Olympic Games, California Games), not several games.
const GAMES = String.raw`(?<!\b(olympic|summer|winter|california|world|hunger|party|mind|word|war|epic|indie|retro) )games\b`;
// More lots, read only when the listing isn't one game sold with its DLC.
const MORE_LOTS: readonly RegExp[] = [
  /\b(a )?bunch of\b|\bassorted\b/,
  new RegExp(String.raw`\bcollection of (\w+ ){0,6}` + GAMES),
  /\bgames? bundle\b/,
  new RegExp(String.raw`(?:\bwith|\bw\/|\+|\band|&) (\w+ ){0,2}` + GAMES),
  new RegExp(GAMES + String.raw` and\b`),
  new RegExp(String.raw`\b\d+ ?\+ ?(\w+ )?` + GAMES),
  /\b\d{2,} ?-?in ?-?(1|one)\b(?! (game )?collection)/,
  /^(xbox|playstation|ps[1-5]|nintendo|switch|wii|gamecube|n64|sega|atari) (video )?games$/,
];
const GAMES_RE = new RegExp(GAMES);
// "Console Edition" is a game's name (7 Days to Die Console Edition), not a console.
const CONSOLE_WORDS = /\b(console(?! (edition|version))|system|\d+ ?(gb|tb)|digital edition|disc edition|joy-?con)\b/;

// Things you use with a game, not a game. Each is guarded so a game named for one (Mystery Case Files, The Silver Case,
// A Guidebook Of Babel, Guitar Hero Live [Bundle]) still reads as the game.
const ACCESSORY: readonly RegExp[] = [
  /\bcontrollers?\b/,
  /\b(wireless|wired|replacement) guitar\b|\bguitar\b.*\b(sunburst|kiosk demo|wireless controller|w\/ strap)\b|\bguitar bundle\b/,
  /\b(drum (set|kit|pads?|covers?|pedal)|kick pedal|faceplate|dongle|strap|headset|charger|charging (dock|station)|steering wheels?|thumbsticks?|kontrolfreek|aim boost|precision rings)\b/,
  /\badapters?\b/,
  /\bbattery (cover|plate|kit|door|pack)\b/,
  /\b(carrying|carry|travel|storage|protective|hard|replacement|empty|display) cases?\b|\bcases? (only|holder)\b|\bcase for (the )?(nintendo|switch|ps\d|playstation|xbox|wii|3ds|ds)\b/,
  // A console's parts and furniture. Each is narrow, so Ghost in the Shell or a Steelbook Edition still reads as the game.
  /\b(replacement|housing|console|controller|custom|clear|transparent) shells?\b|\bshells? (for|only|replacement|housing)\b/,
  /\b(face ?plates?|skin (decal|sticker)s?|vinyl skins?|decals?)\b/,
  /\bcables?\b|\b(hdmi|av|a\/v|link|component|composite|usb|charging) cords?\b/,
  /\b(joy-?cons?|split pad|coasters?|game ?boy player|wall mount(ing)?|cooling (fan|stand)|(charging|display) (stand|shelf|rack)|stand for)\b/,
  /\bsteelbook\b.*\b(only|no game)\b|\b(only|no game)\b.*\bsteelbook\b/,
  /\bbox(es)? only\b|\bonly (the )?box\b|\bempty box(es)?\b|\bboxes\b|\b(artwork|manual|inserts?|cover art) only\b/,
  /\b(console|dust|replacement|silicone|protective) covers?\b|\bcover for\b/,
  /\bcases?,? empty\b|\b\d+ cases\b/,
];

// A console on its own: every word is a console's name, model, colour or condition ("Nintendo 64 Console", "PS4 slim",
// "Japanese Nintendo GameCube (READ DESCRIPTION)", "PlayStation 2 SCPH-30001").
const HARDWARE_WORD = new RegExp(
  '^(' +
    [
      'nintendo', 'switch', 'lite', 'oled', 'n64', 'snes', 'nes', 'super', 'entertainment', 'system', 'mini', 'classic', 'jr',
      'sony', 'playstation', 'ps[1-5]', 'psp', 'vita', 'slim', 'pro', 'fat', 'digital', 'disc', 'edition', 'xbox', 'series',
      'one', 'x', 's', 'gamecube', 'game', 'cube', 'sega', 'genesis', 'dreamcast', 'saturn', 'wii', 'u', 'console', 'consoles',
      'controllers?', 'power', 'supply', 'adapter', 'hdmi', 'av', 'cables?', 'cords?', 'memory', 'card', 'with', 'and', 'w',
      'only', 'tested', 'working', 'works', 'new', 'brand', 'sealed', 'used', 'japanese', 'japan', 'import', 'read',
      'description', 'for', 'parts', 'repair', 'as', 'is', 'original', 'oem', 'official', 'the', 'a', 'in', 'box', 'boxed',
      'cib', 'complete', 'refurbished', 'excellent', 'good', 'great', 'condition', 'model', 'black', 'white', 'grey', 'gray',
      'silver', 'red', 'blue', 'purple', 'platinum', 'green', 'orange', 'pink', 'indigo', 'neon', 'clear', 'smoke', 'launch',
      'ntsc', 'pal', 'modded', 'untested', 'broken', 'not', 'on', 'powers', '1-chip', 'backwards', 'compatible',
      String.raw`\d+`, String.raw`\d+(gb|tb)`, String.raw`[a-z]{2,5}-?\d{2,5}[a-z]?\d*`,
    ].join('|') +
    ')$',
);
const HARDWARE_NAME = /^(console|consoles|system|ps[1-5]|psp|vita|slim|lite|xbox|playstation|gamecube|n64|snes|nes|wii|switch|genesis|dreamcast|saturn)$/;
function hardwareOnly(t: string): boolean {
  // A console named for its colors.
  if (/^(nintendo )?switch( oled| lite)? mario red (&|and) blue( edition)?$/.test(t)) return true;
  if (/^atari flashback( \d+)?( (classics|gold|portable|deluxe))?$/.test(t)) return true;
  const words = t.replace(/[^a-z0-9\- ]/g, ' ').split(/\s+/).filter((w) => w && w !== '-');
  return words.some((w) => HARDWARE_NAME.test(w)) && words.every((w) => HARDWARE_WORD.test(w));
}

// Printed matter: a guide or a magazine is never the game, even one sold with it.
const PRINT: readonly RegExp[] = [
  /\b(strategy|official|prima|players?'?|game|collector'?s|walkthrough|edition) guide\b|\bguide book\b|\bbradygames\b|\bprima games\b/,
  /\bmagazines?\b|\bgame informer\b|\bnintendo power\b.*\b(issue|vol|volume|#\s?\d)/,
];

/**
 * What a listing is, when it isn't one game: 'not-game' (merchandise, gift cards, board games, accessories, a store's
 * own page furniture) or 'lot' (several games, a console bundle), or null for an ordinary game. Read from the
 * listing's own words before the game is looked up. A game sold with its DLC ("Bundle (game + DLC)", "Bundle: DK Island")
 * stays one game, as do games named for an accessory word (Mystery Case Files, Animal Crossing: amiibo Festival).
 */
export function listingKind(text: string): ListingKind | null {
  const t = text
    .replace(/[™®©]/g, '')
    .replace(/[([](with|includes?|incl\.?)\b[^)\]]*[)\]]/gi, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (NEVER_A_GAME.some((r) => r.test(t))) return 'not-game';
  if (MERCH.test(t) && !ANY_CONSOLE.test(t)) return 'not-game';
  const dlcBundle = /\bbundle\b/.test(t) && /\b(dlc|game ?\+|season pass|expansion pass)\b|(?<!games? )\bbundle ?:/.test(t);
  if (LOT.some((r) => r.test(t))) return 'lot';
  if (!dlcBundle && MORE_LOTS.some((r) => r.test(t))) return 'lot';
  // Several games named one after another ("PS5 Games Starfield, Death Stranding 2, Helldivers").
  if (GAMES_RE.test(t) && (t.match(/,/g) ?? []).length >= 2) return 'lot';
  if (!dlcBundle && /\bbundle\b/.test(t) && (CONSOLE_START.test(t) || CONSOLE_WORDS.test(t))) return 'lot';
  // A console's own games ("Xbox 360 Games ...") at the start.
  if (/\bgames\b/.test(t) && /^(\w+ ){0,3}games\b/.test(t) && CONSOLE_START.test(t)) return 'lot';
  if (PRINT.some((r) => r.test(t))) return 'not-game';
  if (hardwareOnly(t)) return 'not-game';
  // An accessory, unless the listing also sells the game with it ("Guitar Hero World Tour Bundle Drums Guitar + Games").
  const unsold = t.replace(/\b(no|without) games?\b|\b(video )?game (cases?|guide|cartridges?|carts?|boy|cube|consoles?|storage|discs?)\b|\bvideo game\b/g, '');
  if (ACCESSORY.some((r) => r.test(t)) && !/\b(bundle|game|games)\b/.test(unsold)) return 'not-game';
  return null;
}
