import { findJapaneseTitles, japaneseIndex, japaneseKey, KNOWN_PLATFORMS, printedKey, regionalConsole } from '@squirrelcade/core';
import { eq } from 'drizzle-orm';
import { pino } from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { igdbGames, japaneseTitles, japaneseTitleSync, otherReleases, platforms } from './db/schema.js';
import { japaneseMentions, japaneseTitlesIn, japaneseTitlesOn, JapaneseTitleService, type JapaneseTitle, type PageMention, type WindowTitle, MAME_LISTS, MAME_VERSION, mergeMentions, otherSpellings, readMameList } from './japaneseTitles.js';
import { testApp, type TestApp } from './test-helpers.js';
import { WIKIDATA_CONSOLES } from './wikidataConsoles.js';

/** A made-up list in the shape of MAME's. */
const list = (entries: string): string => `<?xml version="1.0"?>
<!DOCTYPE softwarelist SYSTEM "softwarelist.dtd">
<!--
license:CC0-1.0
-->
<softwarelist name="made_up" description="A made-up list">
${entries}
</softwarelist>
`;
const entry = (name: string, description: string, titles: string[], parent = ''): string => `	<software name="${name}"${parent && ` cloneof="${parent}"`}>
		<description>${description}</description>
		<year>1994</year>
		<publisher>Nobody</publisher>
${titles.map((t) => `		<info name="alt_title" value="${t}" />`).join('\n')}
		<part name="cart" interface="made_up_cart"/>
	</software>`;

/** Every console gets the same made-up list, which holds this many titles. */
const EACH = 4;
const CONSOLES = MAME_LISTS.length;
const DOWNLOADS = MAME_LISTS.flatMap((c) => c.lists).length;

const LIST = list(
  [
    entry('ringo', 'Ringo Quest (Japan)', ['りんごクエスト']),
    entry('ringo1', 'Ringo Quest (Japan, rev. A)', ['りんごクエスト (Box)'], 'ringo'),
    entry('kaze', 'Wind &amp; Rain (Europe, USA) ~ Kaze to Ame (Japan)', ['Wind &amp; Rain ~ 風&amp;雨のものがたり (Box)', '風の章']),
    entry('kaze2', 'Kaze no Shou (Japan)', ['風の章']),
    entry('plain', 'Plain Game (USA)', ['Plain Game Deluxe']),
    entry('none', 'No Other Title (USA)', []),
    `<!-- ${entry('gone', 'Gone (Japan)', ['まぼろし'])} -->`,
  ].join('\n'),
);

describe('other spellings of a listed title', () => {
  const titled = (title: string, igdbId: number | null = null, more: Partial<JapaneseTitle> = {}): JapaneseTitle =>
    ({ platformKey: 'super-famicom', key: japaneseKey(title), title, japanese: igdbId && { igdbId, title }, western: null, ...more }) as JapaneseTitle;
  const spelled = (...titles: JapaneseTitle[]) => otherSpellings(titles).map((t) => [t.title, t.japanese?.igdbId, !!t.askOnly]);

  it('takes a numbered title without its subtitle, and only that', () => {
    expect(spelled(titled('りんごクエストII THE GOLDEN CORE', 1), titled('風と雨の物語3 〜嵐の夜〜', 2))).toEqual([
      ['りんごクエストII', 1, false],
      ['風と雨の物語3', 2, false],
    ]);
    expect(spelled(titled('りんごクエスト 〜嵐の夜〜', 1), titled('りんごクエスト2', 2), titled('りんごクエスト64', 3), titled('りんごマンとX-メン', 4))).toEqual([]);
  });

  it('adds none that is a listed title, on any console', () => {
    expect(spelled(titled('りんごクエスト2 嵐の夜', 1), titled('りんごクエストII', 2, { platformKey: 'playstation' }))).toEqual([]);
  });

  it('asks when it could be two games', () => {
    expect(spelled(titled('りんごクエスト2 嵐の夜', 1), titled('りんごクエスト2 風の朝', 2))).toEqual([
      ['りんごクエスト2', 1, true],
      ['りんごクエスト2', 2, true],
    ]);
  });

  it('links one game on two consoles', () => {
    const both = [titled('りんごクエスト2 嵐の夜', 1), titled('りんごクエスト2 嵐の夜', 9, { platformKey: 'playstation' })];
    expect(spelled(...both).map(([, , ask]) => ask)).toEqual([false, false]);
  });

  it.each([
    ['a short one', 'りんご2 嵐の夜'],
    ['another edition', 'りんごクエスト2 スペシャル'],
    ['a year', "りんごプロ野球'95 嵐の夜"],
    ['two games in one', 'りんごクエスト1&2 嵐の夜'],
    ['a part of a story', 'りんごクエスト エピソード1 嵐の夜'],
  ])('asks about %s', (_, title) => {
    expect(spelled(titled(title, 1)).map(([, , ask]) => ask)).toEqual([true]);
  });

  it('keeps asking about a title that only asks', () => {
    expect(spelled(titled('りんごクエスト2 嵐の夜', 1, { askOnly: true }))).toEqual([['りんごクエスト2', 1, true]]);
  });
});

describe("MAME's lists", () => {
  it('gives each game its printed titles once, with its Latin title', () => {
    expect(readMameList(LIST).map(({ family, title, latin }) => [family, title, latin])).toEqual([
      ['ringo', 'りんごクエスト', 'Ringo Quest'],
      ['kaze', '風&雨のものがたり', 'Kaze to Ame'],
      ['kaze', '風の章', 'Kaze to Ame'],
      // The same title on another game: both are kept, so it's seen to be either.
      ['kaze2', '風の章', 'Kaze no Shou'],
    ]);
  });

  it('gives a title the names its versions had in the West, wherever they come in the list', () => {
    const titles = readMameList(
      list(
        [
          entry('early', 'Early Bird (USA)', []),
          entry('earlyj', 'Hayaoki Dori (Japan)', ['はやおきどり'], 'early'),
          entry('late', 'Yoru no Mori (Japan)', ['よるのもり']),
          entry('lateu', 'Night Forest (USA)', [], 'late'),
          entry('latee', 'Night Woods (Europe, rev. A)', [], 'late'),
          entry('latep', 'Super Forest (USA, pirate)', [], 'late'),
          entry('latek', 'Bam Sup (Korea)', [], 'late'),
          entry('both', 'Wind &amp; Rain (Europe, USA) ~ Kaze to Ame (Japan)', ['風と雨']),
          entry('home', 'Uchi (Japan)', ['うちだけ']),
        ].join('\n'),
      ),
    );
    expect(Object.fromEntries(titles.map((t) => [t.latin, t.western]))).toEqual({
      'Hayaoki Dori': ['Early Bird'],
      'Yoru no Mori': ['Night Forest', 'Night Woods'],
      'Kaze to Ame': ['Wind & Rain'],
      Uchi: [],
    });
  });

  it('refuses anything that is not a whole list', () => {
    expect(() => readMameList('<html>Not found</html>')).toThrow('software list');
    expect(() => readMameList(LIST.slice(0, LIST.length / 2))).toThrow('software list');
  });
});

it('has lists only for consoles the app knows, each console once', () => {
  const keys = MAME_LISTS.map((l) => l.platform);
  expect(keys).toEqual(expect.arrayContaining(['mega-drive-japan', 'pc-engine']));
  expect(keys.filter((key) => !regionalConsole(key) && !KNOWN_PLATFORMS.some((p) => p.key === key))).toEqual([]);
  expect(new Set(keys).size).toBe(keys.length);
});

describe('downloading Japanese titles', () => {
  let g: TestApp;
  afterEach(() => g.cleanup());

  it('asks Wikidata once for each console, and keeps the old titles when one fails', async () => {
    g = await testApp();
    const asked: { url: string; client: string | null }[] = [];
    let name = 'まぼろしのぼうけん';
    let answer = (url: string): Response | null => (url.includes('wd%3AQ183259') ? new Response('Too slow', { status: 500 }) : null);
    const row = (t: string) => ({
      g: { type: 'uri', value: 'http://www.wikidata.org/entity/Q1' },
      t: { 'xml:lang': 'ja', type: 'literal', value: t },
      s: { type: 'literal', value: 'made-up-quest' },
      n: { type: 'literal', value: '77' },
      k: { type: 'uri', value: 'http://www.wikidata.org/entity/Q7058673' },
    });
    const service = new JapaneseTitleService(
      g.db,
      pino({ level: 'silent' }),
      undefined,
      async (url, init) => {
        asked.push({ url: String(url), client: new Headers(init?.headers).get('user-agent') });
        return answer(String(url)) ?? new Response(JSON.stringify({ head: { vars: ['g', 't', 'n', 's'] }, results: { bindings: [row(name)] } }));
      },
      0,
    );
    const stored = (platform: string) => g.db.select().from(japaneseTitles).all().filter((r) => r.platform === platform).map((r) => [r.source, r.family, r.title, r.givenId, r.igdbId]);
    const all = WIKIDATA_CONSOLES.length;

    expect(await service.syncWikidata()).toBe(`${all - 1} Japanese titles from Wikidata on ${all - 1} consoles; Wikidata failed, so their old titles stay: super-famicom`);
    expect(asked).toHaveLength(all);
    expect(new Set(asked.map((a) => a.client))).toEqual(new Set(['game-title-check/1.0']));
    expect(asked[0]!.url).toContain(encodeURIComponent('VALUES ?p{wd:Q172742 wd:Q491640}'));
    expect(stored('famicom')).toEqual([['wikidata', 'Q1', name, 77, null]]);
    expect(g.db.select().from(japaneseTitles).all().every((r) => r.series)).toBe(true);
    expect(stored('super-famicom')).toEqual([]);
    // Each console's title is known, though the game isn't in the game list here.
    const known = service.titles();
    expect(known).toHaveLength(all - 1);
    expect(known.filter((t) => t.platformKey === 'famicom').map((t) => [t.title, t.japanese])).toEqual([[name, null]]);

    // Only the one that failed is asked for again, then none.
    answer = () => null;
    await service.syncWikidata();
    expect(asked).toHaveLength(all + 1);
    expect(await service.syncWikidata()).toBeNull();
    expect(asked).toHaveLength(all + 1);

    // A month later one answer is cut short: that console's old titles stay, and the others get their new ones.
    g.db.update(japaneseTitleSync).set({ syncedAt: '2020-01-01T00:00:00.000Z' }).run();
    const old = name;
    name = 'あたらしいなまえ';
    answer = (url) => (url.includes('wd%3AQ183259') ? new Response('{"head":{') : null);
    await service.syncWikidata();
    expect(stored('super-famicom')).toEqual([['wikidata', 'Q1', old, 77, null]]);
    expect(stored('famicom')).toEqual([['wikidata', 'Q1', name, 77, null]]);

    // Turned away: it stops at once and leaves the rest for the next run.
    g.db.update(japaneseTitleSync).set({ syncedAt: '2020-01-01T00:00:00.000Z' }).run();
    const before = asked.length;
    answer = () => new Response('Slow down', { status: 429 });
    expect(await service.syncWikidata()).toBe('Wikidata asked to wait, so the rest are for the next run');
    expect(asked).toHaveLength(before + 1);
    expect(stored('famicom')).toEqual([['wikidata', 'Q1', name, 77, null]]);
  });

  it('downloads each list once when switched on, and keeps the old titles when one fails', async () => {
    const asked: string[] = [];
    let broken = '/nes.xml';
    g = await testApp({
      mameFetch: async (url) => {
        asked.push(String(url));
        return String(url).endsWith(broken) ? new Response('Not found', { status: 404 }) : new Response(LIST);
      },
    });
    const stored = () => g.db.select().from(japaneseTitles).all();
    const sync = () => Object.fromEntries(g.db.select().from(japaneseTitleSync).all().map((r) => [r.platform, [r.version, r.titles, r.error]]));

    expect((await g.tasks.runNow('japanese-titles'))?.message).toBe('Japanese titles are off');
    expect(asked).toEqual([]);

    g.settings.update({ 'magazines.japaneseTitles': true });
    expect((await g.tasks.runNow('japanese-titles'))?.message).toBe(
      `${EACH * (CONSOLES - 1)} Japanese titles on ${CONSOLES - 1} consoles; failed, so their old titles stay: famicom`,
    );
    expect(asked).toHaveLength(DOWNLOADS);
    expect(asked[0]).toBe(`https://raw.githubusercontent.com/mamedev/mame/${MAME_VERSION}/hash/snes.xml`);
    // A console's several lists hold the same titles here, which count once.
    expect(sync()).toEqual({
      ...Object.fromEntries(MAME_LISTS.map((c) => [c.platform, [MAME_VERSION, EACH, null]])),
      famicom: [null, 0, 'the download answered 404'],
    });

    // Only the one that failed is asked for again, then none.
    broken = 'none';
    await g.tasks.runNow('japanese-titles');
    expect(asked).toHaveLength(DOWNLOADS + 1);
    expect(stored()).toHaveLength(EACH * CONSOLES);
    expect((await g.tasks.runNow('japanese-titles'))?.message).toBe('The Japanese titles are already here');
    expect(asked).toHaveLength(DOWNLOADS + 1);

    // From an older version, and the new one can't be had: the titles here stay, still marked as the old version's.
    g.db.update(japaneseTitleSync).set({ version: 'mame0001' }).run();
    broken = '.xml';
    await g.tasks.runNow('japanese-titles');
    expect(stored()).toHaveLength(EACH * CONSOLES);
    expect(sync().famicom).toEqual(['mame0001', EACH, 'the download answered 404']);
  });

  it('keeps all the old titles of a console with several lists when one of them fails', async () => {
    const NEWER = list(entry('hoshi', 'Hoshi Quest (Japan)', ['ほしクエスト']));
    let asked: string[] = [];
    let served = LIST;
    let broken = 'none';
    g = await testApp({
      mameFetch: async (url) => {
        const name = String(url).split('/').at(-1)!;
        asked.push(name);
        return name === broken ? new Response('Not found', { status: 404 }) : new Response(served);
      },
    });
    const titles = (platform: string) => g.db.select().from(japaneseTitles).all().filter((t) => t.platform === platform).map((t) => t.title).sort();
    const sync = () => g.db.select().from(japaneseTitleSync).all().find((r) => r.platform === 'pc-engine')!;
    g.settings.update({ 'magazines.japaneseTitles': true });
    await g.tasks.runNow('japanese-titles');
    const old = titles('pc-engine');
    expect(old).toHaveLength(EACH);

    // The cards' list arrives, the CDs' doesn't: nothing of the new cards' list is kept on its own.
    g.db.update(japaneseTitleSync).set({ version: 'mame0001' }).run();
    served = NEWER;
    broken = 'pcecd.xml';
    expect((await g.tasks.runNow('japanese-titles'))?.message).toMatch(/failed, so their old titles stay: pc-engine$/);
    expect(titles('pc-engine')).toEqual(old);
    expect(sync()).toMatchObject({ version: 'mame0001', titles: EACH, error: 'the download answered 404' });
    expect(titles('super-famicom')).toEqual(['ほしクエスト']);

    // Next time all of its lists are asked for again, and only its.
    asked = [];
    broken = 'none';
    await g.tasks.runNow('japanese-titles');
    expect([...asked].sort()).toEqual(['pce.xml', 'pcecd.xml', 'sgx.xml']);
    expect(titles('pc-engine')).toEqual(['ほしクエスト']);
    expect(sync()).toMatchObject({ version: MAME_VERSION, titles: 1, error: null });
  });
});

