import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { igdbGames, platforms } from './db/schema.js';
import type { FetchLike } from './igdb.js';
import { seedCatalogs, setUp, testApp, type TestApp } from './test-helpers.js';

let g: TestApp;
afterEach(async () => {
  await g?.cleanup();
});

const row = (year: number, title: string, link = title) => `|-\n| ${year} || ''[[${link}|${title}]]''\n`;
/** Shaped like the article, with enough made-up winners to be taken for it. */
const article = (extra: string) =>
  `===The Game Awards===\n{| class="wikitable"\n! Year !! Game\n${Array.from({ length: 50 }, (_, i) => row(1970 + i, `Filler ${i}`)).join('')}${extra}|}\n`;
const WINNERS = article(row(2018, 'Moon Quest', 'Moon Quest (2018 video game)') + row(2011, 'Sun Quest'));

const TOP100 = {
  version: 'test',
  platforms: [
    { platform: 'ps3', name: 'PlayStation 3', list: [{ rank: 1, title: 'Star Hopper', alt: ['Hoshi Hopper'], year: 2008 }, { rank: 2, title: 'Sun Quest', alt: [], year: 2011 }] },
    { platform: 'wii', name: 'Wii', list: [{ rank: 1, title: 'Star Hopper', alt: [], year: 2008 }] },
  ],
};

let text = WINNERS;
const wikipedia: FetchLike = async () => Response.json({ parse: { title: 'List of Game of the Year awards', revid: 1, wikitext: text, properties: [] } });

async function start() {
  text = WINNERS;
  g = await testApp({ top100Data: TOP100, wikipediaFetch: wikipedia });
  await setUp(g);
  seedCatalogs(g, {
    owned: [['1', 'Owned Game', 'Playstation 3'], ['2', 'Other Game', 'Wii']],
    catalogs: {
      'playstation-3': ['Owned Game', 'Hoshi Hopper', 'Sun Quest', 'Moon Quest'],
      wii: ['Other Game', 'Star Hopper', 'Moon Quest', 'Sun Quest'],
    },
  });
  const add = (key: string, igdbId: number, name: string, released: string) => {
    const platformId = g.db.select({ id: platforms.id }).from(platforms).where(eq(platforms.key, key)).get()!.id;
    g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [], coverId: null, genres: [], themes: [], perspectives: [], franchise: null, japanese: null, released, gameType: null }) }).run();
  };
  // Two games called Moon Quest, and Sun Quest with a much later port.
  add('playstation-3', 1, 'Moon Quest', '2007-01-01');
  add('wii', 2, 'Moon Quest', '2018-01-01');
  add('playstation-3', 3, 'Sun Quest', '2011-01-01');
  add('wii', 3, 'Sun Quest', '2020-01-01');
}

const labels = (key: string, title: string) =>
  (g.wishlist.compute().all.get(`${key}|${title.toLowerCase()}`)?.components ?? []).map((c) => c.label).filter((l) => /^(Top 100|Game of the year)/.test(l));

describe('acorns for the Top 100 and games of the year', () => {
  it('go only to games of the consoles collected for, by any of their names', async () => {
    await start();
    expect(labels('playstation-3', 'Hoshi Hopper')).toEqual([]);
    g.settings.update({ 'wishlist.top100Points': [{ max: 1, points: 9 }], 'wishlist.collectingFor': ['playstation-3'] });
    expect(labels('playstation-3', 'Hoshi Hopper')).toEqual(['Top 100: number 1']);
    // Second place is past the last line; the Wii isn't collected for.
    expect(labels('playstation-3', 'Sun Quest')).toEqual([]);
    expect(labels('wii', 'Star Hopper')).toEqual([]);
    // None ticked: the consoles learned from recent additions.
    g.settings.update({ 'wishlist.collectingFor': [], 'wishlist.learnMinGames': 1 });
    expect(labels('wii', 'Star Hopper')).toEqual(['Top 100: number 1']);
    g.settings.update({ 'wishlist.learnMinGames': 5 });
    expect(labels('wii', 'Star Hopper')).toEqual([]);
    // Without Roots there are no lists.
    g.settings.update({ 'wishlist.collectingFor': ['wii'] });
    expect(labels('wii', 'Star Hopper')).toEqual(['Top 100: number 1']);
    g.settings.update({ 'features.history': false });
    expect(labels('wii', 'Star Hopper')).toEqual([]);
  });

  it("reads the winners in the background and keeps them, telling a later port from another game of the name", async () => {
    await start();
    g.settings.update({ 'wishlist.gotyPoints': 7, 'wishlist.collectingFor': ['playstation-3', 'wii'] });
    await g.tasks.runNow('goty-read');
    expect(labels('wii', 'Moon Quest')).toEqual(['Game of the year: The Game Awards 2018']);
    expect(labels('playstation-3', 'Moon Quest')).toEqual([]);
    expect(labels('playstation-3', 'Sun Quest')).toEqual(['Game of the year: The Game Awards 2011']);
    expect(labels('wii', 'Sun Quest')).toEqual(['Game of the year: The Game Awards 2011']);

    // An article that can't be read any more changes nothing, and neither does a restart.
    text = 'Rewritten';
    await g.tasks.runNow('goty-read');
    await g.restart();
    expect(labels('wii', 'Moon Quest')).toEqual(['Game of the year: The Game Awards 2018']);
  });
});
