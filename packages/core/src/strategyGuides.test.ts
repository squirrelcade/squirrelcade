import { describe, expect, it } from 'vitest';
import { guideFromFileName } from './strategyGuides.js';

const titles = (file: string, folder = 'Prima') => guideFromFileName(file, folder).titles;

describe('guideFromFileName', () => {
  it('reads the game, year, consoles and publisher', () => {
    expect(guideFromFileName("Dino Crisis - Official Strategy Guide (1999) [PSX].cbz", 'BradyGames')).toEqual({
      name: 'Dino Crisis - Official Strategy Guide',
      titles: ['Dino Crisis'],
      publisher: 'BradyGames',
      year: 1999,
      consoles: ['playstation'],
      general: false,
    });
    expect(guideFromFileName('Manhunt 2 - Signatures Series Guide (2007) [PS2, PSP, Wii].cbz').consoles).toEqual(['playstation-2', 'psp', 'wii']);
  });

  it('takes the publisher from the first folder, unless it only sorts', () => {
    expect(guideFromFileName('Quake Guide.cbz', 'Versus Books/Q').publisher).toBe('Versus Books');
    expect(guideFromFileName('Quake Guide.cbz', 'Misc').publisher).toBeNull();
    expect(guideFromFileName('Quake Guide.cbz').publisher).toBeNull();
  });

  it("takes off the guide's own words, front and back", () => {
    expect(titles("Official Battle Arena Toshinden 2 Fighter's Guide.cbz")).toEqual(['Battle Arena Toshinden 2']);
    expect(titles("Prima's Official Guide to the Ultima Collection.cbz")).toEqual(['Ultima Collection']);
    expect(titles('Brady Games - Tomb Raider II.cbz')).toEqual(['Tomb Raider II']);
    expect(titles("GameFan Books Street Fighter III.cbz")).toEqual(['Street Fighter III']);
    expect(titles('Metal Gear Solid - Official Mission Handbook (1998).cbz')).toEqual(['Metal Gear Solid']);
    expect(titles('Runescape - The Official Handbook (2006).cbz')).toEqual(['Runescape']);
    expect(titles('Winning Tips for Sonic the Hedgehog (1994).cbz')).toEqual(['Sonic the Hedgehog']);
  });

  it("keeps a subtitle that's the game's", () => {
    expect(titles("Darkstalkers - Jedah's Damnation.cbz")).toEqual(["Darkstalkers - Jedah's Damnation"]);
    expect(titles('Command & Conquer - Tiberian Sun - Advanced Strategies (2000).cbz')).toEqual(['Command & Conquer - Tiberian Sun']);
  });

  it('gives each game of a guide to two', () => {
    expect(titles('Pokemon Gold Version & Silver Version Guide.cbz')).toEqual(['Pokemon Gold Version', 'Pokemon Silver Version']);
    expect(titles('Metroid Prime & Metroid Fusion (2002).cbz')).toEqual(['Metroid Prime', 'Metroid Fusion']);
    expect(titles('Tomb Raider I and II.cbz')).toEqual(['Tomb Raider', 'Tomb Raider II']);
  });

  it("doesn't split one game with an and in it", () => {
    expect(titles('Beavis and Butt-Head Guide.cbz')).toEqual(['Beavis and Butt-Head']);
    expect(titles('Command & Conquer Guide.cbz')).toEqual(['Command & Conquer']);
  });

  it('knows a book about no one game', () => {
    for (const file of ['How to Beat the Video Games.cbz', 'Ultimate Unauthorized Nintendo Game Boy Strategies, 3rd Edition.cbz', 'Mastering Nintendo Video Games.cbz']) {
      expect(guideFromFileName(file)).toMatchObject({ titles: [], general: true });
    }
    expect(guideFromFileName('Winning Tips for Sega Genesis (1993).cbz')).toMatchObject({ general: true, consoles: ['sega-genesis'] });
    expect(guideFromFileName('Volume 3.cbz', 'Secret Codes')).toMatchObject({ general: true });
  });

  it('copes with a name that says nothing', () => {
    expect(guideFromFileName('(1999).cbz')).toMatchObject({ name: '(1999)', titles: [], year: 1999 });
  });
});
