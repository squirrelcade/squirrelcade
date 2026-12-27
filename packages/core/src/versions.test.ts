import { describe, expect, it } from 'vitest';
import { defaultSettings } from './settings.js';
import { alreadyHave, carryPreferences, evenPairsOf, olderIsCheaper, oneVersionEach } from './versions.js';
import { waysToPlayText } from './waysToPlay.js';
import { scoreCandidates, scoringConfig, type ScoredCandidate, type ScoringConfig, type WishlistCandidate } from './wishlist.js';

const base = scoringConfig(defaultSettings());
const config = (over: Partial<ScoringConfig> = {}): ScoringConfig => ({ ...base, ownedElsewherePoints: -20, ownedOnPcPoints: -10, playablePoints: -35, digitalPoints: -15, ...over });
const cand = (over: Partial<WishlistCandidate> = {}): WishlistCandidate => ({ platformKey: 'nes', platformName: 'NES', title: 'Star Fox Trot', homeRegion: true, ...over });
const WAY = [{ kind: 'original' as const, title: 'Star Fox Trot', on: ['Super Nintendo'] }];
const points = (c: WishlistCandidate, cfg: ScoringConfig) => alreadyHave(c, cfg).map((h) => h.points);

describe('what the owner has already (D290, D291)', () => {
  it('takes each off, another form only when the game itself is owned nowhere', () => {
    expect(points(cand({ ownedOn: ['PlayStation 3'], ownedOnPc: ['Steam'], playable: WAY }), config())).toEqual([-20, -10]);
    expect(points(cand({ playable: WAY }), config())).toEqual([-35]);
    expect(points(cand({ ownedOn: ['PlayStation 3'], digitalOn: ['PlayStation 5'] }), config())).toEqual([-20, -15]);
  });
  it('takes only the largest off when set', () => {
    expect(points(cand({ ownedOn: ['PlayStation 3'], ownedOnPc: ['Steam'], playable: WAY }), config({ ownedCount: 'largest' }))).toEqual([-35]);
    expect(points(cand(), config({ ownedCount: 'largest' }))).toEqual([]);
  });
  it('takes nothing off on a campaign console that needs its own copies', () => {
    const c = config({ campaignOwnCopy: true, campaignPlatforms: ['nes'] });
    expect(points(cand({ ownedOn: ['PlayStation 3'], playable: WAY, digitalOn: ['PlayStation 5'] }), c)).toEqual([]);
    expect(points(cand({ platformKey: 'snes', ownedOn: ['PlayStation 3'] }), c)).toEqual([-20]);
  });
  it('is neutral until the owner changes a setting', () => {
    expect(base).toMatchObject({ ownedCount: 'each', campaignOwnCopy: false, allSeries: false, oneVersion: false, evenPairs: [] });
  });
  it('says the new ways in words', () => {
    expect(waysToPlayText(WAY)).toBe('You can play it as the original Star Fox Trot (Super Nintendo)');
    expect(waysToPlayText([{ kind: 'base', title: 'Moon Farm', on: ['Wii'] }])).toBe('You have the game it adds to, Moon Farm (Wii)');
  });
});

describe('every series a game is in (D292)', () => {
  const c = cand({ details: { franchise: 'Small Series', seriesNames: ['Small Series', 'Big Series'] } });
  const context = { ownedInSeries: new Map([['small series', 1]]), ownedInAllSeries: new Map([['small series', 1], ['big series', 12]]) };
  const score = (allSeries: boolean) => scoreCandidates([c], new Map(), config({ allSeries, seriesOwnedTiers: [{ max: 5, points: 2 }, { max: 99, points: 9 }] }), context)[0]!;
  it('gives the acorns of the one the owner has the most of', () => {
    const label = (all: boolean) => score(all).components.map((x) => x.label).find((l) => l.startsWith('Series you collect'));
    expect([label(false), label(true)]).toEqual(['Series you collect (1 owned)', 'Series you collect (12 owned)']);
  });
});

const scoredAs = (platformKey: string, score: number, over: Partial<ScoredCandidate> = {}): ScoredCandidate =>
  ({ ...cand({ platformKey, platformName: platformKey, gameKey: 'g1' }), score, priority: 'Low', components: [], flags: [], franchise: '', tie: [0], ...over }) as ScoredCandidate;
