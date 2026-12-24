import { describe, expect, it } from 'vitest';
import { failedLines, savingText, signOutText } from './photoSavingText';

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

describe('signOutText', () => {
  it('says how many photos would be lost', () => {
    expect([1, 3].map(signOutText)).toEqual([
      "1 photo isn't saved yet. Sign out and lose it?",
      "3 photos aren't saved yet. Sign out and lose them?",
    ]);
  });
});
