import { describe, expect, it } from 'vitest';
import { japaneseKey } from './japanese.js';
import { findJapaneseTitles, japaneseIndex } from './japaneseSpotting.js';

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
