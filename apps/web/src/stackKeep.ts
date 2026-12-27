import type { StackResult } from '@squirrelcade/core';
import { fixStack, type StackFix, type StackFixes } from './stackFix';
import { nothingLeft, type AddedCopy } from './stackWalk';

/** A stack part way through, as this browser keeps it over a reload. */
export interface KeptStack {
  results: StackResult[];
  fixes: StackFixes;
  /** Places taken in, with the copy each became. */
  done: ReadonlyMap<number, AddedCopy>;
}

const KEY = 'squirrelcade.intakeStack';
const VERSION = 2;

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

/** Nothing left to do: every spine is taken in, left out, or a copy on Intake that has its pictures. */
export const stackFinished = ({ results, fixes, done }: KeptStack) =>
  fixStack(results, fixes).results.every((r) => done.has(r.place) || (r.entryId !== null && nothingLeft(r.options.find((o) => o.entryId === r.entryId))));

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
const isCopy = (v: unknown) =>
  isObject(v) && typeof v.id === 'number' && ['key', 'platformKey', 'platform', 'title', 'completeness'].every((k) => typeof v[k] === 'string');
const isOption = (v: unknown) =>
  isObject(v) &&
  typeof v.entryId === 'number' &&
  typeof v.title === 'string' &&
  (v.platformKey === null || typeof v.platformKey === 'string') &&
  (v.copy === undefined || (isCopy(v.copy) && typeof (v.copy as Record<string, unknown>).photosLeft === 'number'));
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

/** A place taken in, as stored: its number and the copy's own details. */
const isDone = (v: unknown): v is [number, AddedCopy] => Array.isArray(v) && typeof v[0] === 'number' && isCopy(v[1]);

/** The stack kept here; null without one, or when it can't be read. */
export function keptStack(): KeptStack | null {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!isObject(kept) || kept.v !== VERSION) return null;
    const { results, fixes, done } = kept;
    if (!Array.isArray(results) || !results.length || !results.every(isResult)) return null;
    if (!Array.isArray(fixes) || !fixes.every(isFix)) return null;
    if (!Array.isArray(done) || !done.every(isDone)) return null;
    return { results, fixes: new Map(fixes), done: new Map(done) };
  } catch {
    return null;
  }
}
