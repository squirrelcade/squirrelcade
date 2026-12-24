import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { appState, comingItems, copies } from './db/schema.js';
import type { FoundMail, MailboxOpener, MailSearch } from './mailImport.js';
import { fakeTransports, multipart, seedCatalogs, setUp, testApp, type TestApp } from './test-helpers.js';

let g: TestApp | undefined;
afterEach(async () => {
  await g?.cleanup();
  g = undefined;
});

/** An order email (made up, in a store's shape): its HTML table of items and amounts. */
function orderMail(id: string, daysAgo: number, from: string, subject: string, rows: [string, string][]): FoundMail {
  const html = `<table>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`;
  const date = new Date(Date.now() - daysAgo * 86_400_000);
  const source = [`From: Store <${from}>`, 'To: someone@example.com', `Subject: ${subject}`, `Message-ID: <${id}>`, `Date: ${date.toUTCString()}`, 'MIME-Version: 1.0', 'Content-Type: text/html; charset=utf-8', '', html].join('\r\n');
  return { id: `<${id}>`, date: date.toISOString(), subject, from, fromName: 'Store', source: Buffer.from(source) };
}

/** A stand-in Gmail mailbox: its own search finds the emails with the phrase in them; every search is recorded. */
function gmailBox(mails: FoundMail[]) {
  const searches: MailSearch[] = [];
  const headerQueries: { since: Date; gmail?: string; subjects: readonly string[]; limit: number }[] = [];
  const open: MailboxOpener = async () => ({
    // Headers only: who sent each email since the day, and its subject (the subject check is the caller's).
    async headers(query) {
      headerQueries.push(query);
      return mails.filter((m) => Date.parse(m.date) >= query.since.getTime()).map((m) => ({ from: m.from, fromName: m.fromName, subject: m.subject, date: m.date }));
    },
    gmail: true,
    async find() {
      return { folder: '[Gmail]/All Mail', mails: [] };
    },
    async search(query) {
      searches.push(query);
      const phrase = /"([^"]+)"/.exec(query.gmail ?? '')?.[1];
      const found = mails.filter((m) => {
        if (Date.parse(m.date) < query.since.getTime()) return false;
        if (query.from?.length && !query.from.some((f) => m.from.endsWith(f))) return false;
        if (phrase) return m.source.toString('utf8').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').includes(phrase);
        if (query.text) return m.source.toString('utf8').toLowerCase().includes(query.text.toLowerCase());
        return true;
      });
      return { folder: '[Gmail]/All Mail', mails: found.filter((m) => !query.subject || query.subject(m.subject)).slice(-query.limit) };
    },
    async close() {},
  });
  return { open, searches, headerQueries, mails };
}

const EBAY_OKAMI = orderMail('ebay1@ebay', 3, 'ebay@ebay.com', 'Order confirmed: Okami PS2 Complete CIB Tested', [
  ['Order number:', '12-34567-89012'],
  ['Item price', '$24.99'],
  ['Shipping', '$4.99'],
  ['Sales tax', '$2.16'],
  ['Order total', '$32.14'],
]);

const SHOP_TWO = orderMail('shop1@shop', 20, 'orders@limitedrungames.com', 'Order #LRG100200 confirmed', [
  ['Shantae (Game Boy Color)', '$40.00'],
  ['Journey (PS3)', '$20.00'],
  ['Subtotal', '$60.00'],
  ['Shipping', '$9.00'],
  ['Taxes', '$4.80'],
  ['Total', '$73.80'],
]);

async function owner(mails: FoundMail[], extra: Parameters<typeof testApp>[0] = {}) {
  const box = gmailBox(mails);
  const { transports, sent } = fakeTransports();
  g = await testApp({ mailbox: box.open, transports, ...extra });
  const cookies = await setUp(g);
  seedCatalogs(g, { owned: [], catalogs: { 'playstation-2': ['Okami', 'Kingdom Hearts'], 'playstation-3': ['Journey', 'Okami HD'], 'game-boy-color': ['Shantae'] } });
  g.settings.update({ 'notifications.emailProvider': 'gmail', 'notifications.smtpUser': 'me@example.com', 'notifications.smtpPassword': 'app password' });
  return { box, cookies, sent };
}

const addCopy = async (cookies: Record<string, string>, platformKey: string, title: string) =>
  (await g!.app.inject({ method: 'POST', url: '/api/v1/collection/copies', cookies, payload: { platformKey, title, completeness: 'complete' } })).json().copy as { id: number; key: string };

