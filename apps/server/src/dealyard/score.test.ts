import { afterEach, describe, expect, it } from 'vitest';
import { seedCatalogs, setUp, testApp } from '../test-helpers.js';
import listings from './listings.json' with { type: 'json' };
import { ask, BATCH, scoreAll, scoreOne, totalsMarkdown, totalsOf, type Answer, type Listing } from './score.js';

const listing = (l: Partial<Listing> = {}): Listing => ({ store: 'www.ebay.com', title: 'Risen Xbox 360', kind: 'game', consoles: ['xbox-360'], game: 'Risen', ...l });
const answer = (a: Partial<Answer> = {}): Answer => ({ title: 'Risen', platformKey: 'xbox-360', answer: 'own', sure: 'sure', kind: null, match: { title: 'Risen' }, drawer: null, ...a });

describe('scoring one answer', () => {
  it('is right when the game and the console are', () => {
    expect(scoreOne(listing(), answer())).toEqual({ outcome: 'right', reason: null, read: 'Risen' });
  });

  it('is sure but wrong on another game, another console, or a game that is not one', () => {
    expect(scoreOne(listing(), answer({ match: { title: 'Gothic' } }))).toMatchObject({ outcome: 'wrong', reason: 'game' });
    expect(scoreOne(listing(), answer({ platformKey: 'xbox' }))).toMatchObject({ outcome: 'wrong', reason: 'console' });
    expect(scoreOne(listing({ kind: 'not-game', game: undefined, consoles: undefined }), answer())).toMatchObject({ outcome: 'wrong', reason: 'kind' });
    expect(scoreOne(listing(), answer({ kind: 'not-game' }))).toMatchObject({ outcome: 'wrong', reason: 'kind' });
  });

  it('is not sure when the badge is grey, and says whether it read the listing right', () => {
    expect(scoreOne(listing(), answer({ sure: 'maybe' }))).toMatchObject({ outcome: 'not-sure', reason: null });
    expect(scoreOne(listing(), answer({ sure: 'maybe', match: { title: 'Gothic' } }))).toMatchObject({ outcome: 'not-sure', reason: 'game' });
  });

  it("doesn't take the near game shown on a need for what the listing was read as", () => {
    const need = answer({ answer: 'need', match: { title: 'Risen 2: Dark Waters' }, drawer: { title: 'Risen' } });
    expect(scoreOne(listing(), need)).toMatchObject({ outcome: 'right', read: 'Risen' });
  });

  it("wants a grey badge on a listing that doesn't say which game it is", () => {
    expect(scoreOne(listing({ vague: true }), answer())).toMatchObject({ outcome: 'wrong', reason: 'vague' });
    expect(scoreOne(listing({ vague: true }), answer({ sure: 'maybe' }))).toMatchObject({ outcome: 'right' });
  });

  it('takes the other names and the other kind a listing allows', () => {
    expect(scoreOne(listing({ names: ['Gothic'] }), answer({ match: { title: 'Gothic' } })).outcome).toBe('right');
    expect(scoreOne(listing({ also: 'lot' }), answer({ kind: 'lot' })).outcome).toBe('right');
  });
});

describe('the totals', () => {
  it('add up, with the old measure alongside', () => {
    const rows = scoreAll([listing(), listing(), listing()], [answer(), answer({ sure: 'maybe' }), answer({ platformKey: 'xbox' })]);
    expect(totalsOf(rows)).toEqual({ n: 3, right: 1, notSure: 1, wrong: 1, notSureButRight: 1, settled: 2 });
  });

  it("keep the owner's own corrections apart, and name no listing", () => {
    const md = totalsMarkdown(scoreAll([listing(), listing()], [answer(), answer({ corrected: true })]));
    expect(md).toContain('| **All** | 1 |');
    expect(md).toContain('Corrected by the owner');
    expect(md).not.toContain('Risen');
  });

  it('refuse a run that is missing answers', () => {
    expect(() => scoreAll([listing()], [])).toThrow('1 listings but 0 answers');
  });
});

describe('the listings', () => {
  it('each have a full answer, and none twice', () => {
    const all = listings as Listing[];
    expect(new Set(all.map((l) => `${l.store}|${l.title}|${l.hint ?? ''}`)).size).toBe(all.length);
    for (const l of all) {
      expect(['game', 'not-game', 'lot'], l.title).toContain(l.kind);
      if (l.kind === 'game' && !l.vague) {
        expect(l.game, l.title).toBeTruthy();
        expect(l.consoles?.length, l.title).toBeGreaterThan(0);
      }
    }
  });
});

describe('asking', () => {
  let g: Awaited<ReturnType<typeof testApp>> | undefined;
  afterEach(async () => {
    await g?.cleanup();
    g = undefined;
  });

  it('goes a store and a batch at a time, and keeps the order', async () => {
    const many = Array.from({ length: BATCH + 5 }, (_, i) => listing({ title: `Game ${i}`, store: i % 9 ? 'a.com' : 'b.com' }));
    const sizes: number[] = [];
    const got = await ask(many, async (body) => {
      const b = body as { store: string; items: { title: string }[]; nolog: boolean };
      expect(b.nolog).toBe(true);
      sizes.push(b.items.length);
      return { results: b.items.map((x) => answer({ title: x.title })) };
    });
    expect(got.map((a) => a.title)).toEqual(many.map((l) => l.title));
    expect(Math.max(...sizes)).toBeLessThanOrEqual(BATCH);
    await expect(ask(many, async () => ({ results: [] }))).rejects.toThrow('Deal check gave 0 answers');
  });

  it("reads the real Deal check's answers", async () => {
    g = await testApp();
    const cookies = await setUp(g);
    seedCatalogs(g, { owned: [['1', 'Risen', 'Xbox 360']], catalogs: { 'xbox-360': ['Risen', 'Gothic 3'] } });
    const app = g.app;
    const set = [listing({ title: 'Risen - Xbox 360' }), listing({ title: 'Risen', hint: 'Xbox 360' })];
    const answers = await ask(set, async (payload) => (await app.inject({ method: 'POST', url: '/api/v1/deal-check', cookies, payload: payload as object })).json());
    expect(totalsOf(scoreAll(set, answers))).toMatchObject({ n: 2, right: 2 });
  });
});
