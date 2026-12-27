import { describe, expect, it } from 'vitest';
import { listingKind, numbersDiffer, readListing, surenessOf } from './dealCheck.js';
import { KNOWN_PLATFORMS } from './platforms.js';

const read = (text: string, hint?: string) => readListing(text, KNOWN_PLATFORMS, hint);

describe('readListing', () => {
  it('reads Amazon titles', () => {
    expect(read('WWE 2K26 - Nintendo Switch 2 Standard Edition')).toMatchObject({ title: 'WWE 2K26', platformKey: 'nintendo-switch-2', flags: [] });
    expect(read('SONIC X SHADOW GENERATIONS - Nintendo Switch 2')).toMatchObject({ title: 'SONIC X SHADOW GENERATIONS', platformKey: 'nintendo-switch-2' });
    expect(read('Hollow Knight: Silksong - Nintendo Switch 2 Edition')).toMatchObject({ title: 'Hollow Knight: Silksong', platformKey: 'nintendo-switch-2' });
  });

  it('reads Walmart and eBay titles', () => {
    expect(read('LEGO Harry Potter Collection, Warner Bros, Nintendo Switch')).toMatchObject({ title: 'LEGO Harry Potter Collection', platformKey: 'nintendo-switch' });
    expect(read('LEGO Harry Potter: Collection Years 1 to 4 & Years 5 to 7, LEGO Harry Potter, Physical/Nintendo Switch, Adventure,Action,Shooter, Parental Controls')).toMatchObject({
      title: 'LEGO Harry Potter: Collection Years 1 to 4 & Years 5 to 7',
      platformKey: 'nintendo-switch',
    });    expect(read('LEGO Harry Potter Collection - Nintendo Switch')).toMatchObject({ title: 'LEGO Harry Potter Collection', platformKey: 'nintendo-switch' });
    expect(read('Super Mario Odyssey (Nintendo Switch, 2017) Brand New Sealed')).toMatchObject({ title: 'Super Mario Odyssey', platformKey: 'nintendo-switch' });
    expect(read('Halo 3 Xbox 360 Complete CIB Tested')).toMatchObject({ title: 'Halo 3', platformKey: 'xbox-360' });
    expect(read('Pokemon Legends: Arceus Nintendo Switch Role-Playing Game Cards, RPG, Action, Adventure, Parental Controls')).toMatchObject({ title: 'Pokemon Legends: Arceus', platformKey: 'nintendo-switch' });
    expect(read('Nintendo Switch Sports - Nintendo Switch').title).toBe('Nintendo Switch Sports');
    expect(read('DRAGON QUEST III HD-2D Remake (NSW)')).toMatchObject({ title: 'DRAGON QUEST III HD-2D Remake', platformKey: 'nintendo-switch' });
    expect(read('Mario Kart World (NS2)')).toMatchObject({ title: 'Mario Kart World', platformKey: 'nintendo-switch-2' });
    expect(read('NSW - PERSONA 4 GOLDEN (STANDARD - SWITCH)')).toMatchObject({ title: 'PERSONA 4 GOLDEN', platformKey: 'nintendo-switch' });
    expect(read('PS3 Teslagrad (Sony PlayStation 3, 2015)')).toMatchObject({ title: 'Teslagrad', platformKey: 'playstation-3' });
    expect(read('Teslagrad (Sony PlayStation 3, 2014) PS3, Tested')).toMatchObject({ title: 'Teslagrad', platformKey: 'playstation-3' });
    expect(read('NES Remix Pack - Wii U').title).toBe('NES Remix Pack');
    expect(read('Sony PlayStation 3 PS3 Yakuza 4 Brand New ** Factory Sealed **')).toMatchObject({ title: 'Yakuza 4', platformKey: 'playstation-3' });
    expect(read('Microsoft Xbox 360 Halo 3 Complete')).toMatchObject({ title: 'Halo 3', platformKey: 'xbox-360' });
    expect(read('Nintendo Switch Sports - Nintendo Switch').title).toBe('Nintendo Switch Sports');
    expect(read('Sega Genesis Classics - PlayStation 4').title).toBe('Sega Genesis Classics');
    expect(read('LEGO DC Super-Villains - Nintendo Switch').title).toBe('LEGO DC Super-Villains');
    expect(read('Grand Theft Auto V (GTA 5) - PS3, M Mature, Manual Included')).toMatchObject({ title: 'Grand Theft Auto V', platformKey: 'playstation-3' });
    expect(read('Halo 3 (ODST) - Xbox 360').title).toBe('Halo 3 (ODST)');
    expect(read('Red Dead Redemption (with Undead Nightmare DLC) - PlayStation 5')).toMatchObject({ title: 'Red Dead Redemption', platformKey: 'playstation-5' });
    expect(read('Uncharted 2: Among Thieves PS3 T-Teen NTSC-U/C 2009')).toMatchObject({ title: 'Uncharted 2: Among Thieves', platformKey: 'playstation-3' });
    expect(read('Summer Games video game cartridge for the Atari 2600 7800 series published').title).toBe('Summer Games');
    expect(read('Uncharted 2: Among Thieves PS3 [Game of the Year Greatest Hits]').title).toBe('Uncharted 2: Among Thieves [Game of the Year Greatest Hits]');
  });

  it('keeps an edition that is the game', () => {
    expect(read('Persona 5 Royal Steelbook Launch Edition - PlayStation 4').title).toBe('Persona 5 Royal Steelbook Launch Edition');
    expect(read('Cyberpunk 2077: Ultimate Edition - Nintendo Switch 2').title).toBe('Cyberpunk 2077: Ultimate Edition');
  });

  it('flags the kind of copy', () => {
    expect(read('Star Wars Outlaws - Nintendo Switch 2 [Game-Key Card]')).toMatchObject({ title: 'Star Wars Outlaws', flags: ['game-key-card'] });
    expect(read('Mortal Kombat 1 (Code in Box) - Nintendo Switch').flags).toEqual(['code-in-box']);
    expect(read('Minecraft - Nintendo Switch [Digital Code]').flags).toEqual(['digital']);
  });

  it('takes the console from the page when the title names none', () => {
    expect(read('Donkey Kong Bananza', 'Nintendo Switch 2')).toMatchObject({ title: 'Donkey Kong Bananza', platformKey: 'nintendo-switch-2', platformFrom: 'hint' });
    expect(read('Donkey Kong Bananza', 'NS2').platformKey).toBe('nintendo-switch-2');
    expect(read('Donkey Kong Bananza')).toMatchObject({ platformKey: null, platformFrom: null });
    expect(read('Mario Kart 8 Deluxe - Nintendo Switch', 'PlayStation 5')).toMatchObject({ platformKey: 'nintendo-switch', platformFrom: 'title' });
  });
});

