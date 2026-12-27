import {
  baseTitle,
  dayIn,
  findPlatforms,
  isAccessory,
  isConsoleHardware,
  isDigitalCode,
  gmailOrderSearch,
  gmailPurchaseSearch,
  fromAmazon,
  isAmazonOrderEmail,
  isAmazonUnknown,
  ITEM_MATCH,
  orderPageDate,
  itemCost,
  offerCosts,
  evenShopOf,
  evenShare,
  gamesOnLine,
  KNOWN_PLATFORMS,
  lotGames,
  matchKey,
  normalizeTitle,
  type BoughtAs,
  guessBoughtAs,
  orderItemFor,
  orderItemScore,
  ORDER_SCHEMA,
  orderPrompt,
  orderSearchTitles,
  ordersFromAnswer,
  orderText,
  orderTextForModel,
  productPlatform,
  consoleFor,
  regionalConsole,
  saysFamicom,
  purchaseSubject,
  readAmazonHistory,
  readAmazonOrder,
  readOrderEmail,
  readOrderPage,
  severalGames,
  splitEvenly,
  storesSeen,
  type EvenShop,
  type FoundOrder,
  type MailHeader,
  type OrderEmail,
  type OrderItem,
  type PaidCounts,
  type StoreSeen,
  withEmailOffer,
} from '@squirrelcade/core';
import { and, desc, eq, gte, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { createHash, randomUUID } from 'node:crypto';
import { simpleParser } from 'mailparser';
import type { Logger } from 'pino';
import { CopyError, STORE_MAX, type CollectionService } from './collection.js';
import type { Db } from './db/index.js';
import type { FetchLike } from './igdb.js';
import { appState, comingItems, copies, platforms, purchaseRows } from './db/schema.js';
import { HelperError, type HelperQueue } from './helper.js';
import type { LookupService } from './lookup.js';
import type { MailAccountRow } from './mailAccounts.js';
import { signInProblem, type FoundMail, type Mailbox, type MailboxOpener, type MailImportService } from './mailImport.js';
import { isZip, readZip } from './zip.js';
import type { NotificationService } from './notifications.js';
import type { SettingsService } from './settings.js';
import { answerOf } from './talk.js';
import type { VisionClient } from './vision.js';

/**
 * Prices from your order emails (D155) and On the way (D156), both off until turned on (Settings > Email), since they
 * read more of the mailbox than PriceCharting's emails. The mailbox is opened read-only, as for exports: a search, then
 * the newest few emails it found, none larger than a limit. Each email is read by the AI model when one is set up
 * (Settings > Sources > Vision model, or the owner's helper), else by plain rules (core's readOrderEmail). Only what's
 * found is kept (the store, the day, the items and the amounts, and which email it was as a hash of its Message-ID),
 * never an email; logs carry counts.
 */

/** An email larger than this isn't fetched (an order email is well under a megabyte; its pictures are links). */
const MAX_ORDER_BYTES = 5 * 1024 * 1024;
/** At most this many emails go to the model in one question. */
const AI_BATCH = 5;
/** Jobs are kept this long after they end, for the page to ask about. */
const KEEP_MS = 60 * 60_000;
const READ_KEY = 'orders.read';
const FOUND_KEY = 'orders.found';
const SEEN_KEY = 'orders.watchSeen';
const LAST_KEY = 'orders.lastWatch';
const AI_DAY_KEY = 'orders.aiDay';
/** How many emails' readings by the model are kept (a reading is the amounts and items, never the email). */
const KEEP_READ = 1000;
const KEEP_SEEN = 1000;
const KEEP_FOUND = 500;
/** Set once the games listed twice before 1.5.2 have been made one (D236). */
const SAME_ONCE_KEY = 'orders.sameOnce';
/** Set once what isn't a game was taken off On the way (D241). */
const NOT_GAMES_ONCE_KEY = 'orders.notGamesOnce';
/** Where the once-only tidy of games said twice with no order number (D257) says it ran. */
const TIDY_ONCE_KEY = 'orders.tidyOnce';
/** The pairs the owner said aren't the same purchase (D257): "lower id-higher id", so they aren't asked again. */
const NOT_SAME_KEY = 'orders.notSame';
/** With no order number to go by, two sources say one purchase when the store is the same and their days are this close. */
const SAME_PURCHASE_DAYS = 3;

type ComingRow = typeof comingItems.$inferSelect;

/**
 * A listing's title for comparing two sources' words for one item (D236): without a shop's trademark signs, as it is
 * and without what follows its last " - " (the console an app adds: "Okami - PlayStation 2").
 */
function listingKeys(title: string): string[] {
  const clean = title.replace(/[™®©]/g, '');
  return [...new Set([clean, clean.replace(/\s+-\s+[^-]+$/, '')].map((t) => matchKey(baseTitle(t))))].filter((k) => k !== '');
}

/**
 * The shop's own id for an item (an ASIN, eBay's item number), which a connector's or a sheet's row ends its ref with.
 * Null for an email's or a page's item, for a game split from a lot, and for one an app sent without an id (its ref
 * then ends with its title).
 */
/** What one on the way knows, to fill what its twin lacks. */
function factsOf(r: ComingRow) {
  return { itemCents: r.itemCents, taxCents: r.taxCents, shippingCents: r.shippingCents, discountCents: r.discountCents, orderCents: r.orderCents, currency: r.currency, link: r.link, orderNumber: r.orderNumber, orderDate: r.orderDate, expectedOn: r.expectedOn, game: r.platformKey && r.title ? { platformKey: r.platformKey, title: r.title } : null };
}

function pairKey(a: number, b: number): string {
  return `${Math.min(a, b)}-${Math.max(a, b)}`;
}

function daysApart(a: ComingRow, b: ComingRow): number {
  return Math.abs(Date.parse(a.orderDate ?? a.createdAt) - Date.parse(b.orderDate ?? b.createdAt)) / 86_400_000;
}

const sameGame = (a: ComingRow, b: ComingRow) => a.platformKey !== null && a.title !== null && a.platformKey === b.platformKey && a.title === b.title;
const sameStore = (a: ComingRow, b: ComingRow) => a.store.trim().toLowerCase() === b.store.trim().toLowerCase();

/**
 * Whether two still on the way look like one purchase said twice (D257): read from two places (an email and a pasted
 * page, say), never two items of one email. With an order number on both it has to be the same one; without, the same
 * store within a few days and no two different prices. Either way the same game, or listings that share their words;
 * two matched to different games never are.
 */
function samePurchase(a: ComingRow, b: ComingRow, ka: Set<string>, kb: Set<string>): boolean {
  if (a.mailRef === b.mailRef) return false;
  if (a.platformKey && a.title && b.platformKey && b.title && !sameGame(a, b)) return false;
  const alike = sameGame(a, b) || [...ka].some((k) => kb.has(k));
  if (a.orderNumber && b.orderNumber) return a.orderNumber === b.orderNumber && alike;
  if (daysApart(a, b) > SAME_PURCHASE_DAYS) return false;
  const prices = a.itemCents !== null && b.itemCents !== null;
  if (sameStore(a, b)) return alike && !(prices && a.itemCents !== b.itemCents);
  return sameGame(a, b) && prices && a.itemCents === b.itemCents;
}

/** The plain case the once-only tidy makes one without asking (D257). */
function plainlySame(a: ComingRow, b: ComingRow): boolean {
  return a.mailRef !== b.mailRef && !(a.orderNumber && b.orderNumber) && sameStore(a, b) && sameGame(a, b) && a.itemCents !== null && a.itemCents === b.itemCents && daysApart(a, b) <= SAME_PURCHASE_DAYS;
}

function itemIdOf(row: { mailRef: string; listingTitle: string; lotOf?: number | null }): string | null {
  if (!/^(?:connector|sheet):/.test(row.mailRef) || (row.lotOf ?? null) !== null) return null;
  const id = row.mailRef.slice(row.mailRef.indexOf('|') + 1);
  const titles = [row.listingTitle, row.listingTitle.replace(/\s+-\s+[^-]+$/, '')].map((t) => normalizeTitle(t));
  return id && !titles.includes(id) ? id : null;
}

/** One order found for a copy: where and when, the item as the email names it, and what it cost (its share of the order). */
export interface FoundPrice {
  store: string;
  date: string | null;
  orderNumber: string | null;
  itemTitle: string;
  quantity: number;
  currency: string | null;
  itemCents: number | null;
  taxCents: number | null;
  shippingCents: number | null;
  discountCents: number | null;
  /** The price paid as Settings > Email counts it. */
  paidCents: number | null;
  link: string | null;
  readBy: 'ai' | 'plain';
}

export interface FindJob {
  id: string;
  state: 'reading' | 'done' | 'failed';
  found: FoundPrice[];
  /** How many emails the search found and were read. */
  read: number;
  message: string | null;
  error: string | null;
  finishedAt: number | null;
}

export interface BatchJob {
  id: string;
  state: 'reading' | 'done' | 'failed';
  total: number;
  done: number;
  /** How many copies a price was found for. */
  found: number;
  error: string | null;
  finishedAt: number | null;
}

/** Find my stores (Settings > Email): the stores of the mailbox's purchase emails, worked out from their headers. */
export interface StoresJob {
  id: string;
  state: 'reading' | 'done' | 'failed';
  stores: StoreSeen[];
  /** How many emails' headers were looked at. */
  read: number;
  /** The days looked back. */
  days: number;
  error: string | null;
  finishedAt: number | null;
}

/** At most this many purchase emails' headers are looked at (the newest), and this many stores listed. */
const MAX_STORE_HEADERS = 3000;
const MAX_STORES = 60;

/** A price found for a copy by Look up prices in my email, kept until it's used, turned down, or the copy has a price. */
export interface StoredFound extends FoundPrice {
  copyId: number;
  at: string;
}

/** A game on the way (GET /api/v1/coming). */
/** What an item bought is (D184): see OrderService.classify. */
export type ItemKind =
  | { kind: 'game'; game: { platformKey: string; title: string } | null; platformKey: string | null }
  | { kind: 'digital'; platformKey: string | null }
  | { kind: 'hardware'; platformKey: string }
  | { kind: 'other' };

export interface ComingView {
  id: number;
  store: string;
  orderDate: string | null;
  orderNumber: string | null;
  link: string | null;
  listingTitle: string;
  quantity: number;
  currency: string | null;
  itemCents: number | null;
  taxCents: number | null;
  shippingCents: number | null;
  discountCents: number | null;
  /** The whole order's total, as its email said it: what's known when a game's own price isn't. Never shared out. */
  orderCents: number | null;
  /** In the home currency (D173): converted at the order day's rate, or null while that's unknown. */
  paidCents: number | null;
  /** Its value in another currency, as the email gave it, when it's in one. */
  paidInCurrencyCents: number | null;
  /** A lot, a pack or a bundle: several games for one price (D173), to split. */
  several: boolean;
  /** An Amazon order's game its email didn't name (D176): its order page pasted, or a screenshot of it, names it. */
  unknown: boolean;
  /** The lot it was split from. */
  lotOf: number | null;
  readBy: string;
  /** The day it's expected, when the shop said (D179). */
  expectedOn: string | null;
  /** The game it is, when Squirrelcade is sure or the owner said; else null, with the games it may be. */
  platformKey: string | null;
  platform: string | null;
  title: string | null;
  entryId: number | null;
  maybe: { platformKey: string; platform: string; title: string }[];
  status: 'waiting' | 'arrived' | 'dismissed' | 'split';
  createdAt: string;
  /** Another one still on the way that looks like the same purchase (D257): its id, for "Same purchase?"; null when none. */
  sameAs: number | null;
}

/** What Store Mode says of a game on the way. */
export interface OnTheWay {
  id: number;
  store: string;
  orderDate: string | null;
  paidCents: number | null;
}

/** An account signed in to, with its open mailbox. */
interface Opened {
  box: Mailbox;
  account: MailAccountRow;
}

const closeAll = async (boxes: Opened[]) => {
  for (const { box } of boxes) await box.close().catch(() => undefined);
};

export class OrderService {
  private readonly finds = new Map<string, FindJob>();
  private readonly batches = new Map<string, BatchJob>();
  private readonly storeJobs = new Map<string, StoresJob>();

  constructor(
    private readonly d: {
      db: Db;
      settings: SettingsService;
      mail: MailImportService;
      collection: CollectionService;
      lookup: LookupService;
      helpers: HelperQueue;
      vision: VisionClient;
      log: Logger;
      notifications: Pick<NotificationService, 'notice'> | null;
      open: MailboxOpener;
      /** For the exchange rates (Frankfurter's); the network's fetch unless a test gives one. */
      ratesFetch?: FetchLike;
    },
  ) {}

  /** Exchange rates kept, by "day|from|to" (a past day's rate doesn't change). */
  private readonly rates = new Map<string, number>();

  /** Frankfurter's last answer (System > Status's light for exchange rates): when, and whether it gave a rate. */
  private ratesSeen: { at: string; ok: boolean } | null = null;

  ratesLast(): { at: string; ok: boolean } | null {
    return this.ratesSeen;
  }

  /** A currency's value in another on a day (D173), from Frankfurter (the European Central Bank's rates); null when it can't be had. */
  private async rateOf(from: string, to: string, day: string): Promise<number | null> {
    if (from === to) return 1;
    const key = `${day}|${from}|${to}`;
    const kept = this.rates.get(key);
    if (kept !== undefined) return kept;
    try {
      const res = await (this.d.ratesFetch ?? fetch)(`https://api.frankfurter.app/${day}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { signal: AbortSignal.timeout(10_000) });
      const rate = res.ok ? ((await res.json()) as { rates?: Record<string, unknown> }).rates?.[to] : null;
      const ok = typeof rate === 'number' && rate > 0;
      this.ratesSeen = { at: new Date().toISOString(), ok };
      if (!ok) return null;
      this.rates.set(key, rate);
      return rate;
    } catch {
      this.ratesSeen = { at: new Date().toISOString(), ok: false };
      return null;
    }
  }

  /** The games on the way in another currency get their rate, where it's still missing (each look tries again). */
  private async fillRates(): Promise<void> {
    if (!this.d.settings.get('orders.exchangeRates')) return;
    const home = this.d.settings.get('general.currency');
    const rows = this.d.db.select().from(comingItems).where(and(eq(comingItems.status, 'waiting'), isNull(comingItems.rate))).all();
    for (const r of rows) {
      if (!r.currency || r.currency === home) continue;
      const rate = await this.rateOf(r.currency, home, r.orderDate ?? r.createdAt.slice(0, 10));
      if (rate !== null) this.d.db.update(comingItems).set({ rate }).where(eq(comingItems.id, r.id)).run();
    }
  }

  /** New or used, best guess: the listing's words, then the shops listed in Settings. */
  private guessAs(store: string, listing: string, stated?: BoughtAs): BoughtAs {
    return stated ?? guessBoughtAs(store, listing, { new: this.d.settings.get('orders.newShops'), used: this.d.settings.get('orders.usedShops') });
  }

  findOn(): boolean {
    return this.d.settings.get('orders.find') === true;
  }

  watchOn(): boolean {
    return this.d.settings.get('orders.watch') === true;
  }

  /** On the way's page is shown (D195): its own switch, with or without the purchase emails read. */
  pageOn(): boolean {
    return this.d.settings.get('orders.page') === true;
  }

  /** Whether emails go to the AI model: Settings > Email says so, and a model is set up. */
  private aiReady(): boolean {
    return this.d.settings.get('orders.reader') === 'ai' && this.d.vision.ready();
  }

  status() {
    const { accounts, problem } = this.d.mail.accounts.readers(this.d.settings.get('orders.watchAccounts'));
    const waiting = this.d.db.select({ id: comingItems.id }).from(comingItems).where(eq(comingItems.status, 'waiting')).all().length;
    return {
      find: this.findOn(),
      watch: this.watchOn(),
      accounts: accounts.map((a) => ({ name: a.name, address: a.address })),
      problem,
      reader: this.aiReady() ? 'ai' : 'plain',
      lastWatch: this.readState<{ at: string; ok: boolean; message: string }>(LAST_KEY),
      waiting,
    };
  }

  // Price paid from your order emails.

  /** Starts looking for a copy's order in the mailbox; the job says what it found. */
  startFind(copyId: number): FindJob {
    this.sweep();
    const copy = this.copyOf(copyId);
    if (!copy) throw new CopyError("That copy isn't in your collection.");
    const job: FindJob = { id: randomUUID(), state: 'reading', found: [], read: 0, message: null, error: null, finishedAt: null };
    this.finds.set(job.id, job);
    void (async () => {
      let boxes: Opened[] = [];
      try {
        boxes = await this.openBoxes(this.d.settings.get('orders.findAccounts'));
        const { found, read } = await this.findAll(boxes, copy);
        job.found = found;
        job.read = read;
        job.message = found.length > 0 ? null : read > 0 ? `${read === 1 ? 'One email names' : `${read} emails name`} ${copy.title}, but none reads as its order.` : `No order or receipt email from the last ${this.d.settings.get('orders.lookBackDays')} days names ${copy.title}.`;
        job.state = 'done';
        this.d.log.info({ context: 'orders' }, `Price lookup: ${read} emails read, ${found.length} orders found`);
      } catch (err) {
        job.state = 'failed';
        job.error = err instanceof Error ? err.message : String(err);
      } finally {
        await closeAll(boxes);
        job.finishedAt = Date.now();
      }
    })();
    return job;
  }

  find(id: string): FindJob | undefined {
    this.sweep();
    return this.finds.get(id);
  }

  /**
   * Look up prices in my email (Collection > Improve): the copies still missing a price (none paid and no estimate),
   * newest added first, on a console or added here if asked, up to Settings > Email's limit, one after another in one
   * visit to the mailbox. What's found is kept for each copy until it's used or turned down.
   */
  startBatch(filter: { platform?: string; added?: string; recentDays?: number }): BatchJob {
    this.sweep();
    const running = [...this.batches.values()].find((b) => b.state === 'reading');
    if (running) return running;
    const list = this.missingPrice(filter);
    const job: BatchJob = { id: randomUUID(), state: 'reading', total: list.length, done: 0, found: 0, error: null, finishedAt: null };
    this.batches.set(job.id, job);
    void (async () => {
      let boxes: Opened[] = [];
      let read = 0;
      try {
        if (list.length > 0) boxes = await this.openBoxes(this.d.settings.get('orders.findAccounts'));
        for (const copy of list) {
          const { found, read: n } = await this.findAll(boxes, copy);
          read += n;
          job.done++;
          // The best one with a price (they come first): a price to use or turn down.
          const best = found.find((f) => f.paidCents !== null);
          if (best) {
            job.found++;
            this.keepFound({ ...best, copyId: copy.id, at: new Date().toISOString() });
          }
        }
        job.state = 'done';
        this.d.log.info({ context: 'orders' }, `Price lookups: ${list.length} copies, ${read} emails read, ${job.found} prices found`);
      } catch (err) {
        job.state = 'failed';
        job.error = err instanceof Error ? err.message : String(err);
      } finally {
        await closeAll(boxes);
        job.finishedAt = Date.now();
      }
    })();
    return job;
  }

  batch(id: string): BatchJob | undefined {
    this.sweep();
    return this.batches.get(id);
  }

  /**
   * Find my stores (Settings > Email, under "Purchase emails from"): the stores the owner buys from, from the senders of
   * the mailbox's purchase emails within "Look at order emails from the last" (a subject On the way's rules take as a
   * purchase). Only the headers are read, never an email whole, and nothing is kept: the list is for the owner to pick from.
   */
  startStores(): StoresJob {
    this.sweep();
    const running = [...this.storeJobs.values()].find((j) => j.state === 'reading');
    if (running) return running;
    const s = this.d.settings;
    const days = s.get('orders.lookBackDays');
    const job: StoresJob = { id: randomUUID(), state: 'reading', stores: [], read: 0, days, error: null, finishedAt: null };
    this.storeJobs.set(job.id, job);
    void (async () => {
      let boxes: Opened[] = [];
      try {
        boxes = await this.openBoxes(s.get('orders.watchAccounts'));
        const yes = s.get('orders.watchSubjects');
        const no = s.get('orders.watchNotSubjects');
        const since = new Date(Date.now() - days * 86_400_000);
        const headers: MailHeader[] = [];
        for (const { box } of boxes) {
          if (!box.headers) continue;
          headers.push(...(await box.headers({ since, ...(box.gmail ? { gmail: gmailPurchaseSearch(yes, days) } : {}), subjects: yes, limit: MAX_STORE_HEADERS })));
        }
        if (!boxes.some((b) => b.box.headers)) throw new Error("These mailboxes can't be searched for stores.");
        job.read = headers.length;
        job.stores = storesSeen(headers, yes, no).slice(0, MAX_STORES);
        job.state = 'done';
        this.d.log.info({ context: 'orders' }, `Find my stores: ${headers.length} emails' headers, ${job.stores.length} stores`);
      } catch (err) {
        job.state = 'failed';
        job.error = err instanceof Error ? err.message : String(err);
      } finally {
        await closeAll(boxes);
        job.finishedAt = Date.now();
      }
    })();
    return job;
  }

  storesJob(id: string): StoresJob | undefined {
    this.sweep();
    return this.storeJobs.get(id);
  }

  /** The prices kept for copies that still miss one (a copy given a price or an estimate since, or gone, drops out). */
  found(): StoredFound[] {
    const kept = this.readState<StoredFound[]>(FOUND_KEY) ?? [];
    if (kept.length === 0) return [];
    const still = new Set(this.missingPrice({}, Number.MAX_SAFE_INTEGER).map((c) => c.id));
    return kept.filter((f) => still.has(f.copyId));
  }

  /** A kept price used or turned down: it's forgotten. */
  forgetFound(copyId: number): void {
    const kept = this.readState<StoredFound[]>(FOUND_KEY) ?? [];
    this.writeState(FOUND_KEY, kept.filter((f) => f.copyId !== copyId));
  }

  private keepFound(f: StoredFound): void {
    const kept = (this.readState<StoredFound[]>(FOUND_KEY) ?? []).filter((x) => x.copyId !== f.copyId);
    this.writeState(FOUND_KEY, [f, ...kept].slice(0, KEEP_FOUND));
  }

  /** The copies missing a price paid: none, or 0, and no estimate of the owner's; newest added first. */
  private missingPrice(filter: { platform?: string; added?: string; recentDays?: number }, limit = this.d.settings.get('orders.batchMax')) {
    return this.d.db
      .select({ id: copies.id, title: copies.title, platformKey: platforms.key, datePurchased: copies.datePurchased, addedAt: copies.addedAt })
      .from(copies)
      .leftJoin(platforms, eq(platforms.id, copies.platformId))
      .where(
        and(
          isNull(copies.goneAt),
          or(isNull(copies.costCents), lte(copies.costCents, 0)),
          isNull(copies.estimatedCents),
          ...(filter.platform ? [eq(platforms.key, filter.platform)] : []),
          ...(filter.added === 'here' ? [eq(copies.source, 'squirrelcade')] : []),
          // The haul: the copies added lately (Stash > Recently added's days).
          ...(filter.recentDays ? [gte(copies.addedAt, new Date(Date.now() - filter.recentDays * 86_400_000).toISOString())] : []),
        ),
      )
      .orderBy(desc(copies.addedAt), desc(copies.id))
      .limit(limit)
      .all();
  }

  private copyOf(id: number) {
    return (
      this.d.db
        .select({ id: copies.id, title: copies.title, platformKey: platforms.key, datePurchased: copies.datePurchased, addedAt: copies.addedAt })
        .from(copies)
        .leftJoin(platforms, eq(platforms.id, copies.platformId))
        .where(and(eq(copies.id, id), isNull(copies.goneAt)))
        .get() ?? null
    );
  }

  /**
   * Signs in to the accounts a part reads (its choice on its own settings page; empty: all), or says what's missing. An
   * account that can't be signed in to is noted on the status board and left out while another works.
   */
  private async openBoxes(choice: readonly string[]): Promise<Opened[]> {
    const accounts = this.d.mail.accounts;
    const { accounts: readable, skipped, problem } = accounts.readers(choice);
    for (const sk of skipped) accounts.record(sk.account.id, 'read', false, sk.problem);
    if (readable.length === 0) throw new Error(problem!);
    const out: Opened[] = [];
    const failed: string[] = [];
    for (const account of readable) {
      try {
        out.push({ box: await this.d.open(accounts.imap(account)), account });
        accounts.record(account.id, 'read', true, 'Signed in and read.');
      } catch (err) {
        const message = signInProblem(err);
        accounts.record(account.id, 'read', false, message);
        failed.push(readable.length > 1 ? `${account.name}: ${message}` : message);
      }
    }
    if (out.length === 0) throw new Error(failed.join(' '));
    return out;
  }

  /** One copy's orders in every account opened: the answers together, in the order a single mailbox's are. */
  private async findAll(boxes: Opened[], copy: { title: string; platformKey: string | null; datePurchased: string | null }): Promise<{ found: FoundPrice[]; read: number }> {
    if (boxes.length === 1) return this.findFor(boxes[0]!.box, copy);
    const found: FoundPrice[] = [];
    let read = 0;
    for (const { box } of boxes) {
      const one = await this.findFor(box, copy);
      read += one.read;
      for (const f of one.found) if (!found.some((x) => x.store === f.store && x.orderNumber === f.orderNumber && x.itemTitle === f.itemTitle && x.date === f.date)) found.push(f);
    }
    const near = (f: FoundPrice) => (copy.datePurchased && f.date ? Math.abs(Date.parse(f.date) - Date.parse(copy.datePurchased)) : -Date.parse(f.date ?? '1970-01-01'));
    found.sort((a, b) => Number(b.paidCents !== null) - Number(a.paidCents !== null) || near(a) - near(b));
    return { found, read };
  }

  /**
   * One copy's orders: the mailbox searched for its title (then its main title, before a subtitle) with an order word,
   * within the days set, the newest few read; each order's item naming the game, with what it cost. The closest to the
   * day it was bought comes first when that's known, else the newest; an item that names another console is left out.
   */
  private async findFor(box: Mailbox, copy: { title: string; platformKey: string | null; datePurchased: string | null }): Promise<{ found: FoundPrice[]; read: number }> {
    const s = this.d.settings;
    const days = s.get('orders.lookBackDays');
    const since = new Date(Date.now() - days * 86_400_000);
    const limit = s.get('orders.maxEmails');
    const words = s.get('orders.words');
    let mails: FoundMail[] = [];
    for (const title of orderSearchTitles(copy.title)) {
      const query = box.gmail
        ? { since, gmail: gmailOrderSearch(title, words, days, MAX_ORDER_BYTES / 1024 / 1024), limit, maxBytes: MAX_ORDER_BYTES }
        : { since, text: title, limit, maxBytes: MAX_ORDER_BYTES };
      mails = (await box.search(query)).mails;
      if (mails.length > 0) break;
    }
    const orders = await this.read(mails, copy.title);
    const counts = s.get('orders.paidCounts') as PaidCounts;
    const found: FoundPrice[] = [];
    for (const order of orders) {
      if (!order) continue;
      const index = orderItemFor(order, copy.title);
      if (index === null) continue;
      const item = order.items[index]!;
      // A Famicom listing is the order of a copy filed on the NES too.
      const named = [productPlatform(item.title), this.consoleNamed(item.title)].filter((key) => key !== null);
      if (named.length > 0 && copy.platformKey && !named.includes(copy.platformKey)) continue;
      const shop = evenShopOf(order.store, s.get('orders.evenShops') as string[]);
      const cost = itemCost(order, index, counts, shop);
      // An order that's on On the way already: that game's price there, so a set split into other than its line says agrees.
      const row = shop === null ? null : this.recordedFor(order, copy.title);
      if (row) cost.paidCents = this.paidInCurrency(row);
      found.push({ store: order.store, date: order.date, orderNumber: order.orderNumber, itemTitle: item.title, quantity: item.quantity, currency: order.currency, ...cost, link: order.link, readBy: order.readBy });
    }
    const near = (f: FoundPrice) => (copy.datePurchased && f.date ? Math.abs(Date.parse(f.date) - Date.parse(copy.datePurchased)) : -Date.parse(f.date ?? '1970-01-01'));
    found.sort((a, b) => Number(b.paidCents !== null) - Number(a.paidCents !== null) || near(a) - near(b));
    return { found, read: mails.length };
  }

  /** The game of an order that's recorded on On the way (arrived or not) that best names a title; a set split up is its games. */
  private recordedFor(order: FoundOrder, title: string): typeof comingItems.$inferSelect | null {
    if (order.orderNumber === null) return null;
    const rows = this.d.db.select().from(comingItems).where(and(eq(comingItems.store, order.store), eq(comingItems.orderNumber, order.orderNumber), ne(comingItems.status, 'split'))).all();
    const index = orderItemFor({ ...order, items: rows.map((r) => ({ title: r.title ?? r.listingTitle, priceCents: r.itemCents, quantity: r.quantity })) }, title);
    return index === null ? null : rows[index]!;
  }

  /**
   * Reads emails into orders: by the AI model, a few to a question, when it's set up (a reading kept, by a hash of the
   * email's Message-ID, so an email is asked about once), and within today's limit; else, or when the model fails, by
   * the plain rules (with `wanted`, the lines naming that game).
   */
  private async read(mails: FoundMail[], wanted?: string): Promise<(FoundOrder | null)[]> {
    const tz = this.d.settings.get('general.timeZone');
    const emails: (OrderEmail & { ref: string })[] = [];
    for (const mail of mails) {
      const parsed = await simpleParser(mail.source);
      const html = typeof parsed.html === 'string' ? parsed.html : '';
      const text = html ? orderText(html) : (parsed.text ?? '');
      // The links' addresses, for the listing's own (eBay's item, Mercari's, an Amazon order).
      const links = [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]!.replace(/&amp;/g, '&')).join('\n');
      emails.push({ ref: refOf(mail.id), subject: mail.subject, from: mail.from, fromName: mail.fromName, day: dayIn(tz, new Date(mail.date)), text, links });
    }
    const out: (FoundOrder | null | undefined)[] = emails.map(() => undefined);
    if (this.aiReady() && emails.length > 0) {
      const cache = new Map((this.readState<{ ref: string; order: FoundOrder | null; at: string }[]>(READ_KEY) ?? []).map((r) => [r.ref, r]));
      const ask: number[] = [];
      emails.forEach((e, i) => {
        const kept = cache.get(e.ref);
        // Amazon's order email names departments, never an item: the model isn't asked what it bought (D241).
        if (isAmazonOrderEmail(e)) return;
        if (kept) out[i] = kept.order;
        else ask.push(i);
      });
      for (let at = 0; at < ask.length; ) {
        const room = Math.min(AI_BATCH, this.aiLeft());
        if (room <= 0) break;
        const some = ask.slice(at, at + room);
        at += some.length;
        const batch = some.map((i) => emails[i]!);
        try {
          this.aiUsed(batch.length);
          const answer = await this.askModel(orderPrompt(batch.map((e) => ({ subject: e.subject, from: e.fromName ? `${e.fromName} (${e.from.split('@').pop()})` : (e.from.split('@').pop() ?? ''), day: e.day, text: orderTextForModel(e.text) }))));
          const read = ordersFromAnswer(answer, batch.map((e) => ({ from: e.from, fromName: e.fromName, day: e.day, text: `${e.text}\n${e.links ?? ''}` })));
          some.forEach((i, k) => {
            out[i] = read[k] ?? null;
            cache.set(emails[i]!.ref, { ref: emails[i]!.ref, order: out[i]!, at: new Date().toISOString() });
          });
        } catch (err) {
          // Squirrelcade's own reader reads these instead; the model is asked about them another time.
          // What went wrong in a word: a helper's error can carry its last output, which may quote an email.
          const what = err instanceof HelperError ? 'the helper failed or is away' : err instanceof Error && /refused \(\d+\)/.test(err.message) ? (/refused \(\d+\)/.exec(err.message)![0]) : 'no answer';
          this.d.log.warn({ context: 'orders' }, `The AI model couldn't read ${batch.length} order ${batch.length === 1 ? 'email' : 'emails'} (${what}), so Squirrelcade's own reader did`);
          break;
        }
      }
      this.writeState(READ_KEY, [...cache.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, KEEP_READ));
    }
    return emails.map((e, i) => {
      // Amazon's order email names departments, not items (D176): its video games wait, unnamed, under its order;
      // one with no video game has nothing to list (D241: a model read "Electronics" and "Automotive" as its items).
      if (isAmazonOrderEmail(e)) return readAmazonOrder(e);
      const o = out[i];
      if (o === undefined) return readOrderEmail(e, wanted);
      // A model's reading that doesn't have the game asked for: the plain rules may still find its line.
      if (wanted && (o === null || orderItemFor(o, wanted) === null)) return readOrderEmail(e, wanted) ?? o;
      return o && withEmailOffer(o, e);
    });
  }

  /** The model's answer, as JSON: the owner's helper (sent as a turn of Talk is, a prompt and its schema), or the service. */
  private async askModel(prompt: string): Promise<unknown> {
    if (this.d.settings.get('sources.visionApi') === 'helper') {
      const a = await this.d.helpers.ask('talk', { prompt, schema: ORDER_SCHEMA, purpose: 'orders' });
      if (a.answer && typeof a.answer === 'object') return a.answer;
      const parsed = typeof a.text === 'string' ? answerOf(a.text) : null;
      if (!parsed) throw new HelperError("The helper's answer wasn't JSON.");
      return parsed;
    }
    const text = await this.d.vision.chat(prompt, this.d.settings.get('sources.talkModel') || null);
    const parsed = answerOf(text);
    if (!parsed) throw new Error("The AI model's answer wasn't JSON.");
    return parsed;
  }

  /** Emails the model may still read today (Settings > Email; 0 sets no limit). */
  private aiLeft(): number {
    const limit = this.d.settings.get('orders.aiDailyEmails');
    if (limit === 0) return Number.MAX_SAFE_INTEGER;
    const used = this.readState<{ day: string; used: number }>(AI_DAY_KEY);
    const today = dayIn(this.d.settings.get('general.timeZone'));
    return Math.max(0, limit - (used?.day === today ? used.used : 0));
  }

  private aiUsed(n: number): void {
    const today = dayIn(this.d.settings.get('general.timeZone'));
    const used = this.readState<{ day: string; used: number }>(AI_DAY_KEY);
    this.writeState(AI_DAY_KEY, { day: today, used: (used?.day === today ? used.used : 0) + n });
  }

  // On the way.

  /**
   * The task: purchase emails from the senders Settings > Email lists (eBay and Mercari unless changed), since the last
   * look (the first goes back the days set), each read once; each item becomes a game on the way, matched to the game
   * it is when Squirrelcade is sure. A message for the new ones, if asked. What happened, in a line.
   */
  async watch(): Promise<string> {
    if (!this.watchOn()) return 'On the way is off (Settings > Collection > On the way).';
    const s = this.d.settings;
    const last = this.readState<{ at: string; ok: boolean; message: string }>(LAST_KEY);
    const since = new Date(last?.ok ? Date.parse(last.at) - 2 * 86_400_000 : Date.now() - s.get('orders.watchFirstDays') * 86_400_000);
    let boxes: Opened[];
    try {
      boxes = await this.openBoxes(s.get('orders.watchAccounts'));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.saveWatch(false, message);
      throw new Error(message);
    }
    const seen = new Set(this.readState<string[]>(SEEN_KEY) ?? []);
    const fresh: FoundMail[] = [];
    try {
      const purchase = (subject: string) => purchaseSubject(subject, s.get('orders.watchSubjects'), s.get('orders.watchNotSubjects'));
      for (const { box } of boxes) for (const sender of s.get('orders.watchSenders')) {
        const want = sender.trim().toLowerCase().replace(/^@/, '');
        if (!want) continue;
        // Only the purchase emails are fetched whole: the subjects of the newest few hundred are looked at first.
        const { mails } = await box.search({ since, from: [want], limit: 50, maxBytes: MAX_ORDER_BYTES, subject: purchase });
        for (const m of mails) {
          const ref = refOf(m.id);
          if (seen.has(ref) || fresh.some((f) => f.id === m.id)) continue;
          // The server's search is loose (a word anywhere in From): the sender is checked again, as an address or its
          // domain ("ebay.com" is ebay@ebay.com or one at reply.ebay.com, never one at notebay.com).
          const from = m.from.toLowerCase();
          if (!(from === want || from.endsWith(`@${want}`) || from.endsWith(`.${want}`))) continue;
          if (!purchase(m.subject)) continue;
          if (!s.get('orders.amazonEmails') && fromAmazon(m.from)) continue;
          fresh.push(m);
        }
      }
    } catch (err) {
      await closeAll(boxes);
      const message = signInProblem(err);
      this.saveWatch(false, message);
      throw new Error(message);
    }
    await closeAll(boxes);
    const orders = await this.read(fresh);
    const added: ComingView[] = [];
    fresh.forEach((mail, i) => {
      const order = orders[i];
      if (order) added.push(...this.addComing(refOf(mail.id), order, { whole: true, mail: true, games: s.get('orders.onlyGames') }));
    });
    this.writeState(SEEN_KEY, [...fresh.map((m) => refOf(m.id)), ...seen].slice(0, KEEP_SEEN));
    await this.fillRates();
    this.d.log.info({ context: 'orders' }, `On the way: ${fresh.length} purchase emails read, ${added.length} new`);
    if (added.length > 0 && s.get('orders.watchNotify')) {
      const names = added.map((a) => `${a.title ?? a.listingTitle} (${a.store})`);
      await this.d.notifications?.notice(
        added.length === 1 ? `on the way: ${added[0]!.title ?? added[0]!.listingTitle}` : `${added.length} games on the way`,
        `Squirrelcade found ${added.length === 1 ? 'a purchase' : 'purchases'} in your email: ${names.join(', ')}. ${added.length === 1 ? 'It waits' : 'They wait'} on On the way until ${added.length === 1 ? 'it arrives' : 'they arrive'}.`,
        '/coming',
      );
    }
    // Counts only: the line goes to the log and the task's history (the games are on On the way).
    const message = added.length > 0 ? `${added.length} new on the way (${fresh.length} purchase ${fresh.length === 1 ? 'email' : 'emails'} read).` : fresh.length > 0 ? `Nothing new on the way (${fresh.length} purchase ${fresh.length === 1 ? 'email' : 'emails'} read).` : 'Nothing new on the way.';
    this.saveWatch(true, message);
    return message;
  }

  /** An order's items put on the way (each once, by ref and place), as an email's are: for other sources (D178). */
  putOnTheWay(ref: string, order: FoundOrder): ComingView[] {
    return this.addComing(ref, order);
  }

  /**
   * A game bought, said by an app through the connector (D179: record_on_the_way): on the way as an email's would be,
   * once by its order number and item id (the ASIN or the shop's own). Already waiting on that order (an email's or a
   * CSV's), it's the same one: an Amazon game its email didn't name is named, nothing is added.
   */
  recordOnTheWay(r: { title: string; platform?: string; store: string; orderDate?: string; priceCents?: number; currency?: string; orderNumber?: string; itemId?: string; expectedOn?: string; link?: string }): { status: 'added' | 'named' | 'known' | 'not_a_game' | 'digital_code'; item: ComingView | null } {
    const orderNumber = r.orderNumber?.trim() || null;
    const itemId = r.itemId?.trim() || null;
    const ref = `connector:${orderNumber ?? ''}|${itemId ?? normalizeTitle(r.title)}`;
    const listing = (r.platform ? `${r.title} - ${r.platform}` : r.title).slice(0, 200);
    const now = new Date().toISOString();
    const expected = r.expectedOn ? { expectedOn: r.expectedOn } : {};
    const mine = this.d.db.select().from(comingItems).where(eq(comingItems.mailRef, ref)).get();
    if (mine) {
      if (r.expectedOn) this.d.db.update(comingItems).set({ ...expected, updatedAt: now }).where(eq(comingItems.id, mine.id)).run();
      return { status: 'known', item: this.view({ ...mine, ...expected }) };
    }
    // Any item may be sent (D184): only a game goes on the way; a console game bought as a code is left out unless
    // Settings > Email counts them.
    const kind = this.classify(listing, { orderDate: r.orderDate ?? null, coming: Boolean(r.expectedOn) });
    if (kind.kind === 'digital') return { status: 'digital_code', item: null };
    if (kind.kind !== 'game') return { status: 'not_a_game', item: null };
    const game = kind.game;
    const rowKey = orderNumber && itemId ? `${orderNumber}|${itemId}` : null;
    if (orderNumber) {
      const same = this.d.db.select().from(comingItems).where(and(eq(comingItems.orderNumber, orderNumber), eq(comingItems.status, 'waiting'))).all();
      // The same item: one with this item id, or one with none (a pasted page, an email: D186) that's the same game or
      // title, an Amazon game its email didn't name, or the order's only one waiting whose game isn't known.
      const idOf = (ref: string) => (/^(?:connector|sheet):/.test(ref) ? ref.slice(ref.indexOf('|') + 1) : null);
      const mayBe = same.filter((x) => idOf(x.mailRef) === null || idOf(x.mailRef) === itemId);
      const titleKey = (t: string) => matchKey(baseTitle(t.replace(/[\u2122\u00ae\u00a9]/g, '').replace(/\s+-\s+[^-]+$/, '')));
      const twin =
        mayBe.find((x) => game && x.platformKey === game.platformKey && x.title === game.title) ??
        mayBe.find((x) => isAmazonUnknown(x.listingTitle)) ??
        mayBe.find((x) => titleKey(x.title ?? x.listingTitle) === titleKey(game?.title ?? r.title)) ??
        (same.length === 1 && mayBe.length === 1 && !mayBe[0]!.title ? mayBe[0] : undefined);
      if (twin) {
        const unnamed = isAmazonUnknown(twin.listingTitle);
        // The game as this says it (its console named: the Switch 2's, not the N64's a bare title matched).
        const better = !unnamed && game && (twin.platformKey !== game.platformKey || twin.title !== game.title) ? { platformKey: game.platformKey, title: game.title } : {};
        const set = { ...expected, ...better, ...(unnamed ? { listingTitle: listing, boughtAs: this.guessAs(twin.store, listing), platformKey: game?.platformKey ?? null, title: game?.title ?? null } : {}), ...(twin.itemCents === null && r.priceCents !== undefined ? { itemCents: r.priceCents } : {}), updatedAt: now };
        this.d.db.update(comingItems).set(set).where(eq(comingItems.id, twin.id)).run();
        if (rowKey) this.d.db.insert(purchaseRows).values({ key: rowKey, kind: 'coming', copyId: null, appliedAt: now }).onConflictDoNothing().run();
        return { status: unnamed ? 'named' : 'known', item: this.view({ ...twin, ...set }) };
      }
    }
    // Brought in once: a purchases CSV's row for it isn't put on the way again.
    if (rowKey && this.d.db.select().from(purchaseRows).where(eq(purchaseRows.key, rowKey)).get()) {
      const earlier = this.d.db.select().from(comingItems).where(eq(comingItems.mailRef, `sheet:${rowKey}`)).get();
      if (earlier) return { status: 'known', item: this.view(earlier) };
    }
    // There already some other way (D236): arrived or dismissed on that order, said before in other words, or, with no
    // order number to go by, the same game from that store within days. It's known; what this adds fills what's missing.
    const there = this.already(ref, { store: r.store, orderNumber, date: r.orderDate ?? null }, { listing, game, itemId });
    if (there) {
      this.complete(there, { itemCents: r.priceCents ?? null, taxCents: null, shippingCents: null, discountCents: null, orderCents: null, currency: r.currency ?? null, link: r.link ?? null, orderNumber, orderDate: r.orderDate ?? null, expectedOn: r.expectedOn ?? null, game }, now);
      if (rowKey) this.d.db.insert(purchaseRows).values({ key: rowKey, kind: 'coming', copyId: null, appliedAt: now }).onConflictDoNothing().run();
      return { status: 'known', item: this.view(this.d.db.select().from(comingItems).where(eq(comingItems.id, there.id)).get() ?? there) };
    }
    this.addComing(ref, {
      store: r.store,
      date: r.orderDate ?? null,
      orderNumber,
      currency: r.currency ?? this.d.settings.get('general.currency'),
      items: [{ title: listing, priceCents: r.priceCents ?? null, quantity: 1 }],
      taxCents: null,
      shippingCents: null,
      discountCents: null,
      totalCents: null,
      link: r.link ?? (orderNumber && /^\d{3}-\d{7}-\d{7}$/.test(orderNumber) ? `https://www.amazon.com/your-orders/order-details?orderID=${orderNumber}` : null),
      readBy: 'ai',
    }, { checked: true });
    const row = this.d.db.select().from(comingItems).where(eq(comingItems.mailRef, ref)).get()!;
    // A console said that the title's words didn't settle: the owner then picks the game on it.
    const platformKey = row.platformKey ?? game?.platformKey ?? kind.platformKey ?? (r.platform ? findPlatforms(r.platform, this.d.db.select({ key: platforms.key, name: platforms.name }).from(platforms).all())[0]?.key ?? null : null);
    const set = { ...expected, platformKey, updatedAt: now };
    this.d.db.update(comingItems).set(set).where(eq(comingItems.id, row.id)).run();
    if (rowKey) this.d.db.insert(purchaseRows).values({ key: rowKey, kind: 'coming', copyId: null, appliedAt: now }).onConflictDoNothing().run();
    return { status: 'added', item: this.view({ ...row, ...set }) };
  }

  /**
   * An order's items as games on the way; the new ones. Each once: an email's item is never added twice, and an item
   * another source put there already (D236: Claude's connector, then the order's email) isn't added again: what this
   * one knows fills what's missing on it. `whole`: the order is all here (an email, a pasted page), not a row of it.
   * `checked`: the caller looked for it already. `not`: rows this order takes the place of, never taken for its items.
   * `games`: only its games (D241): what an email or a page has that isn't one is left out.
   * `mail`: it's from the watched mailbox. A shop's later email about an order can list its free items when the first
   * one was read without them; those aren't added on their own to an order an email has already listed.
   */
  private addComing(ref: string, order: FoundOrder, opts: { whole?: boolean; checked?: boolean; not?: Set<number>; games?: boolean; mail?: boolean } = {}): ComingView[] {
    const now = new Date().toISOString();
    const out: ComingView[] = [];
    // Each keeps its place in the order (a row is its email's item by that place), listed or not.
    const listed = order.items.map((item) => opts.games !== true || this.aGame(item, order.date));
    const one = listed.filter(Boolean).length === 1;
    // Two of a game on one order are two: each row there stands for one of this order's items.
    const taken = new Set<number>(opts.not ?? []);
    const listedBefore = opts.mail === true && this.listedByEmail(ref, order);
    // What was paid for a multi-buy offer goes evenly over its games, on the rows added here only. A shop priced evenly has its own rule.
    const offer = evenShopOf(order.store, this.d.settings.get('orders.evenShops') as string[]) ? null : offerCosts(order);
    order.items.forEach((item, index) => {
      const known = this.d.db.select({ id: comingItems.id }).from(comingItems).where(and(eq(comingItems.mailRef, ref), eq(comingItems.itemIndex, index))).get();
      if (known || !listed[index]) return;
      // Each share for one copy: the price paid is worked out from them as Settings > Email counts it, then.
      const cost = itemCost(order, index, 'all');
      const game = isAmazonUnknown(item.title) ? null : this.matchListing(item.title);
      const there = opts.checked
        ? undefined
        : this.already(ref, order, { listing: item.title, game, itemId: itemIdOf({ mailRef: ref, listingTitle: item.title }) }, { whole: opts.whole === true && one, taken });
      if (there) {
        taken.add(there.id);
        this.complete(there, { ...cost, orderCents: order.totalCents, currency: order.currency, link: order.link, orderNumber: order.orderNumber, orderDate: order.date, expectedOn: order.expectedOn ?? null, game }, now);
        return;
      }
      if (item.priceCents === 0 && listedBefore) return;
      const price = offer?.(index) ?? cost;
      const row = this.d.db
        .insert(comingItems)
        .values({
          mailRef: ref,
          itemIndex: index,
          store: order.store,
          orderDate: order.date,
          orderNumber: order.orderNumber,
          link: order.link,
          listingTitle: item.title,
          quantity: item.quantity,
          currency: order.currency,
          itemCents: price.itemCents,
          taxCents: price.taxCents,
          shippingCents: price.shippingCents,
          discountCents: price.discountCents,
          orderCents: order.totalCents,
          readBy: order.readBy,
          expectedOn: order.expectedOn ?? null,
          boughtAs: this.guessAs(order.store, item.title, item.condition),
          platformKey: game?.platformKey ?? null,
          title: game?.title ?? null,
          status: 'waiting',
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();
      out.push(this.view(row));
    });
    return out;
  }

  /** Another email's games are on On the way for this order number (an email's ref is `refOf`'s; other sources have a prefix). */
  private listedByEmail(ref: string, order: FoundOrder): boolean {
    const number = order.orderNumber?.trim();
    if (!number) return false;
    return this.d.db
      .select({ mailRef: comingItems.mailRef })
      .from(comingItems)
      .where(and(eq(comingItems.orderNumber, number), sql`lower(trim(${comingItems.store})) = ${order.store.trim().toLowerCase()}`, ne(comingItems.mailRef, ref)))
      .all()
      .some((r) => /^[0-9a-f]{32}$/.test(r.mailRef));
  }

  /**
   * The game already on On the way that an item from another source is (D236), so one purchase is listed once however
   * many sources say it (its email, Claude's connector, a pasted page, a purchases sheet). The same purchase: the same
   * order number, or, when either source has none, the same store within SAME_PURCHASE_DAYS. Then the same item: the
   * game it's matched to, or its listing's words. On the same order number, also: an Amazon game its email doesn't name
   * is one of that order's; and a whole order of one item is the one game a connector or a sheet put there for it, when
   * either's game isn't known (their words for it differ). Two items with shop ids of their own that differ are never
   * one. Whatever its status: a game that arrived or was dismissed isn't put back. Amazon's history is compared with
   * the other sources only (its rows have no ids to tell two of a game on one order apart).
   */
  private already(
    ref: string,
    order: { store: string; orderNumber: string | null; date: string | null },
    item: { listing: string; game: { platformKey: string; title: string } | null; itemId?: string | null },
    opts: { whole?: boolean; taken?: Set<number> } = {},
  ): ComingRow | undefined {
    const number = order.orderNumber?.trim() || null;
    const store = order.store.trim().toLowerCase();
    const day = (d: string) => Date.parse(d.slice(0, 10));
    const mine = day(order.date ?? new Date().toISOString());
    const near = (r: ComingRow) => Math.abs(day(r.orderDate ?? r.createdAt) - mine) <= SAME_PURCHASE_DAYS * 86_400_000;
    const sameStore = sql`lower(trim(${comingItems.store})) = ${store}`;
    const history = ref.startsWith('amazon-history:');
    const unknown = isAmazonUnknown(item.listing);
    const sameOrder = (r: ComingRow) => number !== null && r.orderNumber === number;
    const rows = this.d.db
      .select()
      .from(comingItems)
      .where(number ? or(eq(comingItems.orderNumber, number), and(isNull(comingItems.orderNumber), sameStore)) : sameStore)
      .orderBy(comingItems.id)
      .all()
      .filter((r) => {
        if (r.mailRef === ref || opts.taken?.has(r.id) || (history && r.mailRef.startsWith('amazon-history:'))) return false;
        if (!sameOrder(r) && !near(r)) return false;
        // An order's game not named yet gives way to its page (fromPage), never to another item's name.
        if (!unknown && isAmazonUnknown(r.listingTitle)) return false;
        const theirs = itemIdOf(r);
        return !(item.itemId && theirs && theirs !== item.itemId);
      })
      // One still waiting first: it's the one that takes what this source adds.
      .sort((a, b) => Number(b.status === 'waiting') - Number(a.status === 'waiting') || a.id - b.id);
    if (unknown) return rows.find(sameOrder);
    const keys = listingKeys(item.listing);
    const onOrder = rows.filter(sameOrder);
    return (
      rows.find((r) => item.game !== null && r.platformKey === item.game.platformKey && r.title === item.game.title) ??
      rows.find((r) => listingKeys(r.listingTitle).some((k) => keys.includes(k))) ??
      (opts.whole && onOrder.length === 1 && /^(?:connector|sheet):/.test(onOrder[0]!.mailRef) && (item.game === null || !onOrder[0]!.title) ? onOrder[0] : undefined)
    );
  }

  /**
   * What another source knows of a game already waiting fills what's missing on it (D236): its price; its tax, shipping
   * and discount when it has none and the price is the same; its order's total; the day it's expected; its order's number, day and link;
   * the game it is. Nothing it has is changed, and one that arrived or was dismissed is left as it is.
   */
  private complete(
    row: ComingRow,
    more: { itemCents: number | null; taxCents: number | null; shippingCents: number | null; discountCents: number | null; orderCents: number | null; currency: string | null; link: string | null; orderNumber: string | null; orderDate: string | null; expectedOn: string | null; game: { platformKey: string; title: string } | null },
    now: string,
  ): void {
    if (row.status !== 'waiting') return;
    const set: Partial<ComingRow> = {};
    const sameCurrency = !row.currency || !more.currency || row.currency === more.currency;
    if (sameCurrency && more.itemCents !== null) {
      if (row.itemCents === null) set.itemCents = more.itemCents;
      if ((row.itemCents ?? more.itemCents) === more.itemCents && row.taxCents === null && row.shippingCents === null && row.discountCents === null) {
        if (more.taxCents !== null) set.taxCents = more.taxCents;
        if (more.shippingCents !== null) set.shippingCents = more.shippingCents;
        if (more.discountCents !== null) set.discountCents = more.discountCents;
      }
      if (!row.currency && more.currency) set.currency = more.currency;
    }
    if (sameCurrency && row.orderCents === null && more.orderCents !== null) {
      set.orderCents = more.orderCents;
      if (!row.currency && more.currency) set.currency = more.currency;
    }
    if (!row.expectedOn && more.expectedOn) set.expectedOn = more.expectedOn;
    if (!row.orderNumber && more.orderNumber) set.orderNumber = more.orderNumber;
    if (!row.orderDate && more.orderDate) set.orderDate = more.orderDate;
    if (!row.link && more.link) set.link = more.link;
    // On the console it's known to be on, if one is.
    if (!row.title && more.game && !isAmazonUnknown(row.listingTitle) && (!row.platformKey || row.platformKey === more.game.platformKey)) {
      set.platformKey = more.game.platformKey;
      set.title = more.game.title;
    }
    if (Object.keys(set).length > 0) this.d.db.update(comingItems).set({ ...set, updatedAt: now }).where(eq(comingItems.id, row.id)).run();
  }

  /**
   * Once (D236): the games listed twice before one purchase was listed once (an order Claude's connector said, then
   * its email) are made one. Each waiting game that another row of its order already is: the earlier one stays and
   * takes what it lacked (its tax and shipping, the day it's expected); the other is put away as a lot that was split
   * is, kept so its email never adds it again, and off every list. One whose twin arrived or was dismissed is put away
   * too. Only for an order with a number. How many were put away.
   */
  sameOnce(): number {
    if (this.readState<{ at: string }>(SAME_ONCE_KEY)) return 0;
    const now = new Date().toISOString();
    const away = new Set<number>();
    const waiting = this.d.db.select().from(comingItems).where(and(eq(comingItems.status, 'waiting'), isNotNull(comingItems.orderNumber))).orderBy(comingItems.id).all();
    const refs = new Map<string, number>();
    for (const r of this.d.db.select({ mailRef: comingItems.mailRef }).from(comingItems).all()) refs.set(r.mailRef, (refs.get(r.mailRef) ?? 0) + 1);
    const facts = (r: ComingRow) => ({ itemCents: r.itemCents, taxCents: r.taxCents, shippingCents: r.shippingCents, discountCents: r.discountCents, orderCents: r.orderCents, currency: r.currency, link: r.link, orderNumber: r.orderNumber, orderDate: r.orderDate, expectedOn: r.expectedOn, game: r.platformKey && r.title ? { platformKey: r.platformKey, title: r.title } : null });
    for (const first of waiting) {
      // Until no other row is the same: an order said three times is still one.
      for (let w = first; !away.has(w.id); ) {
        const whole = !/^(?:connector|sheet|amazon-history):/.test(w.mailRef) && refs.get(w.mailRef) === 1;
        const twin = this.already(w.mailRef, { store: w.store, orderNumber: w.orderNumber, date: w.orderDate ?? w.createdAt }, { listing: w.listingTitle, game: facts(w).game, itemId: itemIdOf(w) }, { whole, taken: away });
        if (!twin) break;
        const [keep, gone] = twin.status === 'waiting' && w.id < twin.id ? [w, twin] : [twin, w];
        this.complete(keep, facts(gone), now);
        this.d.db.update(comingItems).set({ status: 'split', updatedAt: now }).where(eq(comingItems.id, gone.id)).run();
        away.add(gone.id);
        w = keep.id === w.id ? (this.d.db.select().from(comingItems).where(eq(comingItems.id, w.id)).get() ?? w) : w;
      }
    }
    this.writeState(SAME_ONCE_KEY, { at: now, made: away.size });
    if (away.size > 0) this.d.log.info({ context: 'orders' }, `On the way: ${away.size} listed twice made one`);
    return away.size;
  }

  /**
   * Whether an item of an email or a pasted page is a game (D241), so a mouse or a membership bought from a store whose
   * emails are read isn't put on the way. A game Squirrelcade is sure of is one; a console game bought as a code isn't
   * (unless Settings counts them). Else the AI model's word, when it read the email. Else, by its name: one with a
   * console in it, or anything that doesn't say it's a console or an accessory (so a game no catalog has still waits).
   */
  private aGame(item: OrderItem, orderDate: string | null): boolean {
    if (isAmazonUnknown(item.title)) return true;
    const kind = this.classify(item.title, { orderDate });
    if (kind.kind === 'digital') return false;
    if (kind.kind === 'game' && kind.game) return true;
    if (item.game !== undefined) return item.game;
    return kind.kind === 'game' || (kind.kind === 'other' && !isAccessory(item.title) && !isConsoleHardware(item.title));
  }

  /**
   * Once (D241): what was put on the way before only games were (a mouse from eBay, Amazon's departments a model read
   * as items) is dismissed: off On the way, and still under what was dismissed. Only what waits from an email or a
   * pasted page and that nobody named: a row Claude's connector or a sheet put there was a game by their own check.
   * Not while "Only games" is off. How many.
   */
  notGamesOnce(): number {
    if (!this.d.settings.get('orders.onlyGames') || this.readState<{ at: string }>(NOT_GAMES_ONCE_KEY)) return 0;
    const now = new Date().toISOString();
    let off = 0;
    for (const r of this.d.db.select().from(comingItems).where(eq(comingItems.status, 'waiting')).all()) {
      if (/^(?:connector|sheet|amazon-history):/.test(r.mailRef) || r.title || r.platformKey || r.lotOf !== null || isAmazonUnknown(r.listingTitle)) continue;
      // Amazon's emails name no item: a row of one that isn't its unnamed video game is a department's name.
      const department = r.store.trim().toLowerCase() === 'amazon' && !r.mailRef.startsWith('page:');
      const kind = this.classify(r.listingTitle, { orderDate: r.orderDate });
      if (department ? kind.kind === 'game' && kind.platformKey !== null : this.aGame({ title: r.listingTitle, priceCents: null, quantity: 1 }, r.orderDate)) continue;
      this.d.db.update(comingItems).set({ status: 'dismissed', updatedAt: now }).where(eq(comingItems.id, r.id)).run();
      off++;
    }
    this.writeState(NOT_GAMES_ONCE_KEY, { at: now, off });
    if (off > 0) this.d.log.info({ context: 'orders' }, `On the way: ${off} that weren't games taken off`);
    return off;
  }

  /** The game a listing's title is, when Squirrelcade is sure (for other sources, D178). */
  gameOf(listing: string): { platformKey: string; title: string } | null {
    return this.matchListing(listing);
  }

  /**
   * What an item bought is (D184), for the purchases CSV and Claude's connector, which send every item: a game (the one
   * Squirrelcade is sure of, else only its console, or neither, for the owner to say), a console game bought as a code
   * (left out unless Settings > Email counts them), a console, or something else. A sheet's own guess is only a hint.
   */
  classify(item: string, opts: { hint?: 'game' | 'hardware' | 'other'; seller?: string; orderDate?: string | null; coming?: boolean } = {}): ItemKind {
    const platformKey = this.consoleNamed(item);
    if (isDigitalCode(item, opts.seller) && platformKey !== 'pc' && !this.d.settings.get('orders.countDigitalCodes')) return { kind: 'digital', platformKey };
    const game = this.matchListing(item);
    // A pre-order whose name says no console is the release coming out after the order, not the one a catalog has
    // ("The Legend of Zelda: Ocarina of Time", ordered in 2026 for the Switch 2, isn't the N64's).
    if (game && !platformKey && opts.coming && opts.orderDate) {
      const on = this.d.lookup.releasedAfter(game.title, opts.orderDate);
      if (on && on !== game.platformKey) return { kind: 'game', game: { platformKey: on, title: game.title }, platformKey: on };
    }
    if (game) return { kind: 'game', game, platformKey: game.platformKey };
    if (isConsoleHardware(item) || (opts.hint === 'hardware' && !platformKey)) return platformKey ? { kind: 'hardware', platformKey } : { kind: 'other' };
    if (isAccessory(item)) return { kind: 'other' };
    // A console in its name and nothing else it could be: a game ("Stranger of Paradise - PlayStation 5", which a
    // sheet's keyword guess took for hardware).
    if (platformKey) return { kind: 'game', game: null, platformKey };
    if (opts.hint === 'hardware') return { kind: 'other' };
    // No console in its name: a game's title anywhere makes it a game; a pre-order's console is the one IGDB has it
    // coming out on after the order.
    const { results } = this.d.lookup.productMatch(item);
    const best = results[0];
    const titled = best && orderItemScore(item, best.title) >= ITEM_MATCH ? best.title : null;
    if (!titled && opts.hint !== 'game') return { kind: 'other' };
    if (titled && opts.coming && opts.orderDate) {
      const on = this.d.lookup.releasedAfter(titled, opts.orderDate);
      if (on) return { kind: 'game', game: { platformKey: on, title: titled }, platformKey: on };
    }
    return { kind: 'game', game: null, platformKey: null };
  }

  /** The console a listing names. One that says Famicom is on the Famicom when Settings keeps the NES's regions apart, else on the NES. */
  private consoleNamed(listing: string): string | null {
    if (!saysFamicom(listing)) return productPlatform(listing);
    const nes = { key: 'nintendo-entertainment-system', name: 'Nintendo Entertainment System' };
    return consoleFor(nes, 'japan', this.d.settings.get('general.homeRegion'), this.d.settings.get('platforms.regionLocked')).key;
  }

  /** The game a listing's title is, when Squirrelcade is sure: its console named, or one console's game only, and the title's words all there. */
  private matchListing(name: string): { platformKey: string; title: string } | null {
    // A shop's trademark signs aren't part of the title (D186).
    const listing = name.replace(/[™®©]/g, '');
    // A lot or a bundle is several games: the owner says which.
    if (/\b(lot|bundle|bundled)\b|\b\d+\s+games\b/i.test(listing)) return null;
    const { platformKey, results } = this.d.lookup.productMatch(listing);
    if (saysFamicom(listing)) {
      // Its own entry, else the NES's of the same name, filed on the Famicom.
      const key = this.consoleNamed(listing)!;
      const sure = results.filter((r) => orderItemScore(listing, r.title) >= ITEM_MATCH);
      const game = sure.find((r) => r.platformKey === key) ?? sure.find((r) => r.platformKey === 'nintendo-entertainment-system');
      return game ? { platformKey: key, title: game.title } : null;
    }
    const best = results[0];
    if (!best || orderItemScore(listing, best.title) < ITEM_MATCH) return null;
    const consoles = new Set(results.filter((r) => normalizeTitle(r.title) === normalizeTitle(best.title)).map((r) => r.platformKey));
    if (platformKey ? best.platformKey !== platformKey : consoles.size > 1) return null;
    return { platformKey: best.platformKey, title: best.title };
  }

  /** The games on the way (waiting), newest first, and those just arrived or dismissed (the last 30 days) when asked. */
  coming(all = false): ComingView[] {
    const rows = this.d.db.select().from(comingItems).orderBy(desc(comingItems.createdAt), desc(comingItems.id)).all();
    const month = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const same = this.sames(rows.filter((r) => r.status === 'waiting'));
    const shown = rows.filter((r) => r.status === 'waiting' || (all && r.status !== 'split' && (r.updatedAt ?? r.createdAt) >= month));
    return this.d.lookup.namesOnly(() => shown.map((r) => ({ ...this.view(r), sameAs: same.get(r.id) ?? null })));
  }

  /**
   * Which of the games still on the way look like one purchase said twice (D257), each with the other's id: read once
   * over the list in memory, never per row. Only a hint: the owner says "Same purchase" or "No, two copies".
   */
  private sames(waiting: ComingRow[]): Map<number, number> {
    const out = new Map<number, number>();
    if (waiting.length < 2) return out;
    const not = new Set(this.readState<string[]>(NOT_SAME_KEY) ?? []);
    const keys = new Map(waiting.map((r) => [r.id, new Set(listingKeys(r.listingTitle))]));
    for (let i = 0; i < waiting.length; i += 1) {
      const a = waiting[i]!;
      if (out.has(a.id)) continue;
      for (let j = i + 1; j < waiting.length; j += 1) {
        const b = waiting[j]!;
        if (out.has(b.id) || not.has(pairKey(a.id, b.id)) || !samePurchase(a, b, keys.get(a.id)!, keys.get(b.id)!)) continue;
        out.set(a.id, b.id);
        out.set(b.id, a.id);
        break;
      }
    }
    return out;
  }

  /**
   * Two on the way are one (D257: "Same purchase", or picked by hand): the first stays and takes what it lacked from
   * the other (its tax and shipping, its order number, the day it's expected, its game); the other is put away as a
   * lot that was split is, kept so its email never adds it again, and off every list.
   */
  merge(keepId: number, goneId: number): ComingView {
    const get = (id: number) => this.d.db.select().from(comingItems).where(eq(comingItems.id, id)).get();
    const keep = get(keepId);
    const gone = get(goneId);
    if (!keep || !gone || keepId === goneId) throw new CopyError('Pick two different games that are on the way.');
    if (keep.status !== 'waiting' || gone.status !== 'waiting') throw new CopyError('Both have to still be on the way.');
    const now = new Date().toISOString();
    this.d.db.transaction(() => {
      this.complete(keep, factsOf(gone), now);
      this.d.db.update(comingItems).set({ status: 'split', updatedAt: now }).where(eq(comingItems.id, gone.id)).run();
    });
    return this.view(get(keepId)!);
  }

  /** "No, two copies" (D257): the two aren't asked about again. */
  notSame(a: number, b: number): void {
    const said = new Set(this.readState<string[]>(NOT_SAME_KEY) ?? []);
    said.add(pairKey(a, b));
    // The newest few hundred are plenty: a pair is only asked about while both still wait.
    this.writeState(NOT_SAME_KEY, [...said].slice(-500));
  }

  /** Put back (D257): one taken off the list by mistake is on the way again. */
  restore(id: number): boolean {
    return this.d.db.update(comingItems).set({ status: 'waiting', updatedAt: new Date().toISOString() }).where(and(eq(comingItems.id, id), eq(comingItems.status, 'dismissed'))).run().changes > 0;
  }

  /**
   * Once (D257): what's on the way twice with no order number to tell by is made one, only where it's plain: the
   * same store, the same game, the same price, within a few days, read from two places. The rest is left for the
   * owner to answer ("Same purchase?"). How many were put away.
   */
  tidyOnce(): number {
    if (this.readState<{ at: string }>(TIDY_ONCE_KEY)) return 0;
    const now = new Date().toISOString();
    const waiting = this.d.db.select().from(comingItems).where(eq(comingItems.status, 'waiting')).orderBy(comingItems.id).all();
    const away = new Set<number>();
    for (const a of waiting) {
      if (away.has(a.id)) continue;
      for (const b of waiting) {
        if (b.id <= a.id || away.has(b.id) || !plainlySame(a, b)) continue;
        this.complete(this.d.db.select().from(comingItems).where(eq(comingItems.id, a.id)).get() ?? a, factsOf(b), now);
        this.d.db.update(comingItems).set({ status: 'split', updatedAt: now }).where(eq(comingItems.id, b.id)).run();
        away.add(b.id);
      }
    }
    this.writeState(TIDY_ONCE_KEY, { at: now, made: away.size });
    if (away.size > 0) this.d.log.info({ context: 'orders' }, `On the way: ${away.size} said twice made one`);
    return away.size;
  }

  /** One's price paid, as Settings > Email counts it now, in its own currency. */
  private paidInCurrency(r: typeof comingItems.$inferSelect): number | null {
    const counts = this.d.settings.get('orders.paidCounts') as PaidCounts;
    const shop = evenShopOf(r.store, this.d.settings.get('orders.evenShops') as string[]);
    if (shop !== null) return r.lotOf === null ? this.evenPaid(r, shop) : r.itemCents;
    if (r.itemCents === null) return null;
    if (counts === 'item') return r.itemCents;
    if (counts === 'tax') return r.itemCents + (r.taxCents ?? 0);
    return Math.max(0, r.itemCents + (r.taxCents ?? 0) + (r.shippingCents ?? 0) - (r.discountCents ?? 0));
  }

  /**
   * One's even share of its order (Settings > Email, orders.evenShops): the games' price before shipping, tax and
   * discounts, over the games really in it, a free one included. A set on one line that isn't split yet counts as the
   * games it names, or the shop's number (gamesOnLine). Null, for the owner to type, when a price in the order isn't known.
   */
  private evenPaid(r: typeof comingItems.$inferSelect, shop: EvenShop): number | null {
    const order = r.orderNumber === null ? eq(comingItems.mailRef, r.mailRef) : and(eq(comingItems.store, r.store), eq(comingItems.orderNumber, r.orderNumber));
    let base: number | null = 0;
    let games = 0;
    for (const row of this.d.db.select().from(comingItems).where(and(order, isNull(comingItems.lotOf))).all()) {
      // A split lot counts as the games it became; a 'split' row without any was the same item said twice.
      const parts = row.status === 'split' ? this.d.db.select({ id: comingItems.id }).from(comingItems).where(eq(comingItems.lotOf, row.id)).all().length : null;
      if (parts === 0) continue;
      games += parts ?? gamesOnLine(row.listingTitle, row.quantity, shop);
      base = base === null || row.itemCents === null ? null : base + row.itemCents * row.quantity;
    }
    return evenShare(base, games);
  }

  /** Whether one's price is in another currency than the home one. */
  private foreign(r: typeof comingItems.$inferSelect): boolean {
    return r.currency !== null && r.currency !== this.d.settings.get('general.currency');
  }

  /** One's price paid in the home currency (D173): another currency's at the order day's rate, or null without one. */
  private paidOf(r: typeof comingItems.$inferSelect): number | null {
    return this.atHome(r, this.paidInCurrency(r));
  }

  /** An amount in an item's currency, in the home one; null without the order day's rate. */
  private atHome(r: typeof comingItems.$inferSelect, paid: number | null): number | null {
    if (paid === null || !this.foreign(r)) return paid;
    return this.d.settings.get('orders.exchangeRates') && r.rate ? Math.round(paid * r.rate) : null;
  }

  /**
   * Several games, one price (D173): a lot, a pack or a bundle on the way becomes a game of its own for each, in the
   * order given. A game's price is its own when given; the others share what's left of the lot's evenly. The tax, the
   * shipping and the discount are shared evenly. The lot is kept, as split, so its email never adds it again.
   * From a shop whose orders are priced evenly, what's shared is the lot's part of its whole order (evenLot).
   */
  split(id: number, games: { platformKey: string | null; title: string; cents: number | null }[]): ComingView[] {
    const row = this.d.db.select().from(comingItems).where(eq(comingItems.id, id)).get();
    if (!row || row.status !== 'waiting') throw new CopyError("That isn't on the way.");
    if (games.length < 2 || games.length > 40) throw new CopyError('Name two games or more (40 at most).');
    const n = games.length;
    const all = (cents: number | null) => (cents === null ? null : cents * row.quantity);
    const shop = evenShopOf(row.store, this.d.settings.get('orders.evenShops') as string[]);
    const lot = shop === null || row.lotOf !== null ? all(row.itemCents) : this.evenLot(row, n, shop);
    const given = games.reduce((sum, g) => sum + (g.cents ?? 0), 0);
    const rest = splitEvenly(Math.max(0, (lot ?? 0) - given), games.filter((g) => g.cents === null).length);
    const shares = (cents: number | null) => (cents === null ? games.map(() => null) : splitEvenly(cents, n));
    const [tax, shipping, discount] = [shares(all(row.taxCents)), shares(all(row.shippingCents)), shares(all(row.discountCents))];
    const now = new Date().toISOString();
    const made: (typeof comingItems.$inferSelect)[] = [];
    this.d.db.transaction((tx) => {
      let open = 0;
      games.forEach((g, k) => {
        const itemCents = g.cents ?? (lot === null ? null : rest[open++]!);
        const child = tx
          .insert(comingItems)
          .values({
            mailRef: row.mailRef,
            // After its lot's own place, so an email's items stay one each.
            itemIndex: (row.itemIndex + 1) * 1000 + k,
            store: row.store,
            orderDate: row.orderDate,
            orderNumber: row.orderNumber,
            link: row.link,
            listingTitle: g.title.slice(0, 200),
            quantity: 1,
            currency: row.currency,
            itemCents,
            taxCents: tax[k]!,
            shippingCents: shipping[k]!,
            discountCents: discount[k]!,
            orderCents: row.orderCents,
            rate: row.rate,
            lotOf: row.id,
            readBy: row.readBy,
            boughtAs: row.boughtAs ?? this.guessAs(row.store, row.listingTitle),
            platformKey: g.platformKey,
            title: g.platformKey ? g.title.slice(0, 200) : null,
            status: 'waiting',
            createdAt: now,
            updatedAt: now,
          })
          .returning()
          .get();
        made.push(child);
      });
      tx.update(comingItems).set({ status: 'split', updatedAt: now }).where(eq(comingItems.id, row.id)).run();
    });
    return made.map((r) => this.view(r));
  }

  /**
   * What a lot about to become n games has to share, from a shop whose orders are priced evenly: the order's price
   * less what its other games take (evenPaid, counting this lot as its n games), so the order's games add up to it.
   */
  private evenLot(lot: typeof comingItems.$inferSelect, n: number, shop: EvenShop): number | null {
    const order = lot.orderNumber === null ? eq(comingItems.mailRef, lot.mailRef) : and(eq(comingItems.store, lot.store), eq(comingItems.orderNumber, lot.orderNumber));
    let base = 0;
    let games = n;
    let alone = 0;
    let fixed = 0;
    for (const row of this.d.db.select().from(comingItems).where(and(order, isNull(comingItems.lotOf))).all()) {
      const parts = row.status === 'split' ? this.d.db.select({ cents: comingItems.itemCents }).from(comingItems).where(eq(comingItems.lotOf, row.id)).all() : null;
      // The same item said twice, as in evenPaid.
      if (parts?.length === 0) continue;
      if (row.itemCents === null) return null;
      base += row.itemCents * row.quantity;
      if (row.id === lot.id) continue;
      if (parts) {
        games += parts.length;
        // A lot split before keeps the prices its games were given.
        fixed += parts.reduce((sum, p) => sum + (p.cents ?? 0), 0);
      } else {
        const count = gamesOnLine(row.listingTitle, row.quantity, shop);
        const entered = count === 1 ? this.enteredCents(row) : null;
        games += count;
        // A game that arrived before keeps the price it was added with.
        if (entered === null) alone += count;
        else fixed += entered;
      }
    }
    return Math.max(0, base - fixed - alone * (evenShare(base, games) ?? 0));
  }

  /** What the copy of a game that arrived was added at, in its order's currency; null while it has no copy with a price. */
  private enteredCents(row: typeof comingItems.$inferSelect): number | null {
    if (row.status !== 'arrived' || row.copyId === null) return null;
    const cents = this.d.db.select({ cents: copies.costCents }).from(copies).where(eq(copies.id, row.copyId)).get()?.cents ?? null;
    if (cents === null || !this.foreign(row)) return cents;
    return row.rate ? Math.round(cents / row.rate) : null;
  }

  /**
   * An order page's text (D176: copied from the shop's page, or read from a screenshot on the phone): its items on the
   * way, each matched as an email's are. With `into`, it names that game on the way (an Amazon order's game its email
   * didn't name: every one of that order's unnamed games is replaced by the page's). Pasted twice, it's added once.
   */
  fromPage(text: string, into?: number): ComingView[] {
    const today = dayIn(this.d.settings.get('general.timeZone'));
    const row = into !== undefined ? this.d.db.select().from(comingItems).where(eq(comingItems.id, into)).get() : undefined;
    if (into !== undefined && (!row || row.status !== 'waiting')) throw new CopyError("That isn't on the way.");
    const order = readOrderPage(text.slice(0, 200_000), today, row?.store);
    if (!order || order.items.length === 0) throw new CopyError("That doesn't read as an order page: copy the whole page (Ctrl+A, then Ctrl+C), the one with each item's price.");
    if (row) {
      order.orderNumber ??= row.orderNumber;
      if (orderPageDate(text) === null && row.orderDate) order.date = row.orderDate;
    }
    const games = this.d.settings.get('orders.onlyGames');
    // A page with no game on it names nothing: the game it was pasted for keeps waiting.
    if (row && games && !order.items.some((item) => this.aGame(item, order.date))) throw new CopyError("That page has no game on it that Squirrelcade can tell: pick the game by hand instead.");
    const ref = `page:${createHash('sha256').update(row ? `${row.mailRef}|${text}` : text).digest('hex').slice(0, 32)}`;
    const now = new Date().toISOString();
    // The rows the page takes the place of: its items aren't taken for them (D236).
    const replaced = new Set<number>();
    if (row) {
      // The order's unnamed games give way to the page's.
      const unnamed = this.d.db.select().from(comingItems).where(and(eq(comingItems.status, 'waiting'), eq(comingItems.mailRef, row.mailRef))).all().filter((r) => r.id === row.id || isAmazonUnknown(r.listingTitle));
      for (const u of unnamed) {
        this.d.db.update(comingItems).set({ status: 'split', updatedAt: now }).where(eq(comingItems.id, u.id)).run();
        replaced.add(u.id);
      }
    }
    return this.addComing(ref, order, { whole: true, not: replaced, games });
  }

  /**
   * Amazon's order history download (D176: Request your data > Your Orders; its CSV, or the zip it comes in): the games
   * in it, by their names (a console named, and a game Squirrelcade is sure of), each on the way to be checked and
   * added, its price before tax and shipping. A game you have already, on that console, is left out; so is each item
   * read before. What it found, counted.
   */
  async fromAmazonHistory(data: Buffer): Promise<{ items: number; games: number; added: number; have: number; unsure: number }> {
    let text = data.toString('utf8');
    if (isZip(data)) {
      const entry = readZip(data).find((e) => /OrderHistory.*\.csv$/i.test(e.name)) ?? readZip(data).find((e) => /\.csv$/i.test(e.name));
      if (!entry) throw new CopyError("That zip has no order history in it (Retail.OrderHistory.1.csv).");
      text = entry.read().toString('utf8');
    }
    const rows = readAmazonHistory(text);
    if (!rows) throw new CopyError("That isn't Amazon's order history: it's the file Your Orders in Amazon's Request your data (its columns Order ID, Order Date, Product Name...).");
    const counts = { items: rows.length, games: 0, added: 0, have: 0, unsure: 0 };
    for (const [i, r] of rows.entries()) {
      // A long history doesn't hold the server: other requests get their turn every 25 rows.
      if (i % 25 === 24) await new Promise((resolve) => setImmediate(resolve));
      const platformKey = this.consoleNamed(r.productName);
      if (!platformKey) continue;
      counts.games++;
      const game = this.matchListing(r.productName);
      if (game) {
        const mine = this.d.lookup.search(game.title, { platformKey: game.platformKey, exact: true, limit: 1, brief: true, followed: false })[0];
        if (mine && (mine.answer === 'own' || mine.answer === 'own-not-in-catalog')) {
          counts.have++;
          continue;
        }
      } else counts.unsure++;
      const added = this.addComing(`amazon-history:${r.orderId}|${i}`, {
        store: 'Amazon',
        date: r.date,
        orderNumber: r.orderId,
        currency: r.currency,
        items: [{ title: r.productName.slice(0, 200), priceCents: r.unitPriceCents, quantity: r.quantity }],
        taxCents: null,
        shippingCents: null,
        discountCents: null,
        totalCents: null,
        link: `https://www.amazon.com/your-orders/order-details?orderID=${r.orderId}`,
        readBy: 'plain',
      });
      counts.added += added.length;
    }
    await this.fillRates();
    return counts;
  }

  /**
   * The games a lot may be, to start its split (D173): the ones its listing names, each with the game Squirrelcade takes
   * it for on the console the listing names (or anywhere), and the lot's whole price paid. From a shop whose orders are
   * priced evenly, what there is to share depends on how many games it's split into: paidByCount has it for each number
   * split() takes, from 2.
   */
  lotGuesses(id: number): { games: { name: string; platformKey: string | null; platform: string | null; title: string | null }[]; paidCents: number | null; paidByCount: (number | null)[] | null } | null {
    const row = this.d.db.select().from(comingItems).where(eq(comingItems.id, id)).get();
    if (!row) return null;
    const platformKey = productPlatform(row.listingTitle);
    const games = lotGames(row.listingTitle).map((name) => {
      const found = platformKey ? this.d.lookup.search(name, { platformKey, limit: 1, brief: true, followed: false })[0] : this.d.lookup.productMatch(name).results[0];
      return { name, platformKey: found?.platformKey ?? platformKey, platform: found?.platform ?? (platformKey ? this.platformName(platformKey) : null), title: found?.title ?? null };
    });
    const paid = this.paidOf(row);
    const shop = row.lotOf === null ? evenShopOf(row.store, this.d.settings.get('orders.evenShops') as string[]) : null;
    const paidByCount = shop === null ? null : Array.from({ length: 39 }, (_, k) => this.atHome(row, this.evenLot(row, k + 2, shop)));
    return { games, paidCents: paid === null ? null : paid * row.quantity, paidByCount };
  }

  /** One thing on the way. Only the game's name is looked up, so entering a game doesn't wait for the wishlist. */
  private view(r: typeof comingItems.$inferSelect): ComingView {
    return this.d.lookup.namesOnly(() => this.viewOf(r));
  }

  private viewOf(r: typeof comingItems.$inferSelect): ComingView {
    const shop = evenShopOf(r.store, this.d.settings.get('orders.evenShops') as string[]);
    const paid = this.paidOf(r);
    const game = r.platformKey && r.title ? this.d.lookup.search(r.title, { platformKey: r.platformKey, exact: true, limit: 1, brief: true })[0] : undefined;
    const maybe = r.platformKey && r.title ? [] : r.status === 'waiting' && !isAmazonUnknown(r.listingTitle) ? this.d.lookup.productMatch(r.listingTitle).results.slice(0, 5).map((m) => ({ platformKey: m.platformKey, platform: m.platform, title: m.title })) : [];
    return {
      id: r.id,
      store: r.store,
      orderDate: r.orderDate,
      orderNumber: r.orderNumber,
      link: r.link,
      listingTitle: r.listingTitle,
      quantity: r.quantity,
      currency: r.currency,
      itemCents: r.itemCents,
      taxCents: r.taxCents,
      shippingCents: r.shippingCents,
      discountCents: r.discountCents,
      orderCents: r.orderCents,
      paidCents: paid,
      paidInCurrencyCents: this.foreign(r) ? this.paidInCurrency(r) : null,
      several: r.lotOf === null && (severalGames(r.listingTitle) || (shop !== null && gamesOnLine(r.listingTitle, 1, shop) > 1)),
      unknown: isAmazonUnknown(r.listingTitle),
      sameAs: null,
      lotOf: r.lotOf,
      readBy: r.readBy,
      expectedOn: r.expectedOn,
      platformKey: r.platformKey,
      platform: game?.platform ?? (r.platformKey ? this.platformName(r.platformKey) : null),
      title: r.title,
      entryId: game?.entryId ?? null,
      maybe,
      status: r.status as ComingView['status'],
      createdAt: r.createdAt,
    };
  }

  /** A console's name, from its key ("PlayStation 3" for playstation-3). */
  private platformName(key: string): string {
    return this.d.db.select({ name: platforms.name }).from(platforms).where(eq(platforms.key, key)).get()?.name ?? KNOWN_PLATFORMS.find((p) => p.key === key)?.name ?? regionalConsole(key)?.name ?? key;
  }

  /** The owner says which game one is (or that it's none they know: null). */
  setGame(id: number, game: { platformKey: string; title: string } | null): ComingView | null {
    const row = this.d.db.select().from(comingItems).where(eq(comingItems.id, id)).get();
    if (!row) return null;
    const updated = this.d.db
      .update(comingItems)
      .set({ platformKey: game?.platformKey ?? null, title: game?.title ?? null, updatedAt: new Date().toISOString() })
      .where(eq(comingItems.id, id))
      .returning()
      .get();
    return this.view(updated);
  }

  dismiss(id: number): boolean {
    return this.d.db.update(comingItems).set({ status: 'dismissed', updatedAt: new Date().toISOString() }).where(and(eq(comingItems.id, id), eq(comingItems.status, 'waiting'))).run().changes > 0;
  }

  /** Several at once (Clear old ones): each still waiting is dismissed, like Didn't buy this; says how many were. */
  dismissMany(ids: number[]): number {
    const now = new Date().toISOString();
    let n = 0;
    this.d.db.transaction((tx) => {
      for (const id of new Set(ids)) n += tx.update(comingItems).set({ status: 'dismissed', updatedAt: now }).where(and(eq(comingItems.id, id), eq(comingItems.status, 'waiting'))).run().changes;
    });
    return n;
  }

  /**
   * It's here: a copy of its game, with the price paid (as Settings > Email counts it), the day of the order and its store, in
   * its likely condition: sealed when it was bought new, complete when bought used (boughtAs; one read before that was
   * kept is guessed now), else the one a game just bought is given; one of several stays on the way with one fewer. The new copy's id, key and condition.
   * The game may be said with it (one it hadn't matched, or a different one): it's kept on the item too, as setGame does.
   */
  arrived(id: number, game?: { platformKey: string; title: string } | null): { id: number; key: string; platformKey: string; platform: string; title: string; completeness: string } {
    const row = this.d.db.select().from(comingItems).where(eq(comingItems.id, id)).get();
    if (!row || row.status !== 'waiting') throw new CopyError("That isn't on the way.");
    const platformKey = game?.platformKey || row.platformKey;
    const title = game?.title.trim() || row.title;
    if (!platformKey || !title) throw new CopyError('Say which game it is first.');
    const view = this.view(row);
    const as = row.boughtAs ?? this.guessAs(row.store, row.listingTitle);
    const copy = this.d.collection.addCopy({
      platformKey,
      title,
      completeness: as === 'new' ? 'sealed' : as === 'used' ? 'complete' : this.d.settings.get('collection.boughtCondition'),
      costCents: view.paidCents,
      datePurchased: row.orderDate,
      // Cut to what a copy holds, so a long name read from an email never stops a game from arriving.
      store: row.store.slice(0, STORE_MAX),
      conditionGiven: false,
    });
    const now = new Date().toISOString();
    if (row.quantity > 1) {
      this.d.db.transaction((tx) => {
        tx.update(comingItems).set({ quantity: row.quantity - 1, platformKey, title, updatedAt: now }).where(eq(comingItems.id, id)).run();
        // An evenly priced order still counts the one that came (evenPaid), so it's kept as its own row. Its index is below zero, where no line of an email is.
        if (row.lotOf !== null || evenShopOf(row.store, this.d.settings.get('orders.evenShops') as string[]) === null) return;
        const { id: _id, ...facts } = row;
        const lowest = Math.min(0, ...tx.select({ i: comingItems.itemIndex }).from(comingItems).where(eq(comingItems.mailRef, row.mailRef)).all().map((r) => r.i));
        tx.insert(comingItems).values({ ...facts, itemIndex: lowest - 1, quantity: 1, status: 'arrived', copyId: copy.id, platformKey, title, updatedAt: now }).run();
      });
    }
    else this.d.db.update(comingItems).set({ status: 'arrived', copyId: copy.id, platformKey, title, updatedAt: now }).where(eq(comingItems.id, id)).run();
    return { id: copy.id, key: copy.key, platformKey, platform: this.platformName(platformKey), title, completeness: copy.completeness };
  }

  /** Store Mode's index: each game on the way by "platform key|normalized title". */
  index(): Map<string, OnTheWay> {
    const map = new Map<string, OnTheWay>();
    if (!this.pageOn()) return map;
    for (const r of this.d.db.select().from(comingItems).where(eq(comingItems.status, 'waiting')).orderBy(comingItems.createdAt).all()) {
      if (!r.platformKey || !r.title) continue;
      map.set(`${r.platformKey}|${normalizeTitle(r.title)}`, { id: r.id, store: r.store, orderDate: r.orderDate, paidCents: this.paidOf(r) });
    }
    return map;
  }

  private saveWatch(ok: boolean, message: string): void {
    this.writeState(LAST_KEY, { at: new Date().toISOString(), ok, message });
  }

  private sweep(): void {
    const now = Date.now();
    for (const map of [this.finds, this.batches, this.storeJobs] as Map<string, { finishedAt: number | null }>[]) for (const [k, j] of map) if (j.finishedAt !== null && now - j.finishedAt > KEEP_MS) map.delete(k);
  }

  private readState<T>(key: string): T | null {
    const row = this.d.db.select().from(appState).where(eq(appState.key, key)).get();
    if (!row) return null;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return null;
    }
  }

  private writeState(key: string, value: unknown): void {
    const json = JSON.stringify(value);
    this.d.db.insert(appState).values({ key, value: json }).onConflictDoUpdate({ target: appState.key, set: { value: json } }).run();
  }
}