const settle = async <T extends { state: string }>(url: string, cookies: Record<string, string>): Promise<T> => {
  for (let i = 0; i < 200; i++) {
    const job = (await g!.app.inject({ url, cookies })).json() as T;
    if (job.state !== 'reading') return job;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('The job never ended');
};

describe('prices from your order emails', () => {
  it("is off until turned on; then finds a copy's order in Gmail and fills in its price, as the setting counts it", async () => {
    const { box, cookies } = await owner([EBAY_OKAMI, SHOP_TWO]);
    const okami = await addCopy(cookies, 'playstation-2', 'Okami');
    // Off: nothing searched.
    expect((await g!.app.inject({ method: 'POST', url: '/api/v1/orders/find', cookies, payload: { copyId: okami.id } })).statusCode).toBe(409);
    expect(box.searches).toHaveLength(0);

    g!.settings.update({ 'orders.find': true });
    const started = (await g!.app.inject({ method: 'POST', url: '/api/v1/orders/find', cookies, payload: { copyId: okami.id } })).json();
    const job = await settle<{ state: string; found: Record<string, unknown>[] }>(`/api/v1/orders/find/${started.id}`, cookies);
    expect(job.state).toBe('done');
    // Gmail's own search: the title as a phrase, an order word, within the days set, no big emails.
    expect(box.searches[0]!.gmail).toMatch(/^"okami" \{order receipt purchase purchased bought invoice\} newer_than:365d smaller:5M$/);
    expect(job.found[0]).toMatchObject({ store: 'eBay', itemCents: 2499, taxCents: 216, shippingCents: 499, paidCents: 2499, orderNumber: '12-34567-89012', readBy: 'plain' });
    // Nothing is saved until the copy is.
    expect(g!.collection.ownCopies().find((c) => c.id === okami.id)?.costCents ?? null).toBeNull();

    // With the tax and shipping, shared out by price: Journey is a third of the $60 order.
    g!.settings.update({ 'orders.paidCounts': 'all' });
    const journey = await addCopy(cookies, 'playstation-3', 'Journey');
    const second = (await g!.app.inject({ method: 'POST', url: '/api/v1/orders/find', cookies, payload: { copyId: journey.id } })).json();
    const found = (await settle<{ state: string; found: Record<string, unknown>[] }>(`/api/v1/orders/find/${second.id}`, cookies)).found;
    expect(found[0]).toMatchObject({ store: 'Limited Run Games', itemCents: 2000, taxCents: 160, shippingCents: 300, paidCents: 2460 });
  });

  it('looks up the copies missing a price in one go, and keeps what it found until it is used or turned down', async () => {
    const { cookies } = await owner([EBAY_OKAMI, SHOP_TWO]);
    g!.settings.update({ 'orders.find': true });
    const okami = await addCopy(cookies, 'playstation-2', 'Okami');
    const shantae = await addCopy(cookies, 'game-boy-color', 'Shantae');
    await addCopy(cookies, 'playstation-2', 'Kingdom Hearts');
    const started = (await g!.app.inject({ method: 'POST', url: '/api/v1/orders/batch', cookies, payload: { added: 'here' } })).json();
    const job = await settle<{ state: string; total: number; done: number; found: number }>(`/api/v1/orders/batch/${started.id}`, cookies);
    expect(job).toMatchObject({ state: 'done', total: 3, done: 3, found: 2 });
    const kept = (await g!.app.inject({ url: '/api/v1/orders/found', cookies })).json().found as { copyId: number; paidCents: number }[];
    expect(kept.map((f) => [f.copyId, f.paidCents]).sort()).toEqual([[okami.id, 2499], [shantae.id, 4000]].sort());
    // Turned down: forgotten. Given a price: no longer listed.
    await g!.app.inject({ method: 'DELETE', url: `/api/v1/orders/found/${okami.id}`, cookies });
    await g!.app.inject({ method: 'PUT', url: `/api/v1/collection/copies/${shantae.id}`, cookies, payload: { costCents: 4000 } });
    expect((await g!.app.inject({ url: '/api/v1/orders/found', cookies })).json().found).toEqual([]);
  });

  it('looks up only the copies added in the last few days for a haul', async () => {
    const { cookies } = await owner([EBAY_OKAMI, SHOP_TWO]);
    g!.settings.update({ 'orders.find': true });
    const okami = await addCopy(cookies, 'playstation-2', 'Okami');
    const shantae = await addCopy(cookies, 'game-boy-color', 'Shantae');
    g!.db.update(copies).set({ addedAt: new Date(Date.now() - 30 * 86_400_000).toISOString() }).where(eq(copies.id, shantae.id)).run();
    const started = (await g!.app.inject({ method: 'POST', url: '/api/v1/orders/batch', cookies, payload: { recentDays: 7 } })).json();
    const job = await settle<{ state: string; total: number; found: number }>(`/api/v1/orders/batch/${started.id}`, cookies);
    expect(job).toMatchObject({ state: 'done', total: 1, found: 1 });
    const kept = (await g!.app.inject({ url: '/api/v1/orders/found', cookies })).json().found as { copyId: number }[];
    expect(kept.map((f) => f.copyId)).toEqual([okami.id]);
  });

  it("asks the AI model when one is set up, once for each email, with addresses left out; and the plain reader when it fails", async () => {
    const prompts: string[] = [];
    let fail = false;
    const box = gmailBox([EBAY_OKAMI]);
    g = await testApp({
      mailbox: box.open,
      visionFetch: async (_url, init) => {
        prompts.push(String((JSON.parse(String(init?.body)) as { messages: { content: string }[] }).messages[0]!.content));
        if (fail) return new Response('{"error": "down"}', { status: 503 });
        const answer = { orders: [{ email: 1, purchase: true, store: 'eBay', date: '2026-10-01', orderNumber: '12-34567-89012', currency: 'USD', items: [{ title: 'Okami PS2 Complete CIB Tested', price: 23.5, quantity: 1 }], tax: 2, shipping: 5, total: 30.5 }] };
        return Response.json({ choices: [{ message: { content: `Here you go: ${JSON.stringify(answer)}` } }] });
      },
    });
    const cookies = await setUp(g);
    seedCatalogs(g, { owned: [], catalogs: { 'playstation-2': ['Okami'] } });
    g.settings.update({ 'notifications.emailProvider': 'gmail', 'notifications.smtpUser': 'me@example.com', 'notifications.smtpPassword': 'app password', 'orders.find': true, 'features.vision': true, 'sources.visionUrl': 'https://ai.example/v1', 'sources.visionModel': 'reader' });
    const okami = await addCopy(cookies, 'playstation-2', 'Okami');
    const ask = async () => {
      const started = (await g!.app.inject({ method: 'POST', url: '/api/v1/orders/find', cookies, payload: { copyId: okami.id } })).json();
      return (await settle<{ state: string; found: Record<string, unknown>[] }>(`/api/v1/orders/find/${started.id}`, cookies)).found;
    };
    expect((await ask())[0]).toMatchObject({ readBy: 'ai', itemCents: 2350, date: '2026-10-01' });
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('Order total\t$32.14');
    expect(prompts[0]).not.toContain('someone@example.com');
    // Read once: the second lookup asks nothing.
    await ask();
    expect(prompts).toHaveLength(1);
    // Turned to the plain reader: no email goes to the model.
    g.settings.update({ 'orders.reader': 'plain' });
    expect((await ask())[0]).toMatchObject({ readBy: 'plain', itemCents: 2499 });
    expect(prompts).toHaveLength(1);
    // A model that fails: the plain reader reads it instead.
    g.settings.update({ 'orders.reader': 'ai' });
    fail = true;
    box.mails.push(orderMail('ebay2@ebay', 1, 'ebay@ebay.com', 'Order confirmed: Okami PS2 Black Label', [['Item price', '$30.00']]));
    const both = await ask();
    expect(both.map((f) => f.readBy).sort()).toEqual(['ai', 'plain']);
  });
});

describe('On the way', () => {
  it('files a listing that says Famicom on the Famicom, and one that only says Japanese on the NES', async () => {
    const mail = (id: string, title: string) => orderMail(id, 1, 'ebay@ebay.com', `Order confirmed: ${title}`, [['Item price', '$5.00'], ['Total', '$5.00']]);
    const { cookies } = await owner([mail('f1@ebay', 'Contra Famicom'), mail('f2@ebay', 'Gradius FC Japan'), mail('f3@ebay', 'Metroid NES Japanese')]);
    seedCatalogs(g!, { owned: [], catalogs: { 'nintendo-entertainment-system': ['Contra', 'Gradius', 'Metroid'] } });
    g!.settings.update({ 'orders.watch': true });
    await g!.orders.watch();
    const { items } = (await g!.app.inject({ url: '/api/v1/coming', cookies })).json() as { items: { id: number; title: string; platformKey: string; platform: string }[] };
    const on = (title: string) => items.find((i) => i.title === title);
    expect(on('Contra')).toMatchObject({ platformKey: 'famicom', platform: 'Famicom' });
    expect(on('Gradius')).toMatchObject({ platformKey: 'famicom' });
    expect(on('Metroid')).toMatchObject({ platformKey: 'nintendo-entertainment-system' });
    const res = await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${on('Contra')!.id}/arrived`, cookies, payload: { completeness: 'loose' } });
    expect(res.statusCode).toBe(201);
    expect(g!.collection.ownCopies()).toEqual([expect.objectContaining({ title: 'Contra', platformKey: 'famicom', region: 'japan' })]);
  });

  it('watches for purchases, lists them out of the collection, and makes one a copy when it arrives', async () => {
    const mercari = orderMail('mercari1@mercari', 1, 'no-reply@mercari.com', 'You purchased Kingdom Hearts PS2 Greatest Hits', [['Item price', '$12.00'], ['Sales tax', '$1.00'], ['Total', '$13.00']]);
    const shipped = orderMail('ship1@ebay', 1, 'ebay@ebay.com', 'Your order has shipped: Okami PS2', [['Order total', '$32.14']]);
    const unsure = orderMail('ebay3@ebay', 2, 'ebay@ebay.com', 'Order confirmed: Okami lot of games', [['Item price', '$50.00']]);
    const lookalike = orderMail('fake1@fake', 1, 'billing@notebay.com', 'Order confirmed: Okami PS2', [['Item price', '$1.00']]);
    const { box, cookies, sent } = await owner([EBAY_OKAMI, mercari, shipped, unsure, lookalike]);
    g!.settings.update({ 'notifications.pushoverEnabled': true, 'notifications.pushoverToken': 't', 'notifications.pushoverUser': 'u' });
    expect(await g!.orders.watch()).toMatch(/off/);
    g!.settings.update({ 'orders.watch': true, 'orders.watchNotify': true });
    // Counts only (the line is logged): the shipping notice is left out by its subject.
    expect(await g!.orders.watch()).toBe('3 new on the way (3 purchase emails read).');
    // eBay's and Mercari's addresses, searched by sender since the first look's days.
    expect(box.searches.map((s) => s.from)).toEqual([['ebay.com'], ['mercari.com']]);
    const { items } = (await g!.app.inject({ url: '/api/v1/coming', cookies })).json() as { items: Record<string, unknown>[] };
    const okami = items.find((i) => String(i.listingTitle).startsWith('Okami PS2'))!;
    expect(okami).toMatchObject({ platformKey: 'playstation-2', store: 'eBay', itemCents: 2499, paidCents: 2499, link: null });
    expect(items.find((i) => i.title === 'Kingdom Hearts')).toMatchObject({ store: 'Mercari', paidCents: 1200 });
    // The shipping notice isn't a purchase; a listing that names no one game waits for the owner to say.
    expect(items.some((i) => String(i.listingTitle).includes('shipped'))).toBe(false);
    expect(items.find((i) => i.listingTitle === 'Okami lot of games')).toMatchObject({ title: null, platformKey: null, maybe: [expect.objectContaining({ title: 'Okami', platformKey: 'playstation-2' })] });
    expect(sent.push.at(-1)?.title).toMatch(/on the way/);
    // Not in the collection, not counted.
    expect(g!.collection.ownCopies()).toHaveLength(0);
    // Each email is read once.
    expect(await g!.orders.watch()).toMatch(/^Nothing new on the way/);

    // Store Mode says so.
    const found = (await g!.app.inject({ url: '/api/v1/lookup?q=Okami&platform=playstation-2', cookies })).json() as { title: string; onTheWay: unknown }[];
    expect(found.find((r) => r.title === 'Okami')?.onTheWay).toMatchObject({ store: 'eBay', paidCents: 2499 });

    // It's here: a copy with its price and the day of the order; it leaves the list.
    const arrived = (await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${okami.id}/arrived`, cookies })).json();
    expect(arrived).toMatchObject({ platformKey: 'playstation-2', title: 'Okami', id: expect.any(Number) });
    const copy = g!.collection.ownCopies().find((c) => c.id === arrived.id)!;
    // Its window opens with the condition the copy came in with.
    expect(arrived.completeness).toBe(copy.completeness);
    expect(copy).toMatchObject({ costCents: 2499, datePurchased: okami.orderDate, store: 'eBay' });
    expect(((await g!.app.inject({ url: '/api/v1/coming', cookies })).json().items as { id: number }[]).some((i) => i.id === okami.id)).toBe(false);
    // Dismissed: gone too.
    const kh = items.find((i) => i.title === 'Kingdom Hearts')!;
    expect((await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${kh.id}/dismiss`, cookies })).json()).toEqual({ ok: true });
    // Clear old ones: several at once; one already gone isn't counted, and a bad list is refused.
    expect((await g!.app.inject({ method: 'POST', url: '/api/v1/coming/dismiss', payload: { ids: [kh.id] }, cookies })).json()).toEqual({ dismissed: 0 });
    expect((await g!.app.inject({ method: 'POST', url: '/api/v1/coming/dismiss', payload: { ids: ['x'] }, cookies })).statusCode).toBe(400);
    // A viewer sees none of it: not the list, not in Store Mode's answers.
    const invite = await g!.app.inject({ method: 'POST', url: '/api/v1/invites', payload: { name: 'Mom' }, cookies });
    const joined = await g!.app.inject({ method: 'POST', url: `/api/v1${invite.json().path}`, payload: { username: 'mom', password: 'kitchen table' } });
    const viewer = { squirrelcade_session: joined.cookies.find((c) => c.name === 'squirrelcade_session')!.value };
    expect((await g!.app.inject({ url: '/api/v1/coming', cookies: viewer })).statusCode).toBe(403);
    expect((await g!.app.inject({ url: '/api/v1/orders/found', cookies: viewer })).statusCode).toBe(403);
    const lot = items.find((i) => i.listingTitle === 'Okami lot of games')!;
    await g!.app.inject({ method: 'PUT', url: `/api/v1/coming/${lot.id}`, cookies, payload: { platformKey: 'playstation-2', title: 'Okami' } });
    const theirs = (await g!.app.inject({ url: '/api/v1/lookup?q=Okami&platform=playstation-2', cookies: viewer })).json() as { title: string; onTheWay: unknown }[];
    expect(theirs.find((r) => r.title === 'Okami')?.onTheWay).toBeNull();
    expect(((await g!.app.inject({ url: '/api/v1/lookup?q=Okami&platform=playstation-2', cookies })).json() as { title: string; onTheWay: unknown }[]).find((r) => r.title === 'Okami')?.onTheWay).toMatchObject({ id: lot.id });
  });

  it("takes It's here on a listing it couldn't match, with the game picked or typed then (D253)", async () => {
    const unsure = orderMail('ebay3@ebay', 2, 'ebay@ebay.com', 'Order confirmed: Pay now to receive Blur PS3 PlayStation', [['Item price', '$9.00']]);
    const { cookies } = await owner([unsure]);
    g!.settings.update({ 'orders.watch': true });
    await g!.orders.watch();
    const { items } = (await g!.app.inject({ url: '/api/v1/coming', cookies })).json() as { items: { id: number; title: string | null; platformKey: string | null }[] };
    const blur = items.find((i) => i.title === null)!;
    expect(blur).toBeTruthy();
    const here = (id: number, payload?: object) => g!.app.inject({ method: 'POST', url: `/api/v1/coming/${id}/arrived`, cookies, payload: payload ?? {} });
    // Still with no game: it asks which.
    expect((await here(blur.id)).statusCode).toBe(400);
    // A console Squirrelcade doesn't know is refused.
    expect((await here(blur.id, { platformKey: 'not-a-console', title: 'Blur' })).statusCode).toBe(400);
    // Typed, though the catalog doesn't have it: a copy, and the row keeps the game it was given.
    const added = (await here(blur.id, { platformKey: 'playstation-3', title: '  Blur  ' })).json();
    expect(added).toMatchObject({ platformKey: 'playstation-3', title: 'Blur' });
    expect(g!.collection.ownCopies().find((c) => c.id === added.id)).toMatchObject({ costCents: 900 });
    const all = (await g!.app.inject({ url: '/api/v1/coming?all=1', cookies })).json().items as { id: number; status: string; title: string; platformKey: string }[];
    expect(all.find((i) => i.id === blur.id)).toMatchObject({ status: 'arrived', title: 'Blur', platformKey: 'playstation-3' });
  });

  it('shows the page on its own switch, whether or not purchase emails are read (D195)', async () => {
    const { cookies } = await owner([]);
    const coming = async () => (await g!.app.inject({ url: '/api/v1/coming', cookies })).json() as { on: boolean; watch: boolean };
    // On to start, with no email set up.
    expect(await coming()).toMatchObject({ on: true, watch: false });
    g!.settings.update({ 'orders.watch': true });
    expect(await coming()).toMatchObject({ on: true, watch: true });
    g!.settings.update({ 'orders.page': false, 'orders.watch': false });
    expect(await coming()).toMatchObject({ on: false, watch: false });
  });

  it("finds the stores of your purchase emails from their headers alone, for On the way's list", async () => {
    const mercari = orderMail('mercari2@mercari', 5, 'no-reply@mercari.com', 'You purchased Shantae', [['Item price', '$30.00']]);
    const gamestop = orderMail('gs1@gamestop', 30, 'notifications@info.gamestop.com', 'Thank you for your order!', [['Item price', '$59.99']]);
    const shipped = orderMail('ship2@ebay', 1, 'ebay@ebay.com', 'Your order has shipped: Okami PS2', [['Order total', '$32.14']]);
    const older = orderMail('old1@shop', 500, 'orders@oldshop.example', 'Order confirmed', [['Item price', '$5.00']]);
    const pizza = orderMail('pz1@pizza', 3, 'receipts@pizza.example', 'Your receipt from Pizza Place', [['Total', '$20.00']]);
    const { box, cookies } = await owner([EBAY_OKAMI, SHOP_TWO, mercari, gamestop, shipped, older, pizza]);
    // Off with On the way.
    expect((await g!.app.inject({ method: 'POST', url: '/api/v1/orders/stores', cookies })).statusCode).toBe(409);
    g!.settings.update({ 'orders.watch': true });
    const started = (await g!.app.inject({ method: 'POST', url: '/api/v1/orders/stores', cookies })).json() as { id: string };
    const job = await settle<{ state: string; read: number; days: number; stores: { domain: string; name: string; emails: number; known: boolean }[] }>(`/api/v1/orders/stores/${started.id}`, cookies);
    expect(job).toMatchObject({ state: 'done', read: 6, days: 365 });
    // Gmail's own search: a purchase word in the subject, within "Look at order emails from the last" (a year).
    expect(box.headerQueries[0]?.gmail).toMatch(/^\{subject:"order confirmed" .*\} newer_than:365d$/);
    // The stores Squirrelcade reads first; a shipping notice and an email older than a year count for nothing.
    expect(job.stores.map((s) => [s.domain, s.name, s.emails, s.known])).toEqual([
      ['ebay.com', 'eBay', 1, true],
      ['gamestop.com', 'GameStop', 1, true],
      ['limitedrungames.com', 'Limited Run Games', 1, true],
      ['mercari.com', 'Mercari', 1, true],
      ['pizza.example', 'Store', 1, false],
    ]);
    // No email was fetched whole.
    expect(box.searches).toHaveLength(0);
  });
});

describe('Several games, one price (D173)', () => {
  it("splits a lot into its games, sharing its price evenly unless one's is given, and turns pounds into dollars at the order day's rate", async () => {
    const lot = orderMail('mercari9@mercari', 1, 'no-reply@mercari.com', 'You purchased: PS2 Game Lot - Okami, Kingdom Hearts, Shadow Hearts', [['Item price', '$30.01'], ['Sales tax', '$3.00'], ['Total', '$33.01']]);
    const pack = orderMail('srg1@srg', 2, 'help@superraregames.com', 'Order #400001 confirmed', [['PS3 Bundle - Journey, Okami HD', '£40.00'], ['Subtotal', '£40.00'], ['Shipping', '£10.00'], ['Total', '£50.00 GBP']]);
    const asked: string[] = [];
    const { cookies } = await owner([lot, pack], {
      ratesFetch: async (url) => {
        asked.push(url);
        return Response.json({ amount: 1, base: 'GBP', rates: { USD: 1.25 } });
      },
    });
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['ebay.com', 'mercari.com', 'superraregames.com'] });
    expect(await g!.orders.watch()).toBe('2 new on the way (2 purchase emails read).');
    const list = async () => (await g!.app.inject({ url: '/api/v1/coming', cookies })).json().items as Record<string, unknown>[];
    const items = await list();
    const mercariLot = items.find((i) => i.store === 'Mercari')!;
    const srgPack = items.find((i) => i.store === 'Super Rare Games')!;
    // Both are several games; the pack's price is in pounds, its dollars at the day's rate (asked once).
    expect(mercariLot).toMatchObject({ several: true, title: null, paidCents: 3001 });
    expect(srgPack).toMatchObject({ several: true, currency: 'GBP', paidInCurrencyCents: 4000, paidCents: 5000 });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatch(/frankfurter\.app\/\d{4}-\d{2}-\d{2}\?from=GBP&to=USD$/);

    // The lot's games, guessed from its listing, each matched on the console it names.
    const guesses = (await g!.app.inject({ url: `/api/v1/coming/${mercariLot.id}/games`, cookies })).json();
    expect(guesses.games.map((x: { name: string; title: string | null }) => [x.name, x.title])).toEqual([
      ['Okami', 'Okami'],
      ['Kingdom Hearts', 'Kingdom Hearts'],
      ['Shadow Hearts', null],
    ]);
    // Split: one price given, the rest shared to the cent; the tax shared evenly; the lot gone from the list.
    const split = await g!.app.inject({
      method: 'POST',
      url: `/api/v1/coming/${mercariLot.id}/split`,
      cookies,
      payload: { games: [{ platformKey: 'playstation-2', title: 'Okami', cents: 2000 }, { platformKey: 'playstation-2', title: 'Kingdom Hearts' }, { platformKey: null, title: 'Shadow Hearts' }] },
    });
    expect(split.statusCode).toBe(201);
    const games = split.json().items as { title: string | null; listingTitle: string; itemCents: number; taxCents: number; lotOf: number }[];
    expect(games.map((x) => [x.listingTitle, x.title, x.itemCents, x.taxCents, x.lotOf])).toEqual([
      ['Okami', 'Okami', 2000, 100, mercariLot.id],
      ['Kingdom Hearts', 'Kingdom Hearts', 501, 100, mercariLot.id],
      ['Shadow Hearts', null, 500, 100, mercariLot.id],
    ]);
    const after = await list();
    expect(after.some((i) => i.id === mercariLot.id)).toBe(false);
    expect(after.filter((i) => i.lotOf === mercariLot.id)).toHaveLength(3);
    // Each arrives on its own, with its share; the email is never read into the lot again.
    const okami = games[0] as unknown as { id: number };
    const arrived = (await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${okami.id}/arrived`, cookies })).json();
    expect(g!.collection.ownCopies().find((c) => c.id === arrived.id)).toMatchObject({ costCents: 2000 });
    expect(await g!.orders.watch()).toMatch(/^Nothing new on the way/);
    // A split needs two games; a split lot can't be split again.
    expect((await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${srgPack.id}/split`, cookies, payload: { games: [{ title: 'Journey' }] } })).statusCode).toBe(400);
    expect((await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${mercariLot.id}/split`, cookies, payload: { games: [{ title: 'A' }, { title: 'B' }] } })).statusCode).toBe(400);
    // The pack split in two: its dollars come from its pounds.
    const halves = (await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${srgPack.id}/split`, cookies, payload: { games: [{ platformKey: 'playstation-3', title: 'Journey' }, { platformKey: 'playstation-3', title: 'Okami HD' }] } })).json().items as { paidCents: number; paidInCurrencyCents: number }[];
    expect(halves.map((x) => [x.paidInCurrencyCents, x.paidCents])).toEqual([
      [2000, 2500],
      [2000, 2500],
    ]);
    // Without the rates (the setting off), a price in another currency is left for the owner to type.
    g!.settings.update({ 'orders.exchangeRates': false });
    expect(((await list()).find((i) => i.listingTitle === 'Journey') as { paidCents: number | null }).paidCents).toBeNull();
  });
});

describe("An order whose email prices no item (Walmart's)", () => {
  /** Its items only in its pictures' words, its total alone (made up, in the shop's layout). */
  const walmart = (id: string, daysAgo: number, number: string, alts: string[], total: string | null): FoundMail => {
    const subject = 'Thanks for your delivery order, Pat';
    const base = orderMail(id, daysAgo, 'help@walmart.com', subject, []);
    const html = `<html><body><p>${subject}</p><p>Order number: ${number}</p><p>We\u2019re on it! Okami PlaySt... + 1 item</p>
<table><tr>${alts.map((alt) => `<td><img src="https://example.com/p.jpg" width="80" alt="${alt}"></td>`).join('')}</tr></table>
${total ? `<table><tr><td>You saved</td><td>$7.00</td></tr></table><table><tr><td>Order total</td><td>${total}</td></tr></table>` : ''}</body></html>`;
    return { ...base, fromName: 'Walmart.com', source: Buffer.from(base.source.toString('utf8').replace('<table></table>', () => html)) };
  };
  const OKAMI = 'quantity 1 item Okami PlayStation 2';
  const JOURNEY = 'quantity 1 item Journey PlayStation 3';
  type Row = { id: number; title: string | null; listingTitle: string; store: string; itemCents: number | null; paidCents: number | null; orderCents: number | null };
  const start = async (mails: FoundMail[]) => {
    const { cookies } = await owner(mails);
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['walmart.com', 'limitedrungames.com'] });
    await g!.orders.watch();
    return { cookies, list: async () => (await g!.app.inject({ url: '/api/v1/coming', cookies })).json().items as Row[] };
  };

  it("lists every game with its price unknown and the order's total beside it, never a share of it", async () => {
    const { list } = await start([walmart('w1@walmart', 2, '1234567-12345678', [OKAMI, JOURNEY], '$64.80'), { ...SHOP_TWO, date: new Date(Date.now() - 2 * 86_400_000).toISOString() }]);
    const items = await list();
    const paid = (store: string) => items.filter((i) => i.store === store).map((i) => [i.title, i.itemCents, i.paidCents === null, i.orderCents]).sort();
    expect(paid('Walmart')).toEqual([
      ['Journey', null, true, 6480],
      ['Okami', null, true, 6480],
    ]);
    // A shop that prices each item reads as before, its total known too.
    expect(items.filter((i) => i.store !== 'Walmart').map((i) => [i.title, i.itemCents, i.orderCents]).sort()).toEqual([
      ['Journey', 2000, 7380],
      ['Shantae', 4000, 7380],
    ]);
  });

  it('takes the total from a later email of the order, and keeps the one it has', async () => {
    const mails = [walmart('w2@walmart', 3, '1234567-12345679', [OKAMI, JOURNEY], null)];
    const { list } = await start(mails);
    expect((await list()).map((i) => i.orderCents)).toEqual([null, null]);
    mails.push(walmart('w3@walmart', 2, '1234567-12345679', [OKAMI, JOURNEY], '$64.80'));
    await g!.orders.watch();
    expect((await list()).map((i) => [i.itemCents, i.orderCents])).toEqual([[null, 6480], [null, 6480]]);
    mails.push(walmart('w4@walmart', 1, '1234567-12345679', [OKAMI, JOURNEY], '$20.00'));
    await g!.orders.watch();
    expect((await list()).map((i) => i.orderCents)).toEqual([6480, 6480]);
  });

  it('keeps the total on the games a lot is split into, their prices still unknown', async () => {
    const { cookies, list } = await start([walmart('w5@walmart', 2, '1234567-12345670', [OKAMI], '$64.80')]);
    const [lot] = await list();
    const games = [{ platformKey: 'playstation-2', title: 'Okami' }, { platformKey: 'playstation-2', title: 'Kingdom Hearts' }];
    expect((await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${lot!.id}/split`, cookies, payload: { games } })).statusCode).toBe(201);
    expect((await list()).map((i) => [i.title, i.itemCents, i.orderCents]).sort()).toEqual([
      ['Kingdom Hearts', null, 6480],
      ['Okami', null, 6480],
    ]);
  });
});

