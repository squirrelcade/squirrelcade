import { describe, expect, it } from 'vitest';
import { hardwareKind } from './hardware.js';

describe('hardware from PriceCharting names (T-217)', () => {
  it('knows consoles, controllers and accessories by their names', () => {
    for (const t of ['Nintendo 64 Console', 'Magnavox Odyssey Console', 'Super Famicom Console', 'Nintendo Switch 2 Console', 'Odyssey 2 System', 'Nintendo 64 Console Jungle Green', 'PlayStation 2 Slim Console', 'Xbox 360 S Console 250GB', 'Nintendo Switch OLED Console White']) {
      expect([t, hardwareKind(t)]).toEqual([t, 'console']);
    }
    for (const t of ['Nintendo 64 Controller', 'DualShock 4 Controller Black', 'Joy-Con Pair Neon', 'Pro Controller']) expect([t, hardwareKind(t)]).toEqual([t, 'controller']);
    for (const t of ['Memory Card 8MB', 'Controller Pak', 'Rumble Pak', 'Expansion Pak', 'AC Adapter', 'Zapper', 'Game Boy Player', 'PlayStation Move Motion Controller', 'PlayStation Move', 'PlayStation Move Navigation Controller', 'PlayStation Eye Camera', 'Xbox Live Headset']) {
      expect([t, hardwareKind(t)]).toEqual([t, 'accessory']);
    }
  });

  it('leaves games named after hardware alone (1.4.0, D217: they were suggested though owned)', () => {
    for (const t of ['PlayStation Move Heroes', 'PlayStation Move Ape Escape', 'Zapper: One Wicked Cricket', 'SOCOM U.S. Navy SEALs [Headset Bundle]', 'Kinect Sports', 'Kinect Adventures']) {
      expect([t, hardwareKind(t)]).toEqual([t, null]);
    }
  });

  it('leaves games with those words in their names alone', () => {
    for (const t of ['System Shock', 'System Shock 2', 'Catan: Console Edition', 'Super Mario 64', 'Controller Shock Edition Game', 'Jet Set Radio Future', 'Star Wars: Rogue Squadron', 'Console Wars', 'Ratchet & Clank', 'The Legend of Zelda']) {
      expect([t, hardwareKind(t)]).toEqual([t, null]);
    }
  });

  it('knows a console sold under its own name, without the word console (D300)', () => {
    for (const t of [
      'PlayStation 5 Pro 30th Anniversary Limited Edition Bundle',
      'Nintendo Switch Lite [Yellow]',
      'Xbox One X 1TB [Fallout 76 Bundle]',
      'Nintendo Switch with Gray Joy-Con',
      'Nintendo Switch OLED [White]',
      'Nintendo Switch OLED Zelda Tears of the Kingdom Edition',
      'Xbox One S 500GB Battlefield 1 Bundle',
      'Xbox 360 Slim 4GB with Kinect Sensor',
      'PlayStation 4 Slim 1TB',
      'PlayStation 3 160GB',
      'PlayStation 5 Digital Edition',
      'New Nintendo 3DS XL [Black]',
      'Game Boy Advance SP [Cobalt Blue]',
      'Game Boy Color [Berry]',
      'Wii Mini',
    ]) {
      expect([t, hardwareKind(t)]).toEqual([t, 'console']);
    }
  });

  it('leaves games that start with a console\'s name, or have a model\'s words, as games (D300)', () => {
    for (const t of [
      'Nintendo Switch Sports',
      'Nintendo Switch 2 Welcome Tour',
      'Wii Sports',
      'Wii Sports Resort Bundle',
      'Wii Play: Motion',
      'Wii Fit Plus [Balance Board Bundle]',
      'Wii U Party',
      'Nintendo 64 Anthology',
      'Nintendo DS Browser',
      'Game Boy Gallery 4',
      'Game Boy Wars Advance 1+2',
      'PlayStation All-Stars Battle Royale',
      'PlayStation Underground Jampack',
      'PlayStation VR Worlds',
      'PlayStation 2 Demo Disc',
      'Xbox Live Arcade Unplugged',
      'Sega Genesis Classics',
      'Sega Saturn Choice Cuts',
      'Atari Anniversary Edition',
      'Switch [Yellow]',
      '1-2-Switch',
      'Pokemon Yellow',
      'Hitman Trilogy [Anniversary Edition]',
      'Fallout 76 [Tricentennial Edition]',
      'The Legend of Zelda [Gold]',
      'Lego City Undercover [Limited Edition]',
      'Mario Kart 8 Deluxe [Bundle]',
      'Xbox',
      'Nintendo Switch',
    ]) {
      expect([t, hardwareKind(t)]).toEqual([t, null]);
    }
    // A console's controllers and parts stay what they were.
    for (const t of ['Nintendo Switch Pro Controller', 'Nintendo Switch Joy-Con Pair [Neon]', 'Wii Remote [White]', 'Xbox One Controller [Black]']) expect([t, hardwareKind(t)]).toEqual([t, 'controller']);
    for (const t of ['PlayStation 2 Memory Card 8MB [Black]', 'Xbox 360 Memory Unit 64MB']) expect([t, hardwareKind(t)]).toEqual([t, 'accessory']);
    for (const t of ['Xbox 360 120GB Hard Drive', 'Nintendo Switch OLED Case [Black]']) expect([t, hardwareKind(t)]).toEqual([t, null]);
  });
});
