import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DealCheckAnswer } from './dealCheck.js';
import { ebayDescription, expandAlias, htmlText, judgeLot, parseLot, splitGames, splitLot, type LotGame } from './dealLot.js';
import { seedCatalogs, setUp, testApp, type TestApp } from './test-helpers.js';

const titles = (input: Parameters<typeof splitLot>[0]) => splitLot(input).items.map((i) => `${i.title} | ${i.platform ?? '-'}`);

describe('splitGames', () => {
  it('gives a bare number the series before it', () => {
    expect(splitGames('Uncharted 1 Drakes Fortune, 2, & 3')).toEqual(['Uncharted 1 Drakes Fortune', 'Uncharted 2', 'Uncharted 3']);
    expect(splitGames('Halo 3 / Gears of War + Fable II')).toEqual(['Halo 3', 'Gears of War', 'Fable II']);
  });
});

describe('expandAlias', () => {
  it("reads a seller's shorthand", () => {
    expect(expandAlias('P4U')).toBe('Persona 4 Arena');
    expect(expandAlias('P4U2')).toBe('Persona 4 Arena Ultimax');
    expect(expandAlias('GTA IV')).toBe('Grand Theft Auto IV');
    expect(expandAlias('Halo 3')).toBe('Halo 3');
  });
});

describe('splitLot', () => {
  it("reads the games out of a lot's title", () => {
    expect(titles({ title: 'Uncharted 1 Drakes Fortune, 2, & 3 PS3 Lot Tested' })).toEqual([
      'Uncharted 1 Drakes Fortune | PlayStation 3',
      'Uncharted 2 | PlayStation 3',
      'Uncharted 3 | PlayStation 3',
    ]);
  });
  it('finds no game in a title that only lists consoles', () => {
    expect(titles({ title: 'Mixed Video Game Lot 34 PC PS3 PS2 PS1 XBOX 1 360 Wii Nintendo DS N64 Atari 5200' })).toEqual([]);
  });
  it('reads shorthand in a Japanese lot', () => {
    expect(titles({ title: 'P4U & P4U2 PS3 Japan Lot' })).toEqual(['Persona 4 Arena | PlayStation 3', 'Persona 4 Arena Ultimax | PlayStation 3']);
  });
  it("prefers the description's list, with its consoles' headings, and skips lines about the sale", () => {
    const description = [
      'Lot of 6 games, all tested and working.',
      'PS2:',
      '1. Kingdom Hearts II',
      '2. Shadow of the Colossus',
      'Xbox 360: Halo 3, Gears of War',
      'GameCube',
      '- Pikmin 2',
      'Ships fast with tracking!',
    ].join('\n');
    expect(titles({ title: 'Mixed video game lot PS2 Xbox 360 GameCube', description })).toEqual([
      'Kingdom Hearts II | PlayStation 2',
      'Shadow of the Colossus | PlayStation 2',
      'Halo 3 | Xbox 360',
      'Gears of War | Xbox 360',
      'Pikmin 2 | Nintendo GameCube',
    ]);
  });
  it('reads the item specifics', () => {
    expect(titles({ title: 'PS4 game bundle', specifics: { 'Game Name': 'Bloodborne, Persona 5 Royal', Platform: 'Sony PlayStation 4' } })).toEqual([
      'Bloodborne | PlayStation 4',
      'Persona 5 Royal | PlayStation 4',
    ]);
  });
  it('keeps at most 50 games and says how many it left out', () => {
    const description = Array.from({ length: 60 }, (_, i) => `${i + 1}. Game Number ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`).join('\n');
    const { items, leftOut } = splitLot({ title: 'Huge PS2 lot', description });
    expect(items).toHaveLength(50);
    expect(leftOut).toBe(10);
  });
});

const answer = (over: Partial<DealCheckAnswer>): DealCheckAnswer =>
  ({ listing: '', title: '', platformKey: null, platform: null, answer: 'need', sure: 'sure', why: '', match: null, ownedOn: [], valueCents: null, wishlist: null, flags: [], priceChartingUrl: '', chest: 'none', onTheWay: null, marks: [], drawer: null, preference: null, corrected: null, kind: null, known: true, ...over }) as DealCheckAnswer;
