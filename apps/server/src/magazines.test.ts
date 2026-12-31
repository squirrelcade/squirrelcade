import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { japaneseKey, parseHocr, spotBeyond } from '@squirrelcade/core';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { judgeJapanese, pagesToJudge, zipContents, zipRead } from './magazines.js';
import { setUp, testApp, type TestApp } from './test-helpers.js';
import { writeZip } from './zip.js';

let g: TestApp;
let dir: string;
afterEach(async () => {
  await g.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

/** A made-up issue: its pages (bytes that stand for pictures) and its ComicInfo.xml, if it has one. */
function cbz(path: string, pages: number, info: Record<string, string | number> | null): void {
  const files = Array.from({ length: pages }, (_, i) => ({ name: `${String(i + 1).padStart(3, '0')}.jpg`, data: Buffer.from(`page ${i + 1} of ${path}`) }));
  if (info) files.push({ name: 'ComicInfo.xml', data: Buffer.from(`<?xml version="1.0"?><ComicInfo>${Object.entries(info).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</ComicInfo>`) });
  writeFileSync(path, writeZip(files));
}

const hocr = (words: string[]) => `<div class='ocr_page'><span class='ocr_line' title="bbox 0 0 100 10">${words.map((w, i) => `<span class='ocrx_word' title='bbox ${i * 10} 0 ${i * 10 + 9} 10; x_wconf 95'>${w}</span>`).join(' ')}</span></div>`;

/** A page's hOCR: a heading in big type, then lines in small type. */
const hocrPage = (lines: string[][]) =>
  `<div class='ocr_page'>${lines.map((ws, y) => `<span class='ocr_line'>${ws.map((w, x) => `<span class='ocrx_word' title='bbox ${x * 100} ${y * 40} ${x * 100 + 90} ${y * 40 + (y === 0 ? 60 : 20)}; x_wconf 95'>${w}</span>`).join(' ')}</span>`).join('')}</div>`;

/** A made-up scan of an issue: its pages' bytes name the scan, so two scans share no picture (and none of their CRCs). */
function scanOf(path: string, scan: string, pages: number, info: Record<string, string | number> | null = null): void {
  const files = Array.from({ length: pages }, (_, i) => ({ name: `${String(i + 1).padStart(3, '0')}.jpg`, data: Buffer.from(`scan ${scan} page ${i + 1}`) }));
  if (info) files.push({ name: 'ComicInfo.xml', data: Buffer.from(`<?xml version="1.0"?><ComicInfo>${Object.entries(info).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</ComicInfo>`) });
  writeFileSync(path, writeZip(files));
}

/** A file's date set by hand, so a test never depends on two writes landing in different milliseconds. */
const dated = (path: string, minute: number) => utimesSync(path, new Date(2026, 0, 1, 12, minute), new Date(2026, 0, 1, 12, minute));

const REVIEW_PAGE = [['SUPER', 'METROID'], ['Samus', 'returns', 'in', 'Super', 'Metroid', 'the', 'best', 'yet'], ['9.0', '9.0', '9.5', '9.0'], ['Wario', 'Land', 'sneaks', 'in']];
/** What each made-up scan's pages read as (the stand-in for Tesseract is handed a page's bytes). */
const READS: Record<string, string[][]> = {
  'scan A page 1': [['Contents']],
  'scan A page 2': REVIEW_PAGE,
  'scan A page 3': [['Next', 'month']],
  // The same issue scanned again: as many pages, the review a page later.
  'scan B page 1': [['Contents']],
  'scan B page 2': [['Letters']],
  'scan B page 3': REVIEW_PAGE,
  // And a shorter one.
  'scan C page 1': REVIEW_PAGE,
  'scan C page 2': [['Next', 'month']],
};
const readScan = async (image: Buffer) => hocrPage(READS[image.toString()] ?? [['blank']]);
const GAMES = [
  { platformKey: 'super-nintendo', title: 'Super Metroid', day: '1994-04-18' },
  { platformKey: 'super-nintendo', title: 'Wario Land', day: '1994-01-01' },
];
type Db = import('better-sqlite3').Database;
const storeOf = (t: TestApp) => (t.magazines as unknown as { store(): Db }).store();
/** What the Japanese reader sends for a page with this text: each line with its box, and the picture's size. */
const asRead = (text: string) => ({
  text,
  width: 1000,
  height: 1400,
  lines: text ? text.split('\n').map((line, i) => ({ text: line, box: [100, 100 + i * 40, 900, 130 + i * 40] as [number, number, number, number] })) : [],
});
const EGM59 = 'Electronic Gaming Monthly #059 (1994-06).cbz';

describe('Leaves: the magazine scans (D177)', () => {
  it('reads the folder, its issues from their ComicInfo.xml or names, the text that came with them, and searches it', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Nintendo Power'));
    mkdirSync(join(dir, 'GameFan'));
    mkdirSync(join(dir, '_work'));
    cbz(join(dir, 'Nintendo Power', 'Nintendo Power #010 (1990-01) Super Mario Bros. 3.cbz'), 4, { Series: 'Nintendo Power', Number: 10, Year: 1990, Month: 1, Title: 'Super Mario Bros. 3', PageCount: 4 });
    cbz(join(dir, 'Nintendo Power', 'Nintendo Power #011 (1990-03).cbz'), 3, { Series: 'Nintendo Power', Number: 11, Year: 1990, Month: 3 });
    cbz(join(dir, 'GameFan', 'GameFan Vol 01 #02.cbz'), 2, null);
    cbz(join(dir, 'GameFan', 'GameFan Vol 01 #04.cbz'), 2, null);
    cbz(join(dir, '_work', 'scratch.cbz'), 1, null);
    // The text that came with #10, as Tesseract's hOCR.
    mkdirSync(join(dir, '_derived', 'Nintendo Power', 'ocr', 'NP-010'), { recursive: true });
    writeFileSync(join(dir, '_derived', 'Nintendo Power', 'ocr', 'NP-010', '001.hocr'), hocr(['Chrono', 'Trigger', 'preview']));
    writeFileSync(join(dir, '_derived', 'Nintendo Power', 'ocr', 'NP-010', '002.hocr'), hocr(['Counselors', 'Corner']));

    const read: number[] = [];
    g = await testApp({ magazineReader: async (image) => (read.push(image.length), hocr(['Tecmo', 'Bowl'])) });
    const cookies = await setUp(g);
    const get = async (url: string) => (await g.app.inject({ url, cookies })).json();
    // Off: none of it.
    expect((await g.app.inject({ url: '/api/v1/magazines', cookies })).statusCode).toBe(404);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir });
    expect(await g.magazines.scan()).toBe('4 issues, 4 new; 1 dated by the magazine index; text brought in for 1');

    const { magazines, status } = await get('/api/v1/magazines');
    expect(magazines.map((m: { name: string; issues: number; from: number | null; withText: number }) => [m.name, m.issues, m.from, m.withText])).toEqual([
      ['GameFan', 2, 1992, 0],
      ['Nintendo Power', 2, 1990, 1],
    ]);
    expect(status).toMatchObject({ found: true, issues: 4, withText: 1 });
    const np = magazines.find((m: { name: string }) => m.name === 'Nintendo Power');
    const issues = (await get(`/api/v1/magazines/${np.id}`)).issues;
    expect(issues.map((i: { label: string; title: string | null; pages: number; text: string }) => [i.label, i.title, i.pages, i.text])).toEqual([
      ['Nintendo Power #10 · January 1990', 'Super Mario Bros. 3', 4, 'hocr'],
      ['Nintendo Power #11 · March 1990', null, 3, 'none'],
    ]);

    // A page's picture, as it is in its CBZ; its words with their boxes.
    const page = await g.app.inject({ url: `/api/v1/magazines/issues/${issues[0].id}/pages/2`, cookies });
    expect(page.headers['content-type']).toBe('image/jpeg');
    expect(page.body).toContain('page 2 of');
    expect((await get(`/api/v1/magazines/issues/${issues[0].id}/pages/1/words`)).words[0]).toEqual({ text: 'Chrono', box: [0, 0, 9, 10] });

    // Searched: the page with the words, marked.
    expect((await get('/api/v1/magazines/search?q=chrono%20trigger')).hits).toEqual([{ issueId: issues[0].id, page: 1, label: 'Nintendo Power #10 · January 1990', snippet: '[Chrono] [Trigger] preview' }]);
    expect((await get('/api/v1/magazines/search?q=%22trigger%20chrono%22')).hits).toEqual([]);

    // Name these: the magazine index dates GameFan's #2 (D181), not #4, which the index doesn't know; given one, it's kept.
    const named = await get('/api/v1/magazines/undated');
    expect(named.issues.map((i: { label: string }) => i.label)).toEqual(['GameFan Vol. 1 #4']);
    expect(named.guessed.map((i: { label: string; dateFrom: string }) => [i.label, i.dateFrom])).toEqual([['GameFan Vol. 1 #2 · December 1992', 'index']]);
    const dated = await g.app.inject({ method: 'PUT', url: `/api/v1/magazines/issues/${named.issues[0].id}`, cookies, payload: { year: 1993, month: 3 } });
    expect(dated.json()).toMatchObject({ label: 'GameFan Vol. 1 #4 · March 1993', needsDate: false, dateFrom: null });

    // The night's reading (Tesseract here a stand-in): #11's three pages, then it's searched too.
    g.settings.update({ 'magazines.ocr': true });
    expect(await g.magazines.readText(() => undefined, true)).toBe('1 issue read (3 pages)');
    expect(read).toHaveLength(3);
    expect((await get('/api/v1/magazines/search?q=tecmo')).hits.map((h: { page: number }) => h.page)).toEqual([1, 2, 3]);

    // A file gone from the folder: its issue and its text are forgotten; an unchanged one isn't read again.
    unlinkSync(join(dir, 'Nintendo Power', 'Nintendo Power #011 (1990-03).cbz'));
    expect(await g.magazines.scan()).toBe('3 issues, 1 gone; 1 dated by the magazine index');
    expect((await get('/api/v1/magazines/search?q=tecmo')).hits).toEqual([]);
  });

  it('says a locked folder plainly, counts files it could not open apart, and puts them back in line once they open (D196)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Nintendo Power'));
    cbz(join(dir, 'Nintendo Power', 'Nintendo Power #001 (1988-07).cbz'), 2, null);
    cbz(join(dir, 'Nintendo Power', 'Nintendo Power #002 (1988-09).cbz'), 2, null);
    let locked = true;
    const lockedError = Object.assign(new Error("EACCES: permission denied, open '/magazines/x.cbz'"), { code: 'EACCES' });
    // Several pages at once: the reader is asked for more than one before the first answers.
    let inFlight = 0;
    let most = 0;
    g = await testApp({
      magazineReader: async () => {
        if (locked) throw lockedError;
        inFlight++;
        most = Math.max(most, inFlight);
        await new Promise((r) => setTimeout(r, 5));
        inFlight--;
        return hocr(['Zelda']);
      },
    });
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true, 'magazines.ocrHours': '0-24', 'magazines.ocrPages': 2 });
    await g.magazines.scan();
    // Nothing read, both couldn't be opened: the run fails, with both counts apart.
    await expect(g.magazines.readText(() => undefined)).rejects.toThrow(/0 issues read \(0 pages\), 2 couldn't be opened \(their permissions\).*Help > Magazines/);
    expect(g.magazines.status()).toMatchObject({ failed: 2 });
    locked = false;
    expect(await g.magazines.scan()).toBe('2 issues; 2 back in line for their text');
    expect(await g.magazines.readText(() => undefined)).toBe('2 issues read (4 pages)');
    expect(most).toBe(2);
  });

  it("shares the read text with a friend's install: exported as hOCR, found by path or number, never over text, only what's new the next time (D209)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    const theirs = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-friend-'));
    for (const root of [dir, theirs]) mkdirSync(join(root, 'Nintendo Power'));
    cbz(join(dir, 'Nintendo Power', 'Nintendo Power #001 (1988-07).cbz'), 2, null);
    cbz(join(dir, 'Nintendo Power', 'Nintendo Power #002 (1988-09).cbz'), 2, null);
    cbz(join(dir, 'Nintendo Power', 'Nintendo Power #003 (1988-11).cbz'), 3, null);
    // The friend has #1 under the same name, #2 under another name, and #3 with another page count (another scan).
    cbz(join(theirs, 'Nintendo Power', 'Nintendo Power #001 (1988-07).cbz'), 2, null);
    cbz(join(theirs, 'Nintendo Power', 'NP 002.cbz'), 2, { Series: 'Nintendo Power', Number: 2, Year: 1988, Month: 9 });
    cbz(join(theirs, 'Nintendo Power', 'Nintendo Power #003 (1988-11).cbz'), 4, null);
    const words = (n: number) => hocr(['Super', 'Mario', `page${n}`]);
    let n = 0;
    g = await testApp({ magazineReader: async () => words(++n) });
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true, 'magazines.ocrHours': '0-24' });
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    await g.magazines.readText(() => undefined, true);
    await g.magazines.readText(() => undefined, true);
    const result = await g.magazines.exportText('all');
    expect(result).toMatchObject({ issues: 3, pages: 7 });
    // Kept out of the owner's config folder, which goes when their install does.
    const zipPath = join(theirs, 'shared.zip');
    copyFileSync(join(g.env.configDir, 'exports', result.file), zipPath);
    const mine = (g.magazines as unknown as { store(): import('better-sqlite3').Database }).store();
    const pagesOf = (db: import('better-sqlite3').Database, file: string) =>
      db.prepare('SELECT p.n, p.text, p.words FROM pages p JOIN issues i ON i.id = p.issue_id WHERE i.path LIKE ? ORDER BY p.n').all(`%${file}`);
    const myPages = pagesOf(mine, '#002 (1988-09).cbz');
    await g.cleanup();

    // The friend's install: nothing read; the export fills #1 by its path and #2 by its number; #3 is another scan.
    g = await testApp();
    const cookies = await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': theirs });
    await g.magazines.scan();
    expect(await g.magazines.importTextZip(zipPath, { rules: false })).toMatchObject({ issues: 3, filled: 2, skipped: 0, unmatched: 1, rules: 0 });
    const friend = (g.magazines as unknown as { store(): import('better-sqlite3').Database }).store();
    // The same words, boxes and text as read on the owner's.
    expect(pagesOf(friend, 'NP 002.cbz')).toEqual(myPages);
    // Never over text already there.
    expect(await g.magazines.importTextZip(zipPath, { rules: false })).toMatchObject({ filled: 0, skipped: 2, unmatched: 1 });
    // The routes: the owner's only, and an export listed for download.
    const share = (await g.app.inject({ url: '/api/v1/magazines/text', cookies })).json();
    expect(share).toMatchObject({ job: null, exports: [] });
    rmSync(theirs, { recursive: true, force: true });
  });

  it('exports only the issues read since the last export, when asked (D209)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Nintendo Power'));
    cbz(join(dir, 'Nintendo Power', 'Nintendo Power #001 (1988-07).cbz'), 1, null);
    g = await testApp({ magazineReader: async () => hocr(['Zelda']) });
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true, 'magazines.ocrHours': '0-24' });
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    expect(await g.magazines.exportText('last')).toMatchObject({ issues: 1 });
    expect(await g.magazines.exportText('last')).toMatchObject({ issues: 0 });
    cbz(join(dir, 'Nintendo Power', 'Nintendo Power #002 (1988-09).cbz'), 1, null);
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    expect(await g.magazines.exportText('last')).toMatchObject({ issues: 1 });
    expect(await g.magazines.exportText('all')).toMatchObject({ issues: 2 });
    expect(g.magazines.textShare().exports).toHaveLength(3);
  });

  it("sends a page as wide as the screen needs, made once and kept, and its words' boxes in the scan's pixels (D182)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Nintendo Power'));
    const scan = await sharp({ create: { width: 2000, height: 2600, channels: 3, background: '#c33' } }).jpeg().toBuffer();
    writeFileSync(join(dir, 'Nintendo Power', 'Nintendo Power #001 (1988-07).cbz'), writeZip([{ name: '001.jpg', data: scan }]));
    writeFileSync(join(dir, 'Nintendo Power', 'Nintendo Power #002 (1988-09).cbz'), writeZip([{ name: '001.jpg', data: Buffer.from('not a picture') }]));
    g = await testApp({ magazineReader: async () => hocr(['Zelda']) });
    const cookies = await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    await g.magazines.readText(() => undefined, true);
    const [one, two] = (await g.app.inject({ url: `/api/v1/magazines/${(await g.app.inject({ url: '/api/v1/magazines', cookies })).json().magazines[0].id}`, cookies })).json().issues;
    const width = async (url: string) => {
      const res = await g.app.inject({ url, cookies });
      expect(res.statusCode).toBe(200);
      return (await sharp(res.rawPayload).metadata()).width;
    };
    // A phone's screen (390 pixels at 3x): the next width up, 1200; a cover tile, 240; none asked, the whole scan.
    expect(await width(`/api/v1/magazines/issues/${one.id}/pages/1?w=1170`)).toBe(1200);
    expect(await width(`/api/v1/magazines/issues/${one.id}/pages/1?w=200`)).toBe(240);
    expect(await width(`/api/v1/magazines/issues/${one.id}/pages/1`)).toBe(2000);
    // Never wider than the setting; kept in magazines-cache.
    g.settings.update({ 'magazines.pageWidth': 800 });
    expect(await width(`/api/v1/magazines/issues/${one.id}/pages/1?w=3000`)).toBe(800);
    expect(readdirSync(join(g.env.configDir, 'magazines-cache')).sort()).toEqual([`${one.id}-${one.version}-1-1200.jpg`, `${one.id}-${one.version}-1-240.jpg`, `${one.id}-${one.version}-1-800.jpg`]);
    // Past its room, the ones used longest ago go.
    g.settings.update({ 'magazines.cacheMb': 50 });
    expect(await g.magazines.pruneCache()).toBe(0);
    // A picture that can't be read is sent as it is.
    expect((await g.app.inject({ url: `/api/v1/magazines/issues/${two.id}/pages/1?w=400`, cookies })).body).toBe('not a picture');
    // The words' boxes come with the scan's size, so the marks land right on a smaller page.
    expect((await g.app.inject({ url: `/api/v1/magazines/issues/${one.id}/pages/1/words`, cookies })).json()).toMatchObject({ width: 2000, height: 2600 });
  });

  it("finds a review's citation in the owner's issues, at its printed page once the offset is set (D191)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    cbz(join(dir, 'Electronic Gaming Monthly', 'Electronic Gaming Monthly #059 (1994-06).cbz'), 120, { Series: 'Electronic Gaming Monthly', Number: 59, Year: 1994, Month: 6 });
    cbz(join(dir, 'Electronic Gaming Monthly', 'Electronic Gaming Monthly #060 (1994-07).cbz'), 120, { Series: 'Electronic Gaming Monthly', Number: 60, Year: 1994, Month: 7 });
    g = await testApp();
    const cookies = await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir });
    await g.magazines.scan();
    // Super Metroid's EGM review: cited by date and page.
    const cited = { work: 'EGM', date: 'June 1994', issue: null, page: '28' };
    const found = g.magazines.findScan(cited)!;
    expect(found).toMatchObject({ page: 28, label: 'Electronic Gaming Monthly #59 · June 1994', offsetKnown: false });
    // By its number, too; and not at all for a magazine or month the owner hasn't.
    expect(g.magazines.findScan({ work: 'Electronic Gaming Monthly', date: null, issue: '60', page: null })).toMatchObject({ label: 'Electronic Gaming Monthly #60 · July 1994', page: 1 });
    expect(g.magazines.findScan({ ...cited, work: 'Famitsu' })).toBeNull();
    expect(g.magazines.findScan({ ...cited, date: 'May 1994' })).toBeNull();
    // The owner says file page 32 is printed page 28: the review opens at 32.
    const set = await g.app.inject({ method: 'PUT', url: `/api/v1/magazines/issues/${found.issueId}/page-offset`, cookies, payload: { filePage: 32, printed: 28 } });
    expect(set.json()).toMatchObject({ pageOffset: 4 });
    expect(g.magazines.findScan(cited)).toMatchObject({ page: 32, offsetKnown: true });
  });

  it("doesn't take a number within a volume for the issue of that number years away", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    const folder = join(dir, 'Electronic Gaming Monthly');
    mkdirSync(folder);
    cbz(join(folder, 'Electronic Gaming Monthly #006 (1990-01).cbz'), 120, { Series: 'Electronic Gaming Monthly', Number: 6, Year: 1990, Month: 1 });
    g = await testApp();
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir });
    await g.magazines.scan();
    // Super Metroid's EGM review as Wikipedia cites it: volume 7, number 6, which is #59.
    const cited = { work: 'Electronic Gaming Monthly', date: '1994-06', issue: '6', page: '28' };
    expect(g.magazines.findScan(cited)).toBeNull();
    expect(g.magazines.findScan({ ...cited, date: '1994' })).toBeNull();
    // The real #6 is still found by its number, a month's difference in the date or none given.
    expect(g.magazines.findScan({ ...cited, date: '1989-12' })).toMatchObject({ label: 'Electronic Gaming Monthly #6 · January 1990' });
    expect(g.magazines.findScan({ ...cited, date: null })).toMatchObject({ label: 'Electronic Gaming Monthly #6 · January 1990' });
    cbz(join(folder, 'Electronic Gaming Monthly #059 (1994-06).cbz'), 120, { Series: 'Electronic Gaming Monthly', Number: 59, Year: 1994, Month: 6 });
    await g.magazines.scan();
    expect(g.magazines.findScan(cited)).toMatchObject({ page: 28, label: 'Electronic Gaming Monthly #59 · June 1994' });
  });

  it('finds the games in an issue: its cited reviews, the titles on its pages, the owner\'s answers and marks (D191, D192)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    cbz(join(dir, 'Electronic Gaming Monthly', 'Electronic Gaming Monthly #059 (1994-06).cbz'), 3, { Series: 'Electronic Gaming Monthly', Number: 59, Year: 1994, Month: 6 });
    // Page 2's text: Super Metroid's review with the Review Crew's scores, and a passing word that is also a game.
    const hocrLines = (lines: string[][]) =>
      `<div class='ocr_page'>${lines.map((ws, y) => `<span class='ocr_line'>${ws.map((w, x) => `<span class='ocrx_word' title='bbox ${x * 100} ${y * 40} ${x * 100 + 90} ${y * 40 + (y === 0 ? 60 : 20)}; x_wconf 95'>${w}</span>`).join(' ')}</span>`).join('')}</div>`;
    const pages: Record<number, string> = {
      1: hocrLines([['Contents']]),
      2: hocrLines([['SUPER', 'METROID'], ['Samus', 'returns', 'in', 'Super', 'Metroid', 'the', 'best', 'yet'], ['9.0', '9.0', '9.5', '9.0'], ['Wario', 'Land', 'sneaks', 'in']]),
      3: hocrLines([['Next', 'month']]),
    };
    g = await testApp({ magazineReader: async () => pages[Object.keys(pages).length === 0 ? 1 : (read++ % 3) + 1]! });
    let read = 0;
    const cookies = await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    const issueId = (await g.app.inject({ url: '/api/v1/magazines/undated', cookies })).json() && g.magazines.findScan({ work: 'EGM', date: 'June 1994', issue: null, page: '2' })!.issueId;
    // A citation seeds it: Donkey Kong Country's EGM review, cited at page 3.
    expect(g.magazines.seedCitations([{ platformKey: 'super-nintendo', title: 'Donkey Kong Country', outlet: 'EGM', score: '9/10', work: 'EGM', date: 'June 1994', issue: null, page: '3' }])).toBe(1);
    // The titles on the pages: from the games out around June 1994.
    const result = await g.magazines.spotGames(() => [
      { platformKey: 'super-nintendo', title: 'Super Metroid', day: '1994-04-18' },
      { platformKey: 'super-nintendo', title: 'Wario Land', day: '1994-01-01' },
      { platformKey: 'super-nintendo', title: 'Donkey Kong Country', day: '1994-11-21' },
    ]);
    expect(result).toBe('1 issues looked through: 1 games linked, 1 to answer on Review > Magazines');
    const mentions = (await g.app.inject({ url: '/api/v1/game/magazines?title=Super%20Metroid', cookies })).json().mentions;
    expect(mentions).toEqual([expect.objectContaining({ issueId, page: 2, title: 'Super Metroid', source: 'ocr', state: 'linked', kind: 'review', score: '9.0 / 9.0 / 9.5 / 9.0' })]);
    expect((await g.app.inject({ url: '/api/v1/game/magazines?title=Donkey%20Kong%20Country', cookies })).json().mentions).toEqual([
      expect.objectContaining({ page: 3, source: 'citation', score: '9/10', printed: 'EGM' }),
    ]);
    // Only one state, and only the first few; the total counts them all.
    const some = async (query: string) => (await g.app.inject({ url: `/api/v1/game/magazines?title=Super%20Metroid${query}`, cookies })).json();
    expect(await some('&state=linked&limit=1')).toMatchObject({ total: 1, mentions: [{ page: 2 }] });
    expect(await some('&state=suggested')).toEqual({ total: 0, mentions: [] });
    expect(await some('&state=no')).toMatchObject({ error: 'invalid' });
    expect(await some('&limit=0')).toMatchObject({ error: 'invalid' });
    // Wario Land is a maybe (two words found once, nothing else in the issue to go on): on Review > Magazines.
    const review = (await g.app.inject({ url: '/api/v1/magazines/review', cookies })).json().mentions;
    expect(review.map((m: { title: string; state: string }) => [m.title, m.state])).toEqual([['Wario Land', 'suggested']]);
    // The owner says yes: linked, and a rule for those words from now on.
    expect((await g.app.inject({ method: 'POST', url: `/api/v1/magazines/mentions/${review[0].id}/answer`, cookies, payload: { answer: 'yes' } })).json()).toEqual({ ok: true });
    expect((await g.app.inject({ url: '/api/v1/magazines/review', cookies })).json().mentions).toEqual([]);
    await g.magazines.spotGames(() => [{ platformKey: 'super-nintendo', title: 'Wario Land', day: '1994-01-01' }, { platformKey: 'super-nintendo', title: 'Super Metroid', day: '1994-04-18' }]);
    expect((await g.app.inject({ url: '/api/v1/game/magazines?title=Wario%20Land', cookies })).json().mentions).toEqual([expect.objectContaining({ state: 'linked', confidence: 1 })]);
    // A game marked by hand (its logo), and a page's games with the scan's size.
    const marked = await g.app.inject({ method: 'POST', url: `/api/v1/magazines/issues/${issueId}/pages/1/mentions`, cookies, payload: { platformKey: 'super-nintendo', title: 'Stunt Race FX', box: [10, 10, 200, 80] } });
    expect(marked.json()).toMatchObject({ title: 'Stunt Race FX', source: 'owner', state: 'linked', box: [10, 10, 200, 80] });
    const page2 = (await g.app.inject({ url: `/api/v1/magazines/issues/${issueId}/pages/2/games`, cookies })).json();
    expect(page2.games.map((m: { title: string }) => m.title).sort()).toEqual(['Super Metroid', 'Wario Land']);
    expect(page2.games[0]).toHaveProperty('answer');
  });

  it('answers the library and its search within the budget on a big library (It stays snappy)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    for (const m of ['Alpha Gaming', 'Beta Monthly', 'Gamma Power']) {
      mkdirSync(join(dir, m));
      for (let n = 1; n <= 100; n++) cbz(join(dir, m, `${m} #${String(n).padStart(3, '0')} (1990-01).cbz`), 2, { Series: m, Number: n, Year: 1985 + Math.floor(n / 12), Month: (n % 12) + 1 });
    }
    g = await testApp({ magazineReader: async () => hocr(['lorem', 'ipsum', 'sonic', 'hedgehog', 'review']) });
    const cookies = await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    await g.magazines.scan();
    for (let i = 0; i < 300; i++) await g.magazines.readText(() => undefined, true);
    const time = async (url: string) => {
      const start = performance.now();
      const res = await g.app.inject({ url, cookies });
      expect(res.statusCode).toBe(200);
      return performance.now() - start;
    };
    expect(await time('/api/v1/magazines')).toBeLessThan(300);
    const { magazines } = (await g.app.inject({ url: '/api/v1/magazines', cookies })).json();
    expect(await time(`/api/v1/magazines/${magazines[0].id}`)).toBeLessThan(300);
    expect(await time('/api/v1/magazines/search?q=sonic%20hedgehog')).toBeLessThan(300);
    expect(await time('/api/v1/magazines/missing')).toBeLessThan(300);
  }, 120_000);

  it("says what's missing from each run, keeps the owner's answers, and suggests magazines your games' reviews are in (D221)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    mkdirSync(join(dir, 'Game Zone'));
    const issue = (m: string, n: number, year: number, month: number) => cbz(join(dir, m, `${m} #${String(n).padStart(3, '0')} (${year}-${String(month).padStart(2, '0')}).cbz`), 1, { Series: m, Number: n, Year: year, Month: month });
    issue('Electronic Gaming Monthly', 3, 1989, 9);
    issue('Electronic Gaming Monthly', 6, 1989, 12);
    issue('Game Zone', 1, 1989, 5);
    issue('Game Zone', 80, 1996, 3);
    issue('Game Zone', 91, 1996, 4);
    g = await testApp();
    const cookies = await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir });
    await g.magazines.scan();
    // Wikipedia's review tables of the owner's games: EGM #5 reviews two of them; Edge isn't theirs.
    g.magazines.setCited([
      { name: 'Edge', games: 40, otherLanguage: 0, examples: ['Super Metroid'], issues: {} },
      { name: 'EGM', games: 9, otherLanguage: 0, examples: ['Tecmo Bowl'], issues: { '#5': 2 } },
      { name: 'Famitsu', games: 60, otherLanguage: 55, examples: ['Chrono Trigger'], issues: {} },
      { name: 'Wired', games: 30, otherLanguage: 0, examples: ['Doom'], issues: {} },
      { name: 'Official Xbox Magazine', games: 12, otherLanguage: 0, examples: ['Halo'], issues: {} },
    ]);
    const missing = async () => (await g.app.inject({ url: '/api/v1/magazines/missing', cookies })).json();
    const first = await missing();
    const egm = first.magazines.find((m: { name: string }) => m.name === 'Electronic Gaming Monthly');
    const gp = first.magazines.find((m: { name: string }) => m.name === 'Game Zone');
    // From #1 (Count from #1), and between: #4 and #5 came one a month, so their months are known.
    expect(egm.missing.map((m: { key: string; where: string; year: number | null; month: number | null; cited: number }) => [m.key, m.where, m.year, m.month, m.cited])).toEqual([
      ['#1', 'before', null, null, 0],
      ['#2', 'before', null, null, 0],
      ['#4', 'between', 1989, 10, 0],
      ['#5', 'between', 1989, 11, 2],
    ]);
    // A made-up magazine's #80 to #91 in a month is a jump, not ten missing issues.
    expect(gp.jumps).toEqual([{ key: 'jump:#80-91', volume: null, from: 80, to: 91, fromDate: [1996, 3], toDate: [1996, 4], months: 0 }]);
    expect(gp.missing).toHaveLength(78);
    expect(gp.neverPrinted).toEqual([]);
    // Suggestions: not the ones you have (EGM), not in another language (Famitsu), not one that isn't about games (Wired).
    expect(first.suggestions).toEqual([
      { name: 'Edge', games: 40, examples: ['Super Metroid'] },
      { name: 'Official Xbox Magazine', games: 12, examples: ['Halo'] },
    ]);
    expect(first.links.map((l: { name: string }) => l.name)).toEqual(['VGHF Library', 'Internet Archive', 'eBay']);

    // The owner's answers: #2 was never printed; no issues in Game Zone's jump; EGM started at #2... then forgotten.
    const answer = (id: number, key: string, a: string | null) => g.app.inject({ method: 'PUT', url: `/api/v1/magazines/${id}/gaps`, cookies, payload: { key, answer: a } });
    expect((await answer(egm.id, '#2', 'not')).statusCode).toBe(200);
    expect((await answer(gp.id, 'jump:#80-91', 'none')).statusCode).toBe(200);
    expect((await answer(egm.id, 'first', '2')).statusCode).toBe(200);
    expect((await answer(egm.id, '#2', 'yes')).statusCode).toBe(400);
    expect((await answer(egm.id, 'drop table', 'not')).statusCode).toBe(400);
    expect((await answer(9999, '#2', 'not')).statusCode).toBe(404);
    const second = await missing();
    const egm2 = second.magazines.find((m: { name: string }) => m.name === 'Electronic Gaming Monthly');
    expect(egm2.missing.map((m: { key: string }) => m.key)).toEqual(['#4', '#5']);
    expect(egm2.runFirst).toBe(2);
    expect(second.magazines.find((m: { name: string }) => m.name === 'Game Zone').jumps).toEqual([]);
    await answer(egm.id, 'first', null);
    expect((await missing()).magazines.find((m: { name: string }) => m.name === 'Electronic Gaming Monthly').missing.map((m: { key: string }) => m.key)).toEqual(['#1', '#4', '#5']);

    // Not for me: it joins Magazines not to suggest.
    const skipped = await g.app.inject({ method: 'POST', url: '/api/v1/magazines/suggestions/skip', cookies, payload: { name: 'Edge' } });
    expect(skipped.json().suggestions.map((s: { name: string }) => s.name)).toEqual(['Official Xbox Magazine']);
    expect(g.settings.get('magazines.suggestSkip')).toContain('Edge');
    // Count from #1 off: only the gaps between.
    g.settings.update({ 'magazines.missingFromOne': false });
    expect((await missing()).magazines.find((m: { name: string }) => m.name === 'Electronic Gaming Monthly').missing.map((m: { key: string }) => m.key)).toEqual(['#4', '#5']);
  });

  it("reads an issue again when its file is another scan under the same name: the old text, its search rows and the games found in it go; the owner's answers and marks stay (D243)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    const file = join(dir, 'Electronic Gaming Monthly', EGM59);
    scanOf(file, 'A', 3);
    dated(file, 0);
    g = await testApp({ magazineReader: readScan });
    const cookies = await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    const db = storeOf(g);
    const issue = () => db.prepare('SELECT id, pages, text_state, text_at, page_offset FROM issues').get() as { id: number; pages: number; text_state: string; text_at: string | null; page_offset: number | null };
    const found = () => (db.prepare('SELECT page, title, source, state FROM mentions ORDER BY page, title').all() as { page: number; title: string; source: string; state: string }[]).map((m) => [m.page, m.title, m.source, m.state]);
    const hits = async (q: string) => (await g.app.inject({ url: `/api/v1/magazines/search?q=${q}`, cookies })).json().hits.map((h: { page: number }) => h.page);
    expect(await g.magazines.scan()).toBe('1 issues, 1 new');
    expect(await g.magazines.readText(() => undefined, true)).toBe('1 issue read (3 pages)');
    const { id } = issue();
    await g.magazines.spotGames(() => GAMES);
    // The owner's part: yes to the maybe (a rule for those words), two games marked by hand, and "file page 3 is printed page 1".
    const maybe = g.magazines.toReview().find((m) => m.title === 'Wario Land')!;
    expect(g.magazines.answer(maybe.id, { answer: 'yes' })).toBe(true);
    g.magazines.markGame(id, 1, { platformKey: 'super-nintendo', title: 'Stunt Race FX', box: [10, 10, 200, 80] });
    g.magazines.markGame(id, 3, { platformKey: 'super-nintendo', title: 'Star Fox', box: [10, 10, 200, 80] });
    g.magazines.setPageOffset(id, 3, 1);
    expect(found()).toEqual([
      [1, 'Stunt Race FX', 'owner', 'linked'],
      [2, 'Super Metroid', 'ocr', 'linked'],
      [2, 'Wario Land', 'ocr', 'linked'],
      [3, 'Star Fox', 'owner', 'linked'],
    ]);
    expect(await hits('metroid')).toEqual([2]);

    // Another scan put in its place: the same name, the same size, as many pages, other pictures. Only its pages'
    // fingerprint tells.
    const size = statSync(file).size;
    scanOf(file, 'B', 3);
    dated(file, 1);
    expect(statSync(file).size).toBe(size);
    expect(await g.magazines.scan()).toBe('1 issues, 1 changed (1 with other pages, to be read again)');
    // The text of pages that are no longer there is gone, from the search too, and the issue is back in line.
    expect(issue()).toMatchObject({ id, pages: 3, text_state: 'none', text_at: null });
    expect((db.prepare('SELECT COUNT(*) AS n FROM pages').get() as { n: number }).n).toBe(0);
    expect(await hits('metroid')).toEqual([]);
    // The games found in the old text are gone, the answered one too; the owner's marks stay, and so does the page
    // offset (as many pages as before).
    expect(found()).toEqual([
      [1, 'Stunt Race FX', 'owner', 'linked'],
      [3, 'Star Fox', 'owner', 'linked'],
    ]);
    expect(issue().page_offset).toBe(2);
    expect(db.prepare("SELECT 1 FROM state WHERE key LIKE 'spotted:%'").get()).toBeUndefined();
    // Read again, and looked through again: the review is on page 3 now, and the owner's answer still holds.
    expect(await g.magazines.readText(() => undefined, true)).toBe('1 issue read (3 pages)');
    expect(issue()).toMatchObject({ text_state: 'ocr' });
    expect(await hits('metroid')).toEqual([3]);
    await g.magazines.spotGames(() => GAMES);
    expect(found()).toEqual([
      [1, 'Stunt Race FX', 'owner', 'linked'],
      [3, 'Star Fox', 'owner', 'linked'],
      [3, 'Super Metroid', 'ocr', 'linked'],
      [3, 'Wario Land', 'ocr', 'linked'],
    ]);

    // A shorter scan: the page offset can't be trusted any more, and a mark on a page that's gone goes with it.
    scanOf(file, 'C', 2);
    dated(file, 2);
    expect(await g.magazines.scan()).toBe('1 issues, 1 changed (1 with other pages, to be read again)');
    expect(issue()).toMatchObject({ id, pages: 2, text_state: 'none', text_at: null, page_offset: null });
    expect(found()).toEqual([[1, 'Stunt Race FX', 'owner', 'linked']]);
    expect(await g.magazines.readText(() => undefined, true)).toBe('1 issue read (2 pages)');
    expect(await hits('metroid')).toEqual([1]);
  });

  it("links the games a reader names on the pages, keeps the owner's answers, and takes them out again (D315)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    const file = join(dir, 'Electronic Gaming Monthly', EGM59);
    scanOf(file, 'A', 3);
    dated(file, 0);
    g = await testApp({ magazineReader: readScan });
    const cookies = await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    const db = storeOf(g);
    const found = () => (db.prepare('SELECT page, title, source, state, reader FROM mentions ORDER BY page, title').all() as { page: number; title: string; source: string; state: string; reader: string | null }[]).map((m) => [m.page, m.title, m.source, m.state, m.reader]);
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    const games = [...GAMES, { platformKey: 'super-nintendo', title: 'Secret of Evermore', day: '1994-06-01' }, { platformKey: 'super-nintendo', title: 'Stunt Race FX', day: '1994-06-01' }];
    const look = () => g.magazines.spotGames(() => games);
    await look();
    const before = found();
    const { id } = db.prepare('SELECT id FROM issues').get() as { id: number };
    const send = (readings: unknown, format = 'squirrelcade-magazine-readings') =>
      g.app.inject({
        method: 'POST',
        url: '/api/v1/magazines/readings',
        cookies,
        headers: { 'content-type': 'multipart/form-data; boundary=x' },
        payload: `--x\r\nContent-Disposition: form-data; name="file"; filename="a.json"\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({ format, readings })}\r\n--x--\r\n`,
      });
    const issue = (over: object = {}) => ({ path: `Electronic Gaming Monthly/${EGM59}`, pageCount: 3, pages: [{ page: 1, games: ['Secret of Evermore', 'Stunt Race FX', 'Nobody Knows This One'] }, { page: 2, games: ['Super Metroid'] }], ...over });

    // Not a file of answers, not signed in, and issues that don't fit: nothing is kept.
    expect((await send([], 'other')).statusCode).toBe(400);
    expect((await g.app.inject({ url: '/api/v1/magazines/readings' })).statusCode).toBe(401);
    const wrong = await send([{ reader: 'robot', issues: [issue({ pageCount: 90 }), issue({ path: 'Elsewhere/One.cbz' })] }]);
    expect(wrong.json().imported).toMatchObject({ issues: 0, notFound: ['Elsewhere/One.cbz'], otherPages: [`Electronic Gaming Monthly/${EGM59}`] });

    // Kept straight from here, as the page's own request would also look for the games by itself, in the app's lists.
    const answers = JSON.stringify({ format: 'squirrelcade-magazine-readings', readings: [{ reader: 'robot', issues: [issue()] }] });
    expect(await g.magazines.importReadings(answers)).toMatchObject({ issues: 1, pages: 2, names: 4, same: 0 });
    expect((await send([{ reader: 'robot', issues: [issue()] }])).json()).toMatchObject({ imported: { issues: 0, same: 1 }, readers: [{ reader: 'robot', issues: 1, pages: 2, names: 4 }] });
    await look();
    expect(found()).toEqual([[1, 'Secret of Evermore', 'read', 'linked', 'robot'], [1, 'Stunt Race FX', 'read', 'linked', 'robot'], ...before]);
    expect(g.magazines.readers()).toMatchObject([{ reader: 'robot', linked: 2, asked: 0 }]);
    const mentions = (await g.app.inject({ url: '/api/v1/game/magazines?title=Secret%20of%20Evermore', cookies })).json().mentions;
    expect(mentions).toEqual([expect.objectContaining({ page: 1, source: 'read', reader: 'robot', box: null })]);
    // Nothing changed: the issue isn't looked through again.
    const ids = db.prepare('SELECT id FROM mentions ORDER BY id').all();
    await look();
    expect(db.prepare('SELECT id FROM mentions ORDER BY id').all()).toEqual(ids);

    // The owner says yes to one: it's theirs, and stays when the reader's answers go. The rest is as it was.
    expect(g.magazines.answer(mentions[0].id, { answer: 'yes' })).toBe(true);
    await look();
    expect(found().filter((m) => m[0] === 1)).toEqual([[1, 'Secret of Evermore', 'owner', 'linked', 'robot'], [1, 'Stunt Race FX', 'read', 'linked', 'robot']]);
    expect(g.magazines.removeReadings('robot')).toBe(1);
    await look();
    expect(found()).toEqual([[1, 'Secret of Evermore', 'owner', 'linked', 'robot'], ...before]);

    // Another scan in the file's place: the answers were about the old pages, so they go too.
    await g.magazines.importReadings(answers);
    await look();
    expect(g.magazines.readers()).toMatchObject([{ linked: 1 }]);
    scanOf(file, 'B', 3);
    dated(file, 1);
    await g.magazines.scan();
    expect(db.prepare('SELECT count(*) FROM readings').pluck().get()).toBe(0);
    expect(db.prepare("SELECT count(*) FROM mentions WHERE source = 'read' AND issue_id = ?").pluck().get(id)).toBe(0);
    // Taken out by the request, too.
    await g.magazines.importReadings(answers);
    expect((await g.app.inject({ method: 'DELETE', url: '/api/v1/magazines/readings?reader=robot', cookies })).json()).toEqual({ removed: 1, readers: [] });
  });

  it("links the version sold where the magazine is from, and keeps an owner's answer that says otherwise (D320)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    const file = join(dir, 'Electronic Gaming Monthly', EGM59);
    scanOf(file, 'A', 3);
    g = await testApp({ magazineReader: readScan });
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    const db = storeOf(g);
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    const both = (title: string) => [{ platformKey: 'super-nintendo', title, day: '1993-01-01' }, { platformKey: 'super-famicom', title, day: '1994-06-01' }];
    const games = [...GAMES, ...both('Secret of Evermore'), ...both('Stunt Race FX')];
    const { id } = db.prepare('SELECT id FROM issues').get() as { id: number };
    // The owner has said this page's is the Japanese one.
    g.magazines.markGame(id, 1, { platformKey: 'super-famicom', title: 'Stunt Race FX', box: [10, 10, 200, 80] });
    await g.magazines.importReadings(JSON.stringify({ format: 'squirrelcade-magazine-readings', readings: [{ reader: 'robot', issues: [{ path: `Electronic Gaming Monthly/${EGM59}`, pageCount: 3, pages: [{ page: 1, games: ['Secret of Evermore', 'Stunt Race FX'] }] }] }] }));
    const found = () => (db.prepare('SELECT title, source, state, platform_key AS key FROM mentions WHERE page = 1 ORDER BY title, source').all() as { title: string; source: string; state: string; key: string }[]).map((m) => [m.title, m.key, m.source, m.state]);
    await g.magazines.spotGames(() => games);
    expect(found()).toContainEqual(['Secret of Evermore', 'super-nintendo', 'read', 'linked']);
    expect(found()).toContainEqual(['Stunt Race FX', 'super-famicom', 'owner', 'linked']);
    // Looked through again (a new version of the rules): the owner's stays as it was.
    db.prepare("DELETE FROM state WHERE key LIKE 'spotted:%'").run();
    const before = found();
    await g.magazines.spotGames(() => games);
    expect(found()).toEqual(before);
  });

  it("forgets a gone file's games with it, so a file that comes back starts clean, and clears the games of issues long gone (D243)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    mkdirSync(join(dir, '_out'));
    const file = join(dir, 'Electronic Gaming Monthly', EGM59);
    scanOf(file, 'A', 3);
    g = await testApp({ magazineReader: readScan });
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    const db = storeOf(g);
    const count = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    const first = (db.prepare('SELECT id FROM issues').get() as { id: number }).id;
    g.magazines.seedCitations([{ platformKey: 'super-nintendo', title: 'Donkey Kong Country', outlet: 'EGM', score: '9/10', work: 'EGM', date: 'June 1994', issue: null, page: '3' }]);
    await g.magazines.spotGames(() => GAMES);
    g.magazines.markGame(first, 1, { platformKey: 'super-nintendo', title: 'Stunt Race FX', box: [10, 10, 200, 80] });
    expect(count('SELECT COUNT(*) AS n FROM mentions')).toBe(4);
    // What an older version left behind: the games and the looked-through mark of an issue forgotten long ago.
    db.prepare("INSERT INTO mentions (issue_id, page, title, title_key, source, state, created_at) VALUES (9999, 4, 'Left Behind', 'left behind', 'ocr', 'linked', '2026-11-20')").run();
    db.prepare("INSERT INTO state (key, value) VALUES ('spotted:9999', 'x')").run();

    // The file moved out of the library: its issue goes, and everything on its pages with it.
    renameSync(file, join(dir, '_out', EGM59));
    expect(await g.magazines.scan()).toBe('0 issues, 1 gone');
    expect(count('SELECT COUNT(*) AS n FROM mentions')).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM state WHERE key LIKE 'spotted:%'")).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM pages')).toBe(0);
    // What isn't an issue's stays (the reading's estimate).
    expect(count("SELECT COUNT(*) AS n FROM state WHERE key = 'ocrEstimate'")).toBe(1);

    // Back again: a new issue (it may well be given the old one's number), with nothing of the old one's.
    renameSync(join(dir, '_out', EGM59), file);
    expect(await g.magazines.scan()).toBe('1 issues, 1 new');
    const back = db.prepare('SELECT id, text_state FROM issues').get() as { id: number; text_state: string };
    expect(back.text_state).toBe('none');
    expect(g.magazines.gamesOn(back.id)).toEqual([]);
    expect(await g.magazines.readText(() => undefined, true)).toBe('1 issue read (3 pages)');
    await g.magazines.spotGames(() => GAMES);
    expect(g.magazines.gamesOn(back.id).map((m) => [m.page, m.title, m.state])).toEqual([
      [2, 'Super Metroid', 'linked'],
      [2, 'Wario Land', 'suggested'],
    ]);
  });

  it('leaves an issue as it is when its file is the same scan: untouched, dated anew (a library copied to another disk), or tagged again (D243)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    const file = join(dir, 'Electronic Gaming Monthly', EGM59);
    scanOf(file, 'A', 3);
    dated(file, 0);
    let read = 0;
    g = await testApp({ magazineReader: async (image) => (read++, readScan(image)) });
    const cookies = await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    const db = storeOf(g);
    const issue = () => db.prepare('SELECT id, title, text_state, text_at, fingerprint FROM issues').get() as { id: number; title: string | null; text_state: string; text_at: string | null; fingerprint: string | null };
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    await g.magazines.spotGames(() => GAMES);
    const { id, text_at: readAt, fingerprint } = issue();
    expect(fingerprint).toMatch(/^[0-9a-f]{40}$/);
    g.magazines.setPageOffset(id, 3, 1);
    const kept = async () => {
      expect(issue()).toMatchObject({ id, text_state: 'ocr', text_at: readAt, fingerprint });
      expect((db.prepare('SELECT COUNT(*) AS n FROM pages').get() as { n: number }).n).toBe(3);
      expect((await g.app.inject({ url: '/api/v1/magazines/search?q=metroid', cookies })).json().hits.map((h: { page: number }) => h.page)).toEqual([2]);
      expect(g.magazines.gamesOn(id).map((m) => [m.page, m.title, m.state])).toEqual([
        [2, 'Super Metroid', 'linked'],
        [2, 'Wario Land', 'suggested'],
      ]);
      expect(g.magazines.issue(id)).toMatchObject({ pageOffset: 2 });
      expect(await g.magazines.readText(() => undefined, true)).toBe('Nothing left to read');
      expect(read).toBe(3);
    };
    // Untouched: not even opened.
    expect(await g.magazines.scan()).toBe('1 issues');
    await kept();
    // A new date and nothing else, as every file has after a library is copied to another disk.
    dated(file, 30);
    expect(await g.magazines.scan()).toBe('1 issues, 1 changed');
    await kept();
    // The same pictures packed again with a ComicInfo.xml (a tagging tool's work): another size, a new title, the same pages.
    const size = statSync(file).size;
    scanOf(file, 'A', 3, { Series: 'Electronic Gaming Monthly', Number: 59, Year: 1994, Month: 6, Title: 'Super Metroid' });
    dated(file, 31);
    expect(statSync(file).size).not.toBe(size);
    expect(await g.magazines.scan()).toBe('1 issues, 1 changed');
    expect(issue().title).toBe('Super Metroid');
    await kept();
  });

  it('takes the fingerprint of an issue read by an older version once, and until then tells another scan by its size or its pages (D243)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    const file = join(dir, 'Electronic Gaming Monthly', EGM59);
    scanOf(file, 'A', 3);
    dated(file, 0);
    g = await testApp({ magazineReader: readScan });
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    const db = storeOf(g);
    const issue = () => db.prepare('SELECT text_state, fingerprint FROM issues').get() as { text_state: string; fingerprint: string | null };
    const older = () => db.prepare('UPDATE issues SET fingerprint = NULL').run();
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    const { fingerprint } = issue();
    // As an older version left it: no fingerprint. The next read of the folder takes it, and nothing else changes.
    older();
    expect(await g.magazines.scan()).toBe('1 issues');
    expect(issue()).toEqual({ text_state: 'ocr', fingerprint });
    // No fingerprint yet and a new date: the same size and as many pages, so the same scan.
    older();
    dated(file, 30);
    expect(await g.magazines.scan()).toBe('1 issues, 1 changed');
    expect(issue()).toEqual({ text_state: 'ocr', fingerprint });
    // No fingerprint yet and a fuller scan in its place: another size and more pages, so it's read again.
    older();
    scanOf(file, 'B', 5);
    dated(file, 31);
    expect(await g.magazines.scan()).toBe('1 issues, 1 changed (1 with other pages, to be read again)');
    expect(issue().text_state).toBe('none');
    expect(issue().fingerprint).not.toBe(fingerprint);
  });
});

