import { bannerMarks, MARK_DRAWINGS } from '@squirrelcade/core';
import { describe, expect, it } from 'vitest';
import { bannerSize, chestLabel, markLabel, playablePhrase } from './ConsoleMark';

describe("the console marks' and the chest's hover text (1.5.1)", () => {
  it('says owned or unowned where a mark says whether you have the game, the name alone where it only names a console', () => {
    expect(markLabel('Wii U', true)).toBe('Wii U (owned)');
    expect(markLabel('Wii U', false)).toBe('Wii U (unowned)');
    expect(markLabel('PC · Steam', true)).toBe('PC · Steam (owned)');
    expect(markLabel('Wii U')).toBe('Wii U');
    expect(chestLabel(true)).toBe('Stash (owned)');
    expect(chestLabel(false)).toBe('Stash (unowned)');
  });

  it("labels a one-console cover's banner with its own console first", () => {
    // The game of the day's Mega Man 2 (NES), not yours anywhere: "Nintendo Entertainment System (unowned)" first.
    const marks = bannerMarks([], ['wii', 'wii-u', 'nintendo-entertainment-system'], 2, 'nintendo-entertainment-system');
    expect(marks.map((m) => markLabel(m.key, m.owned))).toEqual(['nintendo-entertainment-system (unowned)', 'wii-u (unowned)']);
  });
});

describe("the chest of a game you can play another way (1.5.1)", () => {
  it('says so in its hover text', () => {
    expect(chestLabel(false, playablePhrase([{ kind: 'collection' }]))).toBe('Stash (unowned; playable in a collection you have)');
    expect(chestLabel(false, playablePhrase([{ kind: 'remaster' }]))).toBe('Stash (unowned; playable as a remaster you have)');
    expect(chestLabel(true, playablePhrase([{ kind: 'collection' }]))).toBe('Stash (owned)');
    expect(chestLabel(false, playablePhrase([]))).toBe('Stash (unowned)');
  });
});

describe("a cover's banner fits its cover", () => {
  const consoles = Object.keys(MARK_DRAWINGS).filter((k) => k !== 'pc');

  it('stays inside every cover size, whatever two consoles it shows', () => {
    for (const cover of [40, 48, 56, 70, 90, 96, 110, 130, 150]) {
      for (const a of consoles) {
        for (const b of consoles) {
          const { width, inset } = bannerSize(cover, [a, b, 'pc']);
          expect(width + inset * 2, `${a} and ${b} on ${cover}`).toBeLessThanOrEqual(cover);
        }
      }
    }
  });

  it('keeps its usual size where it fits', () => {
    expect(bannerSize(110, ['nintendo-switch', 'playstation-5', 'pc'])).toMatchObject({ size: 10, gap: 4, padX: 4, padY: 3, inset: 5 });
    expect(bannerSize(150, ['playstation-4', 'xbox-one', 'pc'])).toMatchObject({ size: 12, gap: 6, inset: 5 });
  });

  it('fits a console without a drawing, and a cover with fewer marks', () => {
    expect(bannerSize(48, ['some-console', 'psp', 'pc']).width).toBeLessThanOrEqual(44);
    expect(bannerSize(48, []).size).toBe(8);
  });
});