describe('tying Japanese titles to games', () => {
  let g: TestApp;
  afterEach(() => g.cleanup());

  it("ties a title when exactly one of its console's games has its Latin title", async () => {
    g = await testApp();
    const console = (key: string): number => {
      g.db.insert(platforms).values({ key, name: key, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      return g.db.select().from(platforms).all().find((p) => p.key === key)!.id;
    };
    const game = (platform: string, igdbId: number, name: string, altNames: string[] = []) =>
      g.db.insert(igdbGames).values({ platformId: console(platform), igdbId, data: JSON.stringify({ id: igdbId, name, altNames }) }).run();
    game('super-famicom', 1, 'Ringo Quest');
    game('super-famicom', 2, 'Wind & Rain', ['Kaze to Ame']);
    game('super-famicom', 3, 'Twin Tale');
    game('super-famicom', 4, 'Another Tale', ['Twin Tale']);
    game('famicom', 5, 'Elsewhere');
    // A console that isn't tracked: its games are in the other list.
    g.db.insert(otherReleases).values({ igdbId: 6, platform: 'super-famicom', title: 'Hoshi', names: '["Hoshi no Tabi"]', day: '1994-01-01' }).run();
    const title = (family: string, latin: string, platform = 'super-famicom') =>
      g.db.insert(japaneseTitles).values({ source: 'mame', platform, key: family, family, title: family, latin }).run();
    title('ringo', 'Ringo Quest');
    title('kaze', 'Kaze to Ame');
    title('twin', 'Twin Tale');
    title('elsewhere', 'Elsewhere');
    title('hoshi', 'Hoshi no Tabi');
    title('unnamed', '');
    title('ringo', 'Ringo Quest', 'famicom');

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    const tied = () => Object.fromEntries(g.db.select().from(japaneseTitles).all().map((t) => [`${t.platform} ${t.family}`, t.igdbId]));
    const expected = {
      'super-famicom ringo': 1,
      'super-famicom kaze': 2,
      'super-famicom twin': null,
      'super-famicom elsewhere': null,
      'super-famicom hoshi': 6,
      'super-famicom unnamed': null,
      'famicom ringo': null,
    };
    expect(titles.tie('super-famicom')).toEqual({ tied: 3, changed: 3 });
    expect(tied()).toEqual(expected);

    // A second game with the name arrives: the title could be either, so it's untied.
    game('super-famicom', 7, 'Ringo Quest');
    expect(titles.tie('super-famicom')).toEqual({ tied: 2, changed: 1 });
    expect(tied()).toEqual({ ...expected, 'super-famicom ringo': null });
  });

  it("ties a title neither source leads anywhere by the Japanese title itself, when one game has it", async () => {
    g = await testApp();
    g.db.insert(platforms).values({ key: 'gba', name: 'gba', source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
    const platformId = g.db.select().from(platforms).all().find((p) => p.key === 'gba')!.id;
    const game = (igdbId: number, name: string, altNames: string[]) =>
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames, released: '2003-06-01' }) }).run();
    const title = (source: 'mame' | 'wikidata', printed: string, more: { latin?: string; givenId?: number } = {}) =>
      g.db.insert(japaneseTitles).values({ source, platform: 'gba', key: japaneseKey(printed), family: printed, title: printed, latin: '', ...more }).run();
    game(1, 'Star Emblem', ['ほしのもんしょう']);
    game(2, 'Twin Tale', ['ふたごものがたり']);
    game(3, 'Another Tale', ['ふたごものがたり']);
    game(4, 'Ringo Quest', []);
    game(5, 'Apple Quest', ['りんごクエスト']);
    game(6, 'Night Forest', ['よるのもりのうた']);
    title('wikidata', 'ほしのもんしょう');
    title('wikidata', 'ふたごものがたり');
    title('mame', 'りんごクエスト', { latin: 'Ringo Quest' });
    // Wikidata gives a game that isn't among this console's: a name doesn't overrule it.
    title('wikidata', 'よるのもりのうた', { givenId: 99 });

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    expect(titles.tie('gba')).toEqual({ tied: 2, changed: 2 });
    expect(titles.tie('gba')).toEqual({ tied: 2, changed: 0 });
    const related = () => Object.fromEntries(g.db.select().from(japaneseTitles).all().map((t) => [t.title, t.relatedId]));
    expect(related()).toEqual({ ほしのもんしょう: 1, ふたごものがたり: null, りんごクエスト: null, よるのもりのうた: null });

    const window = japaneseTitlesIn(titles.titles(), { from: '2003-01-01', to: '2003-12-31', keep: () => true });
    const found = Object.fromEntries([...window].map(([key, fits]) => [key, fits.map((f) => f.japanese?.title ?? null)]));
    expect(found).toEqual({
      [japaneseKey('ほしのもんしょう')]: ['Star Emblem'],
      [japaneseKey('ふたごものがたり')]: [],
      [japaneseKey('りんごクエスト')]: ['Ringo Quest'],
      [japaneseKey('よるのもりのうた')]: [],
    });

    // The owner's "not that game" still wins.
    const index = japaneseIndex([...window.keys()]);
    const printed = 'ほしのもんしょう';
    const page = { n: 1, text: printed, words: [{ text: printed, box: [0, 0, 200, 30] }] } as unknown as Parameters<typeof japaneseMentions>[0];
    const mentions = (rules: Map<string, string>) =>
      japaneseMentions(page, japaneseTitlesOn(page, window, index), { index, magazine: 'Made Up', linkAt: 0.9, askAt: 0.5, rules });
    expect(mentions(new Map())).toHaveLength(1);
    expect(mentions(new Map([[`${japaneseKey('ほしのもんしょう')}|*`, 'notgame:gba|Star Emblem']]))).toEqual([]);

    // A second game with the title arrives: it could be either, so it's untied.
    game(7, 'Star Crest', ['ほしのもんしょう']);
    expect(titles.tie('gba')).toEqual({ tied: 1, changed: 1 });
    expect(related()).toMatchObject({ ほしのもんしょう: null });
  });

  it("doesn't pass on a tie whose title has a number its own names don't", async () => {
    g = await testApp();
    const consoles = new Map<string, number>();
    for (const key of ['gba', 'nds']) {
      g.db.insert(platforms).values({ key, name: key, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      consoles.set(key, g.db.select().from(platforms).all().find((p) => p.key === key)!.id);
    }
    const title = (platform: string, printed: string, givenId: number | null = null, latin = '', western: string[] = []) =>
      g.db.insert(japaneseTitles).values({ source: 'wikidata', platform, key: japaneseKey(printed), family: printed, title: printed, latin, western: JSON.stringify(western), givenId }).run();
    const both = (igdbId: number, name: string, printed: string, latin: string, western: string[]) => {
      for (const platformId of consoles.values())
        g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [], released: '2003-06-01' }) }).run();
      title('gba', printed, igdbId, latin, western);
      title('nds', printed);
    };
    both(1, 'Star Emblem', 'ほしのもんしょう３', 'Hoshi no Monshou', ['Star Emblem']);
    both(2, 'Night Forest 9', 'よるのもり8', '', ['Night Forest 9']); // the West counts differently
    both(3, 'Twin Tale II', 'ふたごものがたり2', '', ['Twin Tale II']);
    both(4, 'Sea Song', 'うみのうた2', '', []); // no names to go by

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    expect(['gba', 'nds'].map((platform) => titles.tie(platform).tied)).toEqual([4, 3]);
    const related = g.db.select().from(japaneseTitles).all().filter((t) => t.platform === 'nds').map((t) => [t.title, t.relatedId]);
    expect(Object.fromEntries(related)).toEqual({ ほしのもんしょう３: null, よるのもり8: 2, ふたごものがたり2: 3, うみのうた2: 4 });
  });

  it("ties a title neither source leads anywhere by its tie on another console, when that game is out here too", async () => {
    g = await testApp();
    const consoles = new Map<string, number>();
    for (const key of ['gba', 'nds', 'psp']) {
      g.db.insert(platforms).values({ key, name: key, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      consoles.set(key, g.db.select().from(platforms).all().find((p) => p.key === key)!.id);
    }
    const game = (platform: string, igdbId: number, name: string, altNames: string[] = []) =>
      g.db.insert(igdbGames).values({ platformId: consoles.get(platform)!, igdbId, data: JSON.stringify({ id: igdbId, name, altNames, released: '2003-06-01' }) }).run();
    const title = (platform: string, printed: string, givenId: number | null = null) =>
      g.db.insert(japaneseTitles).values({ source: 'wikidata', platform, key: japaneseKey(printed), family: printed, title: printed, latin: '', givenId }).run();
    game('gba', 1, 'Star Emblem');
    game('nds', 1, 'Star Emblem');
    game('gba', 2, 'Night Forest');
    game('gba', 3, 'Twin Tale');
    game('nds', 3, 'Twin Tale');
    game('nds', 4, 'Another Tale', ['ふたごものがたり']);
    title('gba', 'ほしのもんしょう', 1);
    title('nds', 'ほしのもんしょう');
    title('gba', 'よるのもりのうた', 2);
    title('nds', 'よるのもりのうた');
    title('gba', 'ふたごものがたり', 3);
    title('nds', 'ふたごものがたり');

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    const tieAll = () => ['gba', 'nds', 'psp'].map((platform) => titles.tie(platform).tied);
    const related = (platform: string) =>
      Object.fromEntries(g.db.select().from(japaneseTitles).all().filter((t) => t.platform === platform).map((t) => [t.title, t.relatedId]));
    expect(tieAll()).toEqual([3, 1, 0]);
    // Night Forest isn't out on the DS, and IGDB's own Japanese name gives another game for the third.
    expect(related('nds')).toEqual({ ほしのもんしょう: 1, よるのもりのうた: null, ふたごものがたり: null });

    // The owner's "not that game" still wins.
    const printed = 'ほしのもんしょう';
    const window = japaneseTitlesIn(titles.titles(), { from: '2003-01-01', to: '2003-12-31', keep: (platform) => platform === 'nds' });
    const index = japaneseIndex([...window.keys()]);
    const page = { n: 1, text: printed, words: [{ text: printed, box: [0, 0, 200, 30] }] } as unknown as Parameters<typeof japaneseMentions>[0];
    const mentions = (rules: Map<string, string>) =>
      japaneseMentions(page, japaneseTitlesOn(page, window, index), { index, magazine: 'Made Up', linkAt: 0.9, askAt: 0.5, rules });
    expect(mentions(new Map())).toHaveLength(1);
    expect(mentions(new Map([[`${japaneseKey(printed)}|*`, 'notgame:nds|Star Emblem']]))).toEqual([]);

    // The GBA's tie goes: the DS's goes with it, and isn't passed on to the PSP while it lasts.
    game('psp', 1, 'Star Emblem');
    title('psp', printed);
    g.db.update(japaneseTitles).set({ givenId: null, igdbId: null }).where(eq(japaneseTitles.platform, 'gba')).run();
    expect(related('nds')).toMatchObject({ ほしのもんしょう: 1 });
    expect(titles.tie('psp').tied).toBe(0);
    expect(titles.tie('nds').tied).toBe(1);
    expect(related('nds')).toEqual({ ほしのもんしょう: null, よるのもりのうた: null, ふたごものがたり: 4 });
  });

  it("ties a numbered title in a series known from its other titles, when just one game here has that name and number", async () => {
    g = await testApp();
    const consoles = new Map<string, number>();
    for (const key of ['gba', 'nds']) {
      g.db.insert(platforms).values({ key, name: key, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      consoles.set(key, g.db.select().from(platforms).all().find((p) => p.key === key)!.id);
    }
    const game = (platform: string, igdbId: number, name: string, altNames: string[] = []) =>
      g.db.insert(igdbGames).values({ platformId: consoles.get(platform)!, igdbId, data: JSON.stringify({ id: igdbId, name, altNames, released: '2003-06-01' }) }).run();
    const title = (platform: string, printed: string, givenId: number | null = null) =>
      g.db.insert(japaneseTitles).values({ source: 'wikidata', platform, key: japaneseKey(printed), family: printed, title: printed, latin: '', givenId }).run();
    // The sources tie the second game of each series on the GBA, and nothing on the DS.
    game('gba', 2, 'Star Emblem II');
    title('gba', 'ほしのもんしょう2', 2);
    game('gba', 12, 'Night Forest 2');
    title('gba', 'よるのもりのうた2', 12);
    game('gba', 22, 'Twin Tale 2');
    title('gba', 'ふたごものがたり2', 22);

    game('nds', 3, 'Star Emblem III');
    title('nds', 'ほしのもんしょうⅢ');
    // Words after the number: the game's name needs them too, and Japanese ones can't be compared.
    title('nds', 'ほしのもんしょう3 ひかりのけん');
    title('nds', 'ほしのもんしょう3G');
    game('nds', 4, 'Star Emblem 4G');
    title('nds', 'ほしのもんしょう4G');
    title('nds', 'ほしのもんしょう4');
    // No game here has this number.
    title('nds', 'ほしのもんしょう5');
    // Two games fit.
    game('nds', 13, 'Night Forest 3');
    game('nds', 14, 'Night Forest III');
    title('nds', 'よるのもりのうた3');
    // IGDB's own Japanese name gives another game.
    game('nds', 23, 'Twin Tale 3');
    game('nds', 24, 'Another Tale', ['ふたごものがたり3']);
    title('nds', 'ふたごものがたり3');
    // Known only from this very title, whose game on the DS is another one of the same name.
    game('gba', 32, 'Lone Road 2');
    title('gba', 'ひとりのみちのり2', 32);
    game('nds', 33, 'Lone Road 2');
    title('nds', 'ひとりのみちのり2');

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    const related = () =>
      Object.fromEntries(g.db.select().from(japaneseTitles).all().filter((t) => t.platform === 'nds' && t.relatedId !== null).map((t) => [t.title, t.relatedId]));
    titles.tie('gba');
    expect(titles.tie('nds').tied).toBe(2);
    expect(related()).toEqual({ ほしのもんしょうⅢ: 3, ほしのもんしょう4G: 4 });

    // Without the source's tie the series isn't known: the ties made from it go, and don't stand in for it.
    g.db.update(japaneseTitles).set({ givenId: null, igdbId: null }).where(eq(japaneseTitles.platform, 'gba')).run();
    expect(titles.tie('nds').tied).toBe(1);
    expect(related()).toEqual({ ふたごものがたり3: 24 });
  });

  it("doesn't take the year in a game's name for the number in a title, unless the title has a year too", async () => {
    g = await testApp();
    const consoles = new Map<string, number>();
    for (const key of ['gba', 'nds']) {
      g.db.insert(platforms).values({ key, name: key, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      consoles.set(key, g.db.select().from(platforms).all().find((p) => p.key === key)!.id);
    }
    const game = (platform: string, igdbId: number, name: string) =>
      g.db.insert(igdbGames).values({ platformId: consoles.get(platform)!, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [], released: '2003-06-01' }) }).run();
    const title = (platform: string, printed: string, givenId: number | null = null) =>
      g.db.insert(japaneseTitles).values({ source: 'wikidata', platform, key: japaneseKey(printed), family: printed, title: printed, latin: '', givenId }).run();
    game('gba', 2, 'Star Emblem 2');
    title('gba', 'ほしのもんしょう2', 2);
    game('gba', 12, 'Night Forest 2');
    title('gba', 'よるのもりのうた2', 12);

    // Only the 2010 game is here, so the tenth has nothing to lead to.
    game('nds', 10, 'Star Emblem 2010');
    title('nds', 'ほしのもんしょう10');
    // Both are here: the plain number is the tenth's.
    game('nds', 20, 'Night Forest 2010');
    game('nds', 21, 'Night Forest 10');
    title('nds', 'よるのもりのうた10');
    // A year's short form: with its apostrophe, with its zero, or too high for a sequel.
    game('nds', 11, 'Star Emblem 2011');
    title('nds', 'ほしのもんしょう’１１');
    game('nds', 8, 'Star Emblem 2008');
    title('nds', 'ほしのもんしょう08');
    game('nds', 98, 'Star Emblem 1998');
    title('nds', "ほしのもんしょう'98");
    game('nds', 97, 'Night Forest 1997');
    title('nds', 'よるのもりのうた97');

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    titles.tie('gba');
    titles.tie('nds');
    const related = g.db.select().from(japaneseTitles).all().filter((t) => t.platform === 'nds' && t.relatedId !== null);
    expect(Object.fromEntries(related.map((t) => [t.title, t.relatedId]))).toEqual({
      よるのもりのうた10: 21, 'ほしのもんしょう’１１': 11, ほしのもんしょう08: 8, "ほしのもんしょう'98": 98, よるのもりのうた97: 97,
    });
  });

  it("ties a Wikidata title by its IGDB number, among its own console's games only", async () => {
    g = await testApp();
    const game = (platform: string, igdbId: number) => {
      g.db.insert(platforms).values({ key: platform, name: platform, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      const platformId = g.db.select().from(platforms).all().find((p) => p.key === platform)!.id;
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name: `Game ${igdbId}`, altNames: [] }) }).run();
    };
    const title = (family: string, givenId: number | null, latin = '') =>
      g.db.insert(japaneseTitles).values({ source: 'wikidata', platform: 'playstation-2', key: family, family, title: family, latin, givenId }).run();
    game('playstation-2', 1);
    game('dreamcast', 2);
    // A console that isn't tracked: its games are in the other list.
    g.db.insert(otherReleases).values({ igdbId: 3, platform: 'playstation-2', title: 'Game 3', names: '[]', day: '2001-01-01' }).run();
    title('here', 1);
    title('elsewhere', 2);
    title('untracked', 3);
    title('unknown', 4);
    title('unnumbered', null, 'Game 1');

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    const tied = () => Object.fromEntries(g.db.select().from(japaneseTitles).all().map((t) => [t.family, t.igdbId]));
    const expected = { here: 1, elsewhere: null, untracked: 3, unknown: null, unnumbered: null };
    expect(titles.tie('playstation-2')).toEqual({ tied: 2, changed: 2 });
    expect(tied()).toEqual(expected);
    expect(titles.tie('playstation-2')).toEqual({ tied: 2, changed: 0 });

    // The number was kept, so the title is tied once its game is known.
    game('playstation-2', 4);
    expect(titles.tie('playstation-2')).toEqual({ tied: 3, changed: 1 });
    expect(tied()).toEqual({ ...expected, unknown: 4 });
  });

  it('ties a Wikidata title without a number by its Latin names, when they lead to one game', async () => {
    g = await testApp();
    const game = (platform: string, igdbId: number, name: string) => {
      g.db.insert(platforms).values({ key: platform, name: platform, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      const platformId = g.db.select().from(platforms).all().find((p) => p.key === platform)!.id;
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [] }) }).run();
    };
    const title = (source: 'mame' | 'wikidata', printed: string, names: string[], givenId: number | null = null) =>
      g.db.insert(japaneseTitles).values({ source, platform: 'playstation-2', key: japaneseKey(printed), family: `${source} ${printed}`, title: printed, latin: names[0] ?? '', western: JSON.stringify(source === 'mame' ? [] : names), givenId }).run();
    game('playstation-2', 1, 'Acorn Tale');
    game('playstation-2', 2, 'Forest King');
    game('dreamcast', 3, 'Winter Nest');
    title('wikidata', 'どんぐり物語', ['Donguri Monogatari', 'Acorn Tale', 'ACORN TALE']);
    title('wikidata', '森の王者物語', ['Acorn Tale', 'Forest King']);
    title('wikidata', '冬の巣ごもり', ['Winter Nest']);
    title('wikidata', '栗ひろい大会', ['Acorn Tale'], 9);
    // Both sources have it, by names that lead to different games.
    title('wikidata', '木の実あつめ', ['Forest King']);
    title('mame', '木の実あつめ', ['Acorn Tale']);
    // MAME's name leads nowhere.
    title('wikidata', 'りすの大冒険', ['Forest King']);
    title('mame', 'りすの大冒険', ['Risu no Daibouken']);

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    titles.tie('playstation-2');
    expect(Object.fromEntries(g.db.select().from(japaneseTitles).all().map((t) => [t.family, t.igdbId]))).toEqual({
      'wikidata どんぐり物語': 1,
      'wikidata 森の王者物語': null,
      'wikidata 冬の巣ごもり': null,
      'wikidata 栗ひろい大会': null,
      'wikidata 木の実あつめ': 2,
      'mame 木の実あつめ': 1,
      'wikidata りすの大冒険': 2,
      'mame りすの大冒険': null,
    });
    const listed = Object.fromEntries(titles.titles().map((t) => [t.title, t.japanese?.title ?? null]));
    expect(listed).toMatchObject({ 木の実あつめ: 'Acorn Tale', りすの大冒険: 'Forest King' });
  });

  it("only asks about a series entry's title, and learns nothing from it", async () => {
    g = await testApp();
    const game = (platform: string, igdbId: number, name: string) => {
      g.db.insert(platforms).values({ key: platform, name: platform, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      const platformId = g.db.select().from(platforms).all().find((p) => p.key === platform)!.id;
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [] }) }).run();
    };
    const title = (platform: string, printed: string, names: string[], series = false) =>
      g.db.insert(japaneseTitles).values({ source: 'wikidata', platform, key: japaneseKey(printed), family: `${printed} ${series}`, title: printed, latin: names[0] ?? '', western: JSON.stringify(names), series }).run();
    for (const platform of ['playstation-2', 'dreamcast']) {
      game(platform, 1, 'Acorn Tale');
      game(platform, 2, 'Forest King');
    }
    game('playstation-2', 3, 'Squirrel Quest 2');
    game('playstation-2', 4, 'Squirrel Quest 3');
    game('playstation-2', 5, 'Owl Saga 2');
    game('playstation-2', 6, 'Owl Saga 3');
    title('playstation-2', 'どんぐり物語', ['Acorn Tale'], true);
    title('playstation-2', '森の王者', ['Forest King']);
    // The same title as a series and as a game, by names that lead to different games.
    title('playstation-2', '木の実あつめ', ['Acorn Tale'], true);
    title('playstation-2', '木の実あつめ', ['Forest King']);
    // Without names on the other console, they go by the first one's ties.
    title('dreamcast', 'どんぐり物語', []);
    title('dreamcast', '森の王者', []);
    // One series is known by a series entry only, the other by a game's.
    title('playstation-2', '栗鼠の冒険2', ['Squirrel Quest 2'], true);
    title('playstation-2', '栗鼠の冒険3', []);
    title('playstation-2', '梟の伝説2', ['Owl Saga 2']);
    title('playstation-2', '梟の伝説3', []);

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    titles.tie('playstation-2');
    titles.tie('dreamcast');
    const listed = Object.fromEntries(titles.titles().map((t) => [`${t.platformKey} ${t.title}`, t.japanese ? `${t.japanese.title}${t.askOnly ? '?' : ''}` : null]));
    expect(listed).toMatchObject({
      'playstation-2 どんぐり物語': 'Acorn Tale?',
      'playstation-2 森の王者': 'Forest King',
      'playstation-2 木の実あつめ': 'Forest King',
      'dreamcast 森の王者': 'Forest King',
      'playstation-2 栗鼠の冒険2': 'Squirrel Quest 2?',
      'playstation-2 梟の伝説2': 'Owl Saga 2',
      'playstation-2 梟の伝説3': 'Owl Saga 3',
    });
    expect(listed['dreamcast どんぐり物語'] ?? null).toBeNull();
    expect(listed['playstation-2 栗鼠の冒険3'] ?? null).toBeNull();
  });

  it("ties a title to its Western version, among the games of the console as sold there", async () => {
    g = await testApp();
    const game = (platform: string, igdbId: number, name: string) => {
      g.db.insert(platforms).values({ key: platform, name: platform, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      const platformId = g.db.select().from(platforms).all().find((p) => p.key === platform)!.id;
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [] }) }).run();
    };
    const title = (platform: string, family: string, western: string[]) =>
      g.db.insert(japaneseTitles).values({ source: 'mame', platform, key: family, family, title: family, latin: '', western: JSON.stringify(western) }).run();
    game('super-nintendo', 1, 'Night Forest');
    game('super-nintendo', 2, 'Early Bird');
    game('super-nintendo', 3, 'Early Worm');
    game('super-famicom', 4, 'Only Here');
    game('playstation', 5, 'Disc Tale');
    title('super-famicom', 'forest', ['Night Forest', 'Night Woods']);
    title('super-famicom', 'early', ['Early Bird', 'Early Worm']);
    title('super-famicom', 'here', ['Only Here']);
    title('playstation', 'disc', ['Disc Tale']);

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    const western = () => Object.fromEntries(g.db.select().from(japaneseTitles).all().map((t) => [t.family, t.westernId]));
    expect(titles.tie('super-famicom')).toEqual({ tied: 0, changed: 1 });
    titles.tie('playstation');
    expect(western()).toEqual({ forest: 1, early: null, here: null, disc: 5 });

    game('super-nintendo', 6, 'Night Woods');
    expect(titles.tie('super-famicom')).toEqual({ tied: 0, changed: 1 });
    expect(western().forest).toBeNull();
  });

  it("goes by the Western console's games while a Japanese console has no list of its own", async () => {
    g = await testApp();
    const game = (platform: string, igdbId: number, name: string, released?: string) => {
      g.db.insert(platforms).values({ key: platform, name: platform, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      const platformId = g.db.select().from(platforms).all().find((p) => p.key === platform)!.id;
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [], released }) }).run();
    };
    const title = (family: string, name: string, givenId: number | null) =>
      g.db.insert(japaneseTitles).values({ source: 'wikidata', platform: 'famicom', key: family, family, title: family, latin: '', western: JSON.stringify([name]), givenId }).run();
    game('nintendo-entertainment-system', 1, 'Star Voyage', '1990-06-01');
    game('nintendo-entertainment-system', 2, 'Night Forest', '1990-06-01');
    title('numbered', 'Night Forest', 1);
    title('unlisted', 'Night Forest', 99);
    title('named', 'Night Forest', null);

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    const tied = () => Object.fromEntries(g.db.select().from(japaneseTitles).all().map((t) => [t.family, t.igdbId]));
    // The number given wins over the name, and one that isn't listed leads nowhere.
    expect(titles.tie('famicom').tied).toBe(2);
    expect(tied()).toEqual({ numbered: 1, unlisted: null, named: 2 });

    // It's still the Japanese console's game, and the Western day isn't taken for its own.
    const named = titles.titles().find((t) => t.key === 'named')!;
    expect(named.platformKey).toBe('famicom');
    expect(named.japanese).toEqual({ platformKey: 'famicom', igdbId: 2, title: 'Night Forest', day: null, westernDay: '1990-06-01' });
    const found = japaneseTitlesIn([named], { from: '1988-01-01', to: '1988-12-31', keep: () => true }).get('named');
    expect(found).toMatchObject([{ ask: true }]);

    // One game of its own, and only its own list counts.
    g.db.insert(otherReleases).values({ igdbId: 3, platform: 'famicom', title: 'Night Forest', names: '[]', day: '1988-01-01' }).run();
    titles.tie('famicom');
    expect(tied()).toEqual({ numbered: null, unlisted: null, named: 3 });
  });

  it("ties Wikidata's titles to their Western versions too, unless MAME's list says another", async () => {
    g = await testApp();
    const game = (platform: string, igdbId: number, name: string) => {
      g.db.insert(platforms).values({ key: platform, name: platform, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      const platformId = g.db.select().from(platforms).all().find((p) => p.key === platform)!.id;
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [] }) }).run();
    };
    const title = (source: 'mame' | 'wikidata', family: string, printed: string, western: string[], givenId: number | null = null) =>
      g.db.insert(japaneseTitles).values({ source, platform: 'super-famicom', key: japaneseKey(printed), family, title: printed, latin: '', western: JSON.stringify(western), givenId }).run();
    game('super-famicom', 1, 'Yoru no Mori');
    game('super-famicom', 2, 'Hayaoki Dori');
    game('super-famicom', 3, 'Ringo Quest');
    game('super-nintendo', 11, 'Night Forest');
    game('super-nintendo', 12, 'Early Bird');
    game('super-nintendo', 13, 'Early Worm');
    game('super-nintendo', 14, 'Apple Quest');
    game('super-nintendo', 15, 'Orchard Quest');
    title('wikidata', 'Q1', 'よるのもり', ['Night Forest'], 1);
    // Its names lead to two games.
    title('wikidata', 'Q2', 'はやおきどり', ['Early Bird', 'Early Worm'], 2);
    // The two sources say different games.
    title('wikidata', 'Q3', 'りんごクエスト', ['Apple Quest'], 3);
    title('mame', 'ringo', 'りんごクエスト', ['Orchard Quest']);

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    titles.tie('super-famicom');
    const western = Object.fromEntries(g.db.select().from(japaneseTitles).all().map((t) => [t.family, t.westernId]));
    expect(western).toEqual({ Q1: 11, Q2: null, Q3: 14, ringo: 15 });
    expect(Object.fromEntries(titles.titles().map((t) => [t.japanese?.title, t.western?.title ?? null]))).toEqual({
      'Yoru no Mori': 'Night Forest',
      'Hayaoki Dori': null,
      'Ringo Quest': null,
    });
    expect(titles.tie('super-famicom').changed).toBe(0);
  });

  it('reads only the games the titles are tied to', async () => {
    g = await testApp();
    const createdAt = '2026-01-01';
    for (const [key, name] of [['super-famicom', 'Super Famicom'], ['super-nintendo', 'Super Nintendo']] as const) {
      g.db.insert(platforms).values({ key, name, source: 'user', createdAt }).onConflictDoNothing().run();
    }
    const idOf = (key: string) => g.db.select().from(platforms).where(eq(platforms.key, key)).get()!.id;
    const base = regionalConsole('super-famicom')!.base;
    const listed = (key: string, igdbId: number, data: string) => g.db.insert(igdbGames).values({ platformId: idOf(key), igdbId, data }).run();
    listed('super-famicom', 1, JSON.stringify({ name: 'Yoru no Mori', altNames: [], released: '1994-03-04' }));
    listed(base, 11, JSON.stringify({ name: 'Night Forest', altNames: [] }));
    // No title is tied to these: reading them would fail.
    listed('super-famicom', 2, 'not read');
    listed(base, 12, 'not read');
    // One the console's own list lacks, and one it has too, whose name there counts.
    g.db.insert(otherReleases).values([
      { igdbId: 3, platform: 'super-famicom', title: 'Ringo Quest', day: '1995-06-07' },
      { igdbId: 1, platform: 'super-famicom', title: 'Another name', day: '1990-01-01' },
    ]).run();
    const tied = (family: string, title: string, igdbId: number | null, westernId: number | null) =>
      g.db.insert(japaneseTitles).values({ source: 'mame', platform: 'super-famicom', key: japaneseKey(title), family, title, latin: '', igdbId, westernId }).run();
    tied('mori', 'よるのもり', 1, 11);
    tied('ringo', 'りんごクエスト', 3, null);
    tied('tori', 'はやおきどり', null, null);

    const read = new JapaneseTitleService(g.db, pino({ level: 'silent' })).titles();
    expect(Object.fromEntries(read.map((t) => [t.title, [t.japanese, t.western]]))).toEqual({
      よるのもり: [{ platformKey: 'super-famicom', igdbId: 1, title: 'Yoru no Mori', day: '1994-03-04' }, { platformKey: base, igdbId: 11, title: 'Night Forest', day: null }],
      りんごクエスト: [{ platformKey: 'super-famicom', igdbId: 3, title: 'Ringo Quest', day: '1995-06-07' }, null],
      はやおきどり: [null, null],
    });
  });

  it('reads the titles in steps as in one go, and starts over when a list changes meanwhile', async () => {
    g = await testApp();
    const consoles = ['famicom', 'super-famicom'];
    // More games than one question to the database takes.
    for (const platform of consoles) {
      g.db.insert(otherReleases).values(Array.from({ length: 600 }, (_, n) => ({ igdbId: n + 1, platform, title: `Game ${n + 1}`, day: '1994-03-04' }))).run();
      for (let n = 1; n <= 600; n++) {
        const title = `よるのもり${n}`;
        g.db.insert(japaneseTitles).values({ source: 'mame', platform, key: japaneseKey(title), family: `f${n}`, title, latin: '', igdbId: n, westernId: null }).run();
      }
    }
    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    const plain = titles.titles();
    expect(plain).toHaveLength(1200);
    let breaths = 0;
    expect(await titles.titlesInSteps(async () => void breaths++)).toEqual(plain);
    expect(breaths).toBeGreaterThan(4);

    // Changed halfway: every game has its new name, none its old one.
    const rename = (to: string) => g.db.update(otherReleases).set({ title: to }).run();
    for (let at = 1; at <= breaths; at++) {
      let n = 0;
      const read = await titles.titlesInSteps(async () => void (++n === at && rename(`New ${at}`)));
      expect(new Set(read.map((t) => t.japanese?.title))).toEqual(new Set([`New ${at}`]));
      expect(n).toBe(at + breaths);
    }

    // Changing all the time, it still ends, with one state of the list.
    let last = 0;
    const read = await titles.titlesInSteps(async () => void rename(`Last ${++last}`));
    expect(last).toBe(3);
    expect(new Set(read.map((t) => t.japanese?.title))).toEqual(new Set(['Last 3']));
  });

  it('ties again on each daily run, with nothing to download', async () => {
    let asked = 0;
    g = await testApp({
      mameFetch: async () => {
        asked++;
        return new Response(LIST);
      },
    });
    g.settings.update({ 'magazines.japaneseTitles': true });
    const run = async () => (await g.tasks.runNow('japanese-titles'))?.message;
    g.db.insert(platforms).values({ key: 'super-famicom', name: 'Super Famicom', source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
    const platformId = g.db.select().from(platforms).all().find((p) => p.key === 'super-famicom')!.id;
    const game = (igdbId: number, name: string) => g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [] }) }).run();

    game(1, 'Ringo Quest');
    expect(await run()).toBe(`${EACH * CONSOLES} Japanese titles on ${CONSOLES} consoles; Japanese titles that lead to a game: 1`);
    expect(await run()).toBe('The Japanese titles are already here');

    game(2, 'Kaze no Shou');
    const ids = () => g.db.select().from(japaneseTitles).all().filter((t) => t.igdbId !== null).map((t) => t.igdbId);
    expect(await run()).toMatch(/^Japanese titles that lead to a game: \d+$/);
    expect(new Set(ids())).toEqual(new Set([1, 2]));
    expect(asked).toBe(DOWNLOADS);
  });

  it("gives waiting requests a turn between consoles, and changes each console's ties at once", async () => {
    g = await testApp();
    const consoles = ['super-famicom', 'famicom', 'mega-drive-japan'];
    for (const key of consoles) {
      g.db.insert(platforms).values({ key, name: key, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      const platformId = g.db.select().from(platforms).all().find((p) => p.key === key)!.id;
      for (const n of [1, 2]) {
        g.db.insert(igdbGames).values({ platformId, igdbId: n, data: JSON.stringify({ id: n, name: `Forest ${n}`, altNames: [] }) }).run();
        const title = `よるのもり${n}`;
        g.db.insert(japaneseTitles).values({ source: 'mame', platform: key, key: japaneseKey(title), family: `f${n}`, title, latin: `Forest ${n}`, igdbId: 99 }).run();
      }
    }
    const ties = (key: string) => g.db.select().from(japaneseTitles).all().filter((t) => t.platform === key).map((t) => t.igdbId).sort().join();
    // The download fails, so the titles here stay.
    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' }), async () => { throw new Error('offline'); }, null);
    let done = false;
    const run = titles.sync().finally(() => { done = true; });
    const seen: string[][] = [];
    while (!done) {
      seen.push(consoles.map(ties));
      await new Promise((resolve) => setImmediate(resolve));
    }
    await run;
    expect(consoles.map(ties)).toEqual(['1,2', '1,2', '1,2']);
    expect(new Set(seen.flat())).toEqual(new Set(['99,99', '1,2']));
    // Some turn came with one console written and another still to be.
    expect(seen.some((now) => new Set(now).size === 2)).toBe(true);
  });
});

