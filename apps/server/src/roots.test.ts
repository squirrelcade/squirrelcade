import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { ROOTS_READER_VERSION } from '@squirrelcade/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogEntries, gameArticleLinks, gameArticles } from './db/schema.js';
import { seedCatalogs, setUp, testApp, type TestApp } from './test-helpers.js';

const metroid = readFileSync(new URL('../../../packages/core/src/fixtures/wikipedia/super-metroid.wikitext', import.meta.url), 'utf8');

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

/** Wikipedia, standing in: Super Metroid's article, a search, revisions, and a best-selling list. */
function wikipedia(asked: string[]) {
  return async (url: string) => {
    const q = new URL(url).searchParams;
    asked.push(q.get('page') ?? q.get('srsearch') ?? q.get('titles') ?? q.get('action') ?? '');
    if (q.get('action') === 'parse' && q.get('page') === 'Super Metroid') return json({ parse: { title: 'Super Metroid', revid: 1381652227, wikitext: metroid, properties: { wikibase_item: 'Q1194825' } } });
    if (q.get('action') === 'parse' && q.get('page') === 'List of best-selling Super Nintendo Entertainment System video games') {
      return json({ parse: { title: q.get('page'), revid: 1, wikitext: '{| class="wikitable sortable"\n!scope="col" | Game\n|-\n| [[Super Mario World]]\n|-\n| [[Super Metroid]]\n|}', properties: {} } });
    }
    if (q.get('action') === 'parse') return json({ error: { code: 'missingtitle', info: "The page you specified doesn't exist." } });
    if (q.get('list') === 'search') return json({ query: { search: q.get('srsearch')?.includes('Mystery Quest') ? [] : [{ title: 'Super Metroid' }] } });
    if (q.get('prop') === 'revisions') return json({ query: { pages: [{ title: 'Super Metroid', revisions: [{ revid: 1381652227 }] }] } });
    return json({});
  };
}

/** Wikidata, standing in: the game's MobyGames identifier and an award, the award's name, MobyGames' link format. */
async function wikidata(url: string) {
  const ids = (new URL(url).searchParams.get('ids') ?? '').split('|');
  const claim = (value: unknown, year?: string) => ({ mainsnak: { datavalue: { value } }, ...(year ? { qualifiers: { P585: [{ datavalue: { value: { time: `+${year}-00-00T00:00:00Z` } } }] } } : {}) });
  const entities: Record<string, unknown> = {};
  for (const id of ids) {
    if (id === 'Q1194825') entities[id] = { id, labels: { en: { value: 'Super Metroid' } }, claims: { P11688: [claim('super-metroid')], P166: [claim({ id: 'Q900' }, '1994')] } };
    else if (id === 'Q900') entities[id] = { id, labels: { en: { value: 'Game of the Year award of a magazine' } }, claims: {} };
    else if (id === 'P11688') entities[id] = { id, claims: { P1630: [claim('https://www.mobygames.com/game/$1/')] } };
    else entities[id] = { id, missing: '' };
  }
  return json({ entities });
}

let g: TestApp;
afterEach(async () => {
  await g.cleanup();
});

const roots = async (cookies: Record<string, string>, title: string) => (await g.app.inject({ url: `/api/v1/game/roots?platform=super-nintendo&title=${encodeURIComponent(title)}`, cookies })).json();