const game = (over: Partial<DealCheckAnswer>): LotGame => ({ words: over.title ?? 'x', from: 'title', answer: answer(over) });

describe('judgeLot', () => {
  it('skips a lot of games you have', () => {
    const v = judgeLot([game({ answer: 'own', chest: 'own', valueCents: 800 }), game({ answer: 'own', chest: 'own', valueCents: 1200 })], 1500, 500);
    expect(v.verdict).toBe('skip');
    expect(v.dupeValueCents).toBe(2000);
  });
  it('is worth a look when each new game is within the limit', () => {
    const v = judgeLot([game({}), game({}), game({ answer: 'own', chest: 'own' })], 1309, 700);
    expect(v).toMatchObject({ verdict: 'worth-a-look', newGames: 2, dupes: 1, perNewGameCents: 655 });
  });
  it('is a maybe past the limit, worth a look with a wishlist game in it', () => {
    expect(judgeLot([game({}), game({})], 1500, 500).verdict).toBe('maybe');
    expect(judgeLot([game({ wishlist: { acorns: 60, priority: 'high', rank: 3, platform: 'PS3' } }), game({})], 1500, 500).verdict).toBe('worth-a-look');
    expect(judgeLot([game({}), game({})], 5000, 500).verdict).toBe('skip');
  });
  it("is a maybe when it couldn't read the games", () => {
    expect(judgeLot([], 1000, 500).verdict).toBe('maybe');
  });
});

describe('parseLot', () => {
  it('needs a title', () => {
    expect(parseLot({})).toBeNull();
    expect(parseLot({ title: ' x ', priceCents: -1, shippingCents: 99 })).toMatchObject({ title: 'x', priceCents: null, shippingCents: 99 });
  });
});

describe('htmlText', () => {
  it('keeps one line per block and drops scripts', () => {
    expect(htmlText('<script>var x="Halo";</script><p>Halo 3</p><div>Gears&nbsp;of&nbsp;War<br>Fable &amp; more</div>')).toBe('Halo 3\nGears of War\nFable & more');
  });
});

describe('ebayDescription', () => {
  const page = (body: string, ok = true) => (async () => new Response(body, { status: ok ? 200 : 404 })) as unknown as typeof fetch;
  it('reads the description page as text', async () => {
    expect(await ebayDescription('287777398375', page('<ul><li>Halo 3</li><li>Fable II</li></ul>'))).toBe('Halo 3\nFable II');
  });
  it('gives null for a bad id, a failed page or an empty one', async () => {
    expect(await ebayDescription('abc', page('<p>x</p>'))).toBeNull();
    expect(await ebayDescription('287777398375', page('nope', false))).toBeNull();
    expect(await ebayDescription('287777398375', page('<p> </p>'))).toBeNull();
    expect(await ebayDescription('287777398375', (async () => { throw new Error('down'); }) as unknown as typeof fetch)).toBeNull();
  });
});

describe('POST /api/v1/deal-check/lot', () => {
  let g: TestApp;
  let cookies: Record<string, string>;
  beforeEach(async () => {
    g = await testApp();
    cookies = await setUp(g);
    seedCatalogs(g, { owned: [['1', 'Halo 3', 'Xbox 360']], catalogs: { 'xbox-360': ['Halo 3', 'Halo Reach', 'Gears of War'] } });
  });
  afterEach(async () => {
    await g.cleanup();
  });
  it('answers each game and judges the lot', async () => {
    const res = await g.app.inject({ method: 'POST', url: '/api/v1/deal-check/lot', cookies, payload: { title: 'Xbox 360 lot Halo 3, Halo Reach, Gears of War', priceCents: 600, shippingCents: 400 } });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.games.map((x: LotGame) => [x.answer.title, x.answer.answer])).toEqual([
      ['Halo 3', 'own'],
      ['Halo Reach', 'need'],
      ['Gears of War', 'need'],
    ]);
    expect(body.verdict).toMatchObject({ verdict: 'worth-a-look', newGames: 2, dupes: 1, perNewGameCents: 500 });
    expect(body.prompt).toContain('Halo Reach');
  });
  it('refuses a body without a title', async () => {
    const res = await g.app.inject({ method: 'POST', url: '/api/v1/deal-check/lot', cookies, payload: {} });
    expect(res.statusCode).toBe(400);
  });
});
