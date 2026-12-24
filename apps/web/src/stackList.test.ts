import type { StackOption, StackResult } from '@squirrelcade/core';
import { describe, expect, it } from 'vitest';
import { stackList } from './stackList';

const option = (entryId: number, title: string, platformKey: string | null): StackOption => ({ entryId, title, platformKey, hasData: true, owned: false });
const spine = (place: number, extra: Partial<StackResult> = {}): StackResult => ({ place, read: `SPINE ${place}`, status: 'no-match', entryId: null, options: [], owned: false, ...extra });
const matched = (place: number, title: string) => spine(place, { status: 'matched', entryId: place + 10, options: [option(place + 10, title, 'playstation-4')] });

describe('the list of a stack', () => {
  it('puts every spine that needs a look first, each part in stack order', () => {
    const { look, matched: settled } = stackList([
      matched(4, 'Knack'),
      spine(3),
      matched(0, 'Journey'),
      spine(2, { status: 'ask', why: 'title', options: [option(1, 'Flower', 'playstation-4')] }),
      spine(1, { status: 'no-data', entryId: 5, options: [option(5, 'Abzu', 'playstation-4')] }),
    ]);
    expect(look.map((l) => l.place)).toEqual([1, 2, 3]);
    expect(settled.map((l) => l.place)).toEqual([0, 4]);
  });

  it('names a settled game and its console', () => {
    expect(stackList([matched(0, 'Journey')]).matched[0]).toEqual({ place: 0, title: 'Journey', console: 'PlayStation 4', state: 'On the way', maybe: [] });
  });

  it('keeps the words read when nothing fits', () => {
    expect(stackList([spine(0)]).look[0]).toMatchObject({ title: 'SPINE 0', console: null, state: 'Not found On the way' });
  });

  it('says a game has no data, by its own name', () => {
    const l = stackList([spine(0, { status: 'no-data', entryId: 5, options: [option(5, 'Abzu', 'playstation-4')] })]).look[0]!;
    expect(l).toMatchObject({ title: 'Abzu', console: 'PlayStation 4' });
    expect(l.state).toContain('no data');
  });

  it('gives every entry it may be, and never picks one', () => {
    const l = stackList([spine(0, { status: 'ask', why: 'entries', options: [option(1, 'Ratchet & Clank', 'playstation-4'), option(2, 'A lot of games', null)] })]).look[0]!;
    expect(l).toMatchObject({ title: 'SPINE 0', console: null, state: 'More than one entry On the way fits' });
    expect(l.maybe).toEqual(['Ratchet & Clank (PlayStation 4)', 'A lot of games']);
  });
});
