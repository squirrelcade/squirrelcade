import { afterEach, describe, expect, it } from 'vitest';
import { PC_PICTURE_MAX_BYTES, pcPictureIds, readPcPicture, savePcPicture } from './pcPicture.js';
import { setUp, testApp, type TestApp } from './test-helpers.js';

let g: TestApp;
afterEach(async () => {
  await g?.cleanup();
});

const PIXELS = Buffer.from('a small picture').toString('base64');

describe("PriceCharting's picture of a product (D261)", () => {
  it('keeps a small picture, gives it back, and refuses what is not one', async () => {
    g = await testApp();
    expect(savePcPicture(g.db, '12345', 'image/jpeg', PIXELS)).toBe(true);
    expect(readPcPicture(g.db, '12345')).toEqual({ mime: 'image/jpeg', data: Buffer.from('a small picture') });
    expect([...pcPictureIds(g.db)]).toEqual(['12345']);
    // A second save replaces the first.
    expect(savePcPicture(g.db, '12345', 'image/png', PIXELS)).toBe(true);
    expect(readPcPicture(g.db, '12345')?.mime).toBe('image/png');
    expect(pcPictureIds(g.db).size).toBe(1);

    expect(savePcPicture(g.db, 'abc', 'image/jpeg', PIXELS)).toBe(false);
    expect(savePcPicture(g.db, '7', 'text/html', PIXELS)).toBe(false);
    expect(savePcPicture(g.db, '7', 'image/jpeg', 'not base64!')).toBe(false);
    expect(savePcPicture(g.db, '7', 'image/jpeg', '')).toBe(false);
    expect(savePcPicture(g.db, '7', 'image/jpeg', Buffer.alloc(PC_PICTURE_MAX_BYTES + 1).toString('base64'))).toBe(false);
    expect(readPcPicture(g.db, '7')).toBeNull();
    expect(readPcPicture(g.db, 'abc')).toBeNull();
  });

  it('takes pictures only while the setting is on, and serves a kept one', async () => {
    g = await testApp();
    const cookies = await setUp(g);
    const put = (pcId: string) => g.app.inject({ method: 'PUT', url: `/api/v1/send/pricecharting/pictures/${pcId}`, cookies, payload: { mime: 'image/webp', data: PIXELS } });

    expect((await g.app.inject({ url: '/api/v1/send/pricecharting/pictures', cookies })).json()).toEqual({ on: false, wanted: [], have: [] });
    expect((await put('42')).statusCode).toBe(400);

    g.settings.update({ 'collection.editionPicture': true });
    expect((await put('42')).statusCode).toBe(200);
    expect((await put('nope')).statusCode).toBe(400);
    expect((await g.app.inject({ url: '/api/v1/send/pricecharting/pictures', cookies })).json()).toEqual({ on: true, wanted: [], have: ['42'] });

    const served = await g.app.inject({ url: '/api/v1/send/pricecharting/pictures/42', cookies });
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toContain('image/webp');
    expect(served.rawPayload.equals(Buffer.from('a small picture'))).toBe(true);
    expect((await g.app.inject({ url: '/api/v1/send/pricecharting/pictures/43', cookies })).statusCode).toBe(404);
  });
});