describe('A multi-buy offer', () => {
  type Row = [string, string];
  const mail = (id: string, order: number, rows: Row[], daysAgo = 2) => orderMail(id, daysAgo, 'orders@acornshop.example', `Order #${order} confirmed`, rows);
  const read = async (emails: FoundMail[], settings: Record<string, unknown> = {}) => {
    const { cookies } = await owner(emails);
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['acornshop.example'], 'orders.paidCounts': 'all', ...settings });
    await g!.orders.watch();
    return async () => {
      const items = (await g!.app.inject({ url: '/api/v1/coming', cookies })).json().items as { listingTitle: string; paidCents: number | null }[];
      return Object.fromEntries(items.map((i) => [i.listingTitle.replace(/ \(Switch\).*/, ''), i.paidCents]));
    };
  };
  const three: Row[] = [['Acorn Quest (Switch) × 1', '$30.00'], ['Oak Racer (Switch) × 1', '$30.00'], ['Elm Saga (Switch) × 1', '$24.00'], ['Subtotal', '$84.00']];

  it('spreads what was paid evenly over its games, without shipping', async () => {
    const list = await read([mail('offer1@shop', 500001, [...three, ['3 for 2', '-$24.00'], ['Shipping', '$5.00'], ['Total', '$65.00 USD']])]);
    expect(await list()).toEqual({ 'Acorn Quest': 2000, 'Oak Racer': 2000, 'Elm Saga': 2000 });
  });

  it('shares a free game in, adding up to what was paid', async () => {
    const list = await read([mail('offer2@shop', 500002, [['Buy 2 get 1 free', ''], ['Acorn Quest (Switch) × 1', '$30.00'], ['Oak Racer (Switch) × 1', '$20.00'], ['Elm Saga (Switch) × 1', '$0.00'], ['Subtotal', '$50.00'], ['Shipping', '$5.00'], ['Total', '$55.00 USD']])]);
    expect(Object.values(await list()).sort()).toEqual([1666, 1667, 1667]);
  });

  it("shares the tax and another coupon, and never takes the offer's own discount off twice", async () => {
    const list = await read([mail('offer3@shop', 500003, [...three, ['3 for 2', '-$24.00'], ['Coupon', '-$9.00'], ['Shipping', '$5.00'], ['Tax', '$3.00'], ['Total', '$59.00 USD']])]);
    expect(await list()).toEqual({ 'Acorn Quest': 1800, 'Oak Racer': 1800, 'Elm Saga': 1800 });
  });

  it('leaves the prices as read when there is no offer, or no telling what it covers', async () => {
    const list = await read([mail('offer4@shop', 500004, [...three, ['Coupon', '-$24.00'], ['Total', '$60.00 USD']])], { 'orders.paidCounts': 'item' });
    expect(await list()).toEqual({ 'Acorn Quest': 3000, 'Oak Racer': 3000, 'Elm Saga': 2400 });
  });

  it('leaves a shop priced evenly to its own rule, and a game already on On the way at its price', async () => {
    const offer: Row[] = [...three, ['3 for 2', '-$24.00'], ['Shipping', '$5.00'], ['Total', '$65.00 USD']];
    const even = await read([mail('offer5@shop', 500005, offer)], { 'orders.evenShops': ['acornshop = 3'] });
    const shop = await even();
    expect(new Set(Object.values(shop)).size).toBe(1);
    await g!.app.close();
    g = undefined;
    const first = mail('offer6@shop', 500006, [['Acorn Quest (Switch) × 1', '$30.00'], ['Subtotal', '$30.00'], ['Total', '$30.00 USD']], 3);
    const list = await read([first, mail('offer7@shop', 500006, offer)], { 'orders.paidCounts': 'item' });
    expect(await list()).toEqual({ 'Acorn Quest': 3000, 'Oak Racer': 2000, 'Elm Saga': 2000 });
  });
});

