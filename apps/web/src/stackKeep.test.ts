import type { StackOption, StackResult } from '@squirrelcade/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StackFix } from './stackFix';
import { dropStack, keepStack, keptStack, stackTurn, type KeptStack } from './stackKeep';
import type { AddedCopy } from './stackWalk';

const copy: AddedCopy = { id: 7, key: 'g', platformKey: 'ps4', platform: 'PlayStation 4', title: 'Journey', completeness: 'complete' };

const option = (entryId: number): StackOption => ({ entryId, title: `Game ${entryId}`, platformKey: null, hasData: true, owned: false });
const spine = (place: number): StackResult => ({ place, read: `SPINE ${place}`, status: 'matched', entryId: place + 1, options: [option(place + 1)], owned: false });
const stack = (extra: Partial<KeptStack> = {}): KeptStack => ({ results: [spine(0), spine(1)], fixes: new Map(), done: new Map(), ...extra });

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('keeping a stack over a reload', () => {
  it('brings back the list, the corrections and what was taken in', () => {
    const was = stack({ results: [spine(0), spine(1), spine(2)], fixes: new Map<number, StackFix>([[1, { pick: option(9) }], [2, 'out']]), done: new Map([[0, copy]]) });
    keepStack(was, stackTurn());
    expect(keptStack()).toEqual(was);
  });

  it('lets a finished stack go: every spine taken in or left out', () => {
    keepStack(stack({ done: new Map([[0, copy]]) }), stackTurn());
    expect(keptStack()).not.toBeNull();
    keepStack(stack({ done: new Map([[0, copy]]), fixes: new Map([[1, 'out']]) }), stackTurn());
    expect(store.size).toBe(0);
  });

  it('keeps a copy on Intake, and is finished with one that has its pictures', () => {
    const here = (photosLeft: number) => ({ ...spine(1), entryId: -7, options: [{ ...option(-7), copy: { ...copy, photosLeft } }] });
    const was = stack({ results: [spine(0), here(5)], done: new Map([[0, { ...copy, already: true }]]) });
    keepStack(was, stackTurn());
    expect(keptStack()).toEqual(was);
    keepStack({ ...was, results: [spine(0), here(0)] }, stackTurn());
    expect(store.size).toBe(0);
  });

  it('keeps it again when a spine left out is put back', () => {
    keepStack(stack({ done: new Map([[0, copy]]), fixes: new Map([[1, 'out']]) }), stackTurn());
    keepStack(stack({ done: new Map([[0, copy]]) }), stackTurn());
    expect(keptStack()?.done).toEqual(new Map([[0, copy]]));
  });

  it('lets it go for a new photo, and ignores a late answer for the old one', () => {
    const old = stackTurn();
    keepStack(stack(), old);
    dropStack();
    expect(keptStack()).toBeNull();
    keepStack(stack({ done: new Map([[0, copy]]) }), old);
    expect(keptStack()).toBeNull();
  });

  it('starts afresh when what is kept is damaged or from another version', () => {
    keepStack(stack(), stackTurn());
    const [key, good] = [...store][0]!;
    const changed = (extra: object) => JSON.stringify({ ...(JSON.parse(good) as object), ...extra });
    for (const bad of ['{', 'null', '[]', changed({ v: 0 }), changed({ results: [] }), changed({ results: [{ place: 0 }] }), changed({ results: [{ ...spine(0), options: [{ ...option(1), copy: { id: 1 } }] }] }), changed({ fixes: [[0, {}]] }), changed({ done: ['0'] }), changed({ done: [0] }), changed({ done: [[0, { id: 1 }]] })]) {
      store.set(key, bad);
      expect(keptStack(), bad).toBeNull();
    }
  });

  it('works on without storage, and keeps no older state when it is full', () => {
    keepStack(stack(), stackTurn());
    localStorage.setItem = () => {
      throw new Error('full');
    };
    keepStack(stack({ done: new Map([[0, copy]]) }), stackTurn());
    expect(keptStack()).toBeNull();
    vi.stubGlobal('localStorage', undefined);
    expect(() => keepStack(stack(), stackTurn())).not.toThrow();
    expect(() => dropStack()).not.toThrow();
    expect(keptStack()).toBeNull();
  });
});