describe('Leaves: well-known games of any year (D314)', () => {
  it("links one from outside the issue's years while the setting is on, looks again when it changes, and leaves an issue read as Japanese alone", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    const title = 'りんごクエスト';
    let text = hocrPage([['Fans', 'of', 'Mega', 'Man', '3', 'will', 'smile']]);
    g = await testApp({ magazineReader: async () => text });
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    const issue = async (magazine: string) => {
      mkdirSync(join(dir, magazine));
      cbz(join(dir, magazine, `${magazine} #001 (1995-06).cbz`), 1, { Series: magazine, Number: 1, Year: 1995, Month: 6 });
      await g.magazines.scan();
      await g.magazines.readText(() => undefined, true);
    };
    let made = 0;
    const wellKnown = async () => {
      made++;
      return spotBeyond([{ platformKey: 'nintendo-nes', title: 'Mega Man 3', day: '1990-11-01', known: 900 }], 20);
    };
    const titles = () => [{ platformKey: 'super-famicom', key: japaneseKey(title), title, japanese: { platformKey: 'super-famicom', igdbId: 1, title: 'Ringo Quest', day: '1995-05-01' }, western: null }];
    const spot = () => g.magazines.spotGames(() => [], undefined, false, false, { version: '1', titles }, wellKnown);
    const looked = (issues: number, linked: number) => `${issues} issues looked through: ${linked} games linked, 0 to answer on Review > Magazines`;
    await issue('GamePro');
    expect(await spot()).toBe(looked(1, 1));
    expect(made).toBe(1);
    // Off: looked through again without them, and their list isn't made.
    g.settings.update({ 'magazines.wellKnown': 0 });
    expect(await spot()).toBe(looked(1, 0));
    expect(made).toBe(1);
    g.settings.update({ 'magazines.wellKnown': 20 });
    expect(await spot()).toBe(looked(1, 1));
    // The same words beside a Japanese title: only the Japanese title is linked.
    text = hocrPage([[title], ['Fans', 'of', 'Mega', 'Man', '3', 'will', 'smile']]);
    await issue('Famitsu');
    // As the Japanese reader keeps it: with its lines' places.
    storeOf(g).prepare("UPDATE pages SET lines = '[]' WHERE issue_id = (SELECT MAX(id) FROM issues)").run();
    expect(await spot()).toBe(looked(1, 1));
    const found = storeOf(g).prepare('SELECT title FROM mentions ORDER BY id').all() as { title: string }[];
    expect(found.map((m) => m.title).sort()).toEqual(['Mega Man 3', 'Ringo Quest']);
  });
});

