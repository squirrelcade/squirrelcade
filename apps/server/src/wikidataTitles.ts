import { japaneseKey } from '@squirrelcade/core';

/** A game's Japanese title from Wikidata, before it's stored. */
export interface WikidataTitle {
  key: string;
  /** As given, in Japanese script, without a note about which work it is ("(ゲーム)"). */
  title: string;
  /** The game's names in Latin letters. Wikidata doesn't say where each was used. None when the item stands for several IGDB games: they can't say which one. */
  latin: string[];
  /** The game's item there ("Q1032292"), shared by its titles. */
  item: string;
  /** Its number on IGDB; null when the item has none, or stands for several IGDB games. */
  igdbId: number | null;
  /** The item is a series or a franchise, and not also a game. False when the answer doesn't say what it is. */
  series: boolean;
}

/** What Wikidata calls a series: of video games, of works, of compilations, or a franchise. */
const SERIES = new Set(['Q7058673', 'Q196600', 'Q63183159', 'Q141546978', 'Q7725310']);

/** What it calls a game: a video game, compilation, expansion, cancelled game, reboot, fan disc, DLC, project, paired version, edition. */
const GAMES = new Set(['Q7889', 'Q16070115', 'Q209163', 'Q61475894', 'Q111223304', 'Q5433600', 'Q1066707', 'Q64170203', 'Q116774927', 'Q116809654', 'Q60997816']);

const NOTES = /(?:\s*[(（][^()（）]*[)）])+\s*$/;

/** A note that says the name is a series', a character's, an anime's or a file type's, not the game's. */
const NOT_THE_GAME = /[(（][^()（）]*(?:シリーズ|キャラクター|アニメ|ファイル形式)[^()（）]*[)）]\s*$/;

/** A name for part of an article: "007 慰めの報酬 (ゲーム)の武器" (its weapons), "ベクタースキャン#セガ・グレムリン". */
const PART_OF_AN_ARTICLE = /[(（]ゲーム[)）]の|\S#[^\s\d]/;

interface Binding {
  g?: { value: string };
  t?: { value: string };
  /** The game's name in IGDB's addresses, one for each IGDB game the item stands for. */
  s?: { value: string };
  /** That IGDB game's number, which not all of them have. */
  n?: { value: string };
  /** What kind of thing the item is, a row for each. */
  k?: { value: string };
}

/**
 * The Japanese titles in Wikidata's answer about one console's games (SPARQL's JSON), each once per game. The answer has a
 * row for every name of a game with every IGDB game it's tied to; names without Japanese script give no title. Throws when
 * the text isn't a whole answer, so an error page, or an answer cut short, never passes for an empty one.
 */
export function readWikidataTitles(json: string): WikidataTitle[] {
  let rows: Binding[] | undefined;
  try {
    rows = (JSON.parse(json) as { results?: { bindings?: Binding[] } } | null)?.results?.bindings;
  } catch {
    // Told below, with what isn't an answer at all.
  }
  if (!Array.isArray(rows)) throw new Error("this isn't a whole answer from Wikidata");

  const games = new Map<string, { titles: Map<string, string>; latin: Set<string>; igdb: Map<string, number | null>; kinds: Set<string> }>();
  for (const { g, t, s, n, k } of rows) {
    const item = /\/(Q\d+)$/.exec(g?.value ?? '')?.[1];
    if (!item || !t) continue;
    let game = games.get(item);
    if (!game) games.set(item, (game = { titles: new Map(), latin: new Set(), igdb: new Map(), kinds: new Set() }));
    if (s) game.igdb.set(s.value, Number(n?.value) || game.igdb.get(s.value) || null);
    const kind = /\/(Q\d+)$/.exec(k?.value ?? '')?.[1];
    if (kind) game.kinds.add(kind);
    if (NOT_THE_GAME.test(t.value) || PART_OF_AN_ARTICLE.test(t.value)) continue;
    const title = t.value.replace(NOTES, '').trim();
    const key = japaneseKey(title);
    if (key) {
      if (!game.titles.has(key)) game.titles.set(key, title);
    } else if (/[a-z]/i.test(title)) game.latin.add(title);
  }

  return [...games].flatMap(([item, { titles, latin, igdb, kinds }]) => {
    const igdbId = igdb.size === 1 ? [...igdb.values()][0]! : null;
    // An item for several games: its names can't say which one either.
    const names = igdb.size > 1 ? [] : [...latin];
    const series = [...kinds].some((kind) => SERIES.has(kind)) && ![...kinds].some((kind) => GAMES.has(kind));
    return [...titles].map(([key, title]) => ({ key, title, latin: names, item, igdbId, series }));
  });
}