describe('A shop whose orders are priced evenly', () => {
  const mails = [
    // Three games at their own prices, with shipping and a discount that never count.
    orderMail('even3@srg', 2, 'help@superraregames.com', 'Order #400001 confirmed', [['Journey', '£40.00'], ['Okami HD', '£30.00'], ['Flower', '£20.00'], ['Subtotal', '£90.00'], ['Shipping', '£10.00'], ['Total', '£100.00 GBP']]),
    // The same three as one line: one price for the lot until it's split.
    orderMail('even1@srg', 2, 'help@superraregames.com', 'Order #400002 confirmed', [['PS3 Bundle - Journey, Okami HD, Flower', '£90.00'], ['Subtotal', '£90.00'], ['Shipping', '£10.00'], ['Total', '£100.00 GBP']]),
    // Two games: half each.
    orderMail('even2@srg', 2, 'help@superraregames.com', 'Order #400003 confirmed', [['Limbo', '£40.00'], ['Inside', '£20.00'], ['Subtotal', '£60.00'], ['Shipping', '£10.00'], ['Total', '£70.00 GBP']]),
  ];
  const coming = async (evenShops: string[], emails = mails) => {
    const { cookies } = await owner(emails, { ratesFetch: async () => Response.json({ amount: 1, base: 'GBP', rates: { USD: 1.25 } }) });
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['superraregames.com'], 'orders.evenShops': evenShops });
    await g!.orders.watch();
    const items = (await g!.app.inject({ url: '/api/v1/coming', cookies })).json().items as { listingTitle: string; paidCents: number | null; paidInCurrencyCents: number | null }[];
    return Object.fromEntries(items.map((i) => [i.listingTitle, [i.paidInCurrencyCents, i.paidCents]]));
  };

  it('shares an order out over the games really in it, a set on one line as three', async () => {
    expect(await coming(['Super Rare Games = 3'])).toEqual({
      Journey: [3000, 3750],
      'Okami HD': [3000, 3750],
      Flower: [3000, 3750],
      'PS3 Bundle - Journey, Okami HD, Flower': [3000, 3750],
      Limbo: [3000, 3750],
      Inside: [3000, 3750],
    });
  });

  it('counts the games a set on one line names, and a title with "&" as one game', async () => {
    const line = (id: string, order: number, title: string, price: string, total: string) =>
      orderMail(id, 2, 'help@superraregames.com', `Order #${order} confirmed`, [[`${title} × 1`, price], ['Subtotal', price], ['Shipping', '£10.00'], ['Duties', '£5.00'], ['Total', `${total} GBP`]]);
    const items = await coming(['Super Rare Games = 4 BOX#'], [
      line('line3@srg', 400011, '[CLUB] BOX#12: The Lantern Saga, Game #62, Game #63 (Switch) - Exclusive Slipcover!', '£90.00', '£105.00'),
      line('line2@srg', 400012, 'CLUB - [Special Edition] SW2 BOX#02: Harbor (Switch 2) &amp; SW2#04 (Switch 2 Edition)', '£80.00', '£95.00'),
      line('line1@srg', 400013, 'Meadow &amp; Stream (Switch)', '£35.00', '£50.00'),
    ]);
    expect(Object.values(items).sort((a, b) => a[0]! - b[0]!)).toEqual([[3000, 3750], [3500, 4375], [4000, 5000]]);
  });

  it('gives each game of a set split into three an even share, adding up to the price paid', async () => {
    const set = '[CLUB] BOX#12: The Lantern Saga, Game #62, Game #63 (Switch) - Exclusive Slipcover! × 1';
    const { cookies } = await owner([
      // On its own, at a price three doesn't divide.
      orderMail('split3@srg', 2, 'help@superraregames.com', 'Order #400021 confirmed', [[set, '£100.00'], ['Subtotal', '£100.00'], ['Shipping', '£10.00'], ['Duties', '£5.00'], ['Total', '£115.00 GBP']]),
      // With another game in the order, which takes a share too.
      orderMail('split4@srg', 2, 'help@superraregames.com', 'Order #400022 confirmed', [[set, '£80.01'], ['Meadow (Switch) × 1', '£10.00'], ['Subtotal', '£90.01'], ['Shipping', '£10.00'], ['Total', '£100.01 GBP']]),
    ]);
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['superraregames.com'], 'orders.evenShops': ['Super Rare Games = 4 BOX#'] });
    await g!.orders.watch();
    const list = async () => (await g!.app.inject({ url: '/api/v1/coming', cookies })).json().items as { id: number; orderNumber: string; listingTitle: string; paidInCurrencyCents: number | null }[];
    for (const lot of (await list()).filter((i) => i.listingTitle.includes('BOX#12'))) {
      const games = ['The Lantern Saga', 'Harbor', 'Orchard'].map((title) => ({ platformKey: null, title }));
      expect((await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${lot.id}/split`, cookies, payload: { games } })).statusCode).toBe(201);
    }
    const after = await list();
    const paid = (order: string) => after.filter((i) => i.orderNumber.includes(order)).map((i) => i.paidInCurrencyCents).sort((a, b) => b! - a!);
    expect(paid('400021')).toEqual([3334, 3333, 3333]);
    expect(paid('400022')).toEqual([2251, 2250, 2250, 2250]);
  });

  it('offers the split for two games named on one line, and shares the price paid between them', async () => {
    const two = 'CLUB - [Special Edition] SW2 BOX#02: Harbor (Switch 2) &amp; SW2#04 (Switch 2 Edition) × 1';
    const { cookies } = await owner([
      orderMail('split5@srg', 2, 'help@superraregames.com', 'Order #400023 confirmed', [[two, '£80.01'], ['Subtotal', '£80.01'], ['Shipping', '£10.00'], ['Total', '£90.01 GBP']]),
      orderMail('split6@srg', 2, 'help@superraregames.com', 'Order #400024 confirmed', [['Meadow (Switch) × 1', '£10.00'], ['Subtotal', '£10.00'], ['Total', '£10.00 GBP']]),
    ]);
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['superraregames.com'], 'orders.evenShops': [] });
    await g!.orders.watch();
    const list = async (order: string) => ((await g!.app.inject({ url: '/api/v1/coming', cookies })).json().items as { id: number; orderNumber: string; several: boolean; paidInCurrencyCents: number | null }[]).filter((i) => i.orderNumber.includes(order));
    expect((await list('400023')).map((i) => i.several)).toEqual([false]);
    g!.settings.update({ 'orders.evenShops': ['Super Rare Games = 4 PACK#'] });
    const [lot] = await list('400023');
    expect(lot).toMatchObject({ several: true, paidInCurrencyCents: 4001 });
    expect((await list('400024')).map((i) => i.several)).toEqual([false]);
    const games = ['Harbor', 'Orchard'].map((title) => ({ platformKey: null, title }));
    expect((await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${lot!.id}/split`, cookies, payload: { games } })).statusCode).toBe(201);
    const after = await list('400023');
    expect(after.map((i) => i.paidInCurrencyCents).sort((a, b) => b! - a!)).toEqual([4001, 4000]);
    expect(after.map((i) => i.several)).toEqual([false, false]);
  });

  /** One order in pounds, with its lines split and marked arrived as the page does. */
  const order = async (id: string, number: string, lines: [string, string][], subtotal: string) => {
    const { cookies } = await owner([orderMail(id, 2, 'help@superraregames.com', `Order #${number} confirmed`, [...lines, ['Subtotal', subtotal], ['Shipping', '£10.00'], ['Total', '£999.00 GBP']])], {
      ratesFetch: async () => Response.json({ amount: 1, base: 'GBP', rates: { USD: 1.25 } }),
    });
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['superraregames.com'], 'orders.evenShops': ['Super Rare Games = 3 BOX#'] });
    await g!.orders.watch();
    type Row = { id: number; listingTitle: string; title: string | null; paidInCurrencyCents: number };
    const waiting = async () => (await g!.app.inject({ url: '/api/v1/coming', cookies })).json().items as Row[];
    const row = async (name: string) => (await waiting()).find((i) => i.title === name || i.listingTitle.includes(name))!;
    return {
      waiting,
      row,
      split: async (name: string, titles: string[]) => {
        const payload = { games: titles.map((title) => ({ platformKey: 'nintendo-switch', title })) };
        expect((await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${(await row(name)).id}/split`, cookies, payload })).statusCode).toBe(201);
      },
      arrive: async (name: string) => {
        const res = await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${(await row(name)).id}/arrived`, cookies, payload: { platformKey: 'nintendo-switch', title: name } });
        const { id: copy } = res.json() as { id: number };
        return () => g!.collection.ownCopies().find((c) => c.id === copy)!.costCents!;
      },
      /** The price look-up's answer for a copy with this title: in pounds, one entry per order found. */
      find: async (title: string) => {
        const copy = await addCopy(cookies, 'nintendo-switch', title);
        g!.settings.update({ 'orders.find': true });
        const started = (await g!.app.inject({ method: 'POST', url: '/api/v1/orders/find', cookies, payload: { copyId: copy.id } })).json() as { id: number };
        const job = await settle<{ state: string; found: { paidCents: number | null }[] }>(`/api/v1/orders/find/${started.id}`, cookies);
        return job.found.map((f) => f.paidCents);
      },
      cookies,
      left: async () => (await waiting()).reduce((sum, i) => sum + i.paidInCurrencyCents, 0),
    };
  };
  const setA = '[CLUB] BOX#12: The Lantern Saga, Game #62, Game #63 (Switch) - Exclusive Slipcover! × 1';
  const setB = '[CLUB] BOX#13: The Copper Saga, Game #65, Game #66 (Switch) - Exclusive Slipcover! × 1';

  it('says what a set shares for each number of games, as the split then does', async () => {
    const o = await order('split20@srg', '400050', [[setA, '£90.00'], ['Meadow (Switch) × 1', '£30.00']], '£120.00');
    const { paidByCount } = (await g!.app.inject({ url: `/api/v1/coming/${(await o.row('BOX#12')).id}/games`, cookies: o.cookies })).json() as { paidByCount: number[] };
    // £120 over two or three games and Meadow: £80 or £90 for the set, at 1.25.
    expect(paidByCount.slice(0, 2)).toEqual([10000, 11250]);
    expect(paidByCount).toHaveLength(39);
    await o.split('BOX#12', ['Lantern', 'Harbor']);
    expect((await o.row('Lantern')).paidInCurrencyCents + (await o.row('Harbor')).paidInCurrencyCents).toBe(8000);
  });

  it('adds up when two sets in one order are split at different times, and keeps the price of a game that arrived', async () => {
    const o = await order('split7@srg', '400025', [[setA, '£80.01'], [setB, '£70.00'], ['Meadow (Switch) × 1', '£20.00']], '£170.01');
    // Two games, not the three it named.
    await o.split('BOX#12', ['Lantern', 'Harbor']);
    const lantern = (await o.row('Lantern')).paidInCurrencyCents;
    const cost = await o.arrive('Lantern');
    expect(cost()).toBe(Math.round(lantern * 1.25));
    // Four, not three.
    await o.split('BOX#13', ['Copper', 'Orchard', 'Quarry', 'Tide']);
    expect(cost()).toBe(Math.round(lantern * 1.25));
    expect(await o.waiting()).toHaveLength(6);
    expect(lantern + (await o.left())).toBe(17001);
  });

  it('adds up when a game out of a set is split again', async () => {
    const o = await order('split8@srg', '400026', [[setA, '£80.01'], ['Meadow (Switch) × 1', '£10.00']], '£90.01');
    await o.split('BOX#12', ['Lantern', 'Harbor']);
    const before = (await o.row('Harbor')).paidInCurrencyCents;
    const lantern = (await o.row('Lantern')).paidInCurrencyCents;
    await o.split('Harbor', ['Orchard', 'Quarry', 'Tide']);
    const parts = await Promise.all(['Orchard', 'Quarry', 'Tide'].map(async (t) => (await o.row(t)).paidInCurrencyCents));
    expect(parts.reduce((a, b) => a + b, 0)).toBe(before);
    expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
    expect((await o.row('Lantern')).paidInCurrencyCents).toBe(lantern);
    expect(await o.left()).toBe(9001);
  });

  it('takes off what a game was added at when it arrived before the set was split', async () => {
    const o = await order('split9@srg', '400027', [[setA, '£80.00'], ['Meadow (Switch) × 1', '£10.00']], '£90.00');
    const cost = await o.arrive('Meadow');
    // A quarter of £90.00, the set counted as three.
    expect(cost()).toBe(2813);
    await o.split('BOX#12', ['Lantern', 'Harbor']);
    expect(cost()).toBe(2813);
    expect(await o.left()).toBe(9000 - 2250);
  });

  it("adds a set that arrived before it was split at one game's price", async () => {
    // Seven games for £140.00: the first set's line names its three.
    const named = await order('whole1@srg', '400031', [[setA, '£65.00'], [setB, '£65.00'], ['Meadow (Switch) × 1', '£10.00']], '£140.00');
    const cost = await named.arrive('BOX#12');
    expect(cost()).toBe(2500);
    // The other games keep their price, also once the other set is split.
    expect((await named.row('Meadow')).paidInCurrencyCents).toBe(2000);
    await named.split('BOX#13', ['Copper', 'Harbor', 'Orchard']);
    expect(cost()).toBe(2500);
    expect(await named.left()).toBe(4 * 2000);
  });

  it("goes by the setting's number for a set that arrived and names no games", async () => {
    const o = await order('whole2@srg', '400032', [['[CLUB] BOX#14 (Switch) × 1', '£70.00'], ['Meadow (Switch) × 1', '£10.00']], '£80.00');
    const cost = await o.arrive('BOX#14');
    expect(cost()).toBe(2500);
    expect(await o.left()).toBe(2000);
  });

  it('adds one of two sets on a line at one game\'s price', async () => {
    const o = await order('whole3@srg', '400033', [['[CLUB] BOX#15 (Switch) × 2', '£130.00'], ['Meadow (Switch) × 1', '£10.00']], '£140.00');
    const cost = await o.arrive('BOX#15');
    expect(cost()).toBe(2500);
  });

  it('keeps the price of the games still on the way when some of a line has arrived', async () => {
    const o = await order('part1@srg', '400034', [['Lantern (Switch) × 3', '£75.00'], ['Meadow (Switch) × 1', '£5.00']], '£80.00');
    const prices = async () => (await o.waiting()).map((i) => i.paidInCurrencyCents);
    expect(await prices()).toEqual([2000, 2000]);
    for (const left of [2, 2, 1]) {
      const cost = await o.arrive('Lantern');
      expect(cost()).toBe(2500);
      expect(await prices()).toEqual(Array(left).fill(2000));
    }
  });

  it('looks up the same price as the split and the arrival', async () => {
    const o = await order('find1@srg', '400035', [[setA, '£80.01'], ['Meadow (Switch) × 1', '£20.00']], '£100.01');
    // Three games in the set and one beside it: a quarter each.
    expect(await o.find('Meadow')).toEqual([(await o.row('Meadow')).paidInCurrencyCents]);
    expect(await o.find('The Lantern Saga')).toEqual([2500]);
    // Two games, not the three it named: a third each.
    await o.split('BOX#12', ['The Lantern Saga', 'Harbor']);
    const lantern = (await o.row('The Lantern Saga')).paidInCurrencyCents;
    expect(lantern).toBeGreaterThan(3300);
    expect(await o.find('The Lantern Saga')).toEqual([lantern]);
    expect(await o.find('Meadow')).toEqual([(await o.row('Meadow')).paidInCurrencyCents]);
    const cost = await o.arrive('The Lantern Saga');
    expect(cost()).toBe(Math.round(lantern * 1.25));
    expect(await o.find('The Lantern Saga')).toEqual([lantern]);
  });

  it("looks up an order that isn't on On the way at the even price too", async () => {
    const o = await order('find2@srg', '400036', [['Lantern (Switch) × 1', '£50.00'], ['Meadow (Switch) × 1', '£20.00']], '£70.00');
    g!.db.delete(comingItems).run();
    expect(await o.find('Lantern')).toEqual([3500]);
    expect(await o.find('Meadow')).toEqual([3500]);
  });

  it('leaves a price it cannot tell blank, and keeps the one typed in', async () => {
    const o = await order('blank1@srg', '400037', [[setA, '£80.00'], ['Meadow (Switch) × 1', '£20.00']], '£100.00');
    // An order whose email gave no prices.
    g!.db.update(comingItems).set({ itemCents: null }).run();
    expect((await o.waiting()).map((i) => i.paidInCurrencyCents)).toEqual([null, null]);
    // Typed on the copy once it's here.
    const cost = await o.arrive('Meadow');
    expect(cost()).toBeNull();
    const copy = g!.collection.ownCopies().find((c) => c.title === 'Meadow')!;
    expect((await g!.app.inject({ method: 'PUT', url: `/api/v1/collection/copies/${copy.id}`, cookies: o.cookies, payload: { costCents: 1800 } })).statusCode).toBe(200);
    expect(cost()).toBe(1800);
    // Typed while splitting the set: that game keeps it, the other stays blank.
    const games = [{ platformKey: null, title: 'The Lantern Saga', cents: 4000 }, { platformKey: null, title: 'Harbor', cents: null }];
    expect((await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${(await o.row('BOX#12')).id}/split`, cookies: o.cookies, payload: { games } })).statusCode).toBe(201);
    expect((await o.row('The Lantern Saga')).paidInCurrencyCents).toBe(4000);
    expect((await o.row('Harbor')).paidInCurrencyCents).toBeNull();
    expect((await o.arrive('The Lantern Saga'))()).toBe(5000);
    expect((await o.arrive('Harbor'))()).toBeNull();
    expect(cost()).toBe(1800);
  });

  it('counts a free game in the split', async () => {
    const rows: [string, string][] = [['Meadow (Switch) × 1', '£35.00'], ['Orchard (Switch) × 1', '£25.00'], ['Harbor (Switch) × 1', 'Free'], ['Harbor Sticker × 1', 'Free'], ['Subtotal', '£60.00'], ['Total', '£60.00 GBP']];
    const got = await coming(['Super Rare Games = 3 BOX#'], [orderMail('free4@srg', 2, 'help@superraregames.com', 'Order #400030 confirmed', rows)]);
    expect(Object.keys(got)).toHaveLength(3);
    for (const price of Object.values(got)) expect(price).toEqual([2000, 2500]);
  });
  it("doesn't add a free game on its own when an earlier email already listed the order", async () => {
    const paid: [string, string][] = [['Lantern (Switch) × 1', '£30.00'], ['Meadow (Switch) × 1', '£30.00']];
    const rest: [string, string][] = [['Subtotal', '£60.00'], ['Total', '£60.00 GBP']];
    const mail = (id: string, daysAgo: number, number: string, rows: [string, string][]) =>
      orderMail(id, daysAgo, 'help@superraregames.com', `Order #${number} confirmed`, [...rows, ...rest]);
    const free: [string, string] = ['Harbor (Switch) × 1', 'Free'];
    const first = mail('free1@srg', 3, '400028', paid);
    const later = mail('free2@srg', 1, '400028', [...paid, free]);
    // A free game in an order's only email is added.
    const alone = mail('free3@srg', 1, '400029', [['Orchard (Switch) × 1', '£60.00'], ['Quarry (Switch) × 1', 'Free']]);
    const { cookies } = await owner([first, later, alone]);
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['superraregames.com'], 'orders.evenShops': ['Super Rare Games = 3'] });
    await g!.orders.watch();
    const items = (await g!.app.inject({ url: '/api/v1/coming', cookies })).json().items as { listingTitle: string; paidInCurrencyCents: number }[];
    const of = (names: RegExp) => items.filter((i) => names.test(i.listingTitle)).map((i) => i.paidInCurrencyCents);
    expect(of(/Lantern|Meadow/)).toEqual([3000, 3000]);
    expect(of(/Harbor/)).toEqual([]);
    expect(of(/Orchard|Quarry/)).toHaveLength(2);
    expect(items).toHaveLength(4);
  });

  it("leaves a shop that isn't listed as it was", async () => {
    const items = await coming(['Another Shop = 3']);
    expect(items['PS3 Bundle - Journey, Okami HD, Flower']).toEqual([9000, 11250]);
    expect(items['Journey']![0]).toBeGreaterThan(items['Okami HD']![0]!);
    expect(items['Limbo']![0]).toBeGreaterThan(items['Inside']![0]!);
  });
});