describe('the Japanese titles for an issue', () => {
  let g: TestApp;
  afterEach(() => g.app.close());

  it('puts the two sources together, a game known by its number first', async () => {
    g = await testApp();
    const game = (platform: string, igdbId: number, name: string) => {
      g.db.insert(platforms).values({ key: platform, name: platform, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      const platformId = g.db.select().from(platforms).all().find((p) => p.key === platform)!.id;
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [] }) }).run();
    };
    const title = (source: 'mame' | 'wikidata', family: string, printed: string, igdbId: number | null, westernId: number | null = null) =>
      g.db.insert(japaneseTitles).values({ source, platform: 'super-famicom', key: japaneseKey(printed), family, title: printed, latin: '', western: '[]', givenId: source === 'wikidata' ? igdbId : null, igdbId, westernId }).run();
    for (const id of [1, 2, 3, 4, 5]) game('super-famicom', id, `J${id}`);
    for (const id of [11, 12]) game('super-nintendo', id, `W${id}`);
    // The number beats the name, and the Western version MAME knows comes along.
    title('mame', 'a', 'りんごクエスト', 1, 11);
    title('wikidata', 'Q1', 'りんごクエスト', 2);
    // Both say the same.
    title('mame', 'b', 'よるのもり', 3, 12);
    title('wikidata', 'Q2', 'よるのもり', 3);
    // Wikidata has no number for it.
    title('mame', 'c', 'はやおきどり', 4);
    title('wikidata', 'Q3', 'はやおきどり', null);
    // Only Wikidata has it.
    title('wikidata', 'Q4', 'ほしのたび', 5);
    title('wikidata', 'Q5', 'まぼろし', null);
    // One title, two numbered games: whose the Western version is isn't clear.
    title('mame', 'd', 'うちだけ', null, 11);
    title('wikidata', 'Q6', 'うちだけ', 1);
    title('wikidata', 'Q7', 'うちだけ', 2);

    const service = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    const games = service.titles().map((t) => [t.title, t.japanese?.title ?? null, t.western?.title ?? null]);
    expect(games.sort((a, b) => `${a}`.localeCompare(`${b}`, 'en'))).toEqual(
      [
        ['りんごクエスト', 'J2', 'W11'],
        ['よるのもり', 'J3', 'W12'],
        ['はやおきどり', 'J4', null],
        ['ほしのたび', 'J5', null],
        ['まぼろし', null, null],
        ['うちだけ', 'J1', null],
        ['うちだけ', 'J2', null],
      ].sort((a, b) => `${a}`.localeCompare(`${b}`, 'en')),
    );

    // A game tied from Wikidata makes the pages match again.
    const before = service.version();
    expect(service.version()).toBe(before);
    g.db.update(japaneseTitles).set({ igdbId: 4 }).where(eq(japaneseTitles.family, 'Q5')).run();
    expect(service.version()).not.toBe(before);
  });

  it("takes MAME's game where Wikidata's entry holds several games", async () => {
    g = await testApp();
    const game = (platform: string, igdbId: number, name: string) => {
      g.db.insert(platforms).values({ key: platform, name: platform, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      const platformId = g.db.select().from(platforms).all().find((p) => p.key === platform)!.id;
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [] }) }).run();
    };
    const title = (source: 'mame' | 'wikidata', family: string, printed: string, igdbId: number | null, westernId: number | null = null, givenId = source === 'wikidata' ? igdbId : null, platform = 'super-famicom') =>
      g.db.insert(japaneseTitles).values({ source, platform, key: japaneseKey(printed), family, title: printed, latin: '', western: '[]', givenId, igdbId, westernId }).run();
    for (const id of [1, 2, 3, 4, 5, 6, 7, 8]) game('super-famicom', id, `J${id}`);
    for (const id of [11, 12]) game('super-nintendo', id, `W${id}`);
    // One entry for two years' games, with the number of one of them.
    title('mame', 'a', "りんごリーグ'94", 1);
    title('wikidata', 'Q1', "りんごリーグ'94", 2);
    title('wikidata', 'Q1', "りんごリーグ'95", 2);
    // The other title is on another console. A second entry, tied to MAME's game by its name, has the Western version.
    title('mame', 'b', 'よるのもり', 3);
    title('wikidata', 'Q2', 'よるのもり', 4, 12);
    title('wikidata', 'Q2', 'ほしのたびびと', null, null, 4, 'game-boy');
    title('wikidata', 'Q3', 'よるのもり', 3, 11, null);
    // Two spellings of one title are one game: its number still wins.
    title('mame', 'c', 'はやおきどりのぼうけん', 5);
    title('wikidata', 'Q4', 'はやおきどりのぼうけん', 6);
    title('wikidata', 'Q4', 'はやおきどりのぼーけん', 6);
    // MAME has no game for it, so there's nothing to prefer.
    title('mame', 'd', 'まぼろし2', null);
    title('wikidata', 'Q5', 'まぼろし2', 7);
    title('wikidata', 'Q5', 'まぼろし3', 7);

    const service = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    const games = new Map(service.titles().filter((t) => t.japanese).map((t) => [t.title, [t.japanese!.title, t.western?.title ?? null]]));
    expect(games.get("りんごリーグ'94")).toEqual(['J1', null]);
    expect(games.get('よるのもり')).toEqual(['J3', 'W11']);
    expect(games.get('はやおきどりのぼうけん')).toEqual(['J6', null]);
    expect(games.get('まぼろし2')).toEqual(['J7', null]);

    // When the entry's other title is corrected, it holds one game, and its number wins.
    g.db.update(japaneseTitles).set({ key: japaneseKey('よるのもり'), title: 'よるのもり' }).where(eq(japaneseTitles.platform, 'game-boy')).run();
    const after = service.titles().find((t) => t.title === 'よるのもり' && t.japanese);
    expect([after?.japanese?.title, after?.western?.title]).toEqual(['J4', 'W12']);
  });

  it("gives the titles whose games came out within the issue's dates", async () => {
    g = await testApp();
    const game = (platform: string, igdbId: number, name: string, released: string | null) => {
      g.db.insert(platforms).values({ key: platform, name: platform, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      const platformId = g.db.select().from(platforms).all().find((p) => p.key === platform)!.id;
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [], released }) }).run();
    };
    const title = (family: string, printed: string, igdbId: number | null, westernId: number | null, platform = 'super-famicom') =>
      g.db.insert(japaneseTitles).values({ source: 'mame', platform, key: japaneseKey(printed), family, title: printed, latin: family, western: '[]', igdbId, westernId }).run();
    game('super-famicom', 1, 'Ringo Quest', '1994-03-01');
    game('super-nintendo', 2, 'Apple Quest', '1995-09-01');
    game('super-famicom', 3, 'Ringo Quest 2', '1996-03-01');
    game('super-nintendo', 4, 'Night Forest', '1995-01-01');
    game('super-nintendo', 5, 'Early Bird', '1992-01-01');
    game('famicom', 6, 'Uchi', '1994-03-01');
    g.db.insert(otherReleases).values({ igdbId: 7, platform: 'super-famicom', title: 'Hoshi', names: '[]', day: '1994-04-01' }).run();
    title('ringo', 'りんごクエスト', 1, 2);
    title('ringob', 'りんごクエスト', 1, 2);
    title('ringo2', 'りんごクエストつづき', 3, null);
    title('forest', 'よるのもり', null, 4);
    title('early', 'はやおきどり', null, 5);
    title('untied', 'まぼろし', null, null);
    title('uchi', 'うちだけ', 6, null, 'famicom');
    title('hoshi', 'ほしのたび', 7, null);

    const titles = new JapaneseTitleService(g.db, pino({ level: 'silent' })).titles();
    const found = japaneseTitlesIn(titles, { from: '1993-06-01', to: '1994-12-31', keep: (p) => p !== 'famicom' });
    const games = Object.fromEntries([...found].map(([key, fits]) => [key, fits.map((f) => [f.japanese?.title ?? null, f.western?.title ?? null, f.ask])]));
    expect(games).toEqual({
      // Two entries for one game count once, and its Western version comes along though it came out later.
      [japaneseKey('りんごクエスト')]: [['Ringo Quest', 'Apple Quest', false]],
      [japaneseKey('りんごクエストつづき')]: [],
      // Only the Western version is known, and it's later: the Japanese one may have been out.
      [japaneseKey('よるのもり')]: [[null, 'Night Forest', true]],
      [japaneseKey('はやおきどり')]: [],
      [japaneseKey('まぼろし')]: [],
      [japaneseKey('うちだけ')]: [],
      [japaneseKey('ほしのたび')]: [['Hoshi', null, false]],
    });

    // The sequel isn't for this issue, and its name isn't taken for the first game's.
    const index = japaneseIndex([...found.keys()]);
    const inText = (text: string) => findJapaneseTitles(text, index).flatMap(({ key }) => found.get(key)!.map((f) => f.japanese?.title));
    expect(inText('新作りんごクエスト登場')).toEqual(['Ringo Quest']);
    expect(inText('新作りんごクエストつづき登場')).toEqual([]);
  });
});

