// Adding several games at once (D255): the pile waiting to be added, and what a barcode's answer makes of each.
// Kept in this browser, so leaving the page or closing it halfway through a shelf loses nothing.
import { normalizeTitle } from '@squirrelcade/core';
import type { Answer } from './choices';

export interface BarcodeResult {
  platformKey: string;
  platform: string;
  title: string;
  answer: Answer;
  ownedAs?: string | null;
}

/** The barcode service's answer (GET /api/v1/lookup/barcode/:code): the games it may be, the barcode's own console first. */
export interface BarcodeAnswer {
  code: string;
  known: boolean;
  productName: string | null;
  platformKey?: string | null;
  results: BarcodeResult[];
  message: string | null;
  retryInSeconds?: number;
}

export const owns = (r: BarcodeResult) => r.answer === 'own' || r.answer === 'own-not-in-catalog';

/** One game in the pile. `looking`: its barcode isn't answered yet. `choose`: it may be several. `missing`: no game for it. */
export interface Queued {
  id: string;
  state: 'looking' | 'ready' | 'choose' | 'missing';
  platformKey: string;
  title: string;
  /** null: the usual condition (Settings › Collection), whatever it is when the pile is added. */
  completeness: string | null;
  paid: number | string;
  /** You have it already (null: not known, a title typed by hand). */
  owned: boolean | null;
  choices: BarcodeResult[];
  /** The barcode it was queued by, saved with the game it turns out to be. */
  code: string | null;
  /** The game the barcode was already saved as, so it isn't saved again. */
  knownAs: { platformKey: string; title: string } | null;
  note: string | null;
}

export function queued(id: string, values: Partial<Queued>): Queued {
  return { id, state: 'ready', platformKey: '', title: '', completeness: null, paid: '', owned: null, choices: [], code: null, knownAs: null, note: null, ...values };
}

/** The games a barcode may be: those on its own console when it names one, else all of them. */
export function candidatesOf(answer: BarcodeAnswer): BarcodeResult[] {
  const on = answer.platformKey ? answer.results.filter((r) => r.platformKey === answer.platformKey) : [];
  return on.length > 0 ? on : answer.results;
}

/** A queued game as one of its barcode's choices. */
export function choose(item: Queued, r: BarcodeResult, known = false): Queued {
  return { ...item, state: 'ready', platformKey: r.platformKey, title: r.title, owned: owns(r), knownAs: known ? { platformKey: r.platformKey, title: r.title } : item.knownAs, note: null };
}

/** What a barcode's answer makes of a queued game; unchanged while the answer is still waiting its turn. */
export function answered(item: Queued, answer: BarcodeAnswer): Queued {
  if (item.state !== 'looking' || item.code !== answer.code || answer.retryInSeconds) return item;
  const found = candidatesOf(answer);
  if (found.length === 1) return { ...choose(item, found[0]!, answer.known), choices: [] };
  if (found.length > 1) return { ...item, state: 'choose', choices: found };
  return { ...item, state: 'missing', note: answer.productName ?? answer.message };
}

export const isReady = (item: Queued) => item.state === 'ready' && item.platformKey !== '' && item.title.trim() !== '';

/** Whether the barcode is worth saving with the game: not when it's saved as that very game already. */
export function learnsBarcode(item: Queued): boolean {
  if (!item.code) return false;
  const k = item.knownAs;
  return !k || k.platformKey !== item.platformKey || normalizeTitle(k.title) !== normalizeTitle(item.title);
}

const sameGame = (a: Queued, b: Queued) => a.platformKey === b.platformKey && normalizeTitle(a.title) === normalizeTitle(b.title);

/** How many times each queued game is in the pile, by its id (only those in it more than once). */
export function repeats(items: Queued[]): Map<string, number> {
  const out = new Map<string, number>();
  const ready = items.filter(isReady);
  for (const item of ready) {
    const n = ready.filter((other) => sameGame(item, other)).length;
    if (n > 1) out.set(item.id, n);
  }
  return out;
}

/** The pile as it was saved; anything that isn't one is left out. */
export function readQueue(saved: string | null): Queued[] {
  try {
    const list: unknown = JSON.parse(saved ?? '[]');
    if (!Array.isArray(list)) return [];
    return list
      .filter((i): i is Partial<Queued> & { id: string } => typeof i === 'object' && i !== null && typeof i.id === 'string' && typeof i.title === 'string')
      .map((i) => queued(i.id, i));
  } catch {
    return [];
  }
}
