import type { StackOption, StackResult } from '@squirrelcade/core';
import { describe, expect, it } from 'vitest';
import { NO_WALK, startWalk, stopWalk, walkDone as walkTaken, walkGames, walkSkip, walkView, type AddedCopy, type Walk } from './stackWalk';

const copy: AddedCopy = { id: 7, key: 'g', platformKey: 'ps4', platform: 'PlayStation 4', title: 'Journey', completeness: 'complete' };
const walkDone = (walk: Walk, place: number) => walkTaken(walk, place, copy);

const option = (entryId: number, title: string, hasData = true): StackOption => ({ entryId, title, platformKey: 'playstation-4', hasData, owned: false });
const spine = (place: number, extra: Partial<StackResult> = {}): StackResult => ({ place, read: `SPINE ${place}`, status: 'no-match', entryId: null, options: [], owned: false, ...extra });
const matched = (place: number, title: string, entryId = place + 10) => spine(place, { status: 'matched', entryId, options: [option(entryId, title)] });

const games = walkGames([matched(0, 'Journey'), matched(1, 'Knack'), matched(2, 'Flower')]);
const titles = (walk: Parameters<typeof walkView>[1]) => {
  const v = walkView(games, walk);
  return [v.now?.title ?? null, v.next?.title ?? null, v.position, v.left];
};

describe('the games to go through', () => {
  it('are the settled ones, from the top down, with or without data', () => {
    const list = walkGames([
      matched(4, 'Knack'),
      spine(3),
      spine(2, { status: 'ask', why: 'title', options: [option(1, 'Flower')] }),
      spine(1, { status: 'no-data', entryId: 5, options: [option(5, 'Abzu', false)] }),
    ]);
    expect(list).toEqual([
      { place: 1, entryId: 5, title: 'Abzu', platformKey: 'playstation-4', hasData: false },
      { place: 4, entryId: 14, title: 'Knack', platformKey: 'playstation-4', hasData: true },
    ]);
  });
});

describe('copies on Intake', () => {
  const here = (id: number, photosLeft: number): StackOption => ({ ...option(-id, 'Journey'), copy: { ...copy, id, photosLeft } });
  it('are gone through for their pictures only, and not at all when they have them', () => {
    const at = (place: number, o: StackOption) => spine(place, { status: 'matched', entryId: o.entryId, options: [o] });
    const list = walkGames([at(0, here(7, 5)), at(1, here(8, 0)), matched(2, 'Knack')]);
    expect(list.map((x) => [x.place, x.copy])).toEqual([
      [0, { ...copy, already: true }],
      [2, undefined],
    ]);
  });
});

describe('going through the stack', () => {
  it('has no game until it starts, then the top one', () => {
    expect(titles(NO_WALK)).toEqual([null, null, null, 3]);
    expect(titles(startWalk(games, NO_WALK))).toEqual(['Journey', 'Knack', '1 of 3', 3]);
  });

  it('goes on to the next when one is taken in, and ends after the last', () => {
    let walk = walkDone(startWalk(games, NO_WALK), 0);
    expect(titles(walk)).toEqual(['Knack', 'Flower', '2 of 3', 2]);
    walk = walkDone(walkDone(walk, 1), 1);
    expect(titles(walk)).toEqual(['Flower', null, '3 of 3', 1]);
    expect(titles(walkDone(walk, 2))).toEqual([null, null, null, 0]);
  });

  it('passes over a skipped game, and offers it again on a new start', () => {
    const walk = walkDone(walkDone(walkSkip(startWalk(games, NO_WALK), 0), 1), 2);
    expect(titles(walk)).toEqual([null, null, null, 1]);
    expect(titles(startWalk(games, walk))).toEqual(['Journey', null, '1 of 3', 1]);
  });

  it('keeps a skip made before the start, and one made before a stop, while others are left', () => {
    const early = startWalk(games, walkSkip(NO_WALK, 0));
    expect(titles(early)).toEqual(['Knack', 'Flower', '2 of 3', 3]);
    expect(walkView(games, early).ahead).toBe(2);
    const again = startWalk(games, stopWalk(walkSkip(early, 1)));
    expect(titles(again)).toEqual(['Flower', null, '3 of 3', 3]);
  });

  it('counts the games ahead without the skipped ones', () => {
    const walk = startWalk(games, NO_WALK);
    expect(walkView(games, NO_WALK).ahead).toBe(0);
    expect(walkView(games, walk).ahead).toBe(3);
    expect(walkView(games, walkSkip(walkDone(walk, 0), 1)).ahead).toBe(1);
  });

  it('stops, and carries on without the games taken in', () => {
    const walk = stopWalk(walkDone(startWalk(games, NO_WALK), 0));
    expect(titles(walk)).toEqual([null, null, null, 2]);
    expect(titles(startWalk(games, walk))).toEqual(['Knack', 'Flower', '2 of 3', 2]);
  });

  it('takes two copies on one entry one at a time', () => {
    const two = walkGames([matched(0, 'Knack', 7), matched(1, 'Knack', 7)]);
    const v = walkView(two, walkDone(startWalk(two, NO_WALK), 0));
    expect([v.now?.place, v.position]).toEqual([1, '2 of 2']);
  });

  it('follows a correction made after it started', () => {
    const walk = walkDone(startWalk(games, NO_WALK), 1);
    const v = walkView(walkGames([matched(0, 'Abzu'), matched(1, 'Knack')]), walk);
    expect([v.now?.title, v.next, v.position]).toEqual(['Abzu', null, '1 of 2']);
  });

  it('keeps the copy a game became, through a stop and a new start', () => {
    const walk = startWalk(games, stopWalk(walkTaken(startWalk(games, NO_WALK), 1, copy)));
    expect(walk.done.get(1)).toEqual(copy);
    expect(walk.done.has(0)).toBe(false);
  });
});