describe('a short title that starts a longer one', () => {
  const window = (platformKey: string, printed: string, title: string): [string, WindowTitle[]] => {
    const key = japaneseKey(printed);
    return [key, [{ platformKey, key, title: printed, japanese: { platformKey, title, day: null }, western: null, ask: false } as unknown as WindowTitle]];
  };
  const titles = new Map([
    window('dreamcast', 'りんご', 'Ringo'),
    window('ps2', 'りんごのたび とわのもり', 'Ringo no Tabi'),
    window('gba', 'ほしぞらエンブレム', 'Star Emblem'),
    window('gamecube', 'ほしぞらエンブレム あおいみち', 'Star Emblem: Blue Road'),
  ]);
  const index = japaneseIndex(titles.keys());
  type Line = [text: string, box: [number, number, number, number]];
  const games = (lines: Line[], rules = new Map<string, string>()) => {
    const page = { n: 1, text: lines.map(([text]) => text).join('\n'), words: lines.map(([text, box]) => ({ text, box })) } as unknown as Parameters<typeof japaneseMentions>[0];
    return japaneseMentions(page, japaneseTitlesOn(page, titles, index), { index, magazine: 'Made Up', linkAt: 0.9, askAt: 0.5, rules }).map((m) => m.title);
  };

  it("isn't linked or asked about, on one line or over two", () => {
    expect(games([['りんごのたび とわのもり', [0, 0, 200, 30]]])).toEqual(['Ringo no Tabi']);

    const start: Line = ['ほしぞらエンブレム', [100, 100, 380, 134]];
    const between: Line = ['べつのはなし', [600, 100, 700, 134]];
    const rest = (x: number, y: number): Line => ['あおいみち(仮題)', [x, y, x + 210, y + 34]];
    expect(games([start, between, rest(98, 135)])).toEqual([]);
    // The same words elsewhere on the page don't go on from it, and the owner's own answer always counts.
    expect(games([start, between, rest(98, 500)])).toEqual(['Star Emblem']);
    expect(games([start, between, rest(600, 135)])).toEqual(['Star Emblem']);
    expect(games([start, between, rest(98, 135)], new Map([[`${japaneseKey('ほしぞらエンブレム')}|*`, 'game:gba|Star Emblem']]))).toEqual(['Star Emblem']);
  });
});