describe('Roots (D165)', () => {
  it("reads a game's article for its page: reviews of the time with issue and page, its sources, what it came from, its sites and awards", async () => {
    const asked: string[] = [];
    g = await testApp({ wikipediaFetch: wikipedia(asked), wikidataFetch: wikidata });
    const cookies = await setUp(g);
    seedCatalogs(g, {
      owned: ['Super Metroid', 'F-Zero', 'Pilotwings', 'Mario Paint', 'Star Fox', 'Stunt Race FX'].map((t, i): [string, string, string] => [String(i + 1), t, 'Super Nintendo']),
      catalogs: {
        'super-nintendo': [{ title: 'Super Metroid', evidence: 'list', releaseDate: '1994-04-18', wikiArticle: 'Super Metroid' }, 'F-Zero'],
        'nintendo-entertainment-system': ['Metroid'],
        playstation: ['Castlevania: Symphony of the Night'],
      },
    });
    const r = await roots(cookies, 'Super Metroid');
    expect(r).toMatchObject({ status: 'ready', article: { title: 'Super Metroid' }, firstRelease: '1994-03-19', months: 18 });
    expect(r.time.reviews.find((x: { outlet: string }) => x.outlet === 'Electronic Gaming Monthly')).toMatchObject({ score: '9/10, 9/10, 9/10, 9/10', issue: '6', page: '28', date: '1994-06', print: true });
    expect(r.time.magazines.length).toBeGreaterThan(10);
    // The games it names, found in the catalogs; the rest (magazines, the game itself) left out.
    expect(r.cameFrom).toEqual([expect.objectContaining({ title: 'Metroid', platformKey: 'nintendo-entertainment-system', owned: false, missing: true })]);
    expect(r.ledTo.map((m: { title: string }) => m.title)).toContain('Castlevania: Symphony of the Night');
    expect(r.sites).toEqual([
      { name: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Super_Metroid' },
      { name: 'MobyGames', url: 'https://www.mobygames.com/game/super-metroid/' },
    ]);
    expect(r.awards).toEqual([{ name: 'Game of the Year award of a magazine', year: '1994' }]);
    // Read once: opening it again asks Wikipedia nothing.
    const before = asked.length;
    await roots(cookies, 'Super Metroid');
    expect(asked.length).toBe(before);

    // What's missing (D221): the print magazines the review tables of the games you have cite, and the issues.
    const cited = await g.roots.citedMagazines();
    const egm = cited.find((c) => c.name === 'Electronic Gaming Monthly');
    expect(egm).toMatchObject({ games: 1, otherLanguage: 0, examples: ['Super Metroid'] });
    expect(egm!.issues).toMatchObject({ '#6': 1, '1994-06': 1 });
    expect(cited.every((c) => c.games >= 1 && !/\[\[|''/.test(c.name))).toBe(true);

    // The header: the award as a star, and its best-selling place once the night's reading has the list.
    await g.roots.readBestSelling('super-nintendo');
    const game = (await g.app.inject({ url: `/api/v1/game?platform=super-nintendo&title=${encodeURIComponent('Super Metroid')}`, cookies })).json();
    expect(game.stars.map((s: { label: string }) => s.label)).toEqual(expect.arrayContaining(['#2 best-selling', 'Game of the Year 1994']));

    // A game the catalogs don't link: looked up on Wikipedia once, and remembered (none found here).
    expect((await roots(cookies, 'Mystery Quest')).status).toBe('none');
    const searches = asked.filter((a) => a.includes('Mystery Quest')).length;
    await roots(cookies, 'Mystery Quest');
    expect(asked.filter((a) => a.includes('Mystery Quest')).length).toBe(searches);

    // Off (Settings > Roots), nothing is read.
    g.settings.update({ 'roots.read': false });
    expect((await roots(cookies, 'F-Zero')).status).toBe('off');
    expect(g.db.select().from(catalogEntries).where(eq(catalogEntries.title, 'Super Metroid')).get()?.wikiArticle).toBe('Super Metroid');
  });

  it("shows an older reader's reading at once and reads it again behind the page, not on every opening when that fails", async () => {
    const asked: string[] = [];
    let down = false;
    let release = () => {};
    g = await testApp({
      wikipediaFetch: wikipedia(asked),
      wikidataFetch: async (url: string) => {
        if (!down) return wikidata(url);
        await new Promise<void>((r) => (release = r));
        return new Response('', { status: 404 });
      },
    });
    const cookies = await setUp(g);
    seedCatalogs(g, {
      owned: [['1', 'Super Metroid', 'Super Nintendo']],
      catalogs: { 'super-nintendo': [{ title: 'Super Metroid', evidence: 'list', wikiArticle: 'Super Metroid' }] },
    });
    await roots(cookies, 'Super Metroid');
    const row = () => g.db.select().from(gameArticles).where(eq(gameArticles.article, 'Super Metroid')).get()!;
    const age = () => g.db.update(gameArticles).set({ readerVersion: 1 }).where(eq(gameArticles.article, 'Super Metroid')).run();
    const reads = () => asked.filter((a) => a === 'Super Metroid').length;

    // Wikidata hangs: the page still answers, and only one new read is under way.
    age();
    down = true;
    const before = reads();
    expect((await roots(cookies, 'Super Metroid')).status).toBe('ready');
    expect((await roots(cookies, 'Super Metroid')).status).toBe('ready');
    await vi.waitFor(() => expect(reads()).toBe(before + 1));
    // It fails: the older reading stays, and opening the page again doesn't try again right away.
    release();
    await g.roots.readingBehind();
    expect((await roots(cookies, 'Super Metroid')).status).toBe('ready');
    await g.roots.readingBehind();
    expect(reads()).toBe(before + 1);
    expect(row().readerVersion).toBe(1);

    // Later, with Wikidata back, the new reading takes its place.
    down = false;
    const now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now + 11 * 60_000);
    await roots(cookies, 'Super Metroid');
    await g.roots.readingBehind();
    vi.restoreAllMocks();
    expect(row().readerVersion).toBe(ROOTS_READER_VERSION);
    expect((await roots(cookies, 'Super Metroid')).status).toBe('ready');
  });

  it('says a game is unread while Wikipedia is busy, remembers nothing of it, and reads it the next time', async () => {
    const asked: string[] = [];
    let busy = true;
    g = await testApp({
      wikipediaFetch: async (url: string) => (busy ? json({ error: { code: 'cirrussearch-too-busy-error', info: 'Search is currently too busy. Please try again later.' } }) : wikipedia(asked)(url)),
      wikidataFetch: wikidata,
    });
    const cookies = await setUp(g);
    seedCatalogs(g, {
      owned: [['1', 'Super Metroid', 'Super Nintendo']],
      catalogs: { 'super-nintendo': [{ title: 'F-Zero', evidence: 'list', wikiArticle: 'Super Metroid' }, { title: 'Pilotwings', evidence: 'list', wikiArticle: 'No Such Page' }] },
    });
    const open = (title: string) => g.app.inject({ url: `/api/v1/game/roots?platform=super-nintendo&title=${encodeURIComponent(title)}`, cookies });

    // Looked up by its title: the search is refused, and that's no "none".
    const searched = await open('Super Metroid');
    expect(searched.statusCode).toBe(200);
    expect(searched.json()).toMatchObject({ status: 'unread', article: null, readAt: null });
    expect(g.db.select().from(gameArticleLinks).all()).toEqual([]);
    // Linked by its catalog: the article itself can't be read.
    expect((await open('F-Zero')).json().status).toBe('unread');
    expect((await open('Pilotwings')).json().status).toBe('unread');

    // Wikipedia answers again: both are read, and one with no such page is none.
    busy = false;
    expect((await open('Super Metroid')).json().status).toBe('ready');
    expect((await open('F-Zero')).json().status).toBe('ready');
    expect((await open('Pilotwings')).json().status).toBe('none');

    // Busy again: what was read still shows.
    busy = true;
    expect((await open('Super Metroid')).json().status).toBe('ready');
    expect((await open('Pilotwings')).json().status).toBe('none');
  });
});