const kept = (list: ScoredCandidate[], cfg: ScoringConfig, prices: Record<string, { newCents: number | null; usedCents: number | null }> = {}) =>
  oneVersionEach(list, cfg, (c) => prices[c.platformKey] ?? null).map((c) => c.platformKey);
const EVEN = [['playstation-4', 'playstation-5']] as const;

describe('one version of each game (D293)', () => {
  it('keeps the one with the most acorns, and games of their own', () => {
    const list = [scoredAs('wii', 40), scoredAs('snes', 60), scoredAs('nes', 30, { gameKey: undefined })];
    expect(kept(list, config({ oneVersion: true }))).toEqual(['snes', 'nes']);
    expect(kept(list, config())).toEqual(['wii', 'snes', 'nes']);
  });
  it('carries the highest preference to versions with none, and says where it was set', () => {
    const list = [cand({ platformKey: 'a', platformName: 'A', gameKey: 'g', preference: 'Must Have' }), cand({ platformKey: 'b', platformName: 'B', gameKey: 'g' }), cand({ platformKey: 'c', gameKey: 'g', preference: 'Do Not Recommend' })];
    const out = carryPreferences(list, { 'Must Have': 40, Nice: 5 });
    expect(out.map((c) => [c.preference, c.preferenceFrom])).toEqual([['Must Have', undefined], ['Must Have', 'A'], ['Do Not Recommend', undefined]]);
    expect(carryPreferences([list[1]!, list[2]!], { 'Must Have': 40 })[0]!.preference).toBeUndefined();
  });
  it('lists the version the owner gave a place, whatever another scores (D302)', () => {
    const list = [scoredAs('snes', 60), scoredAs('nes', 5, { place: { from: 11, to: 20 } })];
    expect(kept(list, config({ oneVersion: true }))).toEqual(['nes']);
    const pair = [scoredAs('playstation-4', 5, { place: { from: 1, to: 1 } }), scoredAs('playstation-5', 50), scoredAs('wii', 90)];
    expect(kept(pair, config({ evenPairs: EVEN }))).toEqual(['playstation-4', 'wii']);
  });
});

describe('even consoles (D294)', () => {
  const list = [scoredAs('playstation-4', 60), scoredAs('playstation-5', 50)];
  const cfg = config({ evenPairs: EVEN, evenPriceGapCents: 1000 });
  it('lists the newer unless the older is cheaper by the gap', () => {
    expect(kept(list, cfg)).toEqual(['playstation-5']);
    expect(kept(list, cfg, { 'playstation-4': { newCents: null, usedCents: 1999 }, 'playstation-5': { newCents: null, usedCents: 2999 } })).toEqual(['playstation-4']);
    expect(kept(list, cfg, { 'playstation-4': { newCents: null, usedCents: 2000 }, 'playstation-5': { newCents: null, usedCents: 2999 } })).toEqual(['playstation-5']);
  });
  it('compares like with like: used first, then new', () => {
    expect(olderIsCheaper({ newCents: 1000, usedCents: 2500 }, { newCents: 5000, usedCents: 2600 }, 1000)).toBe(false);
    expect(olderIsCheaper({ newCents: 1000, usedCents: 500 }, { newCents: 5000, usedCents: null }, 1000)).toBe(true);
    expect(olderIsCheaper({ newCents: null, usedCents: 500 }, { newCents: 5000, usedCents: null }, 1000)).toBe(false);
    expect(olderIsCheaper(null, { newCents: 5000, usedCents: null }, 1000)).toBe(false);
  });
  it('swaps only when the best version is one of the pair', () => {
    expect(kept([...list, scoredAs('wii', 90)], { ...cfg, oneVersion: true })).toEqual(['wii']);
    expect(kept([...list, scoredAs('wii', 10)], { ...cfg, oneVersion: true })).toEqual(['playstation-5']);
    expect(kept([...list, scoredAs('wii', 90)], cfg)).toEqual(['playstation-5', 'wii']);
  });
  it('comes from the settings', () => {
    expect(evenPairsOf({ 'wishlist.evenPlayStation': true, 'wishlist.evenXbox': false })).toEqual([['playstation-4', 'playstation-5']]);
  });
});
