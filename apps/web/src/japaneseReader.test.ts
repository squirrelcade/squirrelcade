import { expect, it } from 'vitest';
import { readerLeft, readerState, type JapaneseReader } from './japaneseReader';

const none = { issues: 0, pages: 0 };
const reader = (r: Partial<JapaneseReader> = {}): JapaneseReader => ({ answers: true, restsTonight: false, first: none, again: none, hours: null, unchecked: 0, ...r });

it('says plainly when the reader is up, down, or left alone for tonight', () => {
  expect(readerState(reader())).toEqual({ title: 'It answers', body: null });
  expect(readerState(reader({ restsTonight: true })).body).toContain("the next night's reading");
  const down = readerState(reader({ answers: false, restsTonight: true }));
  expect(down.title).toBe("It doesn't answer");
  expect(down.body).toContain('keep the text they have');
});

it('says what is left, and which issues are read again', () => {
  expect(readerLeft(reader())).toEqual(['No Japanese issue waits for it.']);
  expect(readerLeft(reader({ first: { issues: 1, pages: 1 }, hours: 1 }))).toEqual(['1 page left for it to read, in 1 issue, about 1 hour of reading.']);
  const mixed = readerLeft(reader({ first: { issues: 1, pages: 200 }, again: { issues: 11, pages: 2200 }, hours: 12 }));
  expect(mixed[0]).toBe('2,400 pages left for it to read, in 12 issues, about 12 hours of reading.');
  expect(mixed[1]).toMatch(/^11 of those already have text from another reader\./);
  expect(mixed).toHaveLength(2);
  expect(readerLeft(reader({ again: { issues: 1, pages: 90 } }))[1]).toMatch(/^It already has text/);
  expect(readerLeft(reader({ again: { issues: 2, pages: 90 } }))[1]).toMatch(/^They already have text/);
});

it("doesn't say nothing waits while magazines are still to be checked", () => {
  expect(readerLeft(reader({ unchecked: 1 }))).toEqual(["1 magazine's language hasn't been checked yet, so some may wait for it."]);
  expect(readerLeft(reader({ unchecked: 3 }))[0]).toMatch(/^3 magazines' languages haven't/);
});