describe('Leaves: the Japanese titles on the pages', () => {
  it('looks for them on pages with Japanese text, and never asks for the list when there are none', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Famitsu'));
    let text = hocrPage([['Contents'], ['Next', 'month']]);
    g = await testApp({ magazineReader: async () => text });
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    const issue = async (number: number) => {
      cbz(join(dir, 'Famitsu', `Famitsu #00${number} (1995-06).cbz`), 1, { Series: 'Famitsu', Number: number, Year: 1995, Month: 6 });
      await g.magazines.scan();
      await g.magazines.readText(() => undefined, true);
    };
    let asked = 0;
    const title = 'りんごクエスト';
    const titles = () => {
      asked++;
      return [{ platformKey: 'super-famicom', key: japaneseKey(title), title, japanese: { platformKey: 'super-famicom', igdbId: 1, title: 'Ringo Quest', day: '1995-05-01' }, western: null }];
    };
    const spot = (list?: typeof titles) => g.magazines.spotGames(() => [], undefined, false, false, list && { version: '1', titles: list });
    const none = '1 issues looked through: 0 games linked, 0 to answer on Review > Magazines';
    await issue(1);
    expect(await spot(titles)).toBe(none);
    expect(asked).toBe(0);
    text = hocrPage([[title]]);
    await issue(2);
    expect(await spot(titles)).toBe('1 issues looked through: 1 games linked, 0 to answer on Review > Magazines');
    expect(asked).toBe(1);
    // Turned off, the page isn't looked at for them; issue 2 is looked through again without them.
    await issue(3);
    expect(await spot()).toBe('2 issues looked through: 0 games linked, 0 to answer on Review > Magazines');
  });

  it('puts a title over two lines together only on pages whose lines have places', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Famitsu'));
    g = await testApp({ magazineReader: async () => hocrPage([['りんごの'], ['クエスト']]) });
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    cbz(join(dir, 'Famitsu', 'Famitsu #001 (1995-06).cbz'), 1, { Series: 'Famitsu', Number: 1, Year: 1995, Month: 6 });
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    const title = 'りんごのクエスト';
    const titles = () => [{ platformKey: 'super-famicom', key: japaneseKey(title), title, japanese: { platformKey: 'super-famicom', igdbId: 1, title: 'Ringo Quest', day: '1995-05-01' }, western: null }];
    const spot = (version: string) => g.magazines.spotGames(() => [], undefined, false, false, { version, titles });
    expect(await spot('1')).toBe('1 issues looked through: 0 games linked, 0 to answer on Review > Magazines');
    const lines = [{ text: 'りんごの', box: [100, 100, 260, 140] }, { text: 'クエスト', box: [100, 150, 270, 190] }];
    storeOf(g).prepare('UPDATE pages SET text = ?, words = ?, lines = ?').run('りんごの\nクエスト', JSON.stringify(lines), JSON.stringify(lines));
    expect(await spot('2')).toBe('1 issues looked through: 1 games linked, 0 to answer on Review > Magazines');
  });

  it('asks when the English and the Japanese matching find a game on different consoles', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Famitsu'));
    g = await testApp({ magazineReader: async () => hocrPage([['Crystal', 'Dragon', 'Legend'], ['りんごクエスト']]) });
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    cbz(join(dir, 'Famitsu', 'Famitsu #001 (1995-06).cbz'), 1, { Series: 'Famitsu', Number: 1, Year: 1995, Month: 6 });
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    const title = 'りんごクエスト';
    const game = (platformKey: string) => ({ platformKey, igdbId: 1, title: 'Crystal Dragon Legend', day: '1995-05-01' });
    const kept = async (version: string, platformKey: string) => {
      await g.magazines.spotGames(() => [game('super-nintendo')], undefined, false, false, { version, titles: () => [{ platformKey, key: japaneseKey(title), title, japanese: game(platformKey), western: null }] });
      return storeOf(g).prepare("SELECT platform_key AS console, state FROM mentions WHERE source = 'ocr'").all();
    };
    expect(await kept('1', 'super-nintendo')).toEqual([{ console: 'super-nintendo', state: 'linked' }]);
    expect(await kept('2', 'super-famicom')).toEqual([{ console: 'super-nintendo', state: 'suggested' }]);
  });

  it('links the Japanese and the Western game, and asks when a title may be more than one', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Famitsu'));
    g = await testApp({ magazineReader: async () => hocrPage([['りんごクエスト'], ['みかんファイター']]) });
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    cbz(join(dir, 'Famitsu', 'Famitsu #001 (1995-06).cbz'), 1, { Series: 'Famitsu', Number: 1, Year: 1995, Month: 6 });
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    const game = (platformKey: string, igdbId: number, title: string) => ({ platformKey, igdbId, title, day: '1995-05-01' });
    const entry = (title: string, japanese: ReturnType<typeof game>, western: ReturnType<typeof game> | null) => ({ platformKey: japanese.platformKey, key: japaneseKey(title), title, japanese, western });
    const list = () => [
      entry('りんごクエスト', game('super-famicom', 1, 'Ringo Quest'), game('snes', 2, 'Apple Quest')),
      entry('みかんファイター', game('super-famicom', 3, 'Mikan Fighter'), null),
      entry('みかんファイター', game('famicom', 4, 'Mikan Fighter Zero'), null),
    ];
    expect(await g.magazines.spotGames(() => [], undefined, false, false, { version: '1', titles: list })).toBe('1 issues looked through: 2 games linked, 2 to answer on Review > Magazines');
    const kept = storeOf(g).prepare("SELECT title, printed, state FROM mentions WHERE source = 'ocr' ORDER BY title").all();
    expect(kept).toEqual([
      { title: 'Apple Quest', printed: 'りんごクエスト', state: 'linked' },
      { title: 'Mikan Fighter', printed: 'みかんファイター', state: 'suggested' },
      { title: 'Mikan Fighter Zero', printed: 'みかんファイター', state: 'suggested' },
      { title: 'Ringo Quest', printed: 'りんごクエスト', state: 'linked' },
    ]);
  });

  it('looks through only the issues with Japanese text again when the titles arrive or change', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Famitsu'));
    let text = hocrPage([['Next', 'month']]);
    g = await testApp({ magazineReader: async () => text });
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    const issue = async (number: number) => {
      cbz(join(dir, 'Famitsu', `Famitsu #00${number} (1995-06).cbz`), 1, { Series: 'Famitsu', Number: number, Year: 1995, Month: 6 });
      await g.magazines.scan();
      await g.magazines.readText(() => undefined, true);
    };
    await issue(1);
    text = hocrPage([['りんごクエスト']]);
    await issue(2);
    const title = 'りんごクエスト';
    const titles = () => [{ platformKey: 'super-famicom', key: japaneseKey(title), title, japanese: { platformKey: 'super-famicom', igdbId: 1, title: 'Ringo Quest', day: '1995-05-01' }, western: null }];
    const spot = (version?: string) => g.magazines.spotGames(() => [], undefined, false, false, version === undefined ? undefined : { version, titles });
    const nothing = 'Nothing new to look through';
    const found = '1 issues looked through: 1 games linked, 0 to answer on Review > Magazines';
    expect(await spot()).toBe('2 issues looked through: 0 games linked, 0 to answer on Review > Magazines');
    // Issues looked through before it was kept which ones have Japanese text.
    storeOf(g).prepare("DELETE FROM state WHERE key LIKE 'japanese:%'").run();
    expect(await spot('1')).toBe(found);
    expect(await spot('1')).toBe(nothing);
    expect(await spot('2')).toBe(found);
    expect(await spot('2')).toBe(nothing);
    // Turned off, what they found goes, again only where there was any.
    expect(await spot()).toBe('1 issues looked through: 0 games linked, 0 to answer on Review > Magazines');
    expect(await spot()).toBe(nothing);
  });

  describe("the owner's answer about a game on a Japanese page", () => {
    const game = (platformKey: string, igdbId: number, title: string) => ({ platformKey, igdbId, title, day: '1995-05-01' });
    const entry = (title: string, japanese: ReturnType<typeof game>) => ({ platformKey: japanese.platformKey, key: japaneseKey(title), title, japanese, western: null });
    type Kept = { id: number; console: string; title: string; printed: string; state: string };
    /** An issue with this page, looked through as often as asked for, and what's on it then. */
    const page = async (lines: string[][], english: { platformKey: string; title: string; day: string }[], japanese: ReturnType<typeof entry>[]) => {
      dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
      mkdirSync(join(dir, 'Famitsu'));
      g = await testApp({ magazineReader: async () => hocrPage(lines) });
      await setUp(g);
      g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
      cbz(join(dir, 'Famitsu', 'Famitsu #001 (1995-06).cbz'), 1, { Series: 'Famitsu', Number: 1, Year: 1995, Month: 6 });
      await g.magazines.scan();
      await g.magazines.readText(() => undefined, true);
      let version = 0;
      return async () => {
        await g.magazines.spotGames(() => english, undefined, false, false, { version: String(++version), titles: () => japanese });
        return storeOf(g).prepare("SELECT id, platform_key AS console, title, printed, state FROM mentions WHERE source = 'ocr' ORDER BY title").all() as Kept[];
      };
    };
    const short = (kept: Kept[]) => kept.map((m) => `${m.title}: ${m.state}`);
    // The English matching finds the title, and the Japanese run into it is part of the printed words.
    const mixed = () => page([['Crystal', 'Dragon', 'Legend(クリスタル'], ['GAME', 'BOY']], [game('super-nintendo', 1, 'Crystal Dragon Legend')], []);

    it.each(['yes', 'no', 'not-a-game', 'game'] as const)('counts at the next look when the words have both alphabets: %s', async (answer) => {
      const look = await mixed();
      const [asked] = await look();
      expect(asked).toMatchObject({ title: 'Crystal Dragon Legend', printed: 'Crystal Dragon Legend(クリスタル' });
      g.magazines.answer(asked!.id, answer === 'game' ? { answer, platformKey: 'game-boy', title: 'Moon Dragon' } : { answer });
      expect(short(await look())).toEqual(answer === 'yes' ? ['Crystal Dragon Legend: linked'] : answer === 'game' ? ['Moon Dragon: linked'] : []);
    });

    it.each(['crystaldragonlegend', japaneseKey('Crystal Dragon Legend(クリスタル')])('counts when it was saved before, under %s', async (key) => {
      const look = await mixed();
      const save = (answer: string) => storeOf(g).prepare("INSERT OR REPLACE INTO mention_rules (printed_key, magazine, answer) VALUES (?, 'Famitsu', ?)").run(key, answer);
      save('game:super-nintendo|Crystal Dragon Legend');
      expect(short(await look())).toEqual(['Crystal Dragon Legend: linked']);
      save('notgame:super-nintendo|Crystal Dragon Legend');
      expect(short(await look())).toEqual([]);
    });

    it('takes an answer for every magazine over the one kept for this magazine', async () => {
      const look = await mixed();
      g.magazines.answer((await look())[0]!.id, { answer: 'yes' });
      g.magazines.answer((await look())[0]!.id, { answer: 'no', everywhere: true });
      expect(short(await look())).toEqual([]);
    });

    it('keeps every no about the same words, and a yes beside a no', async () => {
      const title = 'みかんファイター';
      const look = await page([[title]], [], [entry(title, game('super-famicom', 3, 'Mikan Fighter')), entry(title, game('famicom', 4, 'Mikan Fighter Zero')), entry(title, game('game-boy', 5, 'Mikan Mini'))]);
      const no = (kept: Kept[]) => g.magazines.answer(kept[0]!.id, { answer: 'no' });
      no(await look());
      const second = await look();
      expect(short(second)).toEqual(['Mikan Fighter Zero: suggested', 'Mikan Mini: suggested']);
      no(second);
      const third = await look();
      expect(third.map((m) => m.title)).toEqual(['Mikan Mini']);
      g.magazines.answer(third[0]!.id, { answer: 'yes' });
      const settled = await look();
      expect(short(settled)).toEqual(['Mikan Mini: linked']);
      // Taken back: the two refused before stay refused.
      no(settled);
      expect(short(await look())).toEqual([]);
    });

    it.each(['yes', 'no', 'not-a-game', 'game'] as const)('counts for a game both matchings found: %s', async (answer) => {
      const title = 'りんごクエスト';
      const look = await page([['Crystal', 'Dragon', 'Legend'], [title]], [game('super-nintendo', 1, 'Crystal Dragon Legend')], [entry(title, game('super-nintendo', 1, 'Crystal Dragon Legend'))]);
      const found = await look();
      expect(short(found)).toEqual(['Crystal Dragon Legend: linked']);
      g.magazines.answer(found[0]!.id, answer === 'game' ? { answer, platformKey: 'game-boy', title: 'Moon Dragon' } : { answer });
      expect(short(await look())).toEqual(answer === 'yes' ? ['Crystal Dragon Legend: linked'] : answer === 'game' ? ['Moon Dragon: linked'] : []);
    });
  });

  it("remembers the owner's answer about a Japanese title for other issues, also one with Latin letters in it", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Famitsu'));
    g = await testApp({ magazineReader: async () => hocrPage([['MIX みかんファイター']]) });
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    const title = 'MIX みかんファイター';
    const entry = (platformKey: string, igdbId: number, name: string) => ({ platformKey, key: japaneseKey(title), title, japanese: { platformKey, igdbId, title: name, day: '1995-05-01' }, western: null });
    const list = () => [entry('super-famicom', 3, 'Mikan Fighter'), entry('famicom', 4, 'Mikan Fighter Zero')];
    const look = async (number: number) => {
      cbz(join(dir, 'Famitsu', `Famitsu #00${number} (1995-06).cbz`), 1, { Series: 'Famitsu', Number: number, Year: 1995, Month: 6 });
      await g.magazines.scan();
      await g.magazines.readText(() => undefined, true);
      await g.magazines.spotGames(() => [], undefined, false, false, { version: '1', titles: list });
      return storeOf(g).prepare('SELECT i.number, m.title, m.state FROM mentions m JOIN issues i ON i.id = m.issue_id ORDER BY i.number, m.title').all();
    };
    const asked = await look(1);
    expect(asked).toMatchObject([
      { title: 'Mikan Fighter', state: 'suggested' },
      { title: 'Mikan Fighter Zero', state: 'suggested' },
    ]);
    expect(g.magazines.answer(g.magazines.toReview().find((m) => m.title === 'Mikan Fighter')!.id, { answer: 'yes' })).toBe(true);
    // Both issues have the one that was chosen, and nothing is left to ask.
    expect(await look(2)).toMatchObject([
      { title: 'Mikan Fighter', state: 'linked' },
      { title: 'Mikan Fighter', state: 'linked' },
    ]);
    expect(g.magazines.toReview()).toEqual([]);
  });
});