describe('Amazon (D176)', () => {
  it("waits with an Amazon order's unnamed game, names it from its order page, and brings in the order history's games", async () => {
    const ordered = orderMail('amz1@amazon', 1, 'auto-confirm@amazon.com', 'Ordered 2 items: Video Games, Electronics', [['2 items: 1 Video Games, 1 Electronics', ''], ['Order #', '111-1234567-7654321'], ['Grand Total:', '$32.39']]);
    const shipped = orderMail('amz2@amazon', 1, 'shipment-tracking@amazon.com', 'Shipped 2 items: Video Games, Electronics', [['Order #', '111-1234567-7654321']]);
    const tools = orderMail('amz3@amazon', 1, 'auto-confirm@amazon.com', 'Ordered 1 item: Tools', [['1 item: 1 Tools', ''], ['Order #', '111-1234567-0000000']]);
    const { cookies } = await owner([ordered, shipped, tools]);
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['amazon.com'] });
    expect(await g!.orders.watch()).toMatch(/^1 new on the way/);
    const list = async () => (await g!.app.inject({ url: '/api/v1/coming', cookies })).json().items as Record<string, unknown>[];
    const unnamed = (await list())[0]!;
    expect(unnamed).toMatchObject({ store: 'Amazon', unknown: true, title: null, maybe: [], orderNumber: '111-1234567-7654321' });

    // Its page, pasted: its game, matched, with its price; the unnamed line gives way to it.
    const page = ['Order Details', 'Order placed October 24, 2026', 'Order # 111-1234567-7654321', 'Order Summary', 'Item(s) Subtotal: $29.99', 'Grand Total: $32.39', 'Arriving today', 'Okami - PlayStation 2', 'Sold by: Amazon.com Services LLC', '$29.99', 'Buy it again'].join('\n');
    const named = await g!.app.inject({ method: 'POST', url: '/api/v1/coming/page', cookies, payload: { text: page, into: unnamed.id } });
    expect(named.statusCode).toBe(201);
    expect(named.json().items).toEqual([expect.objectContaining({ store: 'Amazon', platformKey: 'playstation-2', title: 'Okami', itemCents: 2999, orderDate: '2026-10-24' })]);
    expect((await list()).some((i) => i.id === unnamed.id)).toBe(false);
    // The same page again, on its own this time, adds nothing (D236: its game is there); something that isn't an order page says so.
    expect((await g!.app.inject({ method: 'POST', url: '/api/v1/coming/page', cookies, payload: { text: page } })).json().items).toHaveLength(0);
    expect((await list()).filter((i) => i.title === 'Okami')).toHaveLength(1);
    expect((await g!.app.inject({ method: 'POST', url: '/api/v1/coming/page', cookies, payload: { text: 'hello' } })).statusCode).toBe(400);

    // The order history: a game you have is left out, a cable isn't a game, a game is on the way with its price.
    await g!.app.inject({ method: 'POST', url: '/api/v1/collection/copies', cookies, payload: { platformKey: 'playstation-3', title: 'Journey', completeness: 'complete' } });
    const csv = [
      'Website,Order ID,Order Date,Currency,Unit Price,Quantity,Order Status,Product Name',
      'Amazon.com,111-0000001-0000001,2019-03-04T18:22:01Z,USD,19.99,1,Closed,"Journey - PlayStation 3"',
      'Amazon.com,111-0000002-0000002,2020-07-01T10:00:00Z,USD,12.50,1,Closed,"USB-C Cable, 2 Pack"',
      'Amazon.com,111-0000003-0000003,2021-01-01T10:00:00Z,USD,24.99,1,Closed,"Kingdom Hearts - PlayStation 2"',
    ].join('\n');
    const history = await g!.app.inject({ method: 'POST', url: '/api/v1/coming/amazon-history', cookies, ...multipart('Retail.OrderHistory.1.csv', csv) });
    expect(history.json()).toEqual({ items: 3, games: 2, added: 1, have: 1, unsure: 0 });
    expect((await list()).find((i) => i.title === 'Kingdom Hearts')).toMatchObject({ itemCents: 2499, orderDate: '2021-01-01', store: 'Amazon' });
    // Dropped in again: nothing twice.
    expect((await g!.app.inject({ method: 'POST', url: '/api/v1/coming/amazon-history', cookies, ...multipart('Retail.OrderHistory.1.csv', csv) })).json().added).toBe(0);
    expect((await g!.app.inject({ method: 'POST', url: '/api/v1/coming/amazon-history', cookies, ...multipart('list.csv', 'Title\nOkami') })).statusCode).toBe(400);
  });
});

