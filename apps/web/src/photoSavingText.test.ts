import { describe, expect, it } from 'vitest';
import { failedLines, savingText } from './photoSavingText';

describe('failedLines', () => {
  it('names the game and its photos, one line per copy', () => {
    expect(
      failedLines([
        { key: 'a', game: 'Game One · PS2', slot: 'Front' },
        { key: 'b', game: 'Game Two · Wii', slot: 'Disc' },
        { key: 'a', game: 'Game One · PS2', slot: 'Back' },
        { key: 'c', game: 'Game Two · Wii', slot: 'Front' },
      ]),
    ).toEqual([
      "Game One · PS2: Front, Back couldn't be saved.",
      "Game Two · Wii: Disc couldn't be saved.",
      "Game Two · Wii: Front couldn't be saved.",
    ]);
    expect(failedLines([])).toEqual([]);
  });
});

it('counts the photos being saved', () => {
  expect([1, 3].map(savingText)).toEqual(['Saving 1 photo…', 'Saving 3 photos…']);
});