describe('a title printed over several lines', () => {
  type Line = [text: string, box: [number, number, number, number]];
  const found = (listed: string[], lines: Line[], { overLines = true, unknown = [] as string[] } = {}) => {
    const titles = new Map<string, WindowTitle[]>(unknown.map((t) => [japaneseKey(t), []]));
    for (const title of listed) {
      const key = japaneseKey(title);
      titles.set(key, [{ platformKey: 'famicom', key, title, japanese: { platformKey: 'famicom', title, day: null }, western: null, ask: false } as unknown as WindowTitle]);
    }
    const index = japaneseIndex(titles.keys());
    const page = { n: 1, text: lines.map(([text]) => text).join('\n'), words: lines.map(([text, box]) => ({ text, box })) } as unknown as Parameters<typeof japaneseMentions>[0];
    const printed = japaneseTitlesOn(page, titles, index, { overLines });
    return japaneseMentions(page, printed, { index, magazine: 'Made Up', linkAt: 0.85, askAt: 0.6, rules: new Map() });
  };
  const states = (...of: Parameters<typeof found>) => found(...of).map((m) => `${m.title}: ${m.state}`);

  // The lines and boxes below are what the Japanese reader sent for real pages.
  it('is linked when its lines are close and of a size', () => {
    const island: Line[] = [['リップル', [1122, 1862, 1231, 1906]], ['15位', [1262, 1865, 1336, 1913]], ['アイランド', [1123, 1918, 1249, 1957]], ['41票', [1044, 1923, 1100, 1958]]];
    expect(found(['リップルアイランド'], island)).toMatchObject([{ title: 'リップルアイランド', state: 'linked', box: [1122, 1862, 1249, 1957] }]);
    // Its first line is two characters once the long vowel mark is gone.
    expect(states(['スターソルジャー'], [['スター', [1343, 1863, 1423, 1906]], ['ソルジャー', [1345, 1917, 1474, 1956]]])).toEqual(['スターソルジャー: linked']);
    // Pages read without lines' positions stay as they were.
    expect(states(['リップルアイランド'], island, { overLines: false })).toEqual([]);
  });

  it('is asked about when a line is much smaller, over three lines as well', () => {
    const lines: Line[] = [
      ['ドラゴン', [1645, 152, 2072, 331]],
      ['正義を信じて', [222, 270, 603, 381]],
      ['スピリット', [1645, 286, 2166, 480]],
      ['立ちあがれ！', [226, 388, 586, 492]],
      ['新たなる伝説', [1764, 472, 2045, 531]],
    ];
    const whole = 'ドラゴンスピリット ～新たなる伝説～';
    expect(found([whole], lines)).toMatchObject([{ title: whole, state: 'suggested', box: [1645, 152, 2166, 531] }]);
    // The longer title wins over the one its first lines make.
    expect(states([whole, 'ドラゴンスピリット'], lines)).toEqual([`${whole}: suggested`]);
    expect(states(['ドラゴンスピリット'], lines, { unknown: [whole] })).toEqual([]);
  });

  it('is asked about when its lines are further apart, and not found beside or far below', () => {
    const at = (x: number, y: number) => states(['ほしぞらエンブレム'], [['ほしぞら', [100, 100, 260, 140]], ['エンブレム', [x, y, x + 200, y + 40]]]);
    expect(at(100, 150)).toEqual(['ほしぞらエンブレム: linked']);
    expect(at(100, 200)).toEqual(['ほしぞらエンブレム: suggested']);
    expect(at(220, 150)).toEqual(['ほしぞらエンブレム: suggested']);
    expect(at(100, 300)).toEqual([]);
    expect(at(280, 100)).toEqual([]);
    expect(at(400, 150)).toEqual([]);
  });

  it('is asked about when its number was read as a lone I, and never made with a number alone', () => {
    const fantasy: Line[] = [['ファイナル', [274, 1320, 424, 1365]], ['ファンタジーI', [253, 1383, 444, 1427]]];
    expect(states(['ファイナルファンタジーI'], fantasy)).toEqual(['ファイナルファンタジーI: suggested']);
    expect(states(['ドラゴンクエスト', 'ドラゴンクエスト3'], [['ドラゴンクエスト', [100, 100, 400, 140]], ['3', [100, 145, 400, 185]]])).toEqual(['ドラゴンクエスト: linked']);
  });

  it('takes the place of a shorter title that is only one of its lines', () => {
    const lines: Line[] = [['ほしぞら', [100, 100, 260, 140]], ['エンブレム', [100, 150, 300, 190]]];
    expect(states(['ほしぞらエンブレム', 'エンブレム'], lines)).toEqual(['ほしぞらエンブレム: linked']);
    // Found by itself where it stands by itself.
    expect(states(['ほしぞらエンブレム', 'エンブレム'], [...lines, ['エンブレム', [900, 900, 1100, 940]]])).toHaveLength(2);
  });

  it('is asked about when its last line runs on in katakana, but only after a long first line', () => {
    const two = (a: string, b: string): Line[] => [[a, [100, 100, 400, 140]], [b, [100, 150, 400, 190]]];
    expect(states(['ほしぞらエンブレムバトル'], two('ほしぞらエンブレム', 'バトルポスター'))).toEqual(['ほしぞらエンブレムバトル: suggested']);
    expect(states(['ほしぞらバトル'], two('ほしぞら', 'バトルポスター'))).toEqual([]);
    expect(states(['ほしぞらエンブレムバトル'], two('ほしぞらエンブレム', 'バトル2'))).toEqual([]);
  });

  it('may start with a line in Latin letters', () => {
    const lines: Line[] = [['With You', [100, 100, 300, 140]], ['～みつめていたい～', [100, 150, 400, 185]]];
    expect(states(['With You ～みつめていたい～'], lines)).toEqual(['With You ～みつめていたい～: linked']);
  });
});