describe('On the way with two email accounts', () => {
  it("reads the purchase emails of every account when set to all, and of the chosen one alone when set to one", async () => {
    const mercari = orderMail('mercari1@mercari', 1, 'no-reply@mercari.com', 'You purchased Kingdom Hearts PS2 Greatest Hits', [['Item price', '$12.00'], ['Sales tax', '$1.00'], ['Total', '$13.00']]);
    const homeBox = gmailBox([EBAY_OKAMI]);
    const workBox = gmailBox([mercari]);
    const opened: string[] = [];
    const open: MailboxOpener = async (account) => {
      opened.push(account.user);
      return account.user === 'home@example.com' ? homeBox.open(account) : workBox.open(account);
    };
    const { transports } = fakeTransports();
    g = await testApp({ mailbox: open, transports });
    seedCatalogs(g, { owned: [], catalogs: { 'playstation-2': ['Okami', 'Kingdom Hearts'] } });
    const base = { imapHost: 'imap.example.com', imapPort: 993, imapSecurity: 'ssl' as const, smtpHost: '', smtpPort: 587, username: '' };
    g.mail.accounts.add({ ...base, name: 'Home', address: 'home@example.com', password: 'one' });
    const work = g.mail.accounts.add({ ...base, name: 'Work', address: 'work@example.com', password: 'two' });
    g.settings.update({ 'orders.watch': true });
    // All (empty): both mailboxes are watched, and a purchase from each is on the way.
    expect(await g.orders.watch()).toBe('2 new on the way (2 purchase emails read).');
    expect(opened.sort()).toEqual(['home@example.com', 'work@example.com']);
    // Chosen: only Work is signed in to.
    opened.length = 0;
    g.settings.update({ 'orders.watchAccounts': [String(work.id)] });
    await g.orders.watch();
    expect(opened).toEqual(['work@example.com']);
  });
});

