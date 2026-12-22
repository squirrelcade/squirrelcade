import { describe, expect, it } from 'vitest';
import { GuideMatcher, guideFromFileName } from './strategyGuides.js';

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

describe('GuideMatcher', () => {
  const games = new GuideMatcher([
    { title: 'Acorn Quest', names: [], consoles: ['playstation'] },
    { title: 'Acorn Quest [Greatest Hits]', names: [], consoles: ['playstation-2'] },
    { title: 'Acorn Quest 2', names: ['Nut Saga'], consoles: ['playstation'] },
    { title: 'Nut Legend VI', names: ['Nut Legend III'], consoles: ['super-nintendo'] },
    { title: 'Nut Legend Origins', names: ['Nut Legend III'], consoles: ['nintendo-entertainment-system'] },
    { title: 'Walnut Racer: Midnight Run', names: [], consoles: ['nintendo-64'] },
  ]);
  const guide = (titles: string[], consoles: string[] = [], general = false) => ({ titles, consoles, general });
  const match = (g: ReturnType<typeof guide>, suggest = true) => games.match(g, { suggest }).map((l) => [l.title, l.state]);

  it('links the exact title, once for all its editions', () => {
    expect(games.match(guide(['ACORN QUEST']), { suggest: true })).toEqual([{ titleKey: 'acornquest', title: 'Acorn Quest', state: 'linked' }]);
  });

  it("links the exact title even when the guide names a console the game isn't known on", () => {
    expect(match(guide(['Acorn Quest'], ['pc']))).toEqual([['Acorn Quest', 'linked']]);
  });

  it('links by another name when only one game goes by it', () => {
    expect(match(guide(['Nut Saga']))).toEqual([['Acorn Quest 2', 'linked']]);
  });

  it("only suggests by another name when the console doesn't agree", () => {
    expect(match(guide(['Nut Saga'], ['xbox']))).toEqual([['Acorn Quest 2', 'suggested']]);
  });

  it('lets the console choose between games with the same other name', () => {
    expect(match(guide(['Nut Legend III'], ['super-nintendo']))).toEqual([['Nut Legend VI', 'linked']]);
    expect(match(guide(['Nut Legend III']))).toEqual([['Nut Legend VI', 'suggested'], ['Nut Legend Origins', 'suggested']]);
  });

  it('suggests a near title, never links it', () => {
    expect(match(guide(['Walnut Racer Midnite Run']))).toEqual([['Walnut Racer: Midnight Run', 'suggested']]);
  });

  it('suggests nothing when that is off, and still links', () => {
    expect(match(guide(['Walnut Racer Midnite Run', 'Nut Legend III', 'Acorn Quest']), false)).toEqual([['Acorn Quest', 'linked']]);
  });

  it('never takes one number for another', () => {
    expect(match(guide(['Acorn Quest 3']))).not.toContainEqual(['Acorn Quest 2', 'suggested']);
  });

  it('ties a guide to each game it covers', () => {
    expect(match(guide(['Acorn Quest', 'Acorn Quest 2', 'Nut Saga']))).toEqual([['Acorn Quest', 'linked'], ['Acorn Quest 2', 'linked']]);
  });

  it('leaves a general book, and one with no title, alone', () => {
    expect(match(guide(['Acorn Quest'], [], true))).toEqual([]);
    expect(match(guide([]))).toEqual([]);
  });
});