describe('Leaves: the second read of thin pages, and the search rows by page (D244)', () => {
  const filler = (n: number, word: string) => Array.from({ length: n }, (_, k) => `${word}${k}`);
  /** An article's lines: plenty of words, none of a review. */
  const ARTICLE = [['Letters'], ...Array.from({ length: 13 }, (_, y) => filler(10, `mail${y}x`))];
  /** A review's page whose heading the first read left out: plenty of words, a review's among them. */
  const REVIEW = [['Review'], ['Graphics', '8', 'Gameplay', '9', 'Overall', '9'], ...Array.from({ length: 13 }, (_, y) => filler(10, `text${y}x`))];
  const FIRST: Record<string, string[][]> = {
    // An ad: its heading read in part.
    'scan D page 1': [['SUPER']],
    'scan D page 2': ARTICLE,
    'scan D page 3': REVIEW,
  };
  /** What the sparse read finds: everything the first read had, and what its layout left out. */
  const SPARSE: Record<string, string[][]> = {
    'scan D page 1': [['SUPER', 'METROID']],
    'scan D page 2': [...ARTICLE, ['Never', 'read']],
    'scan D page 3': [...REVIEW, ['WARIO', 'LAND']],
  };
  const setup = async (reader: (image: Buffer, threads: number, mode?: 'sparse') => Promise<string>, second = true) => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    const file = join(dir, 'Electronic Gaming Monthly', EGM59);
    scanOf(file, 'D', 3);
    dated(file, 0);
    g = await testApp({ magazineReader: reader });
    const cookies = await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true, 'magazines.secondRead': second });
    return { file, cookies, db: storeOf(g) };
  };

  it("reads an issue's thin pages and its reviews again, adds what the first read left out, and has its games looked for again", async () => {
    const sparseRead: string[] = [];
    const { file, cookies, db } = await setup(async (image, _threads, mode) => {
      if (mode !== 'sparse') return hocrPage(FIRST[image.toString()] ?? [['blank']]);
      sparseRead.push(image.toString());
      return hocrPage(SPARSE[image.toString()] ?? []);
    });
    const issue = () => db.prepare('SELECT id, text_state, text_at, second_at FROM issues').get() as { id: number; text_state: string; text_at: string | null; second_at: string | null };
    const words = (n: number) => (JSON.parse((db.prepare('SELECT words FROM pages WHERE n = ?').get(n) as { words: string }).words) as { text: string; second?: true }[]).map((w) => `${w.text}${w.second ? '*' : ''}`);
    const hits = async (q: string) => (await g.app.inject({ url: `/api/v1/magazines/search?q=${q}`, cookies })).json().hits.map((h: { page: number }) => h.page);
    const found = () => (db.prepare("SELECT page, title FROM mentions WHERE source = 'ocr' ORDER BY page, title").all() as { page: number; title: string }[]).map((m) => `${m.page} ${m.title}`);
    expect(await g.magazines.scan()).toBe('1 issues, 1 new');
    // The first read comes first, and a forced read does one thing.
    expect(await g.magazines.readText(() => undefined, true)).toBe('1 issue read (3 pages)');
    expect(sparseRead).toEqual([]);
    expect(issue()).toMatchObject({ text_state: 'ocr', second_at: null });
    await g.magazines.spotGames(() => GAMES);
    expect(found()).toEqual([]);
    expect(await hits('metroid')).toEqual([]);
    expect(g.magazines.status().secondLeft).toBe(1);
    const readAt = issue().text_at;

    // The second read: the ad (little text) and the review (a review's words), not the article.
    const lines: string[] = [];
    expect(await g.magazines.readText((line) => lines.push(line), true)).toBe('1 issue read a second time (2 pages, 3 words more)');
    expect(sparseRead.sort()).toEqual(['scan D page 1', 'scan D page 3']);
    expect(lines.at(-1)).toBe(`${EGM59}: second read, page 2 of 2`);
    // The heading read in part is whole, the new word beside the one the first read had; the review's heading is on a
    // line of its own after the page's other words. Nothing the first read gave has changed.
    expect(words(1)).toEqual(['SUPER', 'METROID*']);
    expect(words(3).slice(-3)).toEqual(['text12x9', 'WARIO*', 'LAND*']);
    expect(words(3).filter((w) => !w.endsWith('*'))).toEqual(REVIEW.flat());
    expect(words(2)).toEqual(ARTICLE.flat());
    expect((db.prepare('SELECT text FROM pages WHERE n = 1').get() as { text: string }).text).toBe('SUPER METROID');
    // The search has the new words (and the page once, not twice), and the issue counts as read anew.
    expect(await hits('metroid')).toEqual([1]);
    expect(await hits('wario')).toEqual([3]);
    expect(await hits('super')).toEqual([1]);
    expect((db.prepare('SELECT COUNT(*) AS n FROM pages_fts').get() as { n: number }).n).toBe(3);
    expect(issue().second_at).not.toBeNull();
    expect(issue().text_at! >= readAt!).toBe(true);
    expect(g.magazines.status().secondLeft).toBe(0);
    // Its games are looked for again: the mark that it was looked through is gone.
    expect(db.prepare("SELECT 1 FROM state WHERE key LIKE 'spotted:%'").get()).toBeUndefined();
    await g.magazines.spotGames(() => GAMES);
    expect(found()).toEqual(['1 Super Metroid', '3 Wario Land']);

    // Once only.
    sparseRead.length = 0;
    expect(await g.magazines.readText(() => undefined, true)).toBe('Nothing left to read');
    expect(sparseRead).toEqual([]);

    // Another scan in its place is read from the start, its second read too (D243).
    scanOf(file, 'A', 3);
    dated(file, 1);
    await g.magazines.scan();
    expect(issue()).toMatchObject({ text_state: 'none', second_at: null });
    expect((db.prepare('SELECT COUNT(*) AS n FROM pages_fts').get() as { n: number }).n).toBe(0);
  });

  it('does nothing while it is off, and leaves a page it cannot read as it was', async () => {
    let sparse = 0;
    const { db } = await setup(async (image, _threads, mode) => {
      if (mode !== 'sparse') return hocrPage(FIRST[image.toString()] ?? [['blank']]);
      sparse++;
      if (image.toString() === 'scan D page 1') throw new Error('Tesseract stopped (1)');
      return hocrPage(SPARSE[image.toString()] ?? []);
    }, false);
    await g.magazines.scan();
    expect(await g.magazines.readText(() => undefined, true)).toBe('1 issue read (3 pages)');
    expect(await g.magazines.readText(() => undefined, true)).toBe('Nothing left to read');
    expect(sparse).toBe(0);
    expect(g.magazines.status().secondLeft).toBeNull();
    g.settings.update({ 'magazines.secondRead': true });
    // The ad's page fails: it stays as the first read gave it, the review's page gains its heading, and the issue
    // is done (a page that can't be read is not tried night after night).
    expect(await g.magazines.readText(() => undefined, true)).toBe("1 issue read a second time (1 page, 2 words more), 1 page couldn't be read again");
    expect((db.prepare('SELECT text FROM pages WHERE n = 1').get() as { text: string }).text).toBe('SUPER');
    expect((db.prepare('SELECT second_at FROM issues').get() as { second_at: string | null }).second_at).not.toBeNull();
    // Only the pages with fewer words than the setting says, and the reviews: with 0, only the review.
    db.prepare('UPDATE issues SET second_at = NULL').run();
    g.settings.update({ 'magazines.secondReadWords': 0 });
    sparse = 0;
    expect(await g.magazines.readText(() => undefined, true)).toBe('1 issue read a second time (1 page, 0 words more)');
    expect(sparse).toBe(1);
  });

  it('reads a page Tesseract stopped on again by itself, then without the layout analysis, and tries the issues given up on before', async () => {
    let running = 0;
    let always = false;
    let all = false;
    let crash = false;
    const { db } = await setup(async (image, _threads, mode) => {
      running++;
      await new Promise((done) => setTimeout(done, 20));
      const alone = running-- === 1;
      if (crash && mode !== 'sparse' && image.toString() === 'scan D page 1') throw new Error('Tesseract stopped (null)');
      if (all || (image.toString() === 'scan D page 1' && (always || !alone))) throw new Error('Tesseract stopped (null)');
      return hocrPage([['SUPER']]);
    });
    const state = () => db.prepare('SELECT text_state, problem FROM issues').get();
    const again = () => db.prepare("UPDATE issues SET text_state = 'failed', problem = 'Tesseract stopped (null)', second_at = NULL").run();
    g.settings.update({ 'magazines.secondRead': false, 'magazines.ocrPages': 3 });
    await g.magazines.scan();
    again();
    await g.magazines.readText(() => undefined, true);
    expect(state()).toEqual({ text_state: 'ocr', problem: null });
    // One it crashes on even by itself is read without the layout analysis.
    crash = true;
    again();
    expect(await g.magazines.readText(() => undefined, true)).not.toContain("couldn't be read");
    expect((db.prepare('SELECT text FROM pages WHERE n = 1').get() as { text: string }).text).toBe('SUPER');
    crash = false;
    // A page that can't be read any way has no text, and the others keep theirs: also in an issue given up on for it before.
    always = true;
    db.prepare("UPDATE issues SET text_state = 'failed', problem = 'Page 1 takes more memory to read than there is', second_at = NULL").run();
    expect(await g.magazines.readText(() => undefined, true)).toContain("1 page couldn't be read");
    expect(state()).toEqual({ text_state: 'ocr', problem: null });
    expect(db.prepare('SELECT n, text FROM pages ORDER BY n').all()).toEqual([
      { n: 1, text: '' },
      { n: 2, text: 'SUPER' },
      { n: 3, text: 'SUPER' },
    ]);
    // Its second read leaves the page out too, and doesn't wait for it night after night.
    g.settings.update({ 'magazines.secondRead': true });
    await g.magazines.readText(() => undefined, true);
    expect((db.prepare('SELECT second_at FROM issues').get() as { second_at: string | null }).second_at).not.toBeNull();
    // Nothing but such pages: the issue is given up on, once.
    g.settings.update({ 'magazines.secondRead': false });
    all = true;
    again();
    await g.magazines.readText(() => undefined, true);
    const given = { text_state: 'failed', problem: 'None of its pages could be read' };
    expect(state()).toEqual(given);
    all = false;
    await g.magazines.readText(() => undefined, true);
    expect(state()).toEqual(given);
  });

  it('leaves an issue for another night when none of its pages can be read', async () => {
    const { db } = await setup(async (image, _threads, mode) => {
      if (mode === 'sparse') throw new Error('Tesseract stopped (1)');
      return hocrPage(FIRST[image.toString()] ?? [['blank']]);
    });
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    expect(await g.magazines.readText(() => undefined, true)).toBe('Nothing left to read');
    expect((db.prepare('SELECT second_at FROM issues').get() as { second_at: string | null }).second_at).toBeNull();
  });

  it("takes an issue's rows out of the search by each page's own row, and ties the pages an older version read to theirs once", async () => {
    const { file, db } = await setup(async (image) => hocrPage(FIRST[image.toString()] ?? READS[image.toString()] ?? []), false);
    const service = g.magazines as unknown as { mapSearch(): Promise<number> };
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    const rows = () => db.prepare('SELECT s.n, (SELECT f.n FROM pages_fts f WHERE f.rowid = s.row) AS page FROM page_search s ORDER BY s.n').all() as { n: number; page: number | null }[];
    // Each page with text knows its row in the search.
    expect(rows().map((r) => r.page)).toEqual([1, 2, 3]);
    // As an older version left it: no page knows its row, and a row of an issue long gone is still there.
    db.prepare('DELETE FROM page_search').run();
    db.prepare("DELETE FROM state WHERE key IN ('searchMapped', 'searchMappedTo')").run();
    db.prepare("INSERT INTO pages_fts (text, issue_id, n) VALUES ('left behind', 999, 1)").run();
    (g.magazines as unknown as { mapped: boolean }).mapped = false;
    expect(await service.mapSearch()).toBe(3);
    expect(rows().map((r) => r.page)).toEqual([1, 2, 3]);
    expect((db.prepare('SELECT COUNT(*) AS n FROM pages_fts').get() as { n: number }).n).toBe(3);
    expect(await service.mapSearch()).toBe(0);
    // The rows go by their numbers, not by asking the search for the issue's (which reads the whole table): rows
    // that no longer say whose they are go all the same.
    db.prepare('UPDATE pages_fts SET issue_id = -1').run();
    scanOf(file, 'A', 3);
    dated(file, 1);
    expect(await g.magazines.scan()).toBe('1 issues, 1 changed (1 with other pages, to be read again)');
    expect((db.prepare('SELECT COUNT(*) AS n FROM pages_fts').get() as { n: number }).n).toBe(0);
    // And the new scan's pages know their rows from the start; a page with no text has none.
    expect(await g.magazines.readText(() => undefined, true)).toBe('1 issue read (3 pages)');
    expect((db.prepare('SELECT COUNT(*) AS n FROM page_search').get() as { n: number }).n).toBe(3);
  });
});