describe('On the way: one purchase, listed once (D236)', () => {
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  const waiting = async (cookies: Record<string, string>) => (await g!.app.inject({ url: '/api/v1/coming', cookies })).json().items as Record<string, unknown>[];

  it("doesn't add an order's email for a game Claude's connector put there, and takes its tax and shipping", async () => {
    const mercari = orderMail('mercari1@mercari', 1, 'no-reply@mercari.com', 'You purchased Kingdom Hearts PS2 Greatest Hits', [['Item price', '$12.00'], ['Sales tax', '$1.00'], ['Total', '$13.00']]);
    const { box, cookies } = await owner([EBAY_OKAMI, mercari]);
    // The connector first, as a daily task of Claude's says it hours before the email is read.
    const said = g!.orders.recordOnTheWay({ title: 'Okami PS2 Complete CIB Tested', store: 'eBay', orderDate: daysAgo(3), priceCents: 2499, orderNumber: '12-34567-89012', itemId: '407000000001', expectedOn: '2026-12-01' });
    expect(said.status).toBe('added');
    // With no order number to go by: the same game from the same store within days.
    expect(g!.orders.recordOnTheWay({ title: 'Kingdom Hearts PS2 Greatest Hits', store: 'mercari', orderDate: daysAgo(2), priceCents: 1200 }).status).toBe('added');
    g!.settings.update({ 'orders.watch': true });
    expect(await g!.orders.watch()).toBe('Nothing new on the way (2 purchase emails read).');
    let items = await waiting(cookies);
    expect(items).toHaveLength(2);
    // The one there keeps what it had and takes what the email adds.
    expect(items.find((i) => i.title === 'Okami')).toMatchObject({ id: said.item!.id, itemCents: 2499, taxCents: 216, shippingCents: 499, expectedOn: '2026-12-01', orderNumber: '12-34567-89012' });
    expect(items.find((i) => i.title === 'Kingdom Hearts')).toMatchObject({ itemCents: 1200, taxCents: 100 });

    // Another order of the same game is another copy on its way; so is another item of the same order.
    expect(g!.orders.recordOnTheWay({ title: 'Okami PS2 Complete CIB Tested', store: 'eBay', orderDate: daysAgo(1), priceCents: 2000, orderNumber: '99-00000-00001', itemId: '407000000002' }).status).toBe('added');
    expect(g!.orders.recordOnTheWay({ title: 'Kingdom Hearts PS2 Black Label', store: 'eBay', orderDate: daysAgo(3), orderNumber: '12-34567-89012', itemId: '407000000003' }).status).toBe('added');
    expect(await waiting(cookies)).toHaveLength(4);

    // Said again in other words, with no item id: known, not added.
    expect(g!.orders.recordOnTheWay({ title: 'Okami PS2 Complete CIB Tested', platform: 'PlayStation 2', store: 'eBay', orderNumber: '12-34567-89012' })).toMatchObject({ status: 'known', item: { id: said.item!.id } });
    // Once it's here, neither the connector nor another email of the order puts it back.
    await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${said.item!.id}/arrived`, cookies });
    expect(g!.orders.recordOnTheWay({ title: 'Okami (PS2) complete, tested', platform: 'PlayStation 2', store: 'eBay', orderNumber: '12-34567-89012' }).status).toBe('known');
    box.mails.push(orderMail('ebay9@ebay', 0, 'ebay@ebay.com', 'Order confirmed: Okami PS2 Complete CIB Tested', [['Order number:', '12-34567-89012'], ['Item price', '$24.99']]));
    expect(await g!.orders.watch()).toMatch(/^Nothing new on the way/);
    items = await waiting(cookies);
    expect(items).toHaveLength(3);
    expect(items.some((i) => i.orderNumber === '12-34567-89012' && i.title === 'Okami')).toBe(false);
  });

  it("takes an order's one item for the one game an app put there for it, when their words differ", async () => {
    const ebay = orderMail('ebay5@ebay', 1, 'ebay@ebay.com', 'Order confirmed: Rare dungeon crawler import, tested', [['Order number:', '55-55555-55555'], ['Item price', '$40.00'], ['Shipping', '$5.00']]);
    const two = orderMail('ebay6@ebay', 1, 'ebay@ebay.com', 'Order confirmed: Okami PS2 Complete', [['Order number:', '66-66666-66666'], ['Item price', '$20.00']]);
    const { cookies } = await owner([ebay, two]);
    // A game Squirrelcade can't name, on a console the app said.
    expect(g!.orders.recordOnTheWay({ title: 'Dungeon thing (JP)', platform: 'PlayStation 2', store: 'eBay', orderNumber: '55-55555-55555', itemId: '407000000010', priceCents: 4000 }).status).toBe('added');
    // Two known games aren't one for sharing an order: Kingdom Hearts from the app, Okami in the email.
    expect(g!.orders.recordOnTheWay({ title: 'Kingdom Hearts PS2', store: 'eBay', orderNumber: '66-66666-66666', itemId: '407000000011' }).status).toBe('added');
    g!.settings.update({ 'orders.watch': true });
    expect(await g!.orders.watch()).toBe('1 new on the way (2 purchase emails read).');
    const items = await waiting(cookies);
    expect(items.filter((i) => i.orderNumber === '55-55555-55555')).toEqual([expect.objectContaining({ listingTitle: 'Dungeon thing (JP) - PlayStation 2', itemCents: 4000, shippingCents: 500 })]);
    expect(items.filter((i) => i.orderNumber === '66-66666-66666').map((i) => i.title).sort()).toEqual(['Kingdom Hearts', 'Okami']);
  });

  it('gives each copy of an entry of several its store, cut when it is too long for one', async () => {
    const { cookies } = await owner([]);
    const row = { itemIndex: 0, orderDate: '2026-11-07', currency: 'USD', readBy: 'ai', status: 'waiting', createdAt: new Date().toISOString() };
    g!.db
      .insert(comingItems)
      .values([
        { ...row, mailRef: 'mail-a', store: 'Corner Games', quantity: 2, listingTitle: 'Okami PS2', platformKey: 'playstation-2', title: 'Okami' },
        { ...row, mailRef: 'mail-b', store: 'x'.repeat(250), quantity: 1, listingTitle: 'Journey PS3', platformKey: 'playstation-3', title: 'Journey' },
      ])
      .run();
    const [several, long] = g!.db.select().from(comingItems).orderBy(comingItems.mailRef).all();
    const storeOf = async (id: number) => {
      const res = await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${id}/arrived`, cookies });
      expect(res.statusCode).toBe(201);
      return g!.db.select().from(copies).where(eq(copies.id, res.json().id)).get()!.store;
    };
    expect(await storeOf(several!.id)).toBe('Corner Games');
    expect(await storeOf(several!.id)).toBe('Corner Games');
    expect(await storeOf(long!.id)).toBe('x'.repeat(200));
    expect(g!.collection.ownCopies()).toHaveLength(3);
  });

  it('makes one, once, of the games listed twice before', async () => {
    const { cookies } = await owner([]);
    const row = { itemIndex: 0, store: 'eBay', orderDate: '2026-11-07', quantity: 1, currency: 'USD', readBy: 'ai', status: 'waiting', createdAt: new Date().toISOString() };
    const okami = { listingTitle: 'Okami PS2 Complete', itemCents: 1999, platformKey: 'playstation-2', title: 'Okami' };
    const hearts = { listingTitle: 'Kingdom Hearts PS2', itemCents: 900, platformKey: 'playstation-2', title: 'Kingdom Hearts' };
    const unnamed = 'Amazon order 111-0000001-0000001: a video game, its name not in the email';
    g!.db
      .insert(comingItems)
      .values([
        // The connector's, then its email's: both waiting.
        { ...row, ...okami, mailRef: 'connector:08-1|407000000021', orderNumber: '08-1', expectedOn: '2026-11-18' },
        { ...row, ...okami, mailRef: 'mail-a', orderNumber: '08-1', taxCents: 122, shippingCents: 708 },
        // One that arrived, and its email's still waiting.
        { ...row, ...hearts, mailRef: 'connector:08-2|407000000022', orderNumber: '08-2', status: 'arrived' },
        { ...row, ...hearts, mailRef: 'mail-b', orderNumber: '08-2' },
        // An Amazon order's game its email didn't name, that an app named and that arrived.
        { ...row, mailRef: 'connector:111-0000001-0000001|B000000001', store: 'Amazon', orderNumber: '111-0000001-0000001', listingTitle: 'Journey - PlayStation 3', platformKey: 'playstation-3', title: 'Journey', status: 'arrived' },
        { ...row, mailRef: 'mail-c', store: 'Amazon', orderNumber: '111-0000001-0000001', listingTitle: unnamed },
        // Each its own: an email's two items, and the same game on another order.
        { ...row, mailRef: 'mail-d', orderNumber: '08-3', listingTitle: 'Journey (PS3)', platformKey: 'playstation-3', title: 'Journey' },
        { ...row, mailRef: 'mail-d', itemIndex: 1, orderNumber: '08-3', listingTitle: 'Shantae (Game Boy Color)', platformKey: 'game-boy-color', title: 'Shantae' },
        { ...row, ...okami, mailRef: 'mail-e', orderNumber: '08-4' },
      ])
      .run();
    expect(await waiting(cookies)).toHaveLength(7);
    // A start does it once (this install's start, before these rows, found nothing and noted it).
    g!.db.delete(appState).where(eq(appState.key, 'orders.sameOnce')).run();
    expect(g!.orders.sameOnce()).toBe(3);
    const items = await waiting(cookies);
    expect(items.map((i) => `${i.orderNumber} ${i.title}`).sort()).toEqual(['08-1 Okami', '08-3 Journey', '08-3 Shantae', '08-4 Okami']);
    // The earlier one stays, with the day it's expected, and takes the email's tax and shipping.
    expect(items.find((i) => i.orderNumber === '08-1')).toMatchObject({ expectedOn: '2026-11-18', itemCents: 1999, taxCents: 122, shippingCents: 708 });
    // Put away, not shown as dismissed or arrived.
    expect(((await g!.app.inject({ url: '/api/v1/coming?all=1', cookies })).json().items as { status: string }[]).filter((i) => i.status !== 'waiting').map((i) => i.status).sort()).toEqual(['arrived', 'arrived']);
    expect(g!.orders.sameOnce()).toBe(0);
  });
});

describe('On the way: said twice (D257)', () => {
  type Item = { id: number; sameAs: number | null; status: string; title: string | null; itemCents: number | null; taxCents: number | null; orderNumber: string | null };
  const list = async (cookies: Record<string, string>, all = false) => (await g!.app.inject({ url: `/api/v1/coming${all ? '?all=1' : ''}`, cookies })).json().items as Item[];
  const post = (cookies: Record<string, string>, url: string, payload?: object) => g!.app.inject({ method: 'POST', url, cookies, ...(payload ? { payload } : {}) });
  const row = { itemIndex: 0, store: 'eBay', orderDate: '2026-11-07', quantity: 1, currency: 'USD', readBy: 'ai', status: 'waiting', createdAt: new Date().toISOString() };
  const okami = { listingTitle: 'Okami PS2 Complete', itemCents: 1999, platformKey: 'playstation-2', title: 'Okami' };
  const hearts = { listingTitle: 'Kingdom Hearts PS2', itemCents: 900, platformKey: 'playstation-2', title: 'Kingdom Hearts' };

  it('asks about two that look like one purchase, and only those', async () => {
    const { cookies } = await owner([]);
    g!.db
      .insert(comingItems)
      .values([
        // Read from two places, neither with an order number: asked about.
        { ...row, ...okami, mailRef: 'mail-a' },
        { ...row, ...okami, mailRef: 'app-a', orderDate: '2026-11-08', itemCents: null },
        // Two orders, each with its number: two copies.
        { ...row, ...hearts, mailRef: 'mail-b', orderNumber: '08-1' },
        { ...row, ...hearts, mailRef: 'mail-c', orderNumber: '08-2' },
        // One email's two items: never each other's.
        { ...row, mailRef: 'mail-d', listingTitle: 'Journey (PS3)', platformKey: 'playstation-3', title: 'Journey' },
        { ...row, mailRef: 'mail-d', itemIndex: 1, listingTitle: 'Journey (PS3)', platformKey: 'playstation-3', title: 'Journey' },
      ])
      .run();
    const items = await list(cookies);
    const asked = items.filter((i) => i.sameAs !== null);
    expect(asked.map((i) => i.title)).toEqual(['Okami', 'Okami']);
    expect(asked[0]!.sameAs).toBe(asked[1]!.id);
    expect(asked[1]!.sameAs).toBe(asked[0]!.id);
    // "No, two copies": not asked again.
    expect((await post(cookies, `/api/v1/coming/${asked[0]!.id}/not-same`, { with: asked[1]!.id })).statusCode).toBe(200);
    expect((await list(cookies)).filter((i) => i.sameAs !== null)).toEqual([]);
    expect(await list(cookies)).toHaveLength(6);
  });

  it('makes two one, keeping what either knew', async () => {
    const { cookies } = await owner([]);
    g!.db
      .insert(comingItems)
      .values([
        { ...row, ...okami, mailRef: 'app-a', itemCents: null },
        { ...row, ...okami, mailRef: 'mail-a', orderNumber: '08-1', taxCents: 122 },
        { ...row, ...hearts, mailRef: 'mail-b', status: 'arrived' },
      ])
      .run();
    const [a, b] = (await list(cookies)).sort((x, y) => x.id - y.id);
    const res = await post(cookies, `/api/v1/coming/${a!.id}/merge`, { with: b!.id });
    expect(res.statusCode).toBe(200);
    const after = await list(cookies);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: a!.id, itemCents: 1999, taxCents: 122, orderNumber: '08-1', sameAs: null });
    // The other is put away, not shown as removed.
    expect((await list(cookies, true)).filter((i) => i.id === b!.id)).toEqual([]);
    // Not with itself, and not with one that isn't on the way any more.
    expect((await post(cookies, `/api/v1/coming/${a!.id}/merge`, { with: a!.id })).statusCode).toBe(400);
    expect((await post(cookies, `/api/v1/coming/${a!.id}/merge`, { with: b!.id })).statusCode).toBe(400);
  });

  it('puts back one that was removed', async () => {
    const { cookies } = await owner([]);
    g!.db.insert(comingItems).values([{ ...row, ...okami, mailRef: 'mail-a' }]).run();
    const [one] = await list(cookies);
    expect((await post(cookies, `/api/v1/coming/${one!.id}/restore`)).statusCode).toBe(404);
    await post(cookies, `/api/v1/coming/${one!.id}/dismiss`);
    expect(await list(cookies)).toHaveLength(0);
    expect((await list(cookies, true)).map((i) => i.status)).toEqual(['dismissed']);
    expect((await post(cookies, `/api/v1/coming/${one!.id}/restore`)).statusCode).toBe(200);
    expect((await list(cookies)).map((i) => i.id)).toEqual([one!.id]);
  });

  it('tidies once what is plainly said twice, and leaves the rest to be asked', async () => {
    const { cookies } = await owner([]);
    g!.db
      .insert(comingItems)
      .values([
        // Plain: the same store, game and price, a day apart, from two places.
        { ...row, ...okami, mailRef: 'mail-a' },
        { ...row, ...okami, mailRef: 'app-a', orderDate: '2026-11-08', taxCents: 122 },
        // Not plain: one has no price.
        { ...row, ...hearts, mailRef: 'mail-b' },
        { ...row, ...hearts, mailRef: 'app-b', itemCents: null },
      ])
      .run();
    g!.db.delete(appState).where(eq(appState.key, 'orders.tidyOnce')).run();
    expect(g!.orders.tidyOnce()).toBe(1);
    const items = await list(cookies);
    expect(items.map((i) => i.title).sort()).toEqual(['Kingdom Hearts', 'Kingdom Hearts', 'Okami']);
    expect(items.find((i) => i.title === 'Okami')).toMatchObject({ taxCents: 122, sameAs: null });
    expect(items.filter((i) => i.sameAs !== null)).toHaveLength(2);
    expect(g!.orders.tidyOnce()).toBe(0);
  });
});