describe('numbersDiffer', () => {
  it('tells another numbered game from an edition', () => {
    expect(numbersDiffer('WWE 2K26', 'WWE 2K25 [Code In Box]')).toBe(true);
    expect(numbersDiffer('Final Fantasy VII', 'Final Fantasy VIII')).toBe(true);
    expect(numbersDiffer('Halo 3', 'Halo 3 [Limited Edition]')).toBe(false);
    expect(numbersDiffer('Sonic Generations', 'Sonic X Shadow Generations')).toBe(false);
  });
});

describe('surenessOf', () => {
  const base = { sureAt: 0.95, unsureAt: 0.75, consoleKnown: true };
  it('is sure of an exact match and of a game with no near misses', () => {
    expect(surenessOf({ ...base, owned: true, confidence: 1, nearMiss: null })).toBe('sure');
    expect(surenessOf({ ...base, owned: false, confidence: null, nearMiss: null })).toBe('sure');
  });
  it('is less sure of an edition, a close name, or without a console', () => {
    expect(surenessOf({ ...base, owned: true, confidence: 0.9, nearMiss: null })).toBe('likely');
    expect(surenessOf({ ...base, owned: false, confidence: null, nearMiss: 0.65 })).toBe('likely');
    expect(surenessOf({ ...base, owned: false, confidence: null, nearMiss: 0.8 })).toBe('unsure');
    expect(surenessOf({ ...base, owned: true, confidence: 1, nearMiss: null, consoleKnown: false })).toBe('likely');
  });
});