describe('a title whose games are all on other consoles than the page names', () => {
  it('is asked about, and linked when the page names its console or none', () => {
    const key = japaneseKey('ほしぞらエンブレム');
    const titles = new Map<string, WindowTitle[]>([
      [key, [{ platformKey: 'game-boy-advance', key, title: 'ほしぞらエンブレム', japanese: { platformKey: 'game-boy-advance', title: 'Star Emblem', day: null }, western: null, ask: false } as unknown as WindowTitle]],
    ]);
    const index = japaneseIndex(titles.keys());
    const state = (consoles: string[], rules = new Map<string, string>()) => {
      const lines = ['ほしぞらエンブレム', ...consoles];
      const page = { n: 1, text: lines.join('\n'), words: lines.map((text, i) => ({ text, box: [0, i * 100, 200, i * 100 + 30] })) } as unknown as Parameters<typeof japaneseMentions>[0];
      return japaneseMentions(page, japaneseTitlesOn(page, titles, index), { index, magazine: 'Made Up', linkAt: 0.9, askAt: 0.5, rules }).map((m) => `${m.title}: ${m.state}`);
    };

    expect(state(['PS2'])).toEqual(['Star Emblem: suggested']);
    expect(state(['プレイステーション2'])).toEqual(['Star Emblem: suggested']);
    expect(state(['ＤＣ版', 'ゲームボーイアドバンス'])).toEqual(['Star Emblem: linked']);
    expect(state(['PS2', 'GBA'])).toEqual(['Star Emblem: linked']);
    expect(state([])).toEqual(['Star Emblem: linked']);
    // The owner's own answer always counts.
    expect(state(['PS2'], new Map([[`${key}|*`, 'game:game-boy-advance|Star Emblem']]))).toEqual(['Star Emblem: linked']);
  });
});

