import type { StackResult } from '@squirrelcade/core';
import type { StackFix, StackFixes } from './stackFix';

/** A stack part way through, as this browser keeps it over a reload. */
export interface KeptStack {
  results: StackResult[];
  fixes: StackFixes;
  /** Places taken in. */
  done: ReadonlySet<number>;
}

const KEY = 'squirrelcade.intakeStack';
const VERSION = 1;

/** Which photo's stack may be kept: an answer that comes in late for an older one is dropped. */
let turn = 0;
export const stackTurn = () => turn;

// Storage can be off (private windows) or full: the page then works without it.
const remove = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* Nothing kept. */
  }
};

/** A new photo: the stack before it is let go. */
export function dropStack(): void {
  turn += 1;
  remove();
}

/** Nothing left to do: every spine is taken in or left out. */
export const stackFinished = ({ results, fixes, done }: KeptStack) => results.every((r) => done.has(r.place) || fixes.get(r.place) === 'out');

/** Keeps the stack as it stands; a finished one isn't kept. */
export function keepStack(stack: KeptStack, mine: number): void {
  if (mine !== turn) return;
  if (stackFinished(stack)) return remove();
  try {
    localStorage.setItem(KEY, JSON.stringify({ v: VERSION, results: stack.results, fixes: [...stack.fixes], done: [...stack.done] }));
  } catch {
    // An older state would bring back games already taken in.
    remove();
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isOption = (v: unknown) =>
  isObject(v) && typeof v.entryId === 'number' && typeof v.title === 'string' && (v.platformKey === null || typeof v.platformKey === 'string');
const STATUSES: readonly unknown[] = ['matched', 'ask', 'no-data', 'no-match'] satisfies StackResult['status'][];
const isResult = (v: unknown): v is StackResult =>
  isObject(v) &&
  typeof v.place === 'number' &&
  typeof v.read === 'string' &&
  STATUSES.includes(v.status) &&
  (v.entryId === null || typeof v.entryId === 'number') &&
  Array.isArray(v.options) &&
  v.options.every(isOption);
const isFix = (v: unknown): v is [number, StackFix] =>
  Array.isArray(v) && typeof v[0] === 'number' && (v[1] === 'out' || (isObject(v[1]) && isOption(v[1].pick)));

/** The stack kept here; null without one, or when it can't be read. */
export function keptStack(): KeptStack | null {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!isObject(kept) || kept.v !== VERSION) return null;
    const { results, fixes, done } = kept;
    if (!Array.isArray(results) || !results.length || !results.every(isResult)) return null;
    if (!Array.isArray(fixes) || !fixes.every(isFix)) return null;
    if (!Array.isArray(done) || !done.every((p) => typeof p === 'number')) return null;
    return { results, fixes: new Map(fixes), done: new Set(done as number[]) };
  } catch {
    return null;
  }
}