describe('listingKind', () => {
  const kinds = (titles: string[]) => titles.map((t) => [t, listingKind(t)]);
  const all = (titles: string[], kind: 'not-game' | 'lot' | null) => expect(kinds(titles)).toEqual(titles.map((t) => [t, kind]));

  it("reads a store page's own furniture as not a game", () => {
    all(['Sustainability features', 'Global Recycled Standard', 'GreenCircle Certified: Certified Environmental Facts Label', 'The Forest Stewardship Council'], 'not-game');
  });

  it('reads mock-ups, empty cases, car parts, box sets and a console bundle as not a game', () => {
    all(
      [
        'Grand Theft Auto VI PS5 or Xbox Series Physical Mock Up only Disc NO CASE',
        'Nintendo switch games cases',
        'Nintendo Switch Games: Donkey Kong, Mario, Metroid, Pokemon ( Empty Cases )',
        'OEM 19-22 Mercedes-Benz V177 A220 Trunk Release Opener Switch Backup Camera Unit',
        'The Lord of the Rings: The Rings of Power Season 3 (2026) 2-Disc New Box Set',
        'Nintendo Switch Mario Red & Blue edition',
      ],
      'not-game',
    );
    all(['Mario Red & Blue', 'Super Mario Odyssey Nintendo Switch', 'Need for Speed Most Wanted BMW PS2 no case'], null);
  });

  it('reads merchandise, gift cards, board games, tools and batteries as not a game', () => {
    all(
      [
        'Funko POP! Games: Silent Hill James Sunderland 4-in Vinyl Figure',
        'Funko Bitty POP! Sonic the Hedgehog 0.9-in Vinyl Figure Set 4-Pack',
        'Jakks Pacific The Super Mario Bros. Movie Donkey Kong Stadium Playset',
        'NECA Fortnite Halloween Michael Myers 7-in Scale Action Figure',
        'Squishmallows Sonic the Hedgehog Knuckles 8-in Little Plush',
        'Super Smash Bros. Donkey Kong amiibo',
        'SILENT HILL: Townfall 30oz Tumbler GameStop',
        'Nintendo eShop Physical Gift Card',
        '$50 Nintendo eShop Gift',
        'Roblox Digital Gift Card - 3,000 Robux',
        'Marriott eGift',
        'NEW Zombicide White Death Board Game Sealed CMON',
        'Zombicide White Death Avalanche Kickstarter Bundle',
        'Roblox Fisch Trading Card Booster Pack (Styles May Vary)',
        'Wera Tool-Check PLUS Imperial 1, 39-Pc Bit & Socket Set, Compact Case',
        'HW Double A Lithium Batteries Rechargeable 8-Pack, 1.5V 3600mWh USB-C',
        'APC Back-UPS Pro 1500VA UPS Battery Backup and Surge Protector',
        'CyberPower CP1500PFCLCD PFC Sinewave UPS System, 1500VA/1000W',
        'UPS Battery Backup & Surge Protector BX1500M',
        '8ft 14 AWG NEMA 5-15P to IEC C13 PC Power Cord - Black',
        'StarTech.com 10ft (3m) Heavy Duty Power Cord',
        'iSANMATE TPU 85A Filament 1.75mm',
        'Disney Infinity 3.0 Edition Power Discs Series 1',
        'Diablo 4 Boosting - Leveling 1-60 Fast',
        'Switch 2 Pro Controller Accessories Bundle for Nintendo Switch 2',
      ],
      'not-game',
    );
  });

  it('reads controllers, guides, magazines, cases and adapters as not a game', () => {
    all(
      [
        'Sony DualSense Wireless Controller',
        'RedOctane Wireless Guitar Controller',
        'Guitar Hero World Tour Wireless Drum Kit Controller Xbox 360 No Pedal AS IS',
        'Battery Cover for Guitar Hero Xbox 360 PS3 Red Octane Sunburst (95451.805 95893)',
        'Official Guitar Hero Rechargeable Battery Kit RedOctane Xbox 360 PS3 PS2 Boxed',
        'Xbox 360 Guitar Hero Xplorer Guitar CARRYING CASE ONLY Black Bag w/ Strap',
        'MotionPlus Adapter (Styles May Vary)',
        'KontrolFreek FPS Precision Aim Thumbstick',
        'KontrolFreek Aim Boost Kit for PlayStation 5 and PlayStation 4 - Inferno Edition',
        "The Legend of Zelda: Tears of the Kingdom Collector's Edition Guide",
        'Halo 3 Official Strategy Guide Prima Games',
        'Game Informer Magazine Issue 300',
        'Nintendo Power Volume 1 Super Mario Bros 2',
        'Hard Case for Nintendo Switch 2',
      ],
      'not-game',
    );
  });

  it('reads lots and console bundles as a lot', () => {
    all(
      [
        'Guitar Hero Lot of 3 - Xbox 360 World Tour, Aerosmith, Legends of Rock',
        'Guitar Hero 5-Game Lot Xbox 360 II III Aerosmith World Tour 5 + Stickers',
        'Xbox 360 Games Bulk',
        'Nintendo Switch 2: Choose Your Game Bundle',
        'Nintendo Switch 2 Mario Kart World Bundle',
        'Nintendo Switch 2 Gaming Console with Donkey Kong Bananza Bundle',
        "Nintendo Switch Lite - Animal Crossing: New Horizons Bundle - Isabelle's Aloha Edition",
        'Slim Console Digital Edition - Fortnite Flowering Chaos Bundle',
        'Xbox 360 S 4GB Guitar Hero Bundle, Gibson, 5 Smash World Tour Metallica',
      ],
      'lot',
    );
  });

  it('keeps real games, a game sold with its DLC, and games named for an accessory word', () => {
    all(
      [
        'Donkey Kong Bananza Bundle (game + DK Island & Emerald Rush DLC) Standard - Nintendo Switch 2 [Digital Code]',
        'Donkey Kong Bananza Bundle: DK Island & Emerald Rush - Nintendo Switch 2 [Digital]',
        'Call of Duty: Modern Warfare II Cross-Gen Bundle - Xbox One and Xbox Series X/S',
        'Hello Kitty Island Adventure Switch 2 Edition: Friendship Bundle - Nintendo Switch 2',
        'Paw Patrol Dino World- Amazon Exclusive Poster - Nintendo Switch',
        'Bayonetta & Vanquish 10th Anniversary Bundle - PS4',
        'Turok Trilogy Bundle',
        'Guitar Hero Live [Bundle] Xbox One',
        'Star Fox Zero & Star Fox Guard Bundle - Wii U',
        'Animal Crossing: amiibo Festival - Wii U',
        'Funko Fusion - PS5',
        'Zombicide: Tactics & Shotguns - PC',
        'Disney Infinity 2.0 Edition - Wii U',
        'Mystery Case Files: MillionHeir - Nintendo DS',
        'The Silver Case - PS4',
        'A Guidebook Of Babel',
        'A-Train: All Aboard! Tourism [Guidebook Pack] - Nintendo Switch',
        'The Surge - PS4',
        'Filament - Nintendo Switch',
        'Pure - PS3',
        'Strategy-free: Halo 3 Xbox 360 Complete CIB Tested',
        'Sonic Classic Collection 2 Games in 1 - Nintendo DS',
        'Nintendo Switch Sports - Nintendo Switch',
        'Super Mario Maker [Book Bundle] - Wii U',
        'Halo 3 Xbox 360 Games',
        '7 Days to Die Console Edition - PlayStation 5',
        '7 Days to Die Console Edition Survival Bundle [Free Shipping] - PlayStation 5',
        '51 Worldwide Games [EU Import] - Nintendo Switch',
        'Ghost in the Shell: Stand Alone Complex - PS2',
        'Halo 3 Limited Edition Steelbook Xbox 360',
        'California Games Atari 2600',
        'Summer Games and Winter Games Commodore 64',
        'Collection of Mana - Nintendo Switch',
        'Flashback Sega Genesis',
        'Mario & Sonic at the Olympic Games Wii',
        '30 in 1 Game Collection Vol. 1 - Nintendo Switch',
        'Nintendo 64 Mario Kart',
      ],
      null,
    );
  });

  it("reads Mercari's lots, multicarts and named runs of games as a lot", () => {
    all(
      [
        'Bunch of PS2 games',
        'Assorted Nintendo DS Games',
        'Collection of 12 Wii games',
        'Xbox 360 games bundle',
        'PS3 console with 5 games',
        'Wii U w/ 3 games and controller',
        'Nintendo 64 + games',
        'GameCube games and memory card',
        '10+ PS1 games',
        '400 in 1 Game Boy cartridge',
        'PS5 Games Starfield, Death Stranding 2, Helldivers',
        'Collection of PlayStation 4 and PlayStation 5 Video Games',
        'PS5 horror game bundle: Silent Hill 2, Resident Evil, & Dead Space',
        'Xbox games',
        'Nintendo GameCube Bundle - Platinum / HDMI / Power / Memory / Controller',
      ],
      'lot',
    );
  });

  it("reads Mercari's consoles on their own, parts and furniture as not a game", () => {
    all(
      [
        'Nintendo 64 Console',
        'PS4 slim 500GB',
        'Japanese Nintendo GameCube (READ DESCRIPTION)',
        'PlayStation 2 SCPH-30001 black',
        'Game Boy Advance replacement shell clear purple',
        'Switch joy-cons red and blue',
        'Nintendo DS carry case',
        'PS2 AV cables',
        'Halo 3 steelbook only no game',
        'Pokemon Red box only',
        'Xbox One console cover',
        'Wii U skin decal',
        'Nintendo Switch Lite Console - Grey',
        'Atari Flashback 4',
        'PS3 Fat CECHE01 80GB Backwards Compatible PS2 Powers On For Parts Repair AS IS',
        'OEM PlayStation 2 Game Cases, Empty, Used, 13 Cases',
        'Fatal Frame II for PlayStation 2 PS2 Video Game Artwork Only',
        'ATARI 2600 14 GAME STORAGE CASE HOLDER WALL MOUNTING ORGANIZER',
        'GTA 6 PS5 Game Disc Coaster',
      ],
      'not-game',
    );
  });
});

