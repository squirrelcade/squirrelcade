import { describe, expect, it } from 'vitest';
import { cropBox, isWideSlot, pictureTurned, shotsLeft } from './photoCrop';

describe('cropBox', () => {
  it('keeps a wide box across the middle of an upright frame for a wide photo', () => {
    const box = cropBox(1080, 1920, true);
    expect(box).toEqual({ x: 0, y: 588, width: 1080, height: 745 });
    expect(box.width / box.height).toBeCloseTo(1.45, 1);
  });
  it('keeps the whole frame for any other photo, and for a phone already held sideways', () => {
    expect(cropBox(1080, 1920, false)).toEqual({ x: 0, y: 0, width: 1080, height: 1920 });
    expect(cropBox(1920, 1080, true)).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
    expect(cropBox(0, 0, true)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});

describe('pictureTurned', () => {
  it('is a phone held upright with a wide picture', () => {
    expect(pictureTurned(1920, 1080, true, true)).toBe(true);
    expect(pictureTurned(1080, 1920, true, true)).toBe(false);
    expect(pictureTurned(1920, 1080, false, true)).toBe(false);
    expect(pictureTurned(1920, 1080, true, false)).toBe(false);
    expect(pictureTurned(0, 0, true, true)).toBe(false);
  });
});

describe('shotsLeft', () => {
  it('lists them in words', () => {
    expect(shotsLeft([])).toBe('');
    expect(shotsLeft(['Back'])).toBe('Back');
    expect(shotsLeft(['Back', 'Inside', 'Disc'])).toBe('Back, Inside and Disc');
  });
});

describe('isWideSlot', () => {
  it('matches a wide photo whatever its case, and fills in {game}', () => {
    expect(isWideSlot('inside ', ['Inside'], 'Disc')).toBe(true);
    expect(isWideSlot('Disc front', ['{game} front'], 'Disc')).toBe(true);
    expect(isWideSlot('Box front', ['Inside'], 'Disc')).toBe(false);
  });
});
