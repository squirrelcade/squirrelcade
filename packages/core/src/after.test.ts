import { describe, expect, it } from 'vitest';
import { placeGames } from './after.js';
import { defaultSettings } from './settings.js';
import { scoreCandidates, scoringConfig, selectMaster, topByPlatform, type MasterEntry, type ScoredCandidate, type ScoringConfig, type WishlistCandidate } from './wishlist.js';

const config = (over: Partial<ScoringConfig> = {}): ScoringConfig => ({ ...scoringConfig(defaultSettings()), ...over });
const game = (title: string, score: number, over: Partial<ScoredCandidate> = {}) => ({ platformKey: 'nes', platformName: 'NES', title, homeRegion: true, score, components: [], flags: [], franchise: '', tie: [score], ...over }) as unknown as ScoredCandidate;
const list = (n: number): MasterEntry[] => Array.from({ length: n }, (_, i) => ({ ...game(`Game ${i + 1}`, 100 - i), rank: i + 1, masterScore: 100 - i, consolePenalty: 0, franchisePenalty: 0 }));
const at = (from: number, to = from) => ({ place: { from, to } });
const titles = (l: MasterEntry[]) => l.map((m) => m.title);

describe("games you're after with a place (D302)", () => {
  it('puts a game at its place and moves the others down, keeping the size', () => {
    const out = placeGames(list(5), [game('Disc', 1, at(1))], 5);
    expect(titles(out)).toEqual(['Disc', 'Game 1', 'Game 2', 'Game 3', 'Game 4']);
    expect(out.map((m) => m.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it('fills a range from its start by acorns, beside an exact place', () => {
    const out = titles(placeGames(list(20), [game('Low', 3, at(11, 20)), game('High', 9, at(11, 20)), game('First', 0, at(1)), game('Twelve', 0, at(12))], 20));
    expect(out[0]).toBe('First');
    expect(out.slice(10, 13)).toEqual(['High', 'Twelve', 'Low']);
    expect(out).toHaveLength(20);
  });

  it('gives a narrow range its own places before a wide one, and two games of one place the next', () => {
    expect(titles(placeGames(list(6), [game('Wide', 90, at(1, 5)), game('Narrow', 1, at(1, 2))], 6)).slice(0, 2)).toEqual(['Narrow', 'Wide']);
    expect(titles(placeGames(list(6), [game('B', 1, at(2)), game('A', 5, at(2))], 6)).slice(0, 3)).toEqual(['Game 1', 'A', 'B']);
  });

  it('ends a short list with a game whose place is beyond it', () => {
    expect(titles(placeGames(list(2), [game('Far', 1, at(50))], 200))).toEqual(['Game 1', 'Game 2', 'Far']);
    expect(titles(placeGames([], [game('Only', 1, at(11, 20))], 200))).toEqual(['Only']);
  });

  it("doesn't count toward its console's limit", () => {
    const scored = [game('One', 50), game('Two', 40), game('Three', 30), game('Placed', 1, at(1))];
    const c = config({ perPlatformMax: 2, platformListSize: 2 });
    expect(titles(selectMaster(scored, c))).toEqual(['Placed', 'One', 'Two']);
    expect(topByPlatform(scored, c).get('nes')!.map((g) => g.title)).toEqual(['One', 'Two', 'Placed']);
  });

  it("leaves a placed game's console acorns out, and no release class keeps off a game you're after", () => {
    const c = config({ platformPoints: { nes: 7 } });
    const wish = (over: Partial<WishlistCandidate>): WishlistCandidate => ({ platformKey: 'nes', platformName: 'NES', title: 'X', homeRegion: true, ...over });
    const parts = (over: Partial<WishlistCandidate>) => scoreCandidates([wish(over)], new Map(), c)[0]?.components.map((x) => x.label);
    expect(parts({})).toContain('NES');
    expect(parts({ after: true, place: { from: 1, to: 1 } })).not.toContain('NES');
    expect(parts({ details: { releaseClass: 'Exclude' } })).toBeUndefined();
    expect(parts({ details: { releaseClass: 'Exclude' }, after: true })).toBeDefined();
  });
});

describe('watched consoles and hardware (D301)', () => {
  it('gives a watched console a limit of its own', () => {
    const scored = [game('A', 9), game('B', 8), game('C', 7, { platformKey: 'vectrex' }), game('D', 6, { platformKey: 'vectrex' })];
    expect(titles(selectMaster(scored, config({ platformCaps: { vectrex: 1 }, consoleDiversityPenalty: 0 })))).toEqual(['A', 'B', 'C']);
  });

  it('adds acorns for a console you have as hardware, zero to start', () => {
    const wish: WishlistCandidate = { platformKey: 'nes', platformName: 'NES', title: 'X', homeRegion: true };
    const context = { hardware: new Set(['nes']) };
    const label = 'You have the console';
    expect(scoreCandidates([wish], new Map(), config(), context)[0]!.components.map((x) => x.label)).not.toContain(label);
    expect(scoreCandidates([wish], new Map(), config({ hardwarePoints: 3 }), context)[0]!.components).toContainEqual({ label, points: 3 });
    expect(scoreCandidates([wish], new Map(), config({ hardwarePoints: 3 }), {})[0]!.components.map((x) => x.label)).not.toContain(label);
  });
});
