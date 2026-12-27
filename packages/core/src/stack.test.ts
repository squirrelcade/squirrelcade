import { describe, expect, it } from 'vitest';
import { stackCopyId, StackMatcher, type StackEntry, type StackSpine } from './stack.js';

const entry = (id: number, title: string | null, platformKey: string | null = 'ps4', more: Partial<StackEntry> = {}): StackEntry => ({ id, title, platformKey, hasData: true, ...more });
const spine = (text: string, more: Partial<StackSpine> = {}): StackSpine => ({ text, score: 0.95, model: true, ...more });
const match = (entries: StackEntry[], ...spines: (string | StackSpine)[]) => new StackMatcher(entries).match(spines.map((s) => (typeof s === 'string' ? spine(s) : s)));
const ids = (r: { options: { entryId: number }[] }) => r.options.map((o) => o.entryId);

describe('StackMatcher: names', () => {
  it("matches a name that differs a little from the shop's", () => {
    const [r] = match([entry(1, 'The Legend of Heroes: Trails into Reverie')], 'Legend of Heroes: Trails Into Reverie');
    expect(r).toMatchObject({ status: 'matched', entryId: 1 });
  });

  it('never loses a game over a brand on one side only', () => {
    const [a] = match([entry(1, 'Hasbro Family Game Night 3')], 'Family Game Night 3');
    const [b] = match([entry(1, 'Family Game Night 3')], 'Hasbro Family Game Night 3');
    for (const r of [a!, b!]) {
      expect(['matched', 'ask']).toContain(r.status);
      expect(ids(r)).toEqual([1]);
    }
    expect(match([entry(1, 'Hasbro Family Game Night 3')], 'Family Game Night')[0]).toMatchObject({ status: 'ask', why: 'title' });
  });

  it.each([
    ['Mega Man 10', 'Mega Man 11'],
    ['Resident Evil', 'Resident Evil 4'],
    ['Persona 5', 'Persona 5 Royal'],
    ['Ratchet & Clank', 'Ratchet & Clank: Rift Apart'],
    ['God of War: Ascension', 'God of War'],
  ])('asks for "%s" when only "%s" is on the way', (read, title) => {
    for (const model of [true, false]) {
      expect(match([entry(1, title)], spine(read, { model }))[0]).toMatchObject({ status: 'ask', why: 'title', entryId: null });
    }
  });

  it('takes a numbered game without its subtitle', () => {
    expect(match([entry(1, "Uncharted 4: A Thief's End")], 'Uncharted 4')[0]).toMatchObject({ status: 'matched', entryId: 1 });
  });

  it('asks about a faint read, even one that spells a title', () => {
    expect(match([entry(1, 'Bayonetta')], spine('Bayonetta', { score: 0.3 }))[0]).toMatchObject({ status: 'ask', why: 'title' });
  });
});

describe('StackMatcher: entries', () => {
  it('asks when two entries are the same game, and says a copy is owned', () => {
    const two = [entry(1, 'Ratchet & Clank', 'ps4', { owned: true }), entry(2, 'Ratchet & Clank', 'ps4', { owned: true })];
    const [r] = match(two, 'Ratchet & Clank');
    expect(r).toMatchObject({ status: 'ask', why: 'entries', entryId: null, owned: true });
    expect(ids(r!)).toEqual([1, 2]);
  });

  it('matches a game that is owned as well as on the way, and says so', () => {
    expect(match([entry(1, 'Bayonetta', 'ps4', { owned: true })], 'Bayonetta')[0]).toMatchObject({ status: 'matched', entryId: 1, owned: true });
  });

  it('asks about both copies when the stack holds more than were bought', () => {
    const rs = match([entry(1, 'Bayonetta')], 'Bayonetta', 'Bayonetta');
    expect(rs).toHaveLength(2);
    for (const r of rs) expect(r).toMatchObject({ status: 'ask', why: 'copies', entryId: null });
  });

  it('matches both copies when two were bought, or when the count is unknown', () => {
    for (const quantity of [2, null]) {
      expect(match([entry(1, 'Bayonetta', 'ps4', { quantity })], 'Bayonetta', 'Bayonetta').map((r) => r.entryId)).toEqual([1, 1]);
    }
  });

  it("uses the spine's console, and asks when it's another one", () => {
    const both = [entry(1, 'Bayonetta', 'ps3'), entry(2, 'Bayonetta', 'switch')];
    expect(match(both, spine('Bayonetta', { platformKey: 'switch' }))[0]).toMatchObject({ status: 'matched', entryId: 2 });
    expect(match(both, 'Bayonetta')[0]).toMatchObject({ status: 'ask', why: 'entries' });
    expect(match([both[0]!], spine('Bayonetta', { platformKey: 'switch' }))[0]).toMatchObject({ status: 'ask', why: 'console' });
  });

  it("asks when the entry's own game isn't settled", () => {
    const maybe = [{ title: 'Bayonetta', platformKey: 'ps3' }, { title: 'Bayonetta 2', platformKey: 'switch' }];
    expect(match([entry(1, null, null, { maybe })], 'Bayonetta')[0]).toMatchObject({ status: 'ask', why: 'game' });
  });
});