/** Which email a reading came from, without the email: a hash of its Message-ID. */
const refOf = (messageId: string) => createHash('sha256').update(messageId).digest('hex').slice(0, 32);

export function registerOrderRoutes(app: FastifyInstance, orders: OrderService, tasks: { enqueue: (name: string) => boolean }): void {
  const off = (reply: { code: (n: number) => { send: (b: unknown) => unknown } }, what: 'find' | 'watch') =>
    reply.code(409).send({ error: 'off', message: what === 'find' ? 'Turn on "Find what you paid in your order emails" first (Settings > Collection).' : 'Turn on On the way first (Settings > Collection > On the way).' });
  app.get('/api/v1/orders', async () => orders.status());
  app.post('/api/v1/orders/find', async (request, reply) => {
    if (!orders.findOn()) return off(reply, 'find');
    const copyId = (request.body as { copyId?: unknown } | null)?.copyId;
    if (!Number.isInteger(copyId)) return reply.code(400).send({ error: 'invalid', message: 'Send the copyId.' });
    try {
      return orders.startFind(copyId as number);
    } catch (err) {
      if (err instanceof CopyError) return reply.code(404).send({ error: 'not-found', message: err.message });
      throw err;
    }
  });
  app.get('/api/v1/orders/find/:id', async (request, reply) => orders.find((request.params as { id: string }).id) ?? reply.code(404).send({ error: 'not-found', message: 'That lookup is no longer kept.' }));
  app.post('/api/v1/orders/batch', async (request, reply) => {
    if (!orders.findOn()) return off(reply, 'find');
    const b = (request.body ?? {}) as { platform?: unknown; added?: unknown; recentDays?: unknown };
    return orders.startBatch({
      platform: typeof b.platform === 'string' ? b.platform : undefined,
      added: typeof b.added === 'string' ? b.added : undefined,
      recentDays: typeof b.recentDays === 'number' && b.recentDays > 0 && b.recentDays <= 366 ? b.recentDays : undefined,
    });
  });
  app.get('/api/v1/orders/batch/:id', async (request, reply) => orders.batch((request.params as { id: string }).id) ?? reply.code(404).send({ error: 'not-found', message: 'That lookup is no longer kept.' }));
  // Find my stores: the stores of the mailbox's purchase emails, for "Purchase emails from" (owner only: no viewer path).
  app.post('/api/v1/orders/stores', async (_request, reply) => (orders.watchOn() ? orders.startStores() : off(reply, 'watch')));
  app.get('/api/v1/orders/stores/:id', async (request, reply) => orders.storesJob((request.params as { id: string }).id) ?? reply.code(404).send({ error: 'not-found', message: 'That search is no longer kept.' }));
  app.get('/api/v1/orders/found', async () => ({ found: orders.findOn() ? orders.found() : [] }));
  app.delete('/api/v1/orders/found/:copyId', async (request) => {
    orders.forgetFound(Number((request.params as { copyId: string }).copyId));
    return { ok: true };
  });

  app.get('/api/v1/coming', async (request) => ({ on: orders.pageOn(), watch: orders.watchOn(), items: orders.coming((request.query as { all?: string }).all === '1') }));
  app.post('/api/v1/coming/check', async (_request, reply) => {
    if (!orders.watchOn()) return off(reply, 'watch');
    return { queued: tasks.enqueue('orders-watch') };
  });
  app.put('/api/v1/coming/:id', async (request, reply) => {
    const b = (request.body ?? {}) as { platformKey?: unknown; title?: unknown };
    const game = typeof b.platformKey === 'string' && typeof b.title === 'string' && b.title.trim() ? { platformKey: b.platformKey, title: b.title.trim().slice(0, 200) } : null;
    const view = orders.setGame(Number((request.params as { id: string }).id), game);
    return view ?? reply.code(404).send({ error: 'not-found', message: "That isn't on the way." });
  });
  // An order page pasted, or read from a screenshot (D176): its games on the way, or the unnamed game it names.
  app.post('/api/v1/coming/page', async (request, reply) => {
    const b = (request.body ?? {}) as { text?: unknown; into?: unknown };
    if (typeof b.text !== 'string' || !b.text.trim()) return reply.code(400).send({ error: 'invalid', message: 'Paste the order page.' });
    try {
      return reply.code(201).send({ items: orders.fromPage(b.text, typeof b.into === 'number' ? b.into : undefined) });
    } catch (err) {
      if (err instanceof CopyError) return reply.code(400).send({ error: 'invalid', message: err.message });
      throw err;
    }
  });
  // Amazon's order history download (D176), dropped in.
  app.post('/api/v1/coming/amazon-history', async (request, reply) => {
    const file = await request.file();
    if (!file) return reply.code(400).send({ error: 'no-file', message: "Choose Amazon's order history: the zip from Request your data, or the CSV in it." });
    try {
      return await orders.fromAmazonHistory(await file.toBuffer());
    } catch (err) {
      if (err instanceof CopyError) return reply.code(400).send({ error: 'invalid', message: err.message });
      throw err;
    }
  });
  // Several games, one price (D173): what the lot may be, and the lot made a game of its own for each.
  app.get('/api/v1/coming/:id/games', async (request, reply) => orders.lotGuesses(Number((request.params as { id: string }).id)) ?? reply.code(404).send({ error: 'not-found', message: "That isn't on the way." }));
  app.post('/api/v1/coming/:id/split', async (request, reply) => {
    const b = (request.body ?? {}) as { games?: unknown };
    const games = Array.isArray(b.games)
      ? b.games.flatMap((g: unknown) => {
          const x = (g ?? {}) as { platformKey?: unknown; title?: unknown; cents?: unknown };
          if (typeof x.title !== 'string' || !x.title.trim()) return [];
          const cents = typeof x.cents === 'number' && Number.isInteger(x.cents) && x.cents >= 0 ? x.cents : null;
          return [{ platformKey: typeof x.platformKey === 'string' && x.platformKey ? x.platformKey : null, title: x.title.trim(), cents }];
        })
      : [];
    try {
      return reply.code(201).send({ items: orders.split(Number((request.params as { id: string }).id), games) });
    } catch (err) {
      if (err instanceof CopyError) return reply.code(400).send({ error: 'invalid', message: err.message });
      throw err;
    }
  });
  app.post('/api/v1/coming/dismiss', async (request, reply) => {
    const ids = (request.body as { ids?: unknown } | null)?.ids;
    if (!Array.isArray(ids) || ids.length > 5000 || !ids.every((i) => Number.isInteger(i))) return reply.code(400).send({ error: 'bad-request', message: 'Say which ones, by their ids.' });
    return { dismissed: orders.dismissMany(ids as number[]) };
  });
  app.post('/api/v1/coming/:id/dismiss', async (request, reply) => (orders.dismiss(Number((request.params as { id: string }).id)) ? { ok: true } : reply.code(404).send({ error: 'not-found', message: "That isn't on the way." })));
  // One purchase said twice (D257): made one, said to be two, or one taken off by mistake put back
  app.post('/api/v1/coming/:id/merge', async (request, reply) => {
    try {
      return orders.merge(Number((request.params as { id: string }).id), Number(((request.body ?? {}) as { with?: unknown }).with));
    } catch (err) {
      if (err instanceof CopyError) return reply.code(400).send({ error: 'invalid', message: err.message });
      throw err;
    }
  });
  app.post('/api/v1/coming/:id/not-same', async (request) => {
    orders.notSame(Number((request.params as { id: string }).id), Number(((request.body ?? {}) as { with?: unknown }).with));
    return { ok: true };
  });
  app.post('/api/v1/coming/:id/restore', async (request, reply) => (orders.restore(Number((request.params as { id: string }).id)) ? { ok: true } : reply.code(404).send({ error: 'not_found' })));
  app.post('/api/v1/coming/:id/arrived', async (request, reply) => {
    try {
      // Which game it is may come with it (D253): one the item hadn't matched, typed or picked on It's here.
      const b = (request.body ?? {}) as { platformKey?: unknown; title?: unknown };
      const game = typeof b.platformKey === 'string' && b.platformKey && typeof b.title === 'string' && b.title.trim() ? { platformKey: b.platformKey, title: b.title.trim().slice(0, 200) } : null;
      return reply.code(201).send(orders.arrived(Number((request.params as { id: string }).id), game));
    } catch (err) {
      if (err instanceof CopyError) return reply.code(400).send({ error: 'invalid', message: err.message });
      throw err;
    }
  });
}
