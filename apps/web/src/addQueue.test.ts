import { describe, expect, it } from 'vitest';
import { answered, type BarcodeAnswer, type BarcodeResult, learnsBarcode, queued, readQueue, repeats } from './addQueue';

const result = (platformKey: string, title: string, answer: BarcodeResult['answer'] = 'missing' as BarcodeResult['answer']): BarcodeResult => ({ platformKey, platform: platformKey, title, answer });
const answer = (values: Partial<BarcodeAnswer>): BarcodeAnswer => ({ code: '012345678905', known: false, productName: null, results: [], message: null, ...values });
const looking = () => queued('a', { state: 'looking', code: '012345678905' });

describe('adding several games at once', () => {
  it('is ready when a barcode is one game on its own console', () => {
    const item = answered(looking(), answer({ platformKey: 'ps2', results: [result('ps2', 'Example Quest', 'own'), result('xbox', 'Example Quest')] }));
    expect(item).toMatchObject({ state: 'ready', platformKey: 'ps2', title: 'Example Quest', owned: true });
  });

  it('asks which one when it may be several, and says when it is none', () => {
    expect(answered(looking(), answer({ results: [result('ps2', 'One'), result('xbox', 'Two')] })).state).toBe('choose');
    expect(answered(looking(), answer({ productName: 'Some product' }))).toMatchObject({ state: 'missing', note: 'Some product' });
  });

  it('keeps looking while the barcode service has it waiting', () => {
    expect(answered(looking(), answer({ retryInSeconds: 10 })).state).toBe('looking');
  });

  it('saves a barcode only when it is new or the game was changed', () => {
    const known = answered(looking(), answer({ known: true, results: [result('ps2', 'Example Quest')] }));
    expect(learnsBarcode(known)).toBe(false);
    expect(learnsBarcode({ ...known, title: 'Another Game' })).toBe(true);
    expect(learnsBarcode(queued('b', { platformKey: 'ps2', title: 'Typed by hand' }))).toBe(false);
  });

  it('counts a game that is in the pile twice', () => {
    const one = queued('a', { platformKey: 'ps2', title: 'Example Quest' });
    const counts = repeats([one, { ...one, id: 'b' }, queued('c', { platformKey: 'xbox', title: 'Example Quest' })]);
    expect([...counts]).toEqual([['a', 2], ['b', 2]]);
  });

  it('reads the saved pile and ignores what is not one', () => {
    expect(readQueue(null)).toEqual([]);
    expect(readQueue('not json')).toEqual([]);
    expect(readQueue('[{"id":"a","title":"Kept"},{"nothing":true}]')).toEqual([queued('a', { title: 'Kept' })]);
  });
});