describe('StackMatcher: no data and no match', () => {
  it('tells them apart', () => {
    const rs = match([entry(1, 'Bayonetta', 'ps4', { hasData: false })], 'Bayonetta', 'Stardew Valley');
    expect(rs[0]).toMatchObject({ status: 'no-data', entryId: 1 });
    expect(rs[1]).toMatchObject({ status: 'no-match', entryId: null, options: [], owned: false });
  });

  it("finds an entry with no known game by the shop's words", () => {
    const e = entry(1, null, null, { hasData: false, listingTitle: 'NEW Obscure Quest Deluxe (Sony PlayStation 4) Sealed' });
    expect(match([e], 'Obscure Quest')[0]).toMatchObject({ status: 'no-data', entryId: 1 });
    expect(match([e], 'Obscure')[0]).toMatchObject({ status: 'ask', why: 'title' });
    expect(match([{ ...e, listingTitle: 'Obscure Quest 2 PS4' }], 'Obscure Quest')[0]).toMatchObject({ status: 'ask', why: 'title' });
  });

  it('asks when an entry with no known game may be the same one', () => {
    const [r] = match([entry(1, 'Obscure Quest'), entry(2, null, null, { hasData: false, listingTitle: 'Obscure Quest PS4' })], 'Obscure Quest');
    expect(r).toMatchObject({ status: 'ask', why: 'entries' });
    expect(ids(r!)).toEqual([1, 2]);
  });
});

it('gives every spine one answer, in the order of the stack', () => {
  const entries = [entry(1, 'Bayonetta'), entry(2, 'Ico', 'ps3', { hasData: false }), entry(3, 'Mega Man 11')];
  const reads = ['Mega Man 11', 'Stardew Valley', 'ICO', '', 'Bayonetta'];
  const rs = match(entries, ...reads);
  expect(rs.map((r) => [r.place, r.read])).toEqual(reads.map((r, i) => [i, r]));
  expect(rs.map((r) => r.status)).toEqual(['matched', 'no-match', 'no-data', 'no-match', 'matched']);
  expect(match([], 'Bayonetta')[0]!.status).toBe('no-match');
});

describe('StackMatcher: copies on Intake', () => {
  const JP = 'playstation-japan';
  const here = (id: number, title: string, platformKey: string): StackEntry =>
    entry(stackCopyId(id), title, platformKey, { owned: true, copy: { id, key: `k${id}`, platformKey, platform: platformKey, title, completeness: 'complete', photosLeft: 5 } });

  it('are matched in stack order, each as itself', () => {
    const rs = match([here(1, 'Bayonetta', 'xbox-360'), here(2, 'Okami', 'wii')], 'Okami', 'Bayonetta');
    expect(rs.map((r) => [r.status, r.options[0]?.copy?.id])).toEqual([['matched', 2], ['matched', 1]]);
  });

  it('tell one game on two consoles apart by the spine, and ask without it', () => {
    const two = [here(1, 'Titanfall', 'xbox-360'), here(2, 'Titanfall', 'xbox-one')];
    const rs = match(two, spine('Titanfall', { platformKey: 'xbox-one' }), spine('Titanfall', { platformKey: 'xbox-360' }));
    expect(rs.map((r) => [r.status, r.entryId])).toEqual([['matched', -2], ['matched', -1]]);
    expect(match(two, 'Titanfall')[0]).toMatchObject({ status: 'ask', why: 'entries', entryId: null });
  });

  it('tell a numbered series apart, on a regional console the spine only half names', () => {
    const two = [here(1, 'Chocobo no Fushigi na Dungeon', JP), here(2, 'Chocobo no Fushigi na Dungeon 2', JP)];
    const at = (text: string) => match(two, spine(text, { platformKey: 'playstation' }))[0]!;
    expect(at('Chocobo no Fushigi na Dungeon 2')).toMatchObject({ status: 'matched', entryId: -2 });
    expect(at('Chocobo no Fushigi na Dungeon')).toMatchObject({ status: 'matched', entryId: -1 });
  });

  it('ask when the game is On the way as well', () => {
    const [r] = match([entry(1, 'Okami', 'wii'), here(1, 'Okami', 'wii')], 'Okami');
    expect(r).toMatchObject({ status: 'ask', why: 'entries' });
    expect(ids(r!)).toEqual([1, -1]);
  });
});
