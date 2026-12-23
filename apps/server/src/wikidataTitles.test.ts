import { describe, expect, it } from 'vitest';
import { readWikidataTitles } from './wikidataTitles.js';

/** A row as Wikidata sends it: the game's item, one of its names, and an IGDB game it's tied to. */
const row = (item: string, name: string, slug?: string, igdb?: string) => ({
  g: { type: 'uri', value: `http://www.wikidata.org/entity/${item}` },
  t: { 'xml:lang': 'ja', type: 'literal', value: name },
  ...(slug && { s: { type: 'literal', value: slug } }),
  ...(igdb && { n: { type: 'literal', value: igdb } }),
});
const answer = (...bindings: object[]) => JSON.stringify({ head: { vars: ['g', 't', 'n', 's'] }, results: { bindings } });

describe("Wikidata's Japanese titles", () => {
  it('reads each game once per title, with its IGDB number', () => {
    const titles = readWikidataTitles(
      answer(
        // Two titles and a Latin name; the first title comes twice, once with a note.
        row('Q1', 'どんぐり物語', 'acorn-tale', '101'),
        row('Q1', 'どんぐり物語 (ゲーム)', 'acorn-tale', '101'),
        row('Q1', 'どんぐり物語（2001年のゲーム）', 'acorn-tale', '101'),
        row('Q1', 'リスの冒険', 'acorn-tale', '101'),
        row('Q1', 'Acorn Tale', 'acorn-tale', '101'),
        // Names of something else: a character, the series, a part of the article.
        row('Q1', 'どんぐり (ゲームキャラクター)', 'acorn-tale', '101'),
        row('Q1', 'どんぐりシリーズ (ゲームシリーズ)', 'acorn-tale', '101'),
        row('Q1', 'どんぐり物語 (ゲーム)の武器', 'acorn-tale', '101'),
        row('Q1', '木の実#どんぐり', 'acorn-tale', '101'),
        // Two IGDB games, so no telling which; brackets inside a title are part of it.
        row('Q2', '森(もり)の王者', 'forest-king', '201'),
        row('Q2', '森(もり)の王者', 'forest-king--1', '202'),
        row('Q2', 'Forest King', 'forest-king', '201'),
        // No number there, and none on IGDB at all.
        row('Q3', '#栗ひろい', 'chestnuts'),
        row('Q4', '冬の巣'),
        // Only a Latin name.
        row('Q5', 'NUTS', 'nuts', '501'),
      ),
    );
    expect(titles.map(({ item, title, latin, igdbId }) => [item, title, latin, igdbId])).toEqual([
      ['Q1', 'どんぐり物語', ['Acorn Tale'], 101],
      ['Q1', 'リスの冒険', ['Acorn Tale'], 101],
      ['Q2', '森(もり)の王者', [], null],
      ['Q3', '#栗ひろい', [], null],
      ['Q4', '冬の巣', [], null],
    ]);

    expect(readWikidataTitles(answer())).toEqual([]);
    for (const broken of ['<html>Too many requests</html>', answer(row('Q1', 'どんぐり物語')).slice(0, -9), '{}', 'null']) {
      expect(() => readWikidataTitles(broken)).toThrow("isn't a whole answer");
    }
  });

  it('marks a series that is not also a game, and nothing when the kind is not given', () => {
    const kind = (item: string, name: string, k: string) => ({ ...row(item, name), k: { type: 'uri', value: `http://www.wikidata.org/entity/${k}` } });
    const titles = readWikidataTitles(
      answer(
        kind('Q1', 'どんぐりシリーズ', 'Q7058673'),
        // A series and a game, a row for each.
        kind('Q2', '森の王者', 'Q196600'),
        kind('Q2', '森の王者', 'Q7889'),
        kind('Q3', '栗ひろい', 'Q7889'),
        // A kind that's neither, and none at all.
        kind('Q4', '冬の巣', 'Q5'),
        row('Q5', '春の巣'),
      ),
    );
    expect(titles.map(({ item, series }) => [item, series])).toEqual([
      ['Q1', true],
      ['Q2', false],
      ['Q3', false],
      ['Q4', false],
      ['Q5', false],
    ]);
  });
});
