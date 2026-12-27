import type { StackOption, StackResult } from '@squirrelcade/core';
import { describe, expect, it } from 'vitest';
import type { IntakeItem } from './pages/Intake';
import type { ComingItem } from './pages/OnTheWay';
import { fixStack, searchComing, searchIntake, usedBy, type StackFix } from './stackFix';
import { stackList } from './stackList';

const option = (entryId: number, title: string, extra: Partial<StackOption> = {}): StackOption => ({ entryId, title, platformKey: 'playstation-4', hasData: true, owned: false, ...extra });
const spine = (place: number, extra: Partial<StackResult> = {}): StackResult => ({ place, read: `SPINE ${place}`, status: 'no-match', entryId: null, options: [], owned: false, ...extra });
const fixes = (...f: [number, StackFix][]) => new Map(f);
const item = (id: number, title: string | null, extra: Partial<ComingItem> = {}) =>
  ({ id, title, listingTitle: title ?? 'Listing', platformKey: 'playstation-4', entryId: title ? id : null, maybe: [], status: 'waiting', ...extra }) as ComingItem;

describe('correcting a stack', () => {
  const a = option(1, 'Ratchet & Clank');
  const b = option(2, 'Ratchet & Clank');
  const ask = spine(0, { status: 'ask', why: 'entries', options: [a, b] });

  it('settles a spine on the entry picked, keeping the others to change to', () => {
    const [r] = fixStack([ask], fixes([0, { pick: b }])).results;
    expect(r).toMatchObject({ status: 'matched', entryId: 2, options: [b, a] });
    expect(r).not.toHaveProperty('why');
    expect(stackList([r!]).matched[0]!.title).toBe('Ratchet & Clank');
  });

  it('changes a matched spine, and leaves the results given alone', () => {
    const was = spine(0, { status: 'matched', entryId: 1, options: [a] });
    const knack = option(9, 'Knack');
    expect(fixStack([was], fixes([0, { pick: knack }])).results[0]).toMatchObject({ entryId: 9, options: [knack, a] });
    expect(was.entryId).toBe(1);
    expect(fixStack([was], fixes()).results).toEqual([was]);
  });

  it('tells two games of one entry apart', () => {
    const two = [option(1, 'Jak'), option(1, 'Daxter')];
    const [r] = fixStack([spine(0, { status: 'ask', options: two })], fixes([0, { pick: two[1]! }])).results;
    expect(stackList([r!]).matched[0]!.title).toBe('Daxter');
    expect(r!.options).toHaveLength(2);
  });

  it('still needs a look when the entry picked has no data', () => {
    const picked = (o: StackOption) => stackList(fixStack([ask], fixes([0, { pick: o }])).results).look[0]!.state;
    expect(picked(option(3, 'Abzu', { hasData: false }))).toContain('no data');
    expect(picked(option(4, 'A lot of games', { hasData: false, platformKey: null }))).toContain('isn’t settled');
  });

  it('takes out the spines left out, in stack order', () => {
    const { results, out } = fixStack([spine(2), spine(1), spine(0)], fixes([2, 'out'], [0, 'out']));
    expect(results.map((r) => r.place)).toEqual([1]);
    expect(out.map((r) => r.place)).toEqual([0, 2]);
  });

  it('says which other spines use an entry', () => {
    const on = (place: number) => spine(place, { status: 'matched', entryId: 1, options: [a] });
    expect(usedBy([on(4), on(2), ask], 1, 0)).toEqual([2, 4]);
    expect(usedBy([on(4)], 1, 4)).toEqual([]);
  });
});

describe('searching On the way', () => {
  const items = [
    item(1, 'Ratchet & Clank'),
    item(2, null, { listingTitle: 'PS3 bundle', maybe: [{ platformKey: 'playstation-3', platform: 'PlayStation 3', title: 'Ratchet Deadlocked' }] }),
    item(3, 'Ratchet & Clank', { status: 'arrived' }),
    item(4, 'Knack'),
  ];

  it('finds waiting entries by the start of each word, whatever the order', () => {
    expect(searchComing(items, 'clank rat').map((o) => o.entryId)).toEqual([1]);
    expect(searchComing(items, 'ratch').map((o) => o.entryId)).toEqual([1, 2]);
  });

  it('names an unsettled entry by its listing, without data', () => {
    expect(searchComing(items, 'bundle')[0]).toMatchObject({ title: 'PS3 bundle', hasData: false });
  });

  it('finds nothing for no words, and keeps to the limit', () => {
    expect(searchComing(items, '  ')).toEqual([]);
    expect(searchComing(items, 'ratchet', 1)).toHaveLength(1);
  });
});

describe('searching Intake', () => {
  const here = (id: number | null, title: string, photos = 'todo') =>
    ({ title, platformKey: 'xbox-360', platform: 'Xbox 360', copy: id === null ? null : { id, key: `k${id}`, completeness: 'complete', missingPhotos: ['front', 'back'] }, stages: { photos } }) as unknown as IntakeItem;
  const items = [here(1, 'Titanfall'), here(2, 'Knack', 'done'), here(null, 'Titanfall 2')];

  it('finds copies, never what is only coming, with an id of their own', () => {
    expect(searchIntake(items, 'titan')).toEqual([
      { entryId: -1, title: 'Titanfall', platformKey: 'xbox-360', hasData: true, owned: true, copy: { id: 1, key: 'k1', platformKey: 'xbox-360', platform: 'Xbox 360', title: 'Titanfall', completeness: 'complete', photosLeft: 2 } },
    ]);
    expect(searchIntake(items, 'knack')[0]!.copy!.photosLeft).toBe(0);
    expect(searchIntake(items, ' ')).toEqual([]);
  });
});
