import { describe, expect, it } from 'vitest';
import { copyForBarcode, extraPhotoName, sessionShots, shotBefore, shotPlace } from './photoOrder.js';

const boxed = { key: 'a', slots: ['Box front', 'Box back', 'Inside', 'Disc front', 'Disc back'] };
const loose = { key: 'b', slots: ['Disc front', 'Disc back'] };

describe('sessionShots', () => {
  it('goes game by game', () => {
    expect(sessionShots([boxed, loose], 'game').map((s) => `${s.copy}:${s.slot}`)).toEqual([
      'a:Box front', 'a:Box back', 'a:Inside', 'a:Disc front', 'a:Disc back', 'b:Disc front', 'b:Disc back',
    ]);
  });
  it('goes side by side by place, not by name', () => {
    expect(sessionShots([boxed, loose], 'side').map((s) => `${s.copy}:${s.slot}`)).toEqual([
      'a:Box front', 'b:Disc front', 'a:Box back', 'b:Disc back', 'a:Inside', 'a:Disc front', 'a:Disc back',
    ]);
  });
  it('leaves out photos already taken, keeping the others in their place', () => {
    const shots = sessionShots([{ ...boxed, missing: ['box back ', 'Inside'] }, { ...loose, missing: ['Disc back'] }], 'side');
    expect(shots.map((s) => `${s.copy}:${s.slot}`)).toEqual(['a:Box back', 'b:Disc back', 'a:Inside']);
  });
  it('has nothing for no copies', () => {
    expect(sessionShots([], 'side')).toEqual([]);
  });
});

describe('shotPlace', () => {
  it('counts the game and the photo', () => {
    const shots = sessionShots([boxed, loose], 'side');
    expect(shotPlace(shots, 3)).toEqual({ game: 2, games: 2, photo: 2, photos: 2 });
    expect(shotPlace(shots, 4)).toEqual({ game: 1, games: 2, photo: 3, photos: 5 });
    expect(shotPlace(shots, 99)).toBeNull();
  });
});

describe('shotBefore', () => {
  const shots = sessionShots([boxed, loose], 'game');
  it('goes back one photo', () => {
    expect(shotBefore(shots, 1)).toEqual({ copy: 'a', slot: 'Box front' });
  });
  it('goes back to the last photo of the game before', () => {
    expect(shotBefore(shots, 5)).toEqual({ copy: 'a', slot: 'Disc back' });
  });
  it('has nothing before the first photo, or outside the list', () => {
    expect(shotBefore(shots, 0)).toBeNull();
    expect(shotBefore(shots, -1)).toBeNull();
    expect(shotBefore(shots, 99)).toBeNull();
  });
});

describe('copyForBarcode', () => {
  const copies = [
    { key: 'a', title: 'Halo 3', platformKey: 'xbox-360' },
    { key: 'b', title: 'Okami', platformKey: 'ps2' },
    { key: 'c', title: 'Okami', platformKey: 'wii' },
    { key: 'd', title: 'Ico', platformKey: null },
  ];
  it('finds the copy with the same console and title', () => {
    expect(copyForBarcode(copies, [{ platformKey: 'wii', title: 'Okami' }])).toBe('c');
  });
  it('falls back to the title when only one copy has it', () => {
    expect(copyForBarcode(copies, [{ platformKey: 'ps2', title: 'ICO' }])).toBe('d');
  });
  it('gives nothing when the title fits more than one copy or none', () => {
    expect(copyForBarcode(copies, [{ platformKey: 'gamecube', title: 'Okami' }])).toBeNull();
    expect(copyForBarcode(copies, [{ platformKey: 'ps2', title: 'Gran Turismo 4' }])).toBeNull();
    expect(copyForBarcode(copies, [])).toBeNull();
  });
});

describe('extraPhotoName', () => {
  it('keeps what was typed, tidied', () => {
    expect(extraPhotoName(['Box front'], '  Spine   label ')).toBe('Spine label');
  });
  it('falls back to a plain name when nothing was typed', () => {
    expect(extraPhotoName(['Box front'], '  ')).toBe('Extra');
  });
  it('numbers a name the copy already has, whatever its capitals', () => {
    expect(extraPhotoName(['Box front', 'extra'], '')).toBe('Extra 2');
    expect(extraPhotoName(['Manual', 'Manual 2'], 'manual')).toBe('manual 3');
  });
  it('keeps a long name short', () => {
    expect(extraPhotoName([], 'x'.repeat(60))).toHaveLength(40);
  });
});