describe('a title on several of the consoles the page names', () => {
  it('is linked to the version printed near it, or to each when two are as near, but only when it is one game', () => {
    const key = japaneseKey('ほしぞらエンブレム');
    const game = (platformKey: string, igdbId: number | null, title: string) =>
      ({ platformKey, key, title: 'ほしぞらエンブレム', japanese: { platformKey, igdbId, title, day: null }, western: null, ask: false }) as unknown as WindowTitle;
    const index = japaneseIndex([key]);
    const state = (ids: [number | null, number | null], consoles: [string, number][], gamecubeTitle = 'Star Emblem', first = 'ほしぞらエンブレム') => {
      const titles = new Map([[key, [game('playstation-2', ids[0], 'Star Emblem'), game('nintendo-gamecube', ids[1], gamecubeTitle)]]]);
      const lines: [string, number][] = [[first, 0], ...consoles];
      const page = { n: 1, text: lines.map(([t]) => t).join('\n'), words: lines.map(([text, top]) => ({ text, box: [0, top, 200, top + 30] })) } as unknown as Parameters<typeof japaneseMentions>[0];
      return japaneseMentions(page, japaneseTitlesOn(page, titles, index), { index, magazine: 'Made Up', linkAt: 0.9, askAt: 0.5, rules: new Map() }).map((m) => `${m.platformKey} ${m.title}: ${m.state}`);
    };

    expect(state([7, 7], [['PS2', 400], ['GC', 40]])).toEqual(['nintendo-gamecube Star Emblem: linked']);
    expect(state([7, 7], [['PS2', 40], ['GC', 400]])).toEqual(['playstation-2 Star Emblem: linked']);
    // Neither clearly nearest, but both near: the nearer one wins.
    expect(state([7, 7], [['PS2', 60], ['GC', 80]])).toEqual(['playstation-2 Star Emblem: linked']);
    expect(state([7, 7], [['PS2', 80], ['GC', 60]])).toEqual(['nintendo-gamecube Star Emblem: linked']);
    // Both on one line are as near: each name gets its own link.
    expect(state([7, 7], [['PS2/GC', 40]], 'Night Emblem')).toEqual(['playstation-2 Star Emblem: linked', 'nintendo-gamecube Night Emblem: linked']);
    // Too far away to belong to the title, they settle nothing, so it is asked about.
    expect(state([7, 7], [['PS2', 400], ['GC', 440]])).toEqual(['playstation-2 Star Emblem: suggested']);
    expect(state([7, 7], [['PS2', 440], ['GC', 400]])).toEqual(['playstation-2 Star Emblem: suggested']);
    expect(state([7, 7], [['PS2/GC', 400]])).toEqual(['playstation-2 Star Emblem: suggested']);
    // The only one of its consoles on the page counts from anywhere.
    expect(state([7, 7], [['PS2', 400]])).toEqual(['playstation-2 Star Emblem: linked']);
    expect(state([7, 7], [['GC', 400]])).toEqual(['nintendo-gamecube Star Emblem: linked']);
    // A console the game isn't on, printed nearest, leaves it to the game's own.
    expect(state([7, 7], [['GBA', 35], ['GC', 80], ['PS2', 400]], 'Night Emblem')).toEqual(['nintendo-gamecube Night Emblem: linked']);
    // Different games, or ones we can't tell are the same, are asked about however near a console is.
    expect(state([7, 8], [['PS2', 400], ['GC', 40]])).toEqual(['playstation-2 Star Emblem: suggested']);
    expect(state([null, 7], [['PS2', 400], ['GC', 40]])).toEqual(['playstation-2 Star Emblem: suggested']);

    // A console directly against the title settles it even between different games.
    const against = (first: string) => state([7, 8], [['PS2', 40], ['GC', 400]], 'Night Emblem', first);
    const gamecube = ['nintendo-gamecube Night Emblem: linked'];
    const asked = ['playstation-2 Star Emblem: suggested', 'nintendo-gamecube Night Emblem: suggested'];
    for (const first of ['GCほしぞらエンブレム', 'ＧＣ『ほしぞらエンブレム』', 'ほしぞらエンブレムGC版', '『ほしぞらエンブレム』(GC)', 'ゲームキューブ版ほしぞらエンブレム']) expect(against(first), first).toEqual(gamecube);
    // One that no version is on, one after a space, and one that may belong to the title before don't.
    for (const first of ['GBAほしぞらエンブレム', 'GC ほしぞらエンブレム', '『よぞら』GC『ほしぞらエンブレム』']) expect(against(first), first).toEqual(asked);
  });
});

describe('a title listed on a console with no game known there', () => {
  it("is asked about when the page names that console, unless the known game's console is against it or nearest", () => {
    const title = 'ほしぞらエンブレム';
    const key = japaneseKey(title);
    const index = japaneseIndex([key]);
    const game = { platformKey: 'nintendo-gamecube', igdbId: 7, title: 'Star Emblem', day: '2003-05-01' };
    const titles = japaneseTitlesIn(
      [
        { platformKey: 'playstation-2', key, title, japanese: null, western: null },
        { platformKey: 'nintendo-gamecube', key, title, japanese: game, western: null },
      ] as unknown as Parameters<typeof japaneseTitlesIn>[0],
      { from: '2003-01-01', to: '2003-12-31', keep: () => true },
    );
    const state = (consoles: [string, number][], first = title) => {
      const lines: [string, number][] = [[first, 0], ...consoles];
      const page = { n: 1, text: lines.map(([t]) => t).join('\n'), words: lines.map(([text, top]) => ({ text, box: [0, top, 200, top + 30] })) } as unknown as Parameters<typeof japaneseMentions>[0];
      return japaneseMentions(page, japaneseTitlesOn(page, titles, index), { index, magazine: 'Made Up', linkAt: 0.9, askAt: 0.5, rules: new Map() }).map((m) => `${m.platformKey} ${m.title}: ${m.state}`);
    };
    const linked = ['nintendo-gamecube Star Emblem: linked'];
    const asked = ['nintendo-gamecube Star Emblem: suggested'];

    expect(state([['PS2', 400], ['GC', 440]])).toEqual(asked);
    expect(state([['PS2', 40], ['GC', 400]])).toEqual(asked);
    expect(state([['PS2', 400], ['GC', 40]])).toEqual(linked);
    expect(state([['PS2', 40], ['GC', 400]], `GC${title}`)).toEqual(linked);
    expect(state([['GC', 400]])).toEqual(linked);
    // A console it isn't listed on changes nothing.
    expect(state([['GBA', 400], ['GC', 440]])).toEqual(linked);
  });
});

describe('a title that is a single word', () => {
  const state = (title: string, lines: [text: string, top: number][]) => {
    const key = japaneseKey(title);
    const titles = new Map([[key, [{ platformKey: 'game-boy', key, title, japanese: { platformKey: 'game-boy', title: 'The Game', day: null }, western: null, ask: false } as unknown as WindowTitle]]]);
    const index = japaneseIndex(titles.keys());
    const page = { n: 1, text: lines.map(([t]) => t).join('\n'), words: lines.map(([text, top]) => ({ text, box: [0, top, 400, top + 30] })) } as unknown as Parameters<typeof japaneseMentions>[0];
    return japaneseMentions(page, japaneseTitlesOn(page, titles, index), { index, magazine: 'Made Up', linkAt: 0.9, askAt: 0.5, rules: new Map() }).map((m) => m.state);
  };

  it('is left out of running text when short, and asked about near its console', () => {
    expect(state('テニス', [['週末はテニスをした', 0]])).toEqual([]);
    expect(state('テニス', [['週末はテニスをした', 0], ['ゲームボーイ', 2000]])).toEqual([]);
    expect(state('テニス', [['週末はテニスをした', 0], ['ゲームボーイ', 40]])).toEqual(['suggested']);
  });

  it('is only asked about in running text when longer, and never inside a longer name', () => {
    expect(state('パワーストーン', [['新作のパワーストーンを遊ぶ', 0]])).toEqual(['suggested']);
    expect(state('パワーストーン', [['新作のパワーストーン・ジュニアを遊ぶ', 0]])).toEqual([]);
  });

  it('is linked alone on its line or in title quotes', () => {
    expect(state('パワーストーン', [['パワーストーン', 0]])).toEqual(['linked']);
    expect(state('テニス', [['新作の『テニス』を遊ぶ', 0]])).toEqual(['linked']);
  });
});

describe("a title the page's console has only from the West", () => {
  it('is asked about when Japan had it on the add-on for that console, and linked when Japan had it there too', () => {
    const title = 'ほしぞらエンブレム';
    const key = japaneseKey(title);
    const index = japaneseIndex([key]);
    const game = (platformKey: string) => ({ platformKey, igdbId: 7, title: 'Star Emblem', day: '1988-11-01' });
    const state = (japanese: ReturnType<typeof game> | null) => {
      const titles = new Map([[key, [
        { platformKey: 'famicom', key, title, japanese, western: game('nintendo-entertainment-system'), ask: false },
        { platformKey: 'famicom-disk-system', key, title, japanese: game('famicom-disk-system'), western: null, ask: false },
      ] as unknown as WindowTitle[]]]);
      const page = { n: 1, text: `${title}\nファミコン`, words: [title, 'ファミコン'].map((text, i) => ({ text, box: [0, i * 40, 200, i * 40 + 30] })) } as unknown as Parameters<typeof japaneseMentions>[0];
      return japaneseMentions(page, japaneseTitlesOn(page, titles, index), { index, magazine: 'Made Up', linkAt: 0.9, askAt: 0.5, rules: new Map() }).map((m) => m.state);
    };
    expect(state(null)).toEqual(['suggested']);
    expect(state(game('famicom'))).toEqual(['linked']);
  });
});

describe('a title that names a complete edition', () => {
  it("doesn't link the plain game too when the edition is its own game, unless the plain title is printed as well", () => {
    const platformKey = 'sega-dreamcast';
    const game = (title: string, japanese: [number, string], western: [number, string]) => {
      const version = ([igdbId, name]: [number, string]) => ({ platformKey, igdbId, title: name, day: null });
      return { platformKey, key: japaneseKey(title), title, japanese: version(japanese), western: version(western), ask: false } as WindowTitle;
    };
    const state = (lines: string[], edition: [number, string] = [8, 'Star Emblem Zero X'], rules = new Map<string, string>()) => {
      const games = [game('ほしぞらエンブレム', [7, 'Hoshizora Emblem'], [7, 'Star Emblem Zero']), game('ほしぞらエンブレム 完全版', edition, [7, 'Star Emblem Zero'])];
      const titles = new Map(games.map((g) => [g.key, [g]]));
      const index = japaneseIndex([...titles.keys()]);
      const page = { n: 1, text: lines.join('\n'), words: [] } as unknown as Parameters<typeof japaneseMentions>[0];
      return japaneseMentions(page, japaneseTitlesOn(page, titles, index), { index, magazine: 'Made Up', linkAt: 0.9, askAt: 0.5, rules }).map((m) => `${m.title}: ${m.state}`);
    };

    expect(state(['ほしぞらエンブレム 完全版'])).toEqual(['Star Emblem Zero X: linked']);
    expect(state(['ほしぞらエンブレム 完全版', 'ほしぞらエンブレム']).sort()).toEqual(['Hoshizora Emblem: linked', 'Star Emblem Zero X: linked', 'Star Emblem Zero: linked']);
    // Not a game of its own: the plain game's versions, as for any title.
    expect(state(['ほしぞらエンブレム 完全版'], [7, 'Hoshizora Emblem'])).toEqual(['Hoshizora Emblem: linked', 'Star Emblem Zero: linked']);
    // The owner said it isn't the edition, so the plain game is what's left.
    const not = new Map([[`${japaneseKey('ほしぞらエンブレム 完全版')}|*`, `notgame:${platformKey}|Star Emblem Zero X`]]);
    expect(state(['ほしぞらエンブレム 完全版'], undefined, not)).toEqual(['Star Emblem Zero: linked']);
  });
});