describe("Leaves: a magazine's language", () => {
  it('is automatic until the owner sets it, and survives a rescan, a new row and an older database', async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    scanOf(join(dir, 'Electronic Gaming Monthly', EGM59), 'D', 3);
    g = await testApp();
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir });
    // A database from before the setting has no table for it: opening it adds one.
    storeOf(g).exec('DROP TABLE magazine_languages');
    g.magazines.close();
    await g.magazines.scan();
    const magazine = () => g.magazines.magazines()[0]!;
    expect(magazine().language).toBe('auto');

    expect(g.magazines.setLanguage(magazine().id, 'ja')).toBe(true);
    await g.magazines.scan();
    expect(magazine().language).toBe('ja');
    // A magazine whose row is made again (its folder gone, then back) keeps its language by its name.
    const db = storeOf(g);
    const before = magazine().id;
    db.pragma('foreign_keys = OFF');
    db.prepare('UPDATE magazines SET id = id + 100').run();
    db.prepare('UPDATE issues SET magazine_id = magazine_id + 100').run();
    db.pragma('foreign_keys = ON');
    expect(magazine()).toMatchObject({ id: before + 100, language: 'ja' });

    expect(g.magazines.setLanguage(magazine().id, 'fr' as 'en')).toBe(false);
    expect(g.magazines.setLanguage(9999, 'en')).toBe(false);
    expect(magazine().language).toBe('ja');
    expect(g.magazines.setLanguage(magazine().id, 'auto')).toBe(true);
    expect(magazine().language).toBe('auto');
    expect(db.prepare('SELECT COUNT(*) AS n FROM magazine_languages').get()).toEqual({ n: 0 });
  });

  it("is chosen on the magazine's page: only the languages there are, and only by the owner", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    scanOf(join(dir, 'Electronic Gaming Monthly', EGM59), 'A', 3);
    g = await testApp({ magazineReader: async () => hocr(['Tecmo', 'Bowl']) });
    const cookies = await setUp(g);
    await g.auth.createUser('family', 'their own phrase', 'viewer');
    const signedIn = await g.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { username: 'family', password: 'their own phrase' } });
    const family = Object.fromEntries(signedIn.cookies.map((c) => [c.name, c.value]));
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.viewers': true, 'magazines.ocr': true, 'magazines.ocrHours': '0-24' });
    await g.magazines.scan();
    await g.magazines.readText();
    const id = g.magazines.magazines()[0]!.id;
    const choose = (magazine: number, payload: unknown, as = cookies) => g.app.inject({ method: 'PUT', url: `/api/v1/magazines/${magazine}/language`, cookies: as, payload: payload as object });
    const list = async () => (await g.app.inject({ url: '/api/v1/magazines', cookies })).json();
    const pageText = () => storeOf(g).prepare('SELECT text_state, japanese_at FROM issues').all();
    const before = pageText();

    // Without a Japanese reader the page has nothing to choose (Leaves shows the choice by this).
    expect((await list()).status.japaneseLeft).toBeNull();
    g.settings.update({ 'magazines.japaneseReader': 'http://japanese-reader:8090' });
    expect((await list()).status.japaneseLeft).toMatchObject({ issues: 0 });

    const saved = await choose(id, { language: 'ja' });
    expect([saved.statusCode, saved.json()]).toEqual([200, { ok: true, language: 'ja' }]);
    const japanese = await list();
    expect(japanese.magazines[0].language).toBe('ja');
    // Its issue waits to be read again, and choosing alone changes none of its text.
    expect(japanese.status.japaneseLeft).toMatchObject({ issues: 1 });
    expect(pageText()).toEqual(before);

    for (const wrong of [{ language: 'fr' }, { language: null }, { language: ['en'] }, {}]) expect((await choose(id, wrong)).statusCode).toBe(400);
    expect((await choose(9999, { language: 'en' })).statusCode).toBe(404);
    expect((await choose(id, { language: 'en' }, family)).statusCode).toBe(403);
    expect((await list()).magazines[0].language).toBe('ja');

    expect((await choose(id, { language: 'en' })).statusCode).toBe(200);
    expect((await list()).status.japaneseLeft).toMatchObject({ issues: 0 });
    expect((await choose(id, { language: 'auto' })).statusCode).toBe(200);
    expect((await list()).magazines[0].language).toBe('auto');
    g.settings.update({ 'features.magazines': false });
    expect((await choose(id, { language: 'ja' })).statusCode).toBeGreaterThanOrEqual(400);
  });

  it("remembers what the check found, once per magazine, and the owner's choice wins", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    scanOf(join(dir, 'Electronic Gaming Monthly', EGM59), 'D', 3);
    g = await testApp();
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir });
    // A database from before the check has no table for it: opening it adds one.
    storeOf(g).exec('DROP TABLE magazine_language_checks');
    g.magazines.close();
    await g.magazines.scan();
    const id = () => g.magazines.magazines()[0]!.id;
    const read = () => g.magazines.languageToRead(id());
    expect(read()).toEqual({ language: 'auto', checkedAt: null, ask: false });

    expect(g.magazines.rememberLanguageCheck(id(), 'unclear')).toBe(true);
    expect(read()).toEqual({ language: 'auto', checkedAt: expect.any(String), ask: true });
    // Leaves asks only while there's a Japanese reader, and until a language is chosen.
    const asks = () => g.magazines.magazines()[0]!.askLanguage;
    expect(asks()).toBe(false);
    g.settings.update({ 'magazines.ocr': true, 'magazines.japaneseReader': 'http://japanese-reader:8090' });
    expect(asks()).toBe(true);
    g.magazines.setLanguage(id(), 'en');
    expect(read()).toMatchObject({ language: 'en', ask: false });
    expect(asks()).toBe(false);

    g.magazines.rememberLanguageCheck(id(), 'japanese');
    expect(read()).toMatchObject({ language: 'en', ask: false });
    g.magazines.setLanguage(id(), 'auto');
    expect(read()).toMatchObject({ language: 'ja', ask: false });
    // Kept when the database is closed and opened again, and after another scan.
    g.magazines.close();
    await g.magazines.scan();
    expect(read()).toMatchObject({ language: 'ja', checkedAt: expect.any(String) });
    expect(storeOf(g).prepare('SELECT COUNT(*) AS n FROM magazine_language_checks').get()).toEqual({ n: 1 });

    g.magazines.rememberLanguageCheck(id(), 'not-japanese');
    expect(read()).toMatchObject({ language: 'auto', checkedAt: expect.any(String), ask: false });
    expect(g.magazines.rememberLanguageCheck(9999, 'japanese')).toBe(false);
    expect(g.magazines.languageToRead(9999)).toBeNull();
  });

  it('is checked once, from three inside pages, and only remembered when the reader answered for all three', async () => {
    expect(pagesToJudge(4)).toEqual([]);
    expect(pagesToJudge(5)).toEqual([2, 3, 4]);
    expect(pagesToJudge(101)).toEqual([26, 51, 76]);

    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    scanOf(join(dir, 'Electronic Gaming Monthly', EGM59), 'D', 9);
    g = await testApp();
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir });
    await g.magazines.scan();
    const id = g.magazines.magazines()[0]!.id;
    const issue = (storeOf(g).prepare('SELECT id FROM issues').get() as { id: number }).id;
    const read = () => g.magazines.languageToRead(id);

    // The stand-in reader: answers only the first `answers` pages, then is busy.
    let sent: string[] = [];
    let answers = 2;
    let unreadable: number[] = []; // Which of them it can't read, counting from 1.
    const reader = createServer(async (req, res) => {
      const parts: Buffer[] = [];
      for await (const part of req) parts.push(part as Buffer);
      sent.push(Buffer.concat(parts).toString());
      if (sent.length > answers) res.writeHead(503).end();
      else if (unreadable.includes(sent.length)) res.writeHead(422).end();
      else res.setHeader('content-type', 'application/json').end(JSON.stringify({ width: 1200, height: 1600, lines: [{ text: 'このゲームは新しいロールプレイングです。'.repeat(10), score: 0.98, box: [10, 20, 1190, 60] }], seconds: 1 }));
    });
    await new Promise<void>((done) => reader.listen(0, '127.0.0.1', done));
    try {
      expect(await g.magazines.checkLanguage(issue)).toBe(false); // No reader set up.
      expect(sent).toEqual([]);
      g.settings.update({ 'magazines.japaneseReader': `http://127.0.0.1:${(reader.address() as AddressInfo).port}` });

      g.magazines.setLanguage(id, 'en'); // The owner's choice: nothing to check.
      expect(await g.magazines.checkLanguage(issue)).toBe(false);
      expect(sent).toEqual([]);
      g.magazines.setLanguage(id, 'auto');

      const inside = ['scan D page 3', 'scan D page 5', 'scan D page 7'];
      expect(await g.magazines.checkLanguage(issue)).toBe(false); // Busy at the third page.
      expect(sent).toEqual(inside);
      expect(read()).toEqual({ language: 'auto', checkedAt: null, ask: false });

      sent = [];
      answers = 3;
      unreadable = [1, 2, 3];
      expect(await g.magazines.checkLanguage(issue)).toBe(false); // No page it can read: nothing to go by.
      expect(sent).toEqual(inside);
      expect(read()).toEqual({ language: 'auto', checkedAt: null, ask: false });

      sent = [];
      unreadable = [2]; // One bad page is passed over, and the other two are enough.
      expect(await g.magazines.checkLanguage(issue)).toBe(true);
      expect(sent).toEqual(inside);
      expect(read()).toEqual({ language: 'ja', checkedAt: expect.any(String), ask: false });

      expect(await g.magazines.checkLanguage(issue)).toBe(false); // Checked already.
      expect(sent).toHaveLength(3);
    } finally {
      reader.closeAllConnections();
      await new Promise((done) => reader.close(done));
    }
  });
});

describe('Leaves: which reader an issue gets', () => {
  it("is the Japanese one only for a Japanese magazine with a reader set up, checking another issue when one gives no answer", async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    scanOf(join(dir, 'Electronic Gaming Monthly', EGM59), 'D', 9);
    scanOf(join(dir, 'Electronic Gaming Monthly', EGM59.replace('59', '60')), 'E', 9);
    g = await testApp();
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir });
    await g.magazines.scan();
    const magazine = g.magazines.magazines()[0]!.id;
    const issues = (storeOf(g).prepare('SELECT id FROM issues ORDER BY id').all() as { id: number }[]).map((r) => r.id);
    expect(issues).toHaveLength(2);
    const run = () => ({ tried: new Set<number>(), readerOut: false });
    const forget = () => storeOf(g).prepare('DELETE FROM magazine_language_checks').run();

    let sent: string[] = [];
    let cannotRead = ''; // The scan whose pages the stand-in reader can't read.
    let text = '';
    const reader = createServer(async (req, res) => {
      const parts: Buffer[] = [];
      for await (const part of req) parts.push(part as Buffer);
      const body = Buffer.concat(parts).toString();
      sent.push(body);
      if (cannotRead && body.startsWith(cannotRead)) res.writeHead(422).end();
      else res.setHeader('content-type', 'application/json').end(JSON.stringify({ width: 1200, height: 1600, lines: [{ text, score: 0.98, box: [10, 20, 1190, 60] }] }));
    });
    await new Promise<void>((done) => reader.listen(0, '127.0.0.1', done));
    const ja = 'このゲームは新しいロールプレイングです。'.repeat(10);
    try {
      // No reader set up: the usual one, even for a magazine set to Japanese, and nothing is sent.
      expect(await g.magazines.readerFor(issues[0]!, run())).toBe('usual');
      g.magazines.setLanguage(magazine, 'ja');
      expect(await g.magazines.readerFor(issues[0]!, run())).toBe('usual');
      g.settings.update({ 'magazines.japaneseReader': `http://127.0.0.1:${(reader.address() as AddressInfo).port}` });

      // The owner's choice needs no check, and holds while the reader is out.
      expect(await g.magazines.readerFor(issues[0]!, run())).toBe('japanese');
      expect(await g.magazines.readerFor(issues[0]!, { ...run(), readerOut: true })).toBe('japanese');
      g.magazines.setLanguage(magazine, 'en');
      expect(await g.magazines.readerFor(issues[0]!, run())).toBe('usual');
      g.magazines.setLanguage(magazine, 'auto');
      expect(await g.magazines.readerFor(issues[0]!, { ...run(), readerOut: true })).toBe('usual');
      expect(await g.magazines.readerFor(9999, run())).toBe('usual');
      expect(sent).toEqual([]);

      // The first issue can't be read, so the other one decides; the answer is kept.
      text = ja;
      cannotRead = 'scan D';
      const first = (storeOf(g).prepare("SELECT id FROM issues WHERE path LIKE '%59%'").get() as { id: number }).id;
      const second = issues.find((i) => i !== first)!;
      expect(await g.magazines.readerFor(first, run())).toBe('japanese');
      expect(sent.map((b) => b.slice(0, 6))).toEqual(['scan D', 'scan D', 'scan D', 'scan E', 'scan E', 'scan E']);
      sent = [];
      expect(await g.magazines.readerFor(second, run())).toBe('japanese');
      expect(sent).toEqual([]);

      // No answer from any issue: the usual reader, and not asked again in the same run.
      forget();
      cannotRead = 'scan';
      const night = run();
      expect(await g.magazines.readerFor(first, night)).toBe('usual');
      expect(sent).toHaveLength(6);
      expect(await g.magazines.readerFor(second, night)).toBe('usual');
      expect(sent).toHaveLength(6);

      // Unclear: the usual reader, marked to ask.
      cannotRead = '';
      text = 'ゲーム';
      expect(await g.magazines.readerFor(first, run())).toBe('usual');
      expect(g.magazines.languageToRead(magazine)).toMatchObject({ language: 'auto', ask: true });
    } finally {
      reader.closeAllConnections();
      await new Promise((done) => reader.close(done));
    }
  });
});

describe('Leaves: spotting a Japanese magazine by its kana', () => {
  it('needs two Japanese pages, and a few Japanese titles or one ad do not make an English one Japanese', () => {
    const ja = 'このゲームはスーパーファミコンで遊べる新しいロールプレイングです。'.repeat(8);
    const en = 'This month we review the best new games for your console. '.repeat(20);
    const titles = `${en} ドラゴンクエスト ファイナルファンタジー ${en}`;
    const mixed = 'このゲームはとても楽しい the game is quite good fun to play with friends '.repeat(8);
    const chinese = '這個遊戲非常有趣而且值得購買'.repeat(20);

    expect(judgeJapanese([ja, ja, ja])).toBe('japanese');
    expect(judgeJapanese([ja, '', ja])).toBe('japanese'); // a page that's all picture says nothing
    expect(judgeJapanese([en, en, en])).toBe('not-japanese');
    expect(judgeJapanese([titles, en, titles])).toBe('not-japanese');
    expect(judgeJapanese([en, ja, titles])).toBe('not-japanese'); // one Japanese ad
    expect(judgeJapanese([chinese, chinese, chinese])).toBe('not-japanese');
    expect(judgeJapanese([ja, ja, en])).toBe('unclear');
    expect(judgeJapanese([mixed, mixed, mixed])).toBe('unclear');
    expect(judgeJapanese(['スーパーファミコン', '', 'ゲーム'])).toBe('unclear'); // too little text
    expect(judgeJapanese([])).toBe('unclear');
  });
});

