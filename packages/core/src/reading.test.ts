import { describe, expect, it } from 'vitest';
import { baseTitle, gameNamed, matchKey, readingMentions, spotBeyond, spotIndex, titlesRead, withBeyond, wordsFromLines, type FoundOnPage, type PageReading, type SpotCandidate } from './index.js';

const NES = 'nintendo-entertainment-system';
const game = (title: string, platformKey = NES, day = '1988-06-01', names: string[] = []): SpotCandidate => ({ title, platformKey, day, names });
const GAMES = [
  game('Contra'),
  game('The Legend of Zelda', NES, '1987-08-22', ['Zelda']),
  game('Golgo 13: Top Secret Episode'),
  game('Rygar'),
  game('Rygar', 'sega-genesis', '1986-05-01'),
  game('Batman: The Video Game'),
  game('Batman: Return of the Joker'),
  ...['One', 'Two', 'Three', 'Four', 'Five', 'Six'].map((n) => game(`Star Quest ${n} Alpha`)),
  game('Star Quest'),
];
const index = spotIndex(GAMES, '1988-09-01');
const options = { magazine: 'Some Magazine', coverDay: '1988-09-01', linkAt: 0.85, askAt: 0.6, rules: new Map<string, string>(), listNames: 60, sameGame: (t: string) => matchKey(baseTitle(t)) };
const page = (text = '') => ({ text, words: text ? wordsFromLines([{ text, box: [10, 20, 400, 40] }] as never) : [] });
const says = (...games: (string | { name: string; printed: string })[]): PageReading => ({ reader: 'a', games: games.map((g) => (typeof g === 'string' ? { name: g } : g)) });
const titles = (r: ReturnType<typeof readingMentions>) => r.add.map((m) => `${m.title}:${m.state}`);

describe('gameNamed', () => {
  it('takes only a whole name', () => {
    expect(gameNamed('Legend of Zelda', index)?.title).toBe('The Legend of Zelda');
    expect(gameNamed('GOLGO 13', index)?.title).toBe('Golgo 13: Top Secret Episode');
    expect(gameNamed('Contra Band', index)).toBeNull();
    expect(gameNamed('Toto', index)).toBeNull();
  });

  it("prefers a well-known game's whole name to a part of a longer title", () => {
    const old = spotBeyond([game('Golgo 13', 'arcade', '1984-01-01')], 0);
    expect(gameNamed('Golgo 13', withBeyond(index, old, '1988-09-01', () => true))).toMatchObject({ title: 'Golgo 13', platformKey: 'arcade' });
  });
});

