import { describe, expect, it } from 'vitest';
import { findComing } from './comingFind';

const item = (id: number, title: string | null, listingTitle = '', maybe: string[] = []) => ({
  id,
  title,
  listingTitle,
  maybe: maybe.map((t) => ({ platformKey: 'playstation-4', platform: 'PlayStation 4', title: t })),
});
const items = [
  item(1, 'Pokémon Violet', 'Nintendo Switch game, sealed'),
  item(2, "Marvel's Spider-Man 2", 'PS5 Spiderman'),
  item(3, 'Ratchet & Clank', 'R&C (PlayStation 4) NEW'),
  item(4, null, 'Lot: 3 racing games', ['Gran Turismo 7']),
  item(5, 'ゼルダの伝説', 'Import'),
];
const found = (asked: string) => findComing(items, asked).map((i) => i.id);

describe('searching On the way', () => {
  it('shows the whole list for no words', () => {
    expect(findComing(items, '')).toBe(items);
    expect(found('  - ')).toEqual([1, 2, 3, 4, 5]);
  });

  it('ignores accents, capitals and punctuation', () => {
    expect(found('pokemon')).toEqual([1]);
    expect(found('POKÉMON')).toEqual([1]);
    expect(found('spider man')).toEqual([2]);
    expect(found('marvels spiderman')).toEqual([2]);
    expect(found('ratchet and clank')).toEqual([3]);
  });

  it('narrows as more is typed, the words in any order', () => {
    expect(found('s')).toEqual([1, 2]);
    expect(found('sp')).toEqual([2]);
    expect(found('clank rat')).toEqual([3]);
    expect(found('ratchet violet')).toEqual([]);
  });

  it("starts at a word's start, not inside it", () => {
    expect(found('atchet')).toEqual([]);
  });

  it("looks in the listing's title, and the games an entry may be", () => {
    expect(found('sealed')).toEqual([1]);
    expect(found('racing')).toEqual([4]);
    expect(found('turismo')).toEqual([4]);
  });

  it('finds a name in another alphabet as written', () => {
    expect(found('ゼルダ')).toEqual([5]);
    expect(found('マリオ')).toEqual([]);
  });
});