describe('Leaves: new text held until an issue is done', () => {
  let dir: string;
  let file: string;
  let g: TestApp;
  let id: number;
  const held = () => storeOf(g).prepare('SELECT n, text, state, tries FROM new_pages ORDER BY n').all();
  const next = () => g.magazines.nextNewPage(id);

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    file = join(dir, 'Electronic Gaming Monthly', EGM59);
    scanOf(file, 'D', 3);
    g = await testApp();
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir });
    await g.magazines.scan();
    id = storeOf(g).prepare('SELECT id FROM issues').pluck().get() as number;
  });
  afterEach(async () => {
    await g.app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('is added to an older database, and carries on after a restart', async () => {
    storeOf(g).exec('DROP TABLE new_pages');
    g.magazines.close();
    expect(next()?.n).toBe(1);
    expect(g.magazines.saveNewPage(next()!, asRead('ゼルダの伝説'))).toBe(true);
    g.magazines.close();
    expect(next()?.n).toBe(2);
    expect(g.magazines.saveNewPage(next()!, null)).toBe(true);
    g.magazines.close();
    expect(g.magazines.saveNewPage(next()!, asRead(''))).toBe(true);
    expect(next()).toBeNull();
    expect(held()).toEqual([
      { n: 1, text: 'ゼルダの伝説', state: 'read', tries: 0 },
      { n: 2, text: '', state: 'unreadable', tries: 0 },
      { n: 3, text: '', state: 'read', tries: 0 },
    ]);
  });

  describe('read page by page', () => {
    let reader: ReturnType<typeof createServer>;
    let sent: string[];
    /** What gets no answer at all: a page by its bytes, or '/health'. */
    let silent: string[];
    /** The pages it answers with an error, by their bytes. */
    let failing: string[];
    let busy: boolean;
    /** The pages that take the reader down, by their bytes. */
    let crashing: string[];
    let down: boolean;
    /** Runs when a page arrives, before its answer. */
    let onPage: () => void;
    /** The held text just before it was put in place. */
    let atSwap: ReturnType<typeof held>;
    beforeEach(async () => {
      onPage = () => {};
      sent = [];
      silent = [];
      failing = [];
      busy = false;
      crashing = [];
      down = false;
      g.magazines.readerGapMs = 50;
      reader = createServer(async (req, res) => {
        const parts: Buffer[] = [];
        for await (const part of req) parts.push(part as Buffer);
        const body = Buffer.concat(parts).toString();
        if (req.url !== '/health') {
          sent.push(body);
          onPage();
        }
        if (crashing.includes(body)) down = true;
        if (down) return void req.socket.destroy();
        if (silent.includes(req.url === '/health' ? '/health' : body)) return;
        if (req.url === '/health') return void res.end('{"ok":true,"reader":"japanese","version":1}');
        if (busy) return void res.writeHead(503).end('{}');
        if (failing.includes(body)) return void res.writeHead(500).end('{}');
        const lines = [{ text: `ゼルダの伝説 ${body.at(-1)}`, score: 0.98, box: [10, 20, 1190, 60] }];
        res.setHeader('content-type', 'application/json').end(JSON.stringify({ width: 1200, height: 1600, lines, seconds: 1 }));
      });
      await new Promise<void>((done) => reader.listen(0, '127.0.0.1', done));
      g.settings.update({
        'magazines.ocr': true,
        'magazines.ocrHours': '0-24',
        'magazines.japaneseReader': `http://127.0.0.1:${(reader.address() as AddressInfo).port}`,
      });
      const swap = g.magazines.swapNewText.bind(g.magazines);
      g.magazines.swapNewText = (issue) => {
        atSwap = held();
        return swap(issue);
      };
    });
    afterEach(() => new Promise<void>((done) => {
      reader.close(() => done());
      reader.closeAllConnections();
    }));
    const page = (n: number) => ({ n, text: `ゼルダの伝説 ${n}`, state: 'read', tries: 0 });

    it('reads a whole issue in order', async () => {
      expect(await g.magazines.readNewPages(id)).toBe('swapped');
      expect(sent).toEqual(['scan D page 1', 'scan D page 2', 'scan D page 3']);
      expect(atSwap).toEqual([page(1), page(2), page(3)]);
    });

    it.each([
      ['reading is switched off', { 'magazines.ocr': false }],
      ['magazines are switched off', { 'features.magazines': false }],
      ['the reading hours end', { 'magazines.ocrHours': '0-0' }],
      ['the address is cleared', { 'magazines.japaneseReader': '' }],
    ])('stops before the next page when %s, and carries on later', async (_, change) => {
      const before = Object.fromEntries(Object.keys(change).map((key) => [key, g.settings.get(key as 'magazines.ocr')]));
      onPage = () => {
        if (sent.length === 2) g.settings.update(change);
      };
      expect(await g.magazines.readNewPages(id)).toBe('stopped');
      expect(held()).toEqual([page(1), page(2)]);
      expect(await g.magazines.readNewPages(id)).toBe('stopped');
      expect(sent).toHaveLength(2);
      g.settings.update(before);
      g.magazines.close();
      expect(await g.magazines.readNewPages(id)).toBe('swapped');
      expect(sent).toEqual(['scan D page 1', 'scan D page 2', 'scan D page 3']);
      expect(atSwap).toEqual([page(1), page(2), page(3)]);
    });

    it('reads outside the hours when forced, but not when switched off', async () => {
      g.settings.update({ 'magazines.ocrHours': '0-0', 'magazines.ocr': false });
      expect(await g.magazines.readNewPages(id, true)).toBe('stopped');
      expect(sent).toEqual([]);
      g.settings.update({ 'magazines.ocr': true });
      expect(await g.magazines.readNewPages(id, true)).toBe('swapped');
      expect(atSwap).toEqual([page(1), page(2), page(3)]);
    });

    it('counts a slow page once and reads the others, then tries it again', async () => {
      silent = ['scan D page 2'];
      expect(await g.magazines.readNewPages(id, false, 400)).toBe('pages left');
      expect(sent).toEqual(['scan D page 1', 'scan D page 2', 'scan D page 3']);
      expect(held()).toEqual([page(1), { n: 2, text: '', state: null, tries: 1 }, page(3)]);
      silent = [];
      expect(await g.magazines.readNewPages(id, false, 400)).toBe('swapped');
      expect(sent.slice(3)).toEqual(['scan D page 2']);
      expect(atSwap).toEqual([page(1), { ...page(2), tries: 1 }, page(3)]);
    });

    it.each<[string, Parameters<typeof g.settings.update>[0]]>([
      ['reading is switched off', { 'magazines.ocr': false }],
      ['the reading hours end', { 'magazines.ocrHours': '0-0' }],
      ['another reader is chosen', { 'magazines.japaneseReader': 'http://127.0.0.1:9' }],
    ])('drops the page in hand when %s, and reads it later', async (_when, change) => {
      const before = g.settings.all();
      silent = ['scan D page 2'];
      onPage = () => {
        if (sent.length === 2) g.settings.update(change);
      };
      // The usual time limit, so it can't be what ended this.
      expect(await g.magazines.readNewPages(id)).toBe('stopped');
      expect(sent).toHaveLength(2);
      expect(held()).toEqual([page(1)]);
      onPage = () => {};
      g.settings.update({
        'magazines.ocr': before['magazines.ocr'],
        'magazines.ocrHours': before['magazines.ocrHours'],
        'magazines.japaneseReader': before['magazines.japaneseReader'],
      });
      // The reader may still be on the dropped page, so the one that waits behind it isn't counted.
      expect(await g.magazines.readNewPages(id, false, 400)).toBe('pages left');
      expect(held()).toEqual([page(1), page(3)]);
      // It has answered since, so now a slow page counts.
      expect(await g.magazines.readNewPages(id, false, 400)).toBe('pages left');
      expect(held()).toEqual([page(1), { n: 2, text: '', state: null, tries: 1 }, page(3)]);
      silent = [];
      expect(await g.magazines.readNewPages(id)).toBe('swapped');
      expect(atSwap).toEqual([page(1), { ...page(2), tries: 1 }, page(3)]);
    }, 20_000);

    it('asks a newly chosen reader whether it is up before sending it a page', async () => {
      const asked: string[] = [];
      const other = createServer((req, res) => {
        asked.push(req.url ?? '');
        res.statusCode = 503;
        res.end('{}');
      });
      await new Promise<void>((done) => other.listen(0, '127.0.0.1', done));
      try {
        const address = `http://127.0.0.1:${(other.address() as AddressInfo).port}`;
        onPage = () => g.settings.update({ 'magazines.japaneseReader': address });
        expect(await g.magazines.readNewPages(id)).toBe('reader down');
        expect(sent).toEqual(['scan D page 1']);
        expect(new Set(asked)).toEqual(new Set(['/health']));
        expect(held()).toEqual([page(1)]);
      } finally {
        other.closeAllConnections();
        await new Promise((done) => other.close(done));
      }
    });

    it('stops and counts nothing when the reader is down, however often', async () => {
      onPage = () => g.settings.update({ 'magazines.ocr': false });
      expect(await g.magazines.readNewPages(id)).toBe('stopped');
      g.settings.update({ 'magazines.ocr': true });
      onPage = () => {};
      silent = ['/health'];
      for (let i = 0; i < 4; i++) expect(await g.magazines.readNewPages(id, false, 400)).toBe('reader down');
      expect(sent).toHaveLength(1);
      expect(held()).toEqual([page(1)]);
      const { port } = reader.address() as AddressInfo;
      reader.closeAllConnections();
      await new Promise((done) => reader.close(done));
      expect(await g.magazines.readNewPages(id)).toBe('reader down');
      expect(held()).toEqual([page(1)]);
      silent = [];
      await new Promise<void>((done) => reader.listen(port, '127.0.0.1', done));
      expect(await g.magazines.readNewPages(id)).toBe('swapped');
      expect(atSwap).toEqual([page(1), page(2), page(3)]);
    }, 20_000);

    describe('a night with the reader down', () => {
      let asked: number;
      const at = (time: string) => vi.setSystemTime(new Date(`${time}-07:00`));
      const read = (force = false) => g.magazines.readNewIssues([id], force);
      beforeEach(() => {
        asked = 0;
        reader.on('request', () => asked++);
        g.settings.update({ 'general.timeZone': 'America/Phoenix', 'magazines.ocrHours': '22-6' });
        vi.useFakeTimers({ toFake: ['Date'] });
        down = true;
      });
      afterEach(() => void vi.useRealTimers());

      it('leaves the reader alone until the next night, over a restart, and marks nothing failed', async () => {
        const state = () => storeOf(g).prepare('SELECT text_state FROM issues WHERE id = ?').get(id);
        const before = state();
        at('2026-03-01T23:20:00');
        expect(await read()).toBe('reader down');
        const once = asked;
        expect(once).toBeGreaterThan(0);
        down = false;
        g.magazines.close();
        for (const time of ['2026-03-01T23:25:00', '2026-03-02T05:59:00']) {
          at(time);
          expect(await read()).toBe('reader down');
        }
        expect(asked).toBe(once);
        expect(held()).toEqual([]);
        expect(state()).toEqual(before);
        at('2026-03-02T12:00:00');
        expect(await read()).toBe('stopped');
        expect(asked).toBe(once);
        at('2026-03-02T22:00:00');
        expect(await read()).toBe('done');
        expect(atSwap).toEqual([page(1), page(2), page(3)]);
      });

      it('tries again the next day when the hours are all day', async () => {
        g.settings.update({ 'magazines.ocrHours': '0-24' });
        at('2026-03-01T00:30:00');
        expect(await read()).toBe('reader down');
        const once = asked;
        down = false;
        at('2026-03-01T23:59:00');
        expect(await read()).toBe('reader down');
        expect(asked).toBe(once);
        at('2026-03-02T00:00:00');
        expect(await read()).toBe('done');
      });

      it('tries anyway when the owner asks', async () => {
        at('2026-03-01T23:20:00');
        expect(await read()).toBe('reader down');
        down = false;
        expect(await read(true)).toBe('done');
        expect(await read()).toBe('done');
      });

      it('still reads tonight after a read by hand found it down in the day', async () => {
        at('2026-03-01T15:00:00');
        expect(await read(true)).toBe('reader down');
        down = false;
        at('2026-03-01T22:00:00');
        expect(await read()).toBe('done');
      });

      it('tries a newly chosen reader the same night', async () => {
        at('2026-03-01T23:20:00');
        expect(await read()).toBe('reader down');
        down = false;
        g.settings.update({ 'magazines.japaneseReader': `http://localhost:${(reader.address() as AddressInfo).port}` });
        expect(await read()).not.toBe('reader down');
      });
    });

    it('gives up on a page that takes the reader down three times, and reads the rest', async () => {
      const downs = () => storeOf(g).prepare('SELECT n, downs, tries, state FROM new_pages WHERE downs > 0').all();
      crashing = ['scan D page 2'];
      for (let time = 1; time <= 3; time++) {
        down = false;
        expect(await g.magazines.readNewPages(id)).toBe('reader down');
        const counted = [{ n: 2, downs: time, tries: 0, state: time < 3 ? null : 'unreadable' }];
        expect(downs()).toEqual(counted);
        // Still down: nothing more is sent or counted, however often it's tried, or after a restart.
        g.magazines.close();
        for (let i = 0; i < 3; i++) expect(await g.magazines.readNewPages(id)).toBe('reader down');
        expect(downs()).toEqual(counted);
        expect(sent).toHaveLength(1 + time);
      }
      down = false;
      expect(await g.magazines.readNewPages(id)).toBe('swapped');
      expect(atSwap).toEqual([page(1), { n: 2, text: '', state: 'unreadable', tries: 0 }, page(3)]);
    });

    /** Takes the reader down as the given page arrives, the first time only, and brings it back after `ms`. */
    const goneAt = (which: number, ms: number | null) => {
      onPage = () => {
        if (sent.length !== which) return;
        down = true;
        if (ms !== null) setTimeout(() => (down = false), ms);
      };
    };

    it('waits for a reader that is gone for a moment, and sends the same page again', async () => {
      g.magazines.readerGapMs = 10_000;
      goneAt(2, 300);
      expect(await g.magazines.readNewPages(id)).toBe('swapped');
      expect(sent.map((body) => body.at(-1))).toEqual(['1', '2', '2', '3']);
      expect(atSwap).toEqual([page(1), page(2), page(3)]);
      expect(storeOf(g).prepare('SELECT n FROM new_pages WHERE downs > 0').all()).toEqual([]);
    });

    it('waits for the reader before the first page too', async () => {
      g.magazines.readerGapMs = 10_000;
      down = true;
      setTimeout(() => (down = false), 300);
      expect(await g.magazines.readNewPages(id)).toBe('swapped');
      expect(atSwap).toEqual([page(1), page(2), page(3)]);
    });

    it('says the reader is down when it is still gone after the wait, and keeps what was read', async () => {
      g.magazines.readerGapMs = 1500;
      goneAt(2, null);
      const start = performance.now();
      expect(await g.magazines.readNewPages(id)).toBe('reader down');
      expect(performance.now() - start).toBeGreaterThan(1400);
      expect(sent).toEqual(['scan D page 1', 'scan D page 2']);
      expect(held()[0]).toEqual(page(1));
      expect(storeOf(g).prepare('SELECT n, downs, tries FROM new_pages WHERE downs > 0').all()).toEqual([
        { n: 2, downs: 1, tries: 0 },
      ]);
    });

    it('gives up a page that takes down a reader that always comes back, and reads the rest', async () => {
      g.magazines.readerGapMs = 10_000;
      onPage = () => {
        if (!sent.at(-1)?.endsWith('2')) return;
        down = true;
        setTimeout(() => (down = false), 100);
      };
      let result = '';
      for (let i = 0; i < 6 && result !== 'swapped'; i++) result = await g.magazines.readNewPages(id);
      expect(result).toBe('swapped');
      expect(atSwap).toEqual([page(1), { n: 2, text: '', state: 'unreadable', tries: 0 }, page(3)]);
    }, 30_000);

    it('stops waiting when reading is switched off, and counts nothing', async () => {
      g.magazines.readerGapMs = 10_000;
      goneAt(2, null);
      setTimeout(() => g.settings.update({ 'magazines.ocr': false }), 500);
      expect(await g.magazines.readNewPages(id)).toBe('stopped');
      expect(held()).toEqual([page(1)]);
    });

    it('blames no page when the reader goes down right after a slow one', async () => {
      silent = ['scan D page 1'];
      crashing = ['scan D page 2'];
      expect(await g.magazines.readNewPages(id, false, 400)).toBe('reader down');
      expect(held()).toEqual([{ n: 1, text: '', state: null, tries: 1 }]);
    });

    it('stops and counts nothing when the reader is busy', async () => {
      busy = true;
      expect(await g.magazines.readNewPages(id)).toBe('no answer');
      expect(sent).toHaveLength(1);
      expect(held()).toEqual([]);
    });

    it('counts a page the reader fails on while it is up, then gives it up', async () => {
      failing = ['scan D page 2'];
      const failed = (tries: number, state: string | null) => ({ n: 2, text: '', state, tries });
      for (const tries of [1, 2]) {
        expect(await g.magazines.readNewPages(id)).toBe('pages left');
        expect(held()).toEqual([page(1), failed(tries, null), page(3)]);
        g.magazines.close();
      }
      expect(await g.magazines.readNewPages(id)).toBe('swapped');
      expect(atSwap).toEqual([page(1), failed(3, 'unreadable'), page(3)]);
      expect(sent.map((body) => body.at(-1)).sort()).toEqual(['1', '2', '2', '2', '3']);
    });

    it('gives up on a page that is always too slow, not on the one waiting behind it', async () => {
      // The reader itself, which finishes a page it has begun; only the reading is made up.
      const { makeServer } = (await import(new URL('../../../tools/japanese-reader/server.mjs', import.meta.url).href)) as {
        makeServer: (readPage: (image: Buffer) => Promise<unknown>) => ReturnType<typeof createServer>;
      };
      let reading = Promise.resolve();
      const real = makeServer(async (image) => {
        const body = image.toString();
        if (body.endsWith('2')) await (reading = new Promise((done) => setTimeout(done, 1200)));
        return { width: 1200, height: 1600, lines: [{ text: `ゼルダの伝説 ${body.at(-1)}`, score: 0.98, box: [10, 20, 1190, 60] }] };
      });
      await new Promise<void>((done) => real.listen(0, '127.0.0.1', done));
      try {
        g.settings.update({ 'magazines.japaneseReader': `http://127.0.0.1:${(real.address() as AddressInfo).port}` });
        for (const tries of [1, 2, 3]) {
          expect(await g.magazines.readNewPages(id, false, 400)).toBe('pages left');
          expect(held()).toEqual([page(1), { n: 2, text: '', state: tries === 3 ? 'unreadable' : null, tries }]);
          await reading;
        }
        expect(await g.magazines.readNewPages(id, false, 400)).toBe('swapped');
        expect(atSwap).toEqual([page(1), { n: 2, text: '', state: 'unreadable', tries: 3 }, page(3)]);
      } finally {
        real.closeAllConnections();
        await new Promise((done) => real.close(done));
      }
    }, 20_000);

    const saveOld = () =>
      (
        g.magazines as unknown as {
          savePages(id: number, pages: unknown[], source: string): Promise<void>;
        }
      ).savePages(id, [1, 2, 3].map((n) => ({ n, text: `before page${n}`, words: [] })), 'ocr');
    const texts = () =>
      storeOf(g).prepare('SELECT text FROM pages WHERE issue_id = ? ORDER BY n').pluck().all(id);
    const found = (word: string) =>
      storeOf(g)
        .prepare('SELECT count(*) FROM pages_fts WHERE pages_fts MATCH ?')
        .pluck()
        .get(word);

    it('puts the new text in place of the old once every page is read', async () => {
      await saveOld();
      expect(found('before')).toBe(3);
      expect(await g.magazines.readNewPages(id)).toBe('swapped');
      expect(texts()).toEqual([1, 2, 3].map((n) => `ゼルダの伝説 ${n}`));
      expect(held()).toEqual([]);
      expect(found('before')).toBe(0);
    });

    it('keeps the old text when no page can be read, and never reads the issue again', async () => {
      await saveOld();
      failing = [1, 2, 3].map((n) => `scan D page ${n}`);
      expect(await g.magazines.readNewPages(id)).toBe('pages left');
      expect(await g.magazines.readNewPages(id)).toBe('pages left');
      expect(await g.magazines.readNewPages(id)).toBe('unreadable');
      expect(sent).toHaveLength(9);
      expect(await g.magazines.readNewPages(id)).toBe('unreadable');
      expect(sent).toHaveLength(9);
      expect(texts()).toEqual([1, 2, 3].map((n) => `before page${n}`));
      expect(found('before')).toBe(3);
    });
  });

  it('leaves the text and search there is alone', () => {
    const now = () => ['issues', 'pages', 'page_search', 'pages_fts', 'mentions', 'state'].map((t) => storeOf(g).prepare(`SELECT * FROM ${t}`).all());
    const before = now();
    for (let page = next(); page; page = next()) g.magazines.saveNewPage(page, asRead('Chrono Trigger'));
    expect(held()).toHaveLength(3);
    expect(now()).toEqual(before);
  });

  it('counts a page that keeps taking too long as unreadable, across restarts', () => {
    for (let i = 0; i < 2; i++) {
      expect(next()?.n).toBe(1);
      g.magazines.failedNewPage(next()!);
      g.magazines.close();
    }
    expect(next()?.n).toBe(1);
    g.magazines.failedNewPage(next()!);
    expect(next()?.n).toBe(2);
    // One that's slow once and then read is read.
    g.magazines.failedNewPage(next()!);
    g.magazines.saveNewPage(next()!, asRead('Mario'));
    expect(held()).toEqual([
      { n: 1, text: '', state: 'unreadable', tries: 3 },
      { n: 2, text: 'Mario', state: 'read', tries: 1 },
    ]);
  });

  it('is dropped when the file changes, even with as many pages', async () => {
    g.magazines.saveNewPage(next()!, asRead('old'));
    const reading = next()!;
    scanOf(file, 'another scan', 3);
    dated(file, 5);
    await g.magazines.scan();
    // A page still being read from the old file isn't taken.
    expect(g.magazines.saveNewPage(reading, asRead('old'))).toBe(false);
    expect(g.magazines.failedNewPage(reading)).toBe(false);
    expect(next()?.n).toBe(1);
    expect(held()).toEqual([]);
  });

  it('goes with an issue whose file is gone', async () => {
    g.magazines.saveNewPage(next()!, asRead('old'));
    rmSync(file);
    scanOf(join(dir, 'Electronic Gaming Monthly', 'Electronic Gaming Monthly 060.cbz'), 'D', 3);
    await g.magazines.scan();
    expect(held()).toEqual([]);
    expect(next()).toBeNull();
  });

  describe('put in place of the old', () => {
    const TABLES = ['issues', 'pages', 'page_search', 'pages_fts', 'mentions', 'state', 'new_pages'];
    const all = () => TABLES.map((t) => storeOf(g).prepare(`SELECT * FROM ${t}`).all());
    const texts = () => storeOf(g).prepare('SELECT text FROM pages WHERE issue_id = ? ORDER BY n').pluck().all(id);
    const found = (word: string) => storeOf(g).prepare('SELECT n FROM pages_fts WHERE pages_fts MATCH ? ORDER BY n').pluck().all(word);
    const unreadable = () => {
      const page = next()!;
      while (next()?.n === page.n) g.magazines.saveNewPage(next()!, null);
    };

    beforeEach(async () => {
      const pages = [1, 2, 3].map((n) => ({ n, text: `before page${n}`, words: [] }));
      await (g.magazines as unknown as { savePages(id: number, pages: unknown[], source: string): Promise<void> }).savePages(id, pages, 'ocr');
      expect(found('before')).toEqual([1, 2, 3]);
    });

    it('only once every page is done', () => {
      for (const text of ['after one', 'after two']) {
        g.magazines.saveNewPage(next()!, asRead(text));
        const before = all();
        expect(g.magazines.swapNewText(id)).toBe('not yet');
        expect(all()).toEqual(before);
      }
      g.magazines.saveNewPage(next()!, asRead('after three'));
      expect(g.magazines.swapNewText(id)).toBe('swapped');
      expect(texts()).toEqual(['after one', 'after two', 'after three']);
      expect(found('before')).toEqual([]);
      expect(found('after')).toEqual([1, 2, 3]);
      expect(held()).toEqual([]);
    });

    it('keeps the old text of a page that could not be read, still in the search', () => {
      g.magazines.saveNewPage(next()!, asRead('after one'));
      unreadable();
      g.magazines.saveNewPage(next()!, asRead('after three'));
      expect(g.magazines.swapNewText(id)).toBe('swapped');
      expect(texts()).toEqual(['after one', 'before page2', 'after three']);
      expect(found('before')).toEqual([2]);
      expect(found('after')).toEqual([1, 3]);
    });

    it('brings the places of the lines along, and a page that keeps its old text keeps its old places', () => {
      const places = () => storeOf(g).prepare('SELECT n, text, words, lines, width, height FROM pages WHERE issue_id = ? ORDER BY n').all(id);
      const old = { n: 2, text: 'before page2', words: '[{"text":"before","box":[1,2,3,4]}]', lines: '[{"text":"before page2","box":[1,2,9,4]}]', width: 500, height: 700 };
      storeOf(g).prepare('UPDATE pages SET words = @words, lines = @lines, width = @width, height = @height WHERE issue_id = @id AND n = @n').run({ id, n: 2, words: old.words, lines: old.lines, width: 500, height: 700 });
      const one = asRead('after one\nand more');
      const three = { ...asRead('after three'), width: 1100, height: 1500 };
      g.magazines.saveNewPage(next()!, one);
      unreadable();
      g.magazines.saveNewPage(next()!, three);
      expect(g.magazines.swapNewText(id)).toBe('swapped');
      expect(places()).toEqual([
        { n: 1, text: one.text, words: '[]', lines: JSON.stringify(one.lines), width: 1000, height: 1400 },
        old,
        { n: 3, text: three.text, words: '[]', lines: JSON.stringify(three.lines), width: 1100, height: 1500 },
      ]);
    });

    it('changes nothing when no page could be read, and the issue is not read again', () => {
      for (let n = 0; n < 3; n++) unreadable();
      expect(next()).toBeNull();
      const before = all();
      expect(g.magazines.swapNewText(id)).toBe('unreadable');
      expect(all()).toEqual(before);
      expect(texts()).toEqual(['before page1', 'before page2', 'before page3']);
      expect(next()).toBeNull();
    });

    it.each([
      ['while the new pages go in', 'BEFORE INSERT ON pages WHEN NEW.n = 3'],
      ['at its very last step', 'BEFORE DELETE ON new_pages'],
    ])('leaves all the old text when it fails %s, and works the next time', (_, when) => {
      for (const text of ['after one', 'after two', 'after three']) g.magazines.saveNewPage(next()!, asRead(text));
      const before = all();
      storeOf(g).exec(`CREATE TRIGGER broken ${when} BEGIN SELECT RAISE(ABORT, 'disk trouble'); END`);
      expect(() => g.magazines.swapNewText(id)).toThrow('disk trouble');
      expect(all()).toEqual(before);
      g.magazines.close();
      expect(all()).toEqual(before);
      expect(found('before')).toEqual([1, 2, 3]);
      storeOf(g).exec('DROP TRIGGER broken');
      expect(g.magazines.swapNewText(id)).toBe('swapped');
      expect(texts()).toEqual(['after one', 'after two', 'after three']);
      expect(found('before')).toEqual([]);
    });
  });
});

