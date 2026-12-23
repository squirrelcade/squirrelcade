import { describe, expect, it } from 'vitest';
import { japaneseKey } from './japanese.js';

/** Titles as Japanese magazines printed them. */
const TITLES: [string, string][] = [
  ['グローランサー', 'グロランサ'],
  ['鋼鉄帝国', '鋼鉄帝国'],
  ['BIOHAZARD -CODE:Veronica- 完全版', 'biohazardcodeveronica完全版'],
  ['バイオハザード コード:ベロニカ 完全版', 'バイオハザドコドベロニカ完全版'],
  ['バイオハザード0', 'バイオハザド0'],
  ['バイオハザード4', 'バイオハザド4'],
  ['ミズバク大冒険', 'ミズバク大冒険'],
  ['マリオテニス GC', 'マリオテニスgc'],
  ['マリオストーリー2', 'マリオストリ2'],
  ['デジタル・デビル・サーガ ~アバタール・チューナー~', 'デジタルデビルサガアバタルチュナ'],
  ['クラッシュ・バンディクー カーニバル', 'クラッシュバンディクカニバル'],
  ['幻想水滸伝IV', '幻想水滸伝4'],
  ['ストームロード', 'ストムロド'],
  ['ファイアーエムブレム 蒼炎の軌跡', 'ファイアエムブレム蒼炎の軌跡'],
  ['エースコンバット5 ジ・アンサング・ウォー', 'エスコンバット5ジアンサングウォ'],
  ['3年B組金八先生 伝説の教壇に立て!', '3年b組金八先生伝説の教壇に立て'],
  ['ファイナルファンタジーXII', 'ファイナルファンタジ12'],
  ['ファイナルファンタジーI・IIアドバンス', 'ファイナルファンタジ1.2アドバンス'],
  ['キラー7', 'キラ7'],
  ['HOMELAND(ホームランド)', 'homelandホムランド'],
  ['マット・ホフマン プロBMX 2003', 'マットホフマンプロbmx2003'],
  ['イリスのアトリエ エターナルマナ', 'イリスのアトリエエタナルマナ'],
  ['天外魔境III NAMIDA', '天外魔境3namida'],
  ['キングダム ハーツ II', 'キングダムハツ2'],
  ['アランドラ2 魔進化の謎', 'アランドラ2魔進化の謎'],
  ['デビル メイ クライ 3', 'デビルメイクライ3'],
  ['アークザラッドIII', 'アクザラッド3'],
  ['アークIII', 'アク3'],
  ['デッド オア アライブ アルティメット', 'デッドオアアライブアルティメット'],
  ['天誅 紅', '天誅紅'],
  ['グラディウスV', 'グラディウス5'],
  ['サクラ大戦V ~さらば愛しき人よ~', 'サクラ大戦5さらば愛しき人よ'],
  ['トゥハート2', 'トゥハト2'],
  ['ゼノサーガ エピソードII[善悪の彼岸]', 'ゼノサガエピソド2善悪の彼岸'],
  ['テイルズ オブ リバース', 'テイルズオブリバス'],
  ['テイルズ オブ シンフォニア', 'テイルズオブシンフォニア'],
  ['ドラゴンクエストVIII 空と海と大地と呪われし姫君', 'ドラゴンクエスト8空と海と大地と呪われし姫君'],
  ['サイレントヒル4 ザ ルーム', 'サイレントヒル4ザルム'],
  ['グランツーリスモ4', 'グランツリスモ4'],
  ['ザ・キックボクシング', 'ザキックボクシング'],
  ['メタルギア ソリッド 3 スネークイーター', 'メタルギアソリッド3スネクイタ'],
  ["J.LEAGUE プロサッカークラブをつくろう!'04", 'jleagueプロサッカクラブをつくろう04'],
  ['実況パワフルプロ野球11', '実況パワフルプロ野球11'],
];

const same = (...ways: string[]) => {
  expect(japaneseKey(ways[0]!)).not.toBe('');
  expect(new Set(ways.map(japaneseKey)).size, ways.join(' / ')).toBe(1);
};
const differ = (a: string, b: string) => expect(japaneseKey(a), `${a} / ${b}`).not.toBe(japaneseKey(b));

describe('japaneseKey', () => {
  it.each(TITLES)('%s', (title, key) => expect(japaneseKey(title)).toBe(key));

  it('gives each title its own key', () => {
    expect(new Set(TITLES.map(([t]) => japaneseKey(t))).size).toBe(TITLES.length);
  });

  it('reads full and half width alike', () => {
    same('ドラゴンクエストVIII', 'ﾄﾞﾗｺﾞﾝｸｴｽﾄVIII', 'ドラゴンクエストＶＩＩＩ', 'ドラゴンクエストⅧ', 'ドラゴンクエスト８');
    same('マット・ホフマン プロBMX 2003', 'ﾏｯﾄ･ﾎﾌﾏﾝ　ﾌﾟﾛｂｍｘ２００３');
    same('バイオハザード', 'ハ゛イオハサ゛ート゛');
  });

  it('takes long vowel marks however they are written or read', () => {
    same('カーニバル', 'カ~ニバル', 'カ〜ニバル', 'カ-ニバル', 'カ―ニバル', 'カ一ニバル', 'ｶｰﾆﾊﾞﾙ', 'カニバル');
    same('キラー7', 'キラ一 7');
  });

  it('keeps the kanji for one', () => {
    expect(japaneseKey('ドラゴンボール一番')).toBe('ドラゴンボル一番');
    expect(japaneseKey('一休さん')).toBe('一休さん');
    expect(japaneseKey('天下一武道会')).toBe('天下一武道会');
  });

  it('leaves out middle dots, spaces and line breaks', () => {
    same('ジ・アンサング・ウォー', 'ジ アンサング ウォー', 'ジアンサングウォー', 'ジ･アンサング･ウォー', 'ジ·アンサング\nウォー');
  });

  it('reads roman and kanji numbers as digits', () => {
    same('ファイナルファンタジーI', 'ファイナルファンタジー1', 'ファイナルファンタジー Ⅰ');
    same('第3次スーパーロボット大戦', '第三次スーパーロボット大戦', '第３次スーパーロボット大戦');
    expect(japaneseKey('第十一話')).toBe('第十一話');
  });

  it('leaves letters that are not numbers', () => {
    expect(japaneseKey('ロックマンX')).toBe('ロックマンx');
    expect(japaneseKey('仮面ライダーV3')).toBe('仮面ライダv3');
    expect(japaneseKey('ゲーム I LOVE')).toBe('ゲムilove');
  });

  it('never runs two numbers together', () => {
    differ('ファイナルファンタジーI・II', 'ファイナルファンタジー12');
    differ('ロックマン1 2', 'ロックマン12');
    differ('ロックマン1ー2', 'ロックマン12');
  });

  it('keeps voicing marks and small kana', () => {
    differ('バス', 'パス');
    differ('ハス', 'バス');
    differ('トゥハート', 'トウハート');
  });

  it('is empty with nothing Japanese to go by', () => {
    for (const s of ['', '2003', '１２', 'IV', 'Ⅳ', 'FINAL FANTASY XII', 'ー', '・~ー 3', '™']) expect(japaneseKey(s), s).toBe('');
  });
});