describe('On the way: only games (D241)', () => {
  const waiting = async (cookies: Record<string, string>) => (await g!.app.inject({ url: '/api/v1/coming', cookies })).json().items as Record<string, unknown>[];
  const MOUSE = orderMail('ebay-mouse@ebay', 1, 'ebay@ebay.com', 'Order confirmed: New Wireless Gaming Mouse Black', [['Order number:', '24-00000-00001'], ['Item price', '$69.99'], ['Total', '$69.99']]);
  // Amazon's order email names departments only; this one has no video game.
  const DEPARTMENTS = orderMail('amazon-dept@amazon', 1, 'auto-confirm@amazon.com', 'Ordered 2 items: Automotive, Electrical Supplies', [['Order #', '111-0000000-0000009'], ['Grand Total:', '$31.20']]);

  it("leaves out what an email has that isn't a game, and Amazon's order with no video game; Settings can list everything", async () => {
    const { box, cookies } = await owner([EBAY_OKAMI, MOUSE, DEPARTMENTS]);
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['ebay.com', 'amazon.com'] });
    expect(await g!.orders.watch()).toBe('1 new on the way (3 purchase emails read).');
    expect((await waiting(cookies)).map((i) => i.title)).toEqual(['Okami']);
    // Off: what's bought from those stores is listed, game or not (Amazon's departments never are: they name no item).
    g!.settings.update({ 'orders.onlyGames': false });
    box.mails.push(orderMail('ebay-pad@ebay', 0, 'ebay@ebay.com', 'Order confirmed: Wireless Controller Blue', [['Order number:', '24-00000-00002'], ['Item price', '$19.99'], ['Total', '$19.99']]));
    box.mails.push(orderMail('amazon-dept2@amazon', 0, 'auto-confirm@amazon.com', 'Ordered 1 item: Computers', [['Order #', '111-0000000-0000010'], ['Grand Total:', '$9.99']]));
    expect(await g!.orders.watch()).toMatch(/^1 new on the way/);
    expect((await waiting(cookies)).map((i) => i.listingTitle).sort()).toEqual(['Okami PS2 Complete CIB Tested', 'Wireless Controller Blue']);
  });

  it("takes the AI model's word for what Squirrelcade can't tell, never against a game it's sure of, and doesn't ask it about Amazon's departments", async () => {
    const prompts: string[] = [];
    const items = [
      // Sure of it from the catalog, whatever the model says.
      { title: 'Okami PS2 Complete CIB Tested', price: 23.5, quantity: 1, game: false },
      // No catalog has it and its name has no console: the model's word.
      { title: 'Obscure Thing Deluxe', price: 10, quantity: 1, game: true },
      { title: 'HyperSpeed Wireless Pointer', price: 69.99, quantity: 1, game: false },
      // No word from the model: its name says what it is.
      { title: 'Charging Cable 10ft', price: 5, quantity: 1 },
    ];
    const { cookies } = await owner([EBAY_OKAMI, DEPARTMENTS], {
      visionFetch: async (_url, init) => {
        prompts.push(String((JSON.parse(String(init?.body)) as { messages: { content: string }[] }).messages[0]!.content));
        return Response.json({ choices: [{ message: { content: JSON.stringify({ orders: [{ email: 1, purchase: true, store: 'eBay', date: '2026-10-01', orderNumber: '12-34567-89012', currency: 'USD', items, total: 108.49 }] }) } }] });
      },
    });
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['ebay.com', 'amazon.com'], 'features.vision': true, 'sources.visionUrl': 'https://ai.example/v1', 'sources.visionModel': 'reader' });
    expect(await g!.orders.watch()).toBe('2 new on the way (2 purchase emails read).');
    expect((await waiting(cookies)).map((i) => i.listingTitle).sort()).toEqual(['Obscure Thing Deluxe', 'Okami PS2 Complete CIB Tested']);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('game: true when it is a video game');
    expect(prompts[0]).not.toContain('Automotive');
  });

  it('takes off, once, what was listed before that is not a game', async () => {
    const { cookies } = await owner([]);
    const row = { itemIndex: 0, store: 'eBay', orderDate: '2026-11-01', quantity: 1, currency: 'USD', readBy: 'ai', status: 'waiting', createdAt: '2026-11-01T16:00:00.000Z' };
    g!.db
      .insert(comingItems)
      .values([
        // Stay: a game, a listing with a console in it, an Amazon game its email didn't name, one the owner named, and
        // what Claude's connector put there.
        { ...row, mailRef: 'mail-a', orderNumber: '08-1', listingTitle: 'Okami PS2 Complete', platformKey: 'playstation-2', title: 'Okami' },
        { ...row, mailRef: 'mail-b', orderNumber: '08-2', listingTitle: 'Some Online Game [ Expansion ] (PS4) NEW' },
        { ...row, mailRef: 'mail-c', store: 'Amazon', orderNumber: '111-0000001-0000001', listingTitle: 'Amazon order 111-0000001-0000001: a video game, its name not in the email' },
        { ...row, mailRef: 'mail-d', orderNumber: '08-3', listingTitle: 'Gaming Mouse Pad Legends', platformKey: 'playstation-2' },
        { ...row, mailRef: 'connector:08-4|1', orderNumber: '08-4', listingTitle: 'Wireless Controller Quest' },
        // Go: a mouse, and Amazon's departments a model read as items.
        { ...row, mailRef: 'mail-e', orderNumber: '08-5', listingTitle: 'New Wireless Gaming Mouse Black' },
        { ...row, mailRef: 'mail-f', store: 'Amazon', orderNumber: '111-0000001-0000002', listingTitle: '1 item: Electronics' },
        { ...row, mailRef: 'mail-g', store: 'Amazon', orderNumber: '111-0000001-0000003', listingTitle: 'Automotive' },
        { ...row, mailRef: 'mail-g', itemIndex: 1, store: 'Amazon', orderNumber: '111-0000001-0000003', listingTitle: 'Electrical Supplies' },
      ])
      .run();
    // A start does it once (this install's start, before these rows, found nothing and noted it).
    g!.db.delete(appState).where(eq(appState.key, 'orders.notGamesOnce')).run();
    expect(g!.orders.notGamesOnce()).toBe(4);
    expect((await waiting(cookies)).map((i) => i.orderNumber).sort()).toEqual(['08-1', '08-2', '08-3', '08-4', '111-0000001-0000001']);
    // Dismissed, so still under what was dismissed.
    expect(((await g!.app.inject({ url: '/api/v1/coming?all=1', cookies })).json().items as { status: string }[]).filter((i) => i.status === 'dismissed')).toHaveLength(4);
    expect(g!.orders.notGamesOnce()).toBe(0);
  });

  it('guesses new or used by the shops listed in Settings', async () => {
    const EBAY = orderMail('own@ebay', 5, 'ebay@ebay.com', 'Order confirmed: Journey', [['Journey PS3', '$20.00'], ['Total', '$20.00']]);
    const LIMITED = orderMail('own@lrg', 5, 'orders@limitedrungames.com', 'Order #LRG100301 confirmed', [['Okami HD (PS3)', '$20.00'], ['Total', '$20.00']]);
    await owner([EBAY, LIMITED]);
    // The other way round from the defaults: one by its web address, one by its name.
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['ebay.com', 'limitedrungames.com'], 'orders.newShops': ['ebay.com'], 'orders.usedShops': ['Limited Run Games'] });
    await g!.orders.watch();
    expect(Object.fromEntries(g!.db.select().from(comingItems).all().map((r) => [r.store, r.boughtAs]))).toEqual({ eBay: 'new', 'Limited Run Games': 'used' });
  });

  it("goes by the condition the email states before the shop lists", async () => {
    const mails = [
      orderMail('ex1@shop', 5, 'orders@limitedrungames.com', 'Order #LRG100301 confirmed', [['Example Quest (PS3)', '$20.00'], ['Condition', 'Used'], ['Total', '$20.00']]),
      orderMail('ex2@shop', 4, 'orders@limitedrungames.com', 'Order #LRG100302 confirmed', [['Sample Racer (PS3)', '$20.00'], ['New arrivals every week', ''], ['Total', '$20.00']]),
    ];
    await owner(mails);
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['limitedrungames.com'], 'orders.newShops': ['Limited Run Games'] });
    await g!.orders.watch();
    expect(Object.fromEntries(g!.db.select().from(comingItems).all().map((r) => [r.listingTitle, r.boughtAs]))).toEqual({ 'Example Quest (PS3)': 'used', 'Sample Racer (PS3)': 'new' });
  });

  it('arrives sealed when bought new, complete when bought used, else as Settings says', async () => {
    const LIMITED = orderMail('lrg@shop', 5, 'orders@limitedrungames.com', 'Order #LRG100300 confirmed', [['Journey (PS3)', '$20.00'], ['Total', '$20.00']]);
    const { cookies } = await owner([EBAY_OKAMI, LIMITED]);
    g!.settings.update({ 'orders.watch': true, 'orders.watchSenders': ['ebay.com', 'limitedrungames.com'], 'collection.boughtCondition': 'loose' });
    await g!.orders.watch();
    const guesses = () => g!.db.select().from(comingItems).all().map((r) => [r.listingTitle, r.boughtAs]);
    // Guessed and kept when the email is read.
    expect(guesses().sort()).toEqual([
      ['Journey (PS3)', 'new'],
      ['Okami PS2 Complete CIB Tested', 'used'],
    ]);

    // Listed before the guess was kept (none saved), and a lot whose own guess its games take.
    const row = { itemIndex: 0, orderDate: '2026-11-01', quantity: 1, currency: 'USD', readBy: 'ai', status: 'waiting', createdAt: '2026-11-01T16:00:00.000Z' };
    g!.db
      .insert(comingItems)
      .values([
        { ...row, mailRef: 'old-new', store: 'Amazon', orderNumber: '1', listingTitle: 'Okami HD', platformKey: 'playstation-3', title: 'Okami HD' },
        { ...row, mailRef: 'old-used', store: 'Mercari', orderNumber: '2', listingTitle: 'Kingdom Hearts', platformKey: 'playstation-2', title: 'Kingdom Hearts' },
        { ...row, mailRef: 'old-words', store: 'eBay', orderNumber: '3', listingTitle: 'Shantae brand new sealed', platformKey: 'game-boy-color', title: 'Shantae' },
        { ...row, mailRef: 'unclear', store: 'Corner Games', orderNumber: '4', listingTitle: 'Journey', platformKey: 'playstation-3', title: 'Journey' },
        { ...row, mailRef: 'lot', store: 'Corner Games', orderNumber: '5', listingTitle: 'Two PS2 games', boughtAs: 'new', itemCents: 2000 },
      ])
      .run();
    const id = (orderNumber: string) => g!.db.select().from(comingItems).where(eq(comingItems.orderNumber, orderNumber)).get()!.id;
    const arrive = async (item: number) => {
      const copy = (await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${item}/arrived`, cookies })).json() as { id: number };
      return g!.collection.ownCopies().find((c) => c.id === copy.id)!.completeness;
    };
    const read = await waiting(cookies);
    expect(await arrive(read.find((i) => i.listingTitle === 'Journey (PS3)')!.id as number)).toBe('sealed');
    expect(await arrive(read.find((i) => String(i.listingTitle).startsWith('Okami PS2'))!.id as number)).toBe('complete');
    expect(await arrive(id('1'))).toBe('sealed');
    expect(await arrive(id('2'))).toBe('complete');
    expect(await arrive(id('3'))).toBe('sealed');
    expect(await arrive(id('4'))).toBe('loose');

    const games = [{ platformKey: 'playstation-2', title: 'Okami' }, { platformKey: 'playstation-2', title: 'Kingdom Hearts' }];
    const split = (await g!.app.inject({ method: 'POST', url: `/api/v1/coming/${id('5')}/split`, cookies, payload: { games } })).json().items as { id: number }[];
    expect(split).toHaveLength(2);
    expect(await arrive(split[0]!.id)).toBe('sealed');
  });
});