describe("readListing: the listing's own console wins", () => {
  it("reads psvita over the page's PS3", () => {
    expect(read('amnesia world psvita', 'playstation-3')).toMatchObject({ platformKey: 'playstation-vita' });
  });
});

describe('readListing: publishers, console words and editions (rc.19)', () => {
  const cases: [string, string][] = [
    ['Activision River Raid Atari 2600', 'River Raid'],
    ['2K Games NBA 2K27 PS5', 'NBA 2K27'],
    ['Sega Sonic Adventure 2 Battle Nintendo GameCube', 'Sonic Adventure 2 Battle'],
    ['Atari 2600 Raiders of the Lost Ark', 'Raiders of the Lost Ark'],
    ['PlayStation Grand Theft Auto VI PS5', 'Grand Theft Auto VI'],
    ['Super Mario 64 Nintendo 64 N64', 'Super Mario 64'],
    ['Mario Kart 64 - Nintendo 64', 'Mario Kart 64'],
    ['Limited edition Pokemon Legends Z-A Switch 2', 'Pokemon Legends Z-A'],
    ['Mario Kart 8 Deluxe + Booster Course Pass Nintendo Switch', 'Mario Kart 8 Deluxe'],
    ['Cyberpunk 2077 Ultimate PS5', 'Cyberpunk 2077'],
    ["Assassin's Creed Valhalla Gold Steelbook PS4", "Assassin's Creed Valhalla"],
    ['Red Dead Redemption (with Undead Nightmare DLC) Xbox 360', 'Red Dead Redemption'],
  ];
  for (const [text, title] of cases) it(`reads ${text}`, () => expect(read(text).title).toBe(title));
  it('keeps series words after a publisher', () => {
    expect(read('Sega Rally Championship Sega Saturn').title).toBe('Sega Rally Championship');
  });
  it('keeps Smash Bros. Ultimate', () => {
    expect(read('Super Smash Bros. Ultimate Nintendo Switch').title).toBe('Super Smash Bros. Ultimate');
  });
});

