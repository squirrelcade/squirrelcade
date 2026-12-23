import { afterEach, describe, expect, it } from 'vitest';
import { japaneseTitles, japaneseTitleSync } from './db/schema.js';
import { MAME_VERSION, readMameList } from './japaneseTitles.js';
import { testApp, type TestApp } from './test-helpers.js';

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

  it('refuses anything that is not a whole list', () => {
    expect(() => readMameList('<html>Not found</html>')).toThrow('software list');
    expect(() => readMameList(LIST.slice(0, LIST.length / 2))).toThrow('software list');
  });
});

describe('downloading Japanese titles', () => {
  let g: TestApp;
  afterEach(() => g.cleanup());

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
    expect((await g.tasks.runNow('japanese-titles'))?.message).toBe('8 Japanese titles on 2 consoles; failed, so their old titles stay: famicom');
    expect(asked).toHaveLength(3);
    expect(asked[0]).toBe(`https://raw.githubusercontent.com/mamedev/mame/${MAME_VERSION}/hash/snes.xml`);
    expect(sync()).toEqual({
      'super-famicom': [MAME_VERSION, 4, null],
      famicom: [null, 0, 'the download answered 404'],
      playstation: [MAME_VERSION, 4, null],
    });

    // Only the one that failed is asked for again, then none.
    broken = 'none';
    await g.tasks.runNow('japanese-titles');
    expect(asked).toHaveLength(4);
    expect(stored()).toHaveLength(12);
    expect((await g.tasks.runNow('japanese-titles'))?.message).toBe('The Japanese titles are already here');
    expect(asked).toHaveLength(4);

    // From an older version, and the new one can't be had: the titles here stay, still marked as the old version's.
    g.db.update(japaneseTitleSync).set({ version: 'mame0001' }).run();
    broken = '.xml';
    await g.tasks.runNow('japanese-titles');
    expect(stored()).toHaveLength(12);
    expect(sync().famicom).toEqual(['mame0001', 4, 'the download answered 404']);
  });
});