describe('the nightly reading with a Japanese reader', () => {
  const FAMITSU = 'Famitsu #0288 (1994-06).cbz';
  const OLDER = 'Electronic Gaming Monthly #058 (1994-05).cbz';
  let reader: ReturnType<typeof createServer>;
  let sent: string[];
  let down: boolean;
  /** The page the reader goes away with, and stays away. */
  let downFrom = '';
  /** The reader refuses every page. */
  let unreadable = false;

  const add = async (magazine: string, file: string, scan: string, pages: number) => {
    mkdirSync(join(dir, magazine), { recursive: true });
    scanOf(join(dir, magazine, file), scan, pages);
    await g.magazines.scan();
  };
  const pagesSent = () => sent.filter((s) => s !== 'health');

  /** A Japanese issue scanned last, so it's the first one the night picks, and two English ones. */
  const start = async (withReader: boolean) => {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    g = await testApp({ magazineReader: async () => hocr(['Sonic', 'the', 'Hedgehog', 'review']) });
    sent = [];
    down = false;
    downFrom = '';
    unreadable = false;
    reader = createServer(async (req, res) => {
      const parts: Buffer[] = [];
      for await (const part of req) parts.push(part as Buffer);
      sent.push(req.url === '/health' ? 'health' : Buffer.concat(parts).toString());
      if (downFrom && sent.at(-1) === downFrom) down = true;
      if (down) return void req.socket.destroy();
      if (req.url === '/health') return void res.end('{"ok":true,"reader":"japanese","version":1}');
      if (unreadable) return void res.writeHead(422).end('{}');
      const lines = [{ text: `ゼルダの伝説 ${sent.at(-1)!.at(-1)}`, score: 0.98, box: [10, 20, 1190, 60] }];
      res.setHeader('content-type', 'application/json').end(JSON.stringify({ width: 1200, height: 1600, lines, seconds: 1 }));
    });
    await new Promise<void>((done) => reader.listen(0, '127.0.0.1', done));
    g.settings.update({
      'features.magazines': true,
      'magazines.folder': dir,
      'magazines.ocr': true,
      'magazines.ocrHours': '0-24',
      'magazines.secondRead': false,
      ...(withReader && { 'magazines.japaneseReader': `http://127.0.0.1:${(reader.address() as AddressInfo).port}` }),
    });
    g.magazines.readerGapMs = 50;
    await add('Electronic Gaming Monthly', OLDER, 'A', 1);
    await add('Electronic Gaming Monthly', EGM59, 'B', 1);
    await add('Famitsu', FAMITSU, 'C', 2);
    for (const magazine of g.magazines.magazines()) g.magazines.setLanguage(magazine.id, magazine.name.startsWith('Famitsu') ? 'ja' : 'en');
  };
  const states = () =>
    Object.fromEntries((storeOf(g).prepare('SELECT path, text_state FROM issues').all() as { path: string; text_state: string }[]).map((i) => [i.path.split('/').at(-1), i.text_state]));

  afterEach(async () => {
    await new Promise<void>((done) => {
      reader.close(() => done());
      reader.closeAllConnections();
    });
  });

  it('changes nothing when no Japanese reader is set up', async () => {
    await start(false);
    expect(await g.magazines.readText(undefined, true)).toBe('1 issue read (2 pages)');
    expect(states()).toEqual({ [FAMITSU]: 'ocr', [EGM59]: 'none', [OLDER]: 'none' });
    expect(await g.magazines.readText()).toBe('2 issues read (2 pages)');
    expect(states()).toEqual({ [FAMITSU]: 'ocr', [EGM59]: 'ocr', [OLDER]: 'ocr' });
    expect(await g.magazines.readText()).toBe('Nothing left to read');
    expect(sent).toEqual([]);
  });

  it('reads a Japanese issue with the reader, once', async () => {
    await start(true);
    expect(await g.magazines.readText()).toBe('3 issues read (4 pages)');
    expect(Object.values(states())).not.toContain('none');
    expect(sent.filter((s) => s !== 'health')).toEqual(['scan C page 1', 'scan C page 2']);
    const texts = storeOf(g).prepare('SELECT p.text FROM pages p JOIN issues i ON i.id = p.issue_id WHERE i.path LIKE ? ORDER BY p.n').all(`%${FAMITSU}`) as { text: string }[];
    expect(texts.map((t) => t.text.trim())).toEqual(['ゼルダの伝説 1', 'ゼルダの伝説 2']);
    sent.length = 0;
    expect(await g.magazines.readText()).toBe('Nothing left to read');
    expect(sent).toEqual([]);
  });

  it("tells the owner whether the reader answers and what waits for it", async () => {
    await start(true);
    const cookies = await setUp(g);
    const ask = async () => (await g.app.inject({ url: '/api/v1/magazines/reader', cookies })).json().reader;
    const nothing = { issues: 0, pages: 0 };
    const waits = { first: { issues: 1, pages: 2 }, again: nothing, unchecked: 0 };
    expect(await ask()).toEqual({ answers: true, restsTonight: false, hours: null, ...waits });
    // Down: it says so, the issue waits, and for the rest of the night it's left alone even once it's back.
    down = true;
    await g.magazines.readText();
    expect(await ask()).toMatchObject({ answers: false, restsTonight: true, ...waits });
    down = false;
    expect(await ask()).toMatchObject({ answers: true, restsTonight: true, ...waits });
    storeOf(g).prepare("DELETE FROM state WHERE key = 'readerStopped'").run();
    await g.magazines.readText();
    expect(await ask()).toEqual({ answers: true, restsTonight: false, hours: 0, first: nothing, again: nothing, unchecked: 0 });

    // Text from before the reader waits to be read again; a magazine nobody has checked is counted, one too short to check isn't.
    storeOf(g).prepare('UPDATE issues SET japanese_at = NULL').run();
    await add('Unknown', 'Unknown #001 (1995-01).cbz', 'E', 9);
    await add('Leaflet', 'Leaflet #001 (1995-01).cbz', 'F', 2);
    storeOf(g).prepare("INSERT INTO state (key, value) VALUES ('japanesePageSeconds', '3000') ON CONFLICT (key) DO UPDATE SET value = excluded.value").run();
    sent.length = 0;
    expect(await ask()).toEqual({ answers: true, restsTonight: false, hours: 2, first: nothing, again: { issues: 1, pages: 2 }, unchecked: 1 });
    expect(sent).toEqual(['health']); // no page is sent to find out

    // A page kept from a new reading that stopped partway isn't left to read; one only tried is.
    const kept = storeOf(g).prepare("INSERT INTO new_pages (issue_id, n, state, tries, file_size, file_mtime) SELECT i.id, ?, ?, 1, 0, 0 FROM issues i JOIN magazines m ON m.id = i.magazine_id WHERE i.japanese_at IS NULL AND i.pages = 2 AND m.name <> 'Leaflet'");
    kept.run(1, 'read');
    kept.run(2, null);
    expect(await ask()).toMatchObject({ hours: 1, again: { issues: 1, pages: 1 } });
    storeOf(g).prepare('DELETE FROM new_pages').run();
    sent.length = 1;

    // Nothing to say without a reader or with the reading off, and nobody is asked; a viewer never sees it.
    g.settings.update({ 'magazines.ocr': false });
    expect(await ask()).toBeNull();
    const address = g.settings.get('magazines.japaneseReader');
    g.settings.update({ 'magazines.ocr': true, 'magazines.japaneseReader': '' });
    expect(await ask()).toBeNull();
    expect(sent).toEqual(['health']);
    g.settings.update({ 'magazines.japaneseReader': address, 'magazines.viewers': true });
    await g.auth.createUser('family', 'their own phrase', 'viewer');
    const signedIn = await g.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { username: 'family', password: 'their own phrase' } });
    const family = Object.fromEntries(signedIn.cookies.map((c) => [c.name, c.value]));
    expect((await g.app.inject({ url: '/api/v1/magazines', cookies: family })).statusCode).toBe(200);
    expect((await g.app.inject({ url: '/api/v1/magazines/reader', cookies: family })).statusCode).toBe(403);
    g.settings.update({ 'features.magazines': false });
    expect((await g.app.inject({ url: '/api/v1/magazines/reader', cookies })).statusCode).toBe(404);
  });

  it('ends a run when a reader is set up meanwhile, so the next one uses it', async () => {
    await start(false);
    const address = `http://127.0.0.1:${(reader.address() as AddressInfo).port}`;
    expect(await g.magazines.readText(() => void g.settings.update({ 'magazines.japaneseReader': address }))).toBe('1 issue read (2 pages)');
    expect(states()).toEqual({ [FAMITSU]: 'ocr', [EGM59]: 'none', [OLDER]: 'none' });
    expect(pagesSent()).toEqual([]);
    await g.magazines.readText();
    expect(Object.values(states())).not.toContain('none');
    expect(pagesSent()).toEqual(['scan C page 1', 'scan C page 2']);
  });

  it('checks a magazine whose reader restarts in the middle of it', async () => {
    await start(true);
    await add('Unknown', 'Unknown #001 (1995-01).cbz', 'E', 9);
    g.magazines.readerGapMs = 10_000;
    downFrom = 'scan E page 5';
    const back = setInterval(() => {
      if (!down) return;
      downFrom = '';
      down = false;
    }, 50);
    try {
      await g.magazines.readText();
    } finally {
      clearInterval(back);
    }
    expect(storeOf(g).prepare('SELECT magazine FROM magazine_language_checks').all()).toEqual([{ magazine: 'Unknown' }]);
    expect(pagesSent().slice(0, 4)).toEqual(['scan E page 3', 'scan E page 5', 'scan E page 5', 'scan E page 7']);
  });

  it('tries a reader that was out again later in the same run', async () => {
    await start(true);
    await add('Unknown', 'Unknown #001 (1995-01).cbz', 'E', 9);
    // Out for the check of the first issue, and back right after it: with no wait between tries, the next issue has it.
    downFrom = 'scan E page 3';
    g.magazines.readerRetryMs = 0;
    await g.magazines.readText((line) => {
      if (!line.startsWith('Unknown')) return;
      downFrom = '';
      down = false;
    });
    expect(Object.values(states())).not.toContain('none');
    // The magazine that couldn't be checked is checked after all, once the first reads are done.
    expect(pagesSent()).toEqual(['scan E page 3', 'scan C page 1', 'scan C page 2', 'scan E page 3', 'scan E page 5', 'scan E page 7']);
  });

  it('goes on with the English issues while the reader is out', async () => {
    await start(true);
    down = true;
    await g.magazines.readText();
    expect(states()).toEqual({ [FAMITSU]: 'none', [EGM59]: 'ocr', [OLDER]: 'ocr' });
    down = false;
    sent.length = 0;
    expect(await g.magazines.readText()).toBe('1 issue waits for the Japanese reader');
    expect(states()[FAMITSU]).toBe('none'); // the reader is left alone for the rest of the night
    expect(sent).toEqual([]);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });
    try {
      expect(await g.magazines.readText()).toBe('1 issue read (2 pages)');
    } finally {
      vi.useRealTimers();
    }
    expect(states()[FAMITSU]).not.toBe('none');
  });

  it('reads the English issues a second time while a Japanese one waits', async () => {
    await start(true);
    g.settings.update({ 'magazines.secondRead': true });
    down = true;
    expect(await g.magazines.readText()).toContain('read a second time');
    expect(states()[FAMITSU]).toBe('none');
    const again = storeOf(g).prepare('SELECT COUNT(*) AS n FROM issues WHERE second_at IS NOT NULL').get();
    expect(again).toEqual({ n: 2 });
  });

  const issuesLeft = () => {
    const row = storeOf(g).prepare("SELECT value FROM state WHERE key = 'ocrEstimate'").get() as { value: string };
    return (JSON.parse(row.value) as { issuesLeft: number }).issuesLeft;
  };

  it('estimates the time left from the first English issue, after a Japanese one', async () => {
    await start(true);
    await g.magazines.readText();
    expect(states()[FAMITSU]).toBe('ocr');
    expect(issuesLeft()).toBe(1);
  });

  it('leaves an issue waiting for the Japanese reader out of the time left', async () => {
    await start(true);
    down = true;
    await g.magazines.readText();
    expect(issuesLeft()).toBe(1);
  });

  const setSpeed = (key: string, seconds: number) => storeOf(g).prepare('INSERT OR REPLACE INTO state (key, value) VALUES (?, ?)').run(key, String(seconds));
  const setPages = (file: string, pages: number) => storeOf(g).prepare('UPDATE issues SET pages = ? WHERE path LIKE ?').run(pages, `%${file}`);

  it("counts the Japanese issues not reached yet at the Japanese reader's speed", async () => {
    await start(true);
    setPages(FAMITSU, 7200);
    setSpeed('japanesePageSeconds', 15); // from another night
    down = true;
    expect(await g.magazines.readText()).toBe('2 issues read (2 pages); 1 issue waits for the Japanese reader');
    // The Japanese issue, 7,200 pages at 15 seconds, and one English one of next to no time.
    expect(g.magazines.status().estimate).toMatchObject({ issuesLeft: 2, hoursLeft: 30 });
    // None of it without the reader: every issue is Tesseract's again.
    expect(g.magazines.status().japaneseLeft).toEqual({ issues: 0, hours: 0 });
    g.settings.update({ 'magazines.japaneseReader': '' });
    expect(g.magazines.status().japaneseLeft).toBeNull();
  });

  it('gives an estimate after a night with only Japanese issues', async () => {
    await start(true);
    storeOf(g).prepare("DELETE FROM issues WHERE path NOT LIKE '%Famitsu%'").run();
    await add('Famitsu', 'Famitsu #0287 (1994-05).cbz', 'D', 1);
    storeOf(g).prepare("UPDATE issues SET text_state = 'failed' WHERE path NOT LIKE '%Famitsu%'").run();
    setSpeed('englishIssueSeconds', 0);
    expect(await g.magazines.readText()).toBe('2 issues read (3 pages)');
    expect(g.magazines.status().estimate).toMatchObject({ issuesLeft: 1, hoursLeft: 0 });
  });

  it('says nothing of the time left while English issues wait and none has been timed', async () => {
    await start(true);
    await g.magazines.readText(undefined, true); // the Japanese one only
    expect(states()).toEqual({ [FAMITSU]: 'ocr', [EGM59]: 'none', [OLDER]: 'none' });
    expect(g.magazines.status().estimate).toBeNull();
  });

  it('estimates from the first issue of any kind with no Japanese reader', async () => {
    await start(false);
    await g.magazines.readText();
    expect(issuesLeft()).toBe(2);
  });

  it('tries the reader for an issue asked for by hand, even after a stopped night', async () => {
    await start(true);
    down = true;
    await g.magazines.readText();
    down = false;
    sent.length = 0;
    expect(await g.magazines.readText(undefined, true)).toBe('1 issue read (2 pages)');
    expect(states()[FAMITSU]).not.toBe('none');
    expect(pagesSent()).toEqual(['scan C page 1', 'scan C page 2']);
  });

  it('starts the night after a stop with another issue', async () => {
    await start(true);
    const NEWER = 'Famitsu #0289 (1994-07).cbz';
    await add('Famitsu', NEWER, 'D', 2);
    down = true;
    await g.magazines.readText();
    expect(states()).toEqual({ [NEWER]: 'none', [FAMITSU]: 'none', [EGM59]: 'ocr', [OLDER]: 'ocr' });
    down = false;
    sent.length = 0;
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });
    try {
      expect(await g.magazines.readText()).toBe('2 issues read (4 pages)');
    } finally {
      vi.useRealTimers();
    }
    expect(pagesSent()).toEqual(['scan C page 1', 'scan C page 2', 'scan D page 1', 'scan D page 2']);
    expect(Object.values(states())).not.toContain('none');
  });

  it('follows the language chosen for a magazine, both ways', async () => {
    await start(true);
    for (const magazine of g.magazines.magazines()) g.magazines.setLanguage(magazine.id, magazine.name.startsWith('Famitsu') ? 'en' : 'ja');
    expect(await g.magazines.readText()).toBe('3 issues read (4 pages)');
    expect(pagesSent()).toEqual(['scan B page 1', 'scan A page 1']); // each page once, so no language checks either
  });

  it('asks about one magazine only when a language check gets no answer', async () => {
    await start(true);
    await add('GamePro', 'GamePro #060 (1994-07).cbz', 'D', 12);
    await add('Nintendo Power', 'Nintendo Power #062 (1994-07).cbz', 'E', 12);
    down = true;
    await g.magazines.readText();
    expect(pagesSent()).toEqual(['scan E page 4']); // one check, and none for GamePro
    expect(sent.at(-1)).toBe('health'); // Famitsu, known to be Japanese, still asks whether the reader is there
    expect(states()).toEqual({
      'GamePro #060 (1994-07).cbz': 'ocr',
      'Nintendo Power #062 (1994-07).cbz': 'ocr',
      [FAMITSU]: 'none',
      [EGM59]: 'ocr',
      [OLDER]: 'ocr',
    });
  });

  const useReader = () => g.settings.update({ 'magazines.japaneseReader': `http://127.0.0.1:${(reader.address() as AddressInfo).port}` });
  const textsOf = (file: string) =>
    storeOf(g).prepare('SELECT trim(p.text) FROM pages p JOIN issues i ON i.id = p.issue_id WHERE i.path LIKE ? ORDER BY p.n').pluck().all(`%${file}`) as string[];
  const searched = (word: string) => storeOf(g).prepare('SELECT COUNT(*) FROM pages_fts WHERE pages_fts MATCH ?').pluck().get(`"${word}"`) as number;
  const nextNight = async (days = 1) => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + days * 86_400_000 });
    try {
      return await g.magazines.readText();
    } finally {
      vi.useRealTimers();
    }
  };
  /** All read before there was a Japanese reader, and then one is set up. */
  const readBefore = async (more: () => Promise<void> = async () => undefined) => {
    await start(false);
    await more();
    await g.magazines.readText();
    useReader();
  };
  const OLD = 'Sonic the Hedgehog review';

  it('reads nothing again without a Japanese reader', async () => {
    await start(false);
    await g.magazines.readText();
    const before = textsOf('.cbz');
    expect(await g.magazines.readText()).toBe('Nothing left to read');
    expect(await g.magazines.readText(undefined, true)).toBe('Nothing left to read');
    expect(textsOf('.cbz')).toEqual(before);
    expect(sent).toEqual([]);
  });

  it('reads the Japanese issues read before again with the reader, each once', async () => {
    await readBefore();
    expect(textsOf(FAMITSU)).toEqual([OLD, OLD]);
    expect(await g.magazines.readText()).toBe('1 issue read again with the Japanese reader (2 pages)');
    expect(pagesSent()).toEqual(['scan C page 1', 'scan C page 2']); // the English magazine isn't sent
    expect(textsOf(FAMITSU)).toEqual(['ゼルダの伝説 1', 'ゼルダの伝説 2']);
    expect([textsOf(EGM59), textsOf(OLDER)]).toEqual([[OLD], [OLD]]);
    sent.length = 0;
    expect(await g.magazines.readText()).toBe('Nothing left to read');
    expect(sent).toEqual([]);
  });

  it('reads new issues before it reads old ones again', async () => {
    await readBefore();
    await add('Famitsu', 'Famitsu #0287 (1994-06).cbz', 'D', 1);
    expect(await g.magazines.readText()).toBe('1 issue read (1 pages); 1 issue read again with the Japanese reader (2 pages)');
    expect(pagesSent()).toEqual(['scan D page 1', 'scan C page 1', 'scan C page 2']);
  });

  it('reads one issue again when asked by hand, after the new ones', async () => {
    const NEWER = 'Famitsu #0289 (1994-07).cbz';
    await readBefore(() => add('Famitsu', NEWER, 'D', 1));
    await add('Famitsu', 'Famitsu #0290 (1994-07).cbz', 'E', 1);
    expect(await g.magazines.readText(undefined, true)).toBe('1 issue read (1 pages)');
    expect(await g.magazines.readText(undefined, true)).toBe('1 issue read again with the Japanese reader (1 page)');
    expect(pagesSent()).toEqual(['scan E page 1', 'scan D page 1']);
  });

  it('leaves a magazine chosen as English alone', async () => {
    await readBefore();
    for (const magazine of g.magazines.magazines()) g.magazines.setLanguage(magazine.id, 'en');
    expect(await g.magazines.readText()).toBe('Nothing left to read');
    expect(sent).toEqual([]);
  });

  it('keeps the old text while the reader stops partway, and goes on another night', async () => {
    await readBefore();
    downFrom = 'scan C page 2';
    expect(await g.magazines.readText()).toBe('1 issue waits for the Japanese reader');
    expect(pagesSent()[0]).toBe('scan C page 1');
    expect(textsOf(FAMITSU)).toEqual([OLD, OLD]);
    expect(searched('Hedgehog')).toBe(4);
    expect(states()[FAMITSU]).toBe('ocr');
    downFrom = '';
    down = false;
    sent.length = 0;
    expect(await g.magazines.readText()).toBe('1 issue waits for the Japanese reader'); // it's left alone for the rest of the night
    expect(sent).toEqual([]);
    expect(await nextNight()).toBe('1 issue read again with the Japanese reader (2 pages)');
    expect(pagesSent()).toEqual(['scan C page 2']); // page 1 was kept
    expect(textsOf(FAMITSU)).toEqual(['ゼルダの伝説 1', 'ゼルダの伝説 2']);
    expect(searched('Hedgehog')).toBe(2);
  });

  it('starts the night after a stop with another issue to read again', async () => {
    await readBefore(() => add('Famitsu', 'Famitsu #0289 (1994-07).cbz', 'D', 1));
    downFrom = 'scan D page 1';
    await g.magazines.readText();
    downFrom = '';
    down = false;
    sent.length = 0;
    expect(await nextNight()).toBe('2 issues read again with the Japanese reader (3 pages)');
    expect(pagesSent()).toEqual(['scan C page 1', 'scan C page 2', 'scan D page 1']);
  });

  it('keeps the old text of an issue the reader can make nothing of, and tries it once', async () => {
    await readBefore();
    unreadable = true;
    expect(await g.magazines.readText()).toBe('Nothing left to read');
    expect(new Set(pagesSent())).toEqual(new Set(['scan C page 1', 'scan C page 2']));
    expect(textsOf(FAMITSU)).toEqual([OLD, OLD]);
    unreadable = false;
    sent.length = 0;
    expect(await nextNight()).toBe('Nothing left to read');
    expect(sent).toEqual([]);
  });

  it('keeps the old text of an issue whose file is gone, and goes on with the others', async () => {
    const NEWER = 'Famitsu #0289 (1994-07).cbz';
    await readBefore(() => add('Famitsu', NEWER, 'D', 1));
    rmSync(join(dir, 'Famitsu', NEWER));
    expect(await g.magazines.readText()).toBe('1 issue read again with the Japanese reader (2 pages); 1 issue waits for the Japanese reader');
    expect(textsOf(NEWER)).toEqual([OLD]);
    expect(states()[NEWER]).toBe('ocr');
  });

  it('gives an issue from the Japanese reader no second read', async () => {
    await start(true);
    g.settings.update({ 'magazines.secondRead': true });
    expect(await g.magazines.readText()).toContain('2 issues read a second time');
    expect(textsOf(FAMITSU)).toEqual(['ゼルダの伝説 1', 'ゼルダの伝説 2']);
    expect(storeOf(g).prepare('SELECT COUNT(*) FROM issues WHERE second_at IS NOT NULL AND japanese_at IS NOT NULL').pluck().get()).toBe(0);
  });

  describe('sharing its text', () => {
    let friends: string;
    beforeEach(() => {
      friends = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-friend-'));
    });
    afterEach(() => rmSync(friends, { recursive: true, force: true }));

    const pagesOf = (file: string) =>
      storeOf(g).prepare('SELECT p.n, p.text, p.words, p.lines, p.width, p.height FROM pages p JOIN issues i ON i.id = p.issue_id WHERE i.path LIKE ? ORDER BY p.n').all(`%${file}`) as { n: number; text: string; words: string; lines: string | null }[];
    const pageItemsIn = async (zip: string) => (await zipContents(zip)).filter((i) => i.name.startsWith('Famitsu/'));
    /** Everything exported, and then the friend's install with the same scans and no text. */
    const exportAndSwitch = async () => {
      const zip = join(friends, 'shared.zip');
      copyFileSync(join(g.env.configDir, 'exports', (await g.magazines.exportText('all')).file), zip);
      const exported = pagesOf(FAMITSU);
      const famitsu = storeOf(g).prepare('SELECT id FROM issues WHERE path LIKE ?').pluck().get(`%${FAMITSU}`) as number;
      const words = g.magazines.pageWords(famitsu, 1);
      await g.cleanup();
      g = await testApp({ magazineReader: async () => hocr(['Sonic', 'the', 'Hedgehog', 'review']) });
      g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true, 'magazines.ocrHours': '0-24', 'magazines.secondRead': false });
      await g.magazines.scan();
      return { zip, exported, words };
    };

    it('keeps the lines and their places, and counts as read with the Japanese reader', async () => {
      await start(true);
      await g.magazines.readText();
      const { zip, exported, words } = await exportAndSwitch();
      expect(exported.map((p) => p.lines === null)).toEqual([false, false]);
      expect(await g.magazines.importTextZip(zip, { rules: false })).toMatchObject({ issues: 3, filled: 3 });
      expect(pagesOf(FAMITSU)).toEqual(exported);
      const famitsu = storeOf(g).prepare('SELECT id FROM issues WHERE path LIKE ?').pluck().get(`%${FAMITSU}`) as number;
      expect(g.magazines.pageWords(famitsu, 1)).toEqual(words);
      expect(words.length).toBeGreaterThan(0);
      expect(searched('ゼルダの伝説')).toBe(2);
      // Neither read again nor given a second read.
      for (const magazine of g.magazines.magazines()) g.magazines.setLanguage(magazine.id, magazine.name.startsWith('Famitsu') ? 'ja' : 'en');
      useReader();
      g.settings.update({ 'magazines.secondRead': true });
      sent.length = 0;
      expect(await g.magazines.readText()).toContain('2 issues read a second time');
      expect(sent).toEqual([]);
      expect(pagesOf(FAMITSU)).toEqual(exported);
    });

    it('takes the lines from an unzipped export in the text folder too', async () => {
      await start(true);
      await g.magazines.readText();
      const { zip, exported } = await exportAndSwitch();
      const folder = join(friends, 'text');
      for (const item of await zipContents(zip)) {
        mkdirSync(dirname(join(folder, item.name)), { recursive: true });
        writeFileSync(join(folder, item.name), await zipRead(zip, item));
      }
      g.settings.update({ 'magazines.textFolder': folder });
      await g.magazines.scan();
      expect(pagesOf(FAMITSU)).toEqual(exported);
      expect(storeOf(g).prepare('SELECT COUNT(*) FROM issues WHERE japanese_at IS NOT NULL').pluck().get()).toBe(1);
    });

    it('still has its text for a version that reads only the hOCR', async () => {
      await start(true);
      await g.magazines.readText();
      const { zip } = await exportAndSwitch();
      const pages = (await pageItemsIn(zip)).filter((i) => i.name.endsWith('.hocr'));
      const texts = await Promise.all(pages.map(async (i) => parseHocr((await zipRead(zip, i)).toString('utf8')).text));
      expect(texts.map((t) => t.replace(/\s/g, ''))).toEqual(['ゼルダの伝説1', 'ゼルダの伝説2']);
    });

    it('takes an export with no lines in it, and reads the issue again when there is a reader', async () => {
      await start(false); // so the export is what it was before there was a Japanese reader
      await g.magazines.readText();
      const { zip } = await exportAndSwitch();
      expect((await pageItemsIn(zip)).every((i) => i.name.endsWith('.hocr'))).toBe(true);
      expect(await g.magazines.importTextZip(zip, { rules: false })).toMatchObject({ issues: 3, filled: 3 });
      expect(textsOf(FAMITSU)).toEqual([OLD, OLD]);
      for (const magazine of g.magazines.magazines()) g.magazines.setLanguage(magazine.id, magazine.name.startsWith('Famitsu') ? 'ja' : 'en');
      useReader();
      expect(await g.magazines.readText()).toBe('1 issue read again with the Japanese reader (2 pages)');
    });

    it("uses the hOCR when a page's lines make no sense", async () => {
      await start(true);
      await g.magazines.readText();
      storeOf(g).prepare("UPDATE pages SET lines = '[{\"text\":5}]' WHERE lines IS NOT NULL AND n = 1").run();
      storeOf(g).prepare("UPDATE pages SET words = ? WHERE lines IS NOT NULL AND n = 1").run(JSON.stringify([{ text: 'ゼルダ', box: [1, 2, 3, 4] }]));
      const { zip } = await exportAndSwitch();
      expect(await g.magazines.importTextZip(zip, { rules: false })).toMatchObject({ filled: 3 });
      expect(textsOf(FAMITSU)).toEqual(['ゼルダ', 'ゼルダの伝説 2']);
    });
  });

  it('says how many Japanese issues wait to be read again, and for how long', async () => {
    await readBefore();
    setPages(FAMITSU, 3600);
    expect(g.magazines.status().japaneseLeft).toEqual({ issues: 1, hours: null });
    setSpeed('japanesePageSeconds', 15);
    expect(g.magazines.status().japaneseLeft).toEqual({ issues: 1, hours: 15 });
    expect(g.magazines.status().secondLeft).toBeNull();
    g.settings.update({ 'magazines.secondRead': true });
    expect(g.magazines.status().secondLeft).toBe(3);
    g.settings.update({ 'magazines.secondRead': false });
    setPages(FAMITSU, 2);
    await g.magazines.readText();
    expect(g.magazines.status().japaneseLeft?.issues).toBe(0);
    g.settings.update({ 'magazines.secondRead': true });
    expect(g.magazines.status().secondLeft).toBe(2);
  });

  it('picks the Japanese issues whose text is not from the Japanese reader', async () => {
    await start(false);
    await add('GamePro', 'GamePro #060 (1994-07).cbz', 'D', 1);
    await g.magazines.readText(); // no reader yet: all of them read as English
    const db = storeOf(g);
    const id = (file: string) => (db.prepare('SELECT id FROM issues WHERE path LIKE ?').get(`%${file}`) as { id: number }).id;
    const famitsu = id(FAMITSU);
    const gamepro = id('GamePro #060 (1994-07).cbz');
    const pick = (skip: number[] = [], stoppedAt: number | null = null) => g.magazines.nextJapaneseReread(new Set(skip), stoppedAt);
    const checked = (result: string) =>
      db.prepare("INSERT OR REPLACE INTO magazine_language_checks (magazine, result, ask, checked_at) VALUES ('GamePro', ?, 0, '2026-01-01')").run(result);

    // Famitsu is chosen as Japanese, GamePro isn't checked yet, EGM is chosen as English.
    const both = [famitsu, gamepro].sort((a, b) => b - a) as [number, number];
    expect(pick()).toBe(both[0]);
    expect(pick([], both[0])).toBe(both[1]); // the one it stopped at comes last
    expect(pick([both[1]], both[0])).toBe(both[0]); // but isn't left out
    expect(pick(both)).toBeNull();

    checked('unclear');
    expect(pick([famitsu])).toBeNull();
    checked('japanese');
    expect(pick([famitsu])).toBe(gamepro);
    const magazine = (db.prepare("SELECT id FROM magazines WHERE name = 'GamePro'").get() as { id: number }).id;
    g.magazines.setLanguage(magazine, 'en'); // the owner's choice wins over the check
    expect(pick([famitsu])).toBeNull();

    // Read with the Japanese reader: done, and not picked again.
    useReader();
    await g.magazines.readNewIssues([famitsu], true);
    expect(pick()).toBeNull();
  });
});