describe('readListing: eBay seller tails, spellings and junk (rc.22)', () => {
  const cases: [string, string][] = [
    ['Risen Xbox 360 - 1 Year Warranty EX Cond', 'Risen'],
    ['Planescape: Torment & Icewind Dale Enhanced Ed. - AUS PAL - BN & Seald', 'Planescape: Torment & Icewind Dale Enhanced Edition'],
    ['Ben 10 Ultimate Alien: Cosmic Destruction - PS3 - Same Day Dispatch T48', 'Ben 10 Ultimate Alien: Cosmic Destruction'],
    ['Hellboy: The Science Of Evil (Xbox 360, 2008) NEW SEALED Y-Fold Excellent', 'Hellboy: The Science Of Evil'],
    ['Final Fantays Resonance Collector Edition Switch 2 New Sealed Multilingual', 'Final Fantasy Resonance Collector Edition'],
    ['The Simpsons Game', 'The Simpsons Game'],
    ['Skybound Switch Games Planescape - Torment/Icewind Dale (Enhanced Ed) EX/NM', 'Planescape - Torment/Icewind Dale (Enhanced Edition)'],
    ['Risen Xbox 360 Video Game Action RPG Fantasy Deep Silver', 'Risen'],
  ];
  for (const [text, title] of cases) it(`reads ${text}`, () => expect(read(text).title).toBe(title));
  it('is quick on a long run of digits or sellers\' words', () => {
    const started = performance.now();
    for (const run of ['1'.repeat(3000), 'new '.repeat(1000), 's x '.repeat(1000), 'inc ma'.repeat(500), '& '.repeat(1000)]) read(`Okami PS2 - ${run}!`);
    expect(performance.now() - started).toBeLessThan(1000);
  });
  it('keeps a year in a sports title', () => {
    expect(read('FIFA 2002 PS2').title).toBe('FIFA 2002');
  });
  it('marks toys, comics and car parts as not a game', () => {
    expect(listingKind('1983 Revell Power Lords 3D Sticker Set')).toBe('not-game');
    expect(listingKind('Power Lords #1 (Oni Press) Nacelle Verse 2025')).toBe('not-game');
    expect(listingKind('16-19 BMW G12 740i 750Li M-Sport Rear Bumper Cover Panel White OEM')).toBe('not-game');
    expect(listingKind('Guitar Hero World Tour Kiosk Demo Guitar Wired USB')).toBe('not-game');
  });
});

