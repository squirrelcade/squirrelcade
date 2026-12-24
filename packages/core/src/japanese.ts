/**
 * Japanese titles as compared. A key of their own, beside the English one (spotWord keeps only a to z and digits, so
 * a Japanese title comes out of it empty or as its number): the English matching never reads this file.
 */

const JAPANESE = '\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Han}';
const ANY_JAPANESE = new RegExp(`[${JAPANESE}]`, 'u');

/** The long vowel mark and what it's printed or read as: dashes, waves, a drawn line. */
const LONG_MARK = /[ー‐‑‒–—―−─━~〜_-]/g;

/** A long vowel mark read as the kanji for one ("カ一ニバル"): after katakana, with no kanji, hiragana or digit next. */
const ONE_AS_MARK = /(?<=\p{Script=Katakana})一(?![\p{Script=Han}\p{Script=Hiragana}\d])/gu;

const ROMAN: Record<string, string> = { II: '2', III: '3', IV: '4', V: '5', VI: '6', VII: '7', VIII: '8', IX: '9', XI: '11', XII: '12', XIII: '13', XIV: '14', XV: '15', XVI: '16' };

/** A roman number standing apart from Latin letters and digits (not BMX, V3 or C.V). A lone X stays a letter (ロックマンX). */
const ROMAN_RUN = /(?<![A-Za-z0-9.'])[IVX]+(?![A-Za-z0-9])/g;

/** A lone I is a number only right after Japanese, and not before a Latin word. */
const ROMAN_ONE = new RegExp(`(?<=[${JAPANESE}][ -]*)I(?![A-Za-z0-9]| *[A-Za-z])`, 'gu');

const KANJI_DIGITS = '一二三四五六七八九';

/**
 * A Japanese title, or a page's text, as compared. Full and half width are the same, as are capitals and small
 * letters; long vowel marks, middle dots, spaces and punctuation are gone; roman numbers, and the kanji number in
 * 第三次, are digits. Two numbers side by side keep a dot between them, so "I・II" isn't 12. Kana keep their voicing
 * marks and their size. Empty when nothing Japanese is in it: a number alone never matches a title.
 */
export function japaneseKey(text: string): string {
  const plain = text
    .replace(/[™®©℠]/g, '')
    // Voicing marks typed on their own join the kana before them.
    .replace(/゛/g, '\u3099')
    .replace(/゜/g, '\u309a')
    .normalize('NFKC');
  if (!ANY_JAPANESE.test(plain)) return '';
  return plain
    .replace(ONE_AS_MARK, '-')
    .replace(LONG_MARK, '-')
    .replace(ROMAN_ONE, '1')
    .replace(ROMAN_RUN, (r) => ROMAN[r] ?? r)
    .replace(/(?<=第)[一二三四五六七八九](?![一二三四五六七八九十百])/g, (k) => String(KANJI_DIGITS.indexOf(k) + 1))
    .replace(/(\d)[^\p{L}\p{N}]+(?=\d)/gu, '$1\u0000')
    .replace(/[^\p{L}\p{N}\u0000]/gu, '')
    .replace(/\u0000/g, '.')
    .toLowerCase();
}
