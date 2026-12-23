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
}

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

  const games = new Map<string, { titles: Map<string, string>; latin: Set<string>; igdb: Map<string, number | null> }>();
  for (const { g, t, s, n } of rows) {
    const item = /\/(Q\d+)$/.exec(g?.value ?? '')?.[1];
    if (!item || !t) continue;
    let game = games.get(item);
    if (!game) games.set(item, (game = { titles: new Map(), latin: new Set(), igdb: new Map() }));
    if (s) game.igdb.set(s.value, Number(n?.value) || game.igdb.get(s.value) || null);
    if (NOT_THE_GAME.test(t.value) || PART_OF_AN_ARTICLE.test(t.value)) continue;
    const title = t.value.replace(NOTES, '').trim();
    const key = japaneseKey(title);
    if (key) {
      if (!game.titles.has(key)) game.titles.set(key, title);
    } else if (/[a-z]/i.test(title)) game.latin.add(title);
  }

  return [...games].flatMap(([item, { titles, latin, igdb }]) => {
    const igdbId = igdb.size === 1 ? [...igdb.values()][0]! : null;
    // An item for several games: its names can't say which one either.
    const names = igdb.size > 1 ? [] : [...latin];
    return [...titles].map(([key, title]) => ({ key, title, latin: names, item, igdbId }));
  });
}