describe('answers and marks when an issue gets new text', () => {
  const SNES = 'super-nintendo';
  let id: number;
  const found = () => (storeOf(g).prepare('SELECT page, title, source, state FROM mentions ORDER BY page, title').all() as { page: number; title: string; source: string; state: string }[]).map((m) => [m.page, m.title, m.source, m.state]);
  const rules = () => storeOf(g).prepare('SELECT * FROM mention_rules ORDER BY printed_key').all();
  const wario = () => g.magazines.toReview().find((m) => m.title === 'Wario Land')!;

  /** The issue read the old way, its second page ending in this line, with its games looked for. */
  async function readOld(line: string[], games = GAMES) {
    dir = mkdtempSync(join(tmpdir(), 'squirrelcade-magazines-'));
    mkdirSync(join(dir, 'Electronic Gaming Monthly'));
    scanOf(join(dir, 'Electronic Gaming Monthly', EGM59), 'A', 3);
    g = await testApp({ magazineReader: async (image) => hocrPage(image.toString() === 'scan A page 2' ? [...REVIEW_PAGE.slice(0, 3), line] : (READS[image.toString()] ?? [['blank']])) });
    await setUp(g);
    g.settings.update({ 'features.magazines': true, 'magazines.folder': dir, 'magazines.ocr': true });
    await g.magazines.scan();
    await g.magazines.readText(() => undefined, true);
    await g.magazines.spotGames(() => games);
    id = storeOf(g).prepare('SELECT id FROM issues').pluck().get() as number;
  }

  /** New text for all three pages, the second ending in this line, put in place of the old, with its games looked for again. */
  async function readNew(line: string, games = GAMES) {
    for (const text of ['Contents', `SUPER METROID\nSamus returns in Super Metroid the best yet\n9.0 9.0 9.5 9.0\n${line}`, 'Next month']) {
      g.magazines.saveNewPage(g.magazines.nextNewPage(id)!, asRead(text));
    }
    expect(g.magazines.swapNewText(id)).toBe('swapped');
    await g.magazines.spotGames(() => games);
  }

  // 'WarioLand' is the title misread, which the new text spells correctly.
  const wordings = [['Wario', 'Land', 'sneaks', 'in'], ['WarioLand', 'sneaks', 'in']];

  it.each(wordings)('keeps a yes given on "%s %s"', async (...line) => {
    await readOld(line);
    expect(wario().state).toBe('suggested');
    g.magazines.answer(wario().id, { answer: 'yes' });
    const before = rules();
    await readNew('Wario Land sneaks in');
    expect(rules()).toEqual(before);
    expect(found()).toEqual([[2, 'Super Metroid', 'ocr', 'linked'], [2, 'Wario Land', 'ocr', 'linked']]);
    expect(g.magazines.toReview()).toEqual([]);
  });

  it.each(wordings)('keeps a no, and a "not a game", given on "%s %s"', async (...line) => {
    for (const answer of ['no', 'not-a-game'] as const) {
      if (answer === 'not-a-game') {
        await g.cleanup();
        rmSync(dir, { recursive: true, force: true });
      }
      await readOld(line);
      g.magazines.answer(wario().id, { answer });
      const before = rules();
      expect(before).toHaveLength(1);
      await readNew('Wario Land sneaks in');
      expect(rules()).toEqual(before);
      expect(found()).toEqual([[2, 'Super Metroid', 'ocr', 'linked']]);
    }
  });

  it('asks about a game on none of the consoles a page names only once the issue is read as Japanese', async () => {
    const games = [...GAMES, { platformKey: 'sega-genesis', title: 'Streets of Rage 3', day: '1994-05-17' }];
    await readOld(['Sega', 'Genesis'], games);
    expect(found()).toEqual([[2, 'Super Metroid', 'ocr', 'linked']]);
    await readNew('Sega Genesis', games);
    expect(found()).toEqual([[2, 'Super Metroid', 'ocr', 'suggested']]);
  });

  it('keeps a game marked by hand, its place on the page, and the page numbers', async () => {
    await readOld(['Wario', 'Land', 'sneaks', 'in']);
    g.magazines.markGame(id, 1, { platformKey: SNES, title: 'Star Fox', box: [10, 10, 200, 80] });
    g.magazines.setPageOffset(id, 3, 1);
    const marks = () => storeOf(g).prepare("SELECT * FROM mentions WHERE source = 'owner'").all();
    const offset = () => storeOf(g).prepare('SELECT page_offset FROM issues WHERE id = ?').pluck().get(id);
    const before = { marks: marks(), offset: offset() };
    expect(before.marks).toHaveLength(1);
    await readNew('Wario Land sneaks in');
    expect({ marks: marks(), offset: offset() }).toEqual(before);
    expect(found()).toContainEqual([1, 'Star Fox', 'owner', 'linked']);
  });
});