describe('a title whose line goes on with more of a title', () => {
  const title = 'ほしぞらエンブレム';
  const state = (line: string, listed = title) => {
    const platformKey = 'sega-dreamcast';
    const game = { platformKey, key: japaneseKey(listed), title: listed, japanese: { platformKey, igdbId: 7, title: 'Star Emblem', day: null }, western: null, ask: false } as WindowTitle;
    const titles = new Map([[game.key, [game]]]);
    const index = japaneseIndex([...titles.keys()]);
    const page = { n: 1, text: line, words: [] } as unknown as Parameters<typeof japaneseMentions>[0];
    return japaneseMentions(page, japaneseTitlesOn(page, titles, index), { index, magazine: 'Made Up', linkAt: 0.9, askAt: 0.5, rules: new Map() }).map((m) => m.state).join() || 'none';
  };
  const all = (lines: string[], as: string) => Object.fromEntries(lines.map((l) => [l, as]));

  it('is asked about, while grammar, brackets, a console or a date after it still link', () => {
    const states = (lines: string[]) => Object.fromEntries(lines.map((l) => [l, state(l)]));

    const longer = ['Plus', ' Plus', 'Ｐｌｕｓ', '+ワンダホー!', '～星の旅人～', ' -星の旅人-', ':星の旅人'].map((a) => title + a);
    expect(states(longer)).toEqual(all(longer, 'suggested'));
    const whole = [title, ...['の新作', 'は楽しい', 'が登場', '(DC)', ' DC版', ' DC', ' 12月24日発売', ':12月24日', ':発売中', ' 5800円'].map((a) => title + a), `『${title}』Plus`, `「${title}」が登場`];
    expect(states(whole)).toEqual(all(whole, 'linked'));
  });

  it("reads a Roman numeral whole, so only what's after it counts as more", () => {
    const numerals = ['II', 'III', 'IV', 'V', 'VI', 'IX', 'X', 'XII', 'ＩＶ', 'Ⅳ', '4'];
    const states = (after: string) => Object.fromEntries(numerals.map((n) => [n, state(`${title}${n}${after}`, title + n)]));
    expect(states('')).toEqual(all(numerals, 'linked'));
    expect(states('が登場')).toEqual(all(numerals, 'linked'));
    expect(states(' Plus')).toEqual(all(numerals, 'suggested'));
    expect(state(`${title}V II`, `${title}V`)).toBe('suggested');
    // An X on its own is a letter, so the II is a sequel's number: another game, not found at all.
    expect(state(`${title}X II`, `${title}X`)).toBe('none');
  });

  it('asks about a title marked ask only, and passes nothing on from it', async () => {
    const g = await testApp();
    const game = (platform: string, igdbId: number, name: string) => {
      g.db.insert(platforms).values({ key: platform, name: platform, source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
      const platformId = g.db.select().from(platforms).all().find((p) => p.key === platform)!.id;
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames: [], released: '1993-09-01' }) }).run();
    };
    const title = (platform: string, printed: string, latin: string, igdbId: number | null, askOnly = false, source: 'mame' | 'wikidata' = 'mame') =>
      g.db.insert(japaneseTitles).values({ source, platform, key: japaneseKey(printed), family: `${source}-${printed}`, title: printed, latin, western: '[]', igdbId, askOnly }).run();
    const service = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    const text = 'リンゴクエスト';
    const state = (rules = new Map<string, string>()) => {
      const found = japaneseTitlesIn(service.titles(), { from: '1993-06-01', to: '1994-12-31', keep: () => true });
      const index = japaneseIndex([...found.keys()]);
      const page = { n: 1, text, words: [{ text, box: [0, 0, 200, 30] }] } as unknown as Parameters<typeof japaneseMentions>[0];
      return japaneseMentions(page, japaneseTitlesOn(page, found, index), { index, magazine: 'Made Up', linkAt: 0.9, askAt: 0.5, rules })
        .map((m) => [m.title, m.state]);
    };
    game('super-famicom', 40, 'Ringo Quest');
    game('super-famicom', 41, 'Ringo Quest Deluxe');
    title('super-famicom', text, 'Ringo Quest', 40, true);
    const marked = service.version();
    expect(service.titles()).toMatchObject([{ askOnly: true, japanese: { igdbId: 40 } }]);
    expect(state()).toEqual([['Ringo Quest', 'suggested']]);
    expect(state(new Map([[`${japaneseKey(text)}|*`, 'notgame:super-famicom|Ringo Quest']]))).toEqual([]);

    // An ordinary tie of the same title wins.
    title('super-famicom', text, '', 41, false, 'wikidata');
    expect(state()).toEqual([['Ringo Quest Deluxe', 'linked']]);
    g.db.delete(japaneseTitles).where(eq(japaneseTitles.source, 'wikidata')).run();

    // Another console's same title, and a series' next number, learn nothing from it until it's an ordinary tie.
    for (const platform of ['famicom', 'super-famicom']) game(platform, 50, 'Momo Land');
    game('famicom', 60, 'Kaki Fighter 2');
    game('super-famicom', 61, 'Kaki Fighter 3');
    title('famicom', 'モモランド', 'Momo Land', 50, true);
    title('famicom', 'カキファイター2', 'Kaki Fighter 2', 60, true);
    title('super-famicom', 'モモランド', '', null);
    title('super-famicom', 'カキファイター3', '', null);
    const related = () => g.db.select().from(japaneseTitles).where(eq(japaneseTitles.platform, 'super-famicom')).all().map((r) => r.relatedId).filter((id) => id !== null).sort();
    service.tie('super-famicom');
    expect(related()).toEqual([]);
    // Tying again works the mark out anew.
    service.tie('famicom');
    service.tie('super-famicom');
    expect(related()).toEqual([50, 61]);
    expect(g.db.select().from(japaneseTitles).all().some((r) => r.askOnly)).toBe(false);
    expect(state()).toEqual([['Ringo Quest', 'linked']]);
    expect(service.version()).not.toBe(marked);
    await g.app.close();
  });

  it('asks about a title only its spelling ties, when it sounds like exactly one game', async () => {
    const g = await testApp();
    g.db.insert(platforms).values({ key: 'super-famicom', name: 'Super Famicom', source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
    const platformId = g.db.select().from(platforms).all().find((p) => p.key === 'super-famicom')!.id;
    const game = (igdbId: number, name: string, altNames: string[] = []) =>
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames, released: '1993-09-01' }) }).run();
    const title = (printed: string) =>
      g.db.insert(japaneseTitles).values({ source: 'wikidata', platform: 'super-famicom', key: japaneseKey(printed), family: printed, title: printed, latin: '', western: '[]' }).run();
    game(1, 'Crystal Dragon');
    game(2, 'Silver Country');
    game(3, 'Silver Gantry');
    game(4, 'Momo Land');
    game(5, 'Blue Country Road');
    game(6, 'Aoi Michi', ['ブルーカントリーロード']);
    game(7, 'Aoi Michi Special', ['ブルーカントリーロード']);
    game(8, 'Tonari no Machi', ['レッドカントリーロード']);
    title('クリスタルドラゴン');
    title('クリスタルドラゴン2'); // Another number.
    title('聖クリスタルドラゴン'); // Kanji can't be sounded out.
    title('シルバーカントリー'); // Another game's name is nearly the same.
    title('モモランド'); // Too short to say anything.
    title('ブルーカントリーロード'); // Its name is two other games': not for the spelling to settle.
    title('レッドカントリーロード'); // Its name is one game's, so the spelling isn't asked.
    const service = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    const tied = () => g.db.select().from(japaneseTitles).all().filter((r) => r.relatedId !== null).map((r) => [r.title, r.relatedId, r.askOnly]);
    service.tie('super-famicom');
    expect(tied()).toEqual([['クリスタルドラゴン', 1, true], ['レッドカントリーロード', 8, false]]);
    expect(service.titles().find((t) => t.title === 'クリスタルドラゴン')).toMatchObject({ askOnly: true, japanese: { igdbId: 1 } });

    // Worked out anew: a second game that sounds the same leaves the title alone.
    game(9, 'Krystal Dragon');
    service.tie('super-famicom');
    expect(tied()).toEqual([['レッドカントリーロード', 8, false]]);
    expect(g.db.select().from(japaneseTitles).all().some((r) => r.askOnly)).toBe(false);
    await g.app.close();
  });

  it('asks about a title tied by its name when its spelling is only another game', async () => {
    const g = await testApp();
    g.db.insert(platforms).values({ key: 'super-famicom', name: 'Super Famicom', source: 'user', createdAt: '2026-01-01' }).onConflictDoNothing().run();
    const platformId = g.db.select().from(platforms).all().find((p) => p.key === 'super-famicom')!.id;
    const game = (igdbId: number, name: string, altNames: string[] = []) =>
      g.db.insert(igdbGames).values({ platformId, igdbId, data: JSON.stringify({ id: igdbId, name, altNames, released: '1993-09-01' }) }).run();
    const title = (printed: string, givenId: number | null = null) =>
      g.db.insert(japaneseTitles).values({ source: 'wikidata', platform: 'super-famicom', key: japaneseKey(printed), family: printed, title: printed, latin: '', western: '[]', givenId }).run();
    game(1, 'Crystal Dragon');
    game(2, 'Dragon Collection', ['クリスタルドラゴン']);
    game(3, 'Silver Country', ['シルバーカントリー']);
    game(4, 'Silver Country');
    game(5, 'Tonari no Machi', ['レッドカントリーロード']);
    game(6, 'Blue Country Road');
    game(7, 'Aoi Michi');
    title('クリスタルドラゴン'); // Its name is one game's, its spelling another's.
    title('シルバーカントリー'); // Its spelling is that game's too, and one more's.
    title('レッドカントリーロード'); // Its spelling is no game's.
    title('ブルーカントリーロード', 7); // The source itself says which game: the spelling has no say.
    const service = new JapaneseTitleService(g.db, pino({ level: 'silent' }));
    service.tie('super-famicom');
    expect(g.db.select().from(japaneseTitles).all().map((r) => [r.title, r.igdbId, r.relatedId, r.askOnly])).toEqual([
      ['クリスタルドラゴン', null, 2, true],
      ['シルバーカントリー', null, 3, false],
      ['レッドカントリーロード', null, 5, false],
      ['ブルーカントリーロード', 7, null, false],
    ]);
    await g.app.close();
  });
});

describe('a short single word in a release list', () => {
  const key = japaneseKey('ほしぞら');
  const titles = new Map<string, WindowTitle[]>([
    [key, [{ platformKey: 'game-boy-advance', key, title: 'ほしぞら', japanese: { platformKey: 'game-boy-advance', title: 'Star Sky', day: null }, western: null, ask: false } as unknown as WindowTitle]],
  ]);
  const index = japaneseIndex(titles.keys());
  const states = (text: string) => {
    const page = { n: 1, text, words: [{ text, box: [0, 0, 400, 30] }] } as unknown as Parameters<typeof japaneseMentions>[0];
    return japaneseMentions(page, japaneseTitlesOn(page, titles, index), { index, magazine: 'Made Up', linkAt: 0.85, askAt: 0.6, rules: new Map() }).map((m) => m.state);
  };

  it("is asked about when it starts the line and its maker follows, though the bracket is read as a kana", () => {
    for (const line of ['ほしぞら<まちソフト>', '2日ほしぞらくまちソフト>', '12日●ほしぞら(ダウンロード版)＜まちソフト＞3700円']) expect(states(line), line).toEqual(['suggested']);
  });

  it('is still left out of running text', () => {
    for (const line of ['ほしぞらがきれい', 'きれいなほしぞら<まちソフト>', 'ほしぞら(よる)をみる', 'ほしぞらくらい']) expect(states(line), line).toEqual([]);
  });
});

describe('a game both matchings found on a page', () => {
  const mention = (state: 'linked' | 'suggested', more: Partial<PageMention> = {}) =>
    ({ page: 1, platformKey: 'nintendo-3ds', title: 'Star Emblem', printed: 'STAR EMBLEM', confidence: state === 'linked' ? 0.95 : 0.7, box: [0, 0, 1, 1], state, kind: null, score: null, consoles: [], ...more }) as PageMention;
  const japanese = { printed: 'ほしぞらエンブレム' };
  const merge = (english: PageMention[], found: PageMention[], rules = new Map<string, string>()) => mergeMentions(english, found, { magazine: 'Made Up', rules });

  it('keeps the surer result, with the review', () => {
    const [kept, ...rest] = merge([mention('suggested', { kind: 'review', score: '30/40' })], [mention('linked', japanese)]);
    expect(rest).toEqual([]);
    expect(kept).toMatchObject({ state: 'linked', confidence: 0.95, printed: 'ほしぞらエンブレム', kind: 'review', score: '30/40' });
    const linked = mention('linked');
    expect(merge([linked], [mention('suggested', japanese)])).toEqual([{ ...linked, keys: [printedKey('STAR EMBLEM'), japaneseKey(japanese.printed)] }]);
    expect(merge([linked], [mention('linked', japanese)])).toMatchObject([linked]);
  });

  it('is a question when they disagree about the console, unless the owner has answered', () => {
    const other = { ...japanese, platformKey: 'playstation-vita' };
    expect(merge([mention('linked')], [mention('linked', other)])).toMatchObject([{ state: 'suggested', confidence: 0.7, platformKey: 'nintendo-3ds' }]);
    expect(merge([mention('suggested')], [mention('linked', other)])).toMatchObject([{ state: 'suggested', confidence: 0.7, platformKey: 'playstation-vita' }]);
    expect(merge([mention('linked', { confidence: 1 })], [mention('linked', other)])).toMatchObject([{ state: 'suggested' }]);
    const answer = (printed: string, console: string) => new Map([[`${printed}|*`, `game:${console}|Star Emblem`]]);
    expect(merge([mention('linked')], [mention('linked', other)], answer(printedKey('STAR EMBLEM'), 'nintendo-3ds'))).toMatchObject([{ state: 'linked', platformKey: 'nintendo-3ds' }]);
    expect(merge([mention('linked')], [mention('linked', other)], answer(japaneseKey(japanese.printed), 'playstation-vita'))).toMatchObject([{ state: 'linked', platformKey: 'playstation-vita' }]);
  });

  it('leaves alone what only one of them found', () => {
    const [a, b] = [mention('linked'), mention('suggested', { ...japanese, title: 'Moon Emblem' })];
    expect(merge([a], [b])).toEqual([a, b]);
    expect(merge([a], [])).toEqual([a]);
  });
});