describe('readingMentions', () => {
  it("links a game's own name, asks about a series', and says which names it doesn't know", () => {
    const r = readingMentions(page(), [says('Contra', 'Star Quest', 'Batman', 'Die Hard')], [], index, options);
    expect(titles(r)).toContain('Contra:linked');
    expect(titles(r)).toContain('Star Quest:suggested');
    expect(r.add.filter((m) => m.title.startsWith('Batman')).every((m) => m.state === 'suggested')).toBe(true);
    expect(r.unknown).toContain('Die Hard');
  });

  it('takes the printed words when the name is no game known here', () => {
    expect(titles(readingMentions(page(), [says({ name: 'Contra (NES version, 1 of 2)', printed: 'CONTRA' })], [], index, options))).toEqual(['Contra:linked']);
    expect(titles(readingMentions(page(), [says({ name: 'Contra One', printed: 'CONTRA' })], [], index, options))).toEqual(['Contra:linked']);
  });

  it("asks about a part of a title, unless the issue names the game in full", () => {
    const golgo = [says('Golgo 13')];
    expect(titles(readingMentions(page(), golgo, [], index, options))).toEqual(['Golgo 13: Top Secret Episode:suggested']);
    const whole = titlesRead([says('Golgo 13: Top Secret Episode', 'Contra')], index, options.sameGame);
    expect(titles(readingMentions(page(), golgo, [], index, { ...options, whole }))).toEqual(['Golgo 13: Top Secret Episode:linked']);
    expect(titles(readingMentions(page(), [says({ name: 'Golgo 13: Top Secret Episode', printed: 'Golgo 13' })], [], index, options))).toEqual(['Golgo 13: Top Secret Episode:linked']);
  });

  it("links the version sold where the magazine is from (D320)", () => {
    const both = [game('Star Raid', NES, '1987-01-01'), game('Star Raid', 'famicom', '1988-09-01')];
    const on = (japanese: boolean, text = '') => readingMentions(page(text), [says('Star Raid')], [], spotIndex(both, '1988-09-01', undefined, japanese), options).add.map((m) => m.platformKey);
    expect(on(false)).toEqual([NES]);
    expect(on(true)).toEqual(['famicom']);
    expect(on(true, 'Also on the NES')).toEqual(['famicom']);
  });

  it("doesn't keep a scrap of a logo as the printed words", () => {
    const [m] = readingMentions(page(), [says({ name: 'Contra', printed: 'TRA' })], [], index, options).add;
    expect(m).toMatchObject({ printed: 'Contra', keys: ['contra'], state: 'linked' });
  });

  it('puts a game on a page once, and leaves a linked find alone', () => {
    const own: FoundOnPage = { platformKey: NES, title: 'Contra', printed: 'CONTRA', state: 'linked', box: [1, 2, 3, 4] };
    const r = readingMentions(page(), [says('Contra', 'CONTRA', 'Rygar', 'Rygar')], [own], index, options);
    expect(titles(r)).toEqual(['Rygar:linked']);
    expect(r.replaces).toEqual([]);
  });

  it('links an unsure find the reading is sure of, where the page has it', () => {
    const own: FoundOnPage = { platformKey: NES, title: 'Contra', printed: 'Contra', state: 'suggested', box: [1, 2, 3, 4] };
    const r = readingMentions(page(), [says('Contra')], [own], index, options);
    expect(r.replaces).toEqual([own]);
    expect(r.add[0]).toMatchObject({ state: 'linked', box: [1, 2, 3, 4] });
  });

  it("keeps the page's own question when both are unsure", () => {
    const own: FoundOnPage = { platformKey: NES, title: 'Star Quest', printed: 'Star Quest', state: 'suggested', box: null };
    expect(readingMentions(page(), [says('Star Quest')], [own], index, options)).toMatchObject({ add: [], replaces: [] });
  });

  it("follows the owner's answers, by the printed words or by the name", () => {
    const rules = (key: string, answer: string) => ({ ...options, rules: new Map([[key, answer]]) });
    expect(readingMentions(page(), [says('Contra')], [], index, rules('contra|*', 'not')).add).toEqual([]);
    expect(readingMentions(page(), [says({ name: 'Contra', printed: 'KONTRA' })], [], index, rules('contra|Some Magazine', `notgame:${NES}|Contra`)).add).toEqual([]);
    expect(readingMentions(page(), [says('Contra')], [], index, rules('contra|*', `game:${NES}|Rygar`)).add[0]).toMatchObject({ title: 'Rygar', confidence: 1 });
  });

  it("takes the version for the console the page names", () => {
    expect(readingMentions(page('Rygar (Genesis)'), [says('Rygar')], [], index, options).add[0]).toMatchObject({ platformKey: 'sega-genesis' });
    expect(readingMentions(page('Rygar (NES)'), [says('Rygar')], [], index, options).add[0]).toMatchObject({ platformKey: NES });
  });

  it("asks about a list's names, unless a second reader or the page's words have them", () => {
    const list = { ...says('Contra', 'Rygar', 'Golgo 13'), list: true };
    expect(titles(readingMentions(page(), [list], [], index, options)).every((t) => t.endsWith(':suggested'))).toBe(true);
    expect(titles(readingMentions(page(), [list, { ...says('CONTRA'), reader: 'b', list: true }], [], index, options))).toContain('Contra:linked');
    expect(titles(readingMentions(page('prices RYGAR 19.99'), [list], [], index, options))).toContain('Rygar:linked');
    expect(titles(readingMentions(page(), [says('Contra', 'Rygar', 'Golgo 13')], [], index, { ...options, listNames: 3 }))).toContain('Contra:suggested');
  });
});