describe('readListing: extra words left in a name', () => {
  const cases: [string, string][] = [
    ['F1 2010 (PS3) • Brand New Factory Sealed | Formula 1 Racing | PEGI 3', 'F1 2010'],
    ['HELLBOY THE SCIENCE OF EVIL - KONAMI - SONY PLAYSTATION PS3 - NEW SEALED', 'HELLBOY THE SCIENCE OF EVIL'],
    ['HELLBOY THE SCIENCE OF EVIL KONAMI pal Spain ps3 playstation 3', 'HELLBOY THE SCIENCE OF EVIL'],
    ['The Penguins of Madagascar Dr. Blowhole Returns Again Nintendo UDraw Wii Game', 'The Penguins of Madagascar Dr. Blowhole Returns Again'],
    ['Beautiful Katamari Damacy Platinum Xbox 360 Japan Microsoft VG+!', 'Beautiful Katamari'],
    ['XBOX ONE LEGO HARRY POTTER COLLECTION GAME YEARS 1-7', 'LEGO HARRY POTTER COLLECTION'],
    ['Red Octane Guitar Hero World Tour Sunburst With Strap & Game', 'Guitar Hero World Tour'],
    ['Pokemon Platinum Nintendo DS', 'Pokemon Platinum'],
  ];
  it.each(cases)('reads %s', (text, title) => expect(read(text).title).toBe(title));
});

describe('readListing: always settles', () => {
  it.each(['Super Mario Odyssey Nintendo Switch!', 'Halo 3 Xbox 360 !!', "Zelda Nintendo Switch'", 'Madden NFL 24 PS5 ***', 'Nintendo Switch ...!'])('returns for %s', (title) => {
    const r = read(title);
    expect(typeof r.title).toBe('string');
  });
});
