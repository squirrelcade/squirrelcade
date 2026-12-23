import { describe, expect, it } from 'vitest';
import { japaneseKey } from './japanese.js';
import { findJapaneseTitles, japaneseConsoles, japaneseIndex } from './japaneseSpotting.js';

const index = japaneseIndex(['アランドラ', 'アランドラ2 魔進化の謎', 'グローランサー', '鋼鉄帝国', 'マリオ', '魔界'].map(japaneseKey));
const found = (text: string) => findJapaneseTitles(text, index).map((f) => f.key);

describe('findJapaneseTitles', () => {
  it('finds titles however they are printed, the longest first', () => {
    expect(found('新作『グロ―ランサ―』と鋼鉄帝国')).toEqual(['グロランサ', '鋼鉄帝国']);
    expect(found('アランドラII 魔進化の謎')).toEqual(['アランドラ2魔進化の謎']);
    expect(found('「アランドラ」ファンへ')).toEqual(['アランドラ']);
  });

  it('leaves out short titles, parts of longer words and other games in the series', () => {
    expect(found('魔界の話')).toEqual([]);
    expect(found('マリオネット')).toEqual([]);
    expect(found('アランドラ3')).toEqual([]);
    expect(found('アランドラ 3')).toEqual([]);
    expect(found('アランドラ 12月発売')).toEqual(['アランドラ']);
    expect(found('Alundra 2')).toEqual([]);
  });

  it('says when a title may be part of a longer word', () => {
    expect(findJapaneseTitles('鋼鉄帝国軍', index)).toEqual([{ key: '鋼鉄帝国', at: 0, joined: true }]);
    expect(findJapaneseTitles('鋼鉄帝国 発売', index)).toEqual([{ key: '鋼鉄帝国', at: 0, joined: false }]);
  });

  it('asks about a long title that katakana runs into, but not a short one', () => {
    const long = japaneseKey('アランドラ・フェスティバルパレード');
    const both = japaneseIndex([long, japaneseKey('アランドラ')]);
    expect(findJapaneseTitles('ゲームアランドラフェスティバルパレード PS', both)).toEqual([{ key: long, at: 2, joined: true }]);
    expect(findJapaneseTitles('ゲームアランドラ PS', both)).toEqual([]);
    expect(findJapaneseTitles('アランドラフェスティバルパレードズ', both)).toEqual([]);
  });
});

describe('japaneseConsoles', () => {
  it('reads names written out, in full-width letters, and short beside Japanese text', () => {
    expect(japaneseConsoles('プレイステーション２ソフト')).toEqual(['playstation-2']);
    expect(japaneseConsoles('スーパーファミコン')).toEqual(['super-famicom', 'super-nintendo']);
    expect(japaneseConsoles('ＤＣ版と【SS】')).toEqual(['sega-dreamcast', 'sega-saturn']);
    expect(japaneseConsoles('ニンテンドウ64\nPS')).toEqual(['nintendo-64', 'playstation']);
    expect(japaneseConsoles('ディスクシステム')).toEqual(['famicom-disk-system']);
  });

  it('reads a name whose small marks were misread', () => {
    expect(japaneseConsoles('ブレイステーション２')).toEqual(['playstation-2']);
    expect(japaneseConsoles('ケームボーイアトバンス')).toEqual(['game-boy-advance']);
    expect(japaneseConsoles('ブァミコン通信')).toEqual([]);
  });

  it('leaves out magazine names, the DualShock pad and letters that are something else', () => {
    expect(japaneseConsoles('ファミコン通信')).toEqual([]);
    expect(japaneseConsoles('AC(DS対応)')).toEqual([]);
    expect(japaneseConsoles('THE DC COMICS, 4GB')).toEqual([]);
  });
});
