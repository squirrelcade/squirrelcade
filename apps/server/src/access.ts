import { settingDefinitions, type SettingKey, type SettingsPageId, type SettingsValues } from '@squirrelcade/core';
import type { FastifyRequest } from 'fastify';
import type { SettingsService } from './settings.js';

/**
 * Who may do what. The owner (the collection's) may do anything; viewers may look at the collection, its value,
 * the consoles' gaps, the wishlist, sets and series, and (settings) the PC library, what the owner played and
 * their copies' details, but change nothing: the
 * server refuses them every other call, whatever the interface shows. The API key and the local network (when
 * Settings > Security lets it skip the sign-in) act as the owner. The Deal check
 * key (the browser extension's) acts as the owner too, but only on the calls listed in DEAL_CHECK_CALLS.
 */
export type Role = 'owner' | 'viewer';

/** The role behind a request, or null when nobody is signed in. */
export function roleOf(request: FastifyRequest): Role | null {
  const auth = request.auth;
  if (!auth) return null;
  return auth.kind === 'session' ? auth.role : 'owner';
}

/** One name for who a request comes from: an account, a key, the home network, or a visitor's address. */
export const requesterOf = (request: FastifyRequest): string => (request.auth?.kind === 'session' ? `u${request.auth.userId}` : (request.auth?.kind ?? request.ip));

export const isViewer = (request: FastifyRequest): boolean => roleOf(request) === 'viewer';

/**
 * What a requester may see of the owner's private details: prices paid, notes, the PC library, RomM links, what
 * they played (status, ratings, the backlog) and their copies' details (where each is kept, tags, photos, loans).
 */
export interface Sees {
  paid: boolean;
  notes: boolean;
  pc: boolean;
  romm: boolean;
  play: boolean;
  details: boolean;
}

const EVERYTHING: Sees = { paid: true, notes: true, pc: true, romm: true, play: true, details: true };

/** What the requester may see: all of it for the owner; for a viewer, what Settings > Security > Viewers shares. */
export function sees(request: FastifyRequest, settings: SettingsService): Sees {
  if (!isViewer(request)) return EVERYTHING;
  // A viewer's RomM links would point at the owner's RomM, which isn't theirs to open.
  return {
    paid: settings.get('security.viewersSeePaid'),
    notes: settings.get('security.viewersSeeNotes'),
    pc: settings.get('security.viewersSeePc'),
    romm: false,
    play: settings.get('security.viewersSeePlay'),
    details: settings.get('security.viewersSeeCopyDetails'),
  };
}

/** The reads a viewer may make (GET): the pages of the collection, never the owner's settings, system or reviews. */
const VIEWER_READS: RegExp[] = [
  /^\/api\/v1\/auth\/session$/,
  /^\/api\/v1\/shelf\/model$/,
  /^\/api\/v1\/shelf\/titles\/[a-z0-9-]+$/,
  /^\/api\/v1\/shelf\/read\/[0-9a-f-]{36}$/,
  /^\/api\/v1\/talk\/(status|[0-9a-f-]{36})$/,
  /^\/api\/v1\/health$/,
  /^\/api\/v1\/settings$/,
  /^\/api\/v1\/platforms$/,
  /^\/api\/v1\/catalogs$/,
  /^\/api\/v1\/catalogs\/(sources|source-status|upcoming|upcoming\.ics|past)$/,
  /^\/api\/v1\/catalogs\/[a-z0-9-]+$/,
  /^\/api\/v1\/catalogs\/[a-z0-9-]+\/export$/,
  /^\/api\/v1\/collection\/(summary|items|history|movers|export|statistics|report|upgrades|goal)$/,
  /^\/api\/v1\/copies$/,
  /^\/api\/v1\/copies\/search$/,
  /^\/api\/v1\/export\/workbook$/,
  /^\/api\/v1\/game$/,
  /^\/api\/v1\/game\/(summary|notes|roots|videos)$/,
  /^\/api\/v1\/videos\/thumb\/[A-Za-z0-9_-]{11}$/,
  /^\/api\/v1\/history$/,
  /^\/api\/v1\/history\/(top100|consoles)\/[a-z0-9-]+$/,
  /^\/api\/v1\/history\/timeline$/,
  /^\/api\/v1\/history\/picture\/[a-z0-9-]+$/,
  /^\/api\/v1\/gotd$/,
  /^\/api\/v1\/today$/,
  /^\/api\/v1\/deals$/,
  /^\/api\/v1\/lookup$/,
  /^\/api\/v1\/lookup\/barcode\/[^/]+$/,
  /^\/api\/v1\/lookup\/offline$/,
  /^\/api\/v1\/owned$/,
  /^\/api\/v1\/purchases$/,
  /^\/api\/v1\/series$/,
  /^\/api\/v1\/series\/games$/,
  /^\/api\/v1\/series\/of$/,
  /^\/api\/v1\/sets$/,
  /^\/api\/v1\/sets\/[^/]+$/,
  /^\/api\/v1\/sets\/[^/]+\/export$/,
  /^\/api\/v1\/wishlist$/,
  // GameFly's prices beside the wishlist (D174): a store's own prices, nothing of the owner's.
  /^\/api\/v1\/gamefly$/,
  // Which consoles each game is yours on, for its marks (D175).
  /^\/api\/v1\/marks$/,
  /^\/api\/v1\/wishlist\/export$/,
  /^\/api\/v1\/wishlist\/platforms\/[^/]+$/,
];

/** The PC library's reads, when viewers see it. */
const VIEWER_PC_READS: RegExp[] = [/^\/api\/v1\/pc$/, /^\/api\/v1\/pc\/(games|export|sealed|reads|wishlist|wishlist\/export|wishlist\/hidden)$/];

/** The Backlog page and "What to play next", when viewers see what the owner played. */
const VIEWER_PLAY_READS: RegExp[] = [/^\/api\/v1\/play$/, /^\/api\/v1\/play\/next$/];

/** Copies' details (where each is kept, tags, photos, loans, the games for sale), when viewers see them. */
const VIEWER_DETAIL_READS: RegExp[] = [/^\/api\/v1\/copy$/, /^\/api\/v1\/tags$/, /^\/api\/v1\/places$/,/^\/api\/v1\/loans$/, /^\/api\/v1\/photos\/\d+$/, /^\/api\/v1\/sale$/, /^\/api\/v1\/sale\/export$/];

/** Spending by month, when viewers see what the owner paid. */
const VIEWER_PAID_READS: RegExp[] = [/^\/api\/v1\/collection\/spending$/];

/** Leaves (D177), when the owner lets people they invite read the magazines. */
const VIEWER_MAGAZINE_READS: RegExp[] = [/^\/api\/v1\/magazines(\/search|\/\d+|\/issues\/\d+(\/pages\/\d+(\/words)?)?|\/guides(\/\d+(\/pages\/\d+)?)?)?$/, /^\/api\/v1\/game\/guides$/];

/** The changes a viewer may make: their own sign-out and password, a question about ownership, and a page's error report. */
const VIEWER_WRITES = new Set(['POST /api/v1/auth/logout', 'POST /api/v1/auth/password', 'POST /api/v1/owned', 'POST /api/v1/system/client-error', 'POST /api/v1/shelf/read', 'POST /api/v1/talk']);

/** Whether a viewer may make this call. */
export function viewerMay(method: string, path: string, settings: SettingsService): boolean {
  if (method === 'GET' || method === 'HEAD') {
    if (VIEWER_READS.some((r) => r.test(path))) return true;
    if (settings.get('security.viewersSeePc') && VIEWER_PC_READS.some((r) => r.test(path))) return true;
    if (settings.get('security.viewersSeePlay') && VIEWER_PLAY_READS.some((r) => r.test(path))) return true;
    if (settings.get('security.viewersSeeCopyDetails') && VIEWER_DETAIL_READS.some((r) => r.test(path))) return true;
    if (settings.get('magazines.viewers') && VIEWER_MAGAZINE_READS.some((r) => r.test(path))) return true;
    return settings.get('security.viewersSeePaid') && VIEWER_PAID_READS.some((r) => r.test(path));
  }
  return VIEWER_WRITES.has(`${method} ${path}`);
}

/**
 * What the Deal check key opens: the calls the browser extension makes, for its marks and the game window it draws over
 * a shop's page. Never the accounts, the keys, the settings' changes, the backups or the system. The extension keeps the
 * same list (extension/allowed.js); a test compares the two.
 */
export const DEAL_CHECK_CALLS: [methods: string, path: RegExp][] = [
  ['GET', /^\/(auth\/session|health|platforms|settings|lookup|tags|gamefly|hardware|sets|copy|game)$/],
  ['GET', /^\/game\/(summary|notes|roots|videos|releases|magazines|guides)$/],
  ['GET', /^\/collection\/(summary|goal)$/],
  ['GET', /^\/collection\/copies\/[^/]+\/(suggestion|listing|photos\.zip)$/],
  ['GET', /^\/series\/(of|games)$/],
  ['GET', /^\/videos\/(units|thumb\/[^/]+)$/],
  ['GET', /^\/magazines\/issues\/[^/]+\/(games|pages\/[^/]+(\/games)?)$/],
  ['GET', /^\/magazines\/guides\/[^/]+(\/pages\/[^/]+)?$/],
  ['GET PUT', /^\/wishlist\/details$/],
  ['GET PUT DELETE', /^\/photos\/[^/]+$/],
  ['POST', /^\/(deal-check|deal-check\/lot|purchases|copy\/tests|collection\/copies|photos|loans|loans\/[^/]+\/return)$/],
  ['POST DELETE', /^\/(deal-check\/corrections|catalogs\/decisions|game\/videos)$/],
  ['PATCH', /^\/catalogs\/entries\/[^/]+$/],
  ['PUT', /^\/(wishlist\/(snooze|preferences)|copy|game\/note|play|hardware\/[^/]+|collection\/copies\/[^/]+)$/],
  ['POST', /^\/collection\/copies\/[^/]+\/(remove|sell)$/],
  ['POST', /^\/(sets\/[^/]+\/games|game\/videos\/find|magazines\/mentions\/[^/]+\/answer|magazines\/issues\/[^/]+\/pages\/[^/]+\/mentions)$/],
  ['DELETE', /^\/(purchases|copy\/tests|magazines\/mentions)\/[^/]+$/],
  ['GET', /^\/send\/pricecharting\/suggestions$/],
  ['GET', /^\/send\/pricecharting\/pictures$/],
  ['PUT', /^\/send\/pricecharting\/pictures\/\d+$/],
  ['PUT', /^\/send\/pricecharting\/[^/]+\/suggestions$/],
];

export function dealCheckMay(method: string, path: string): boolean {
  if (!path.startsWith('/api/v1/')) return false;
  const verb = method === 'HEAD' ? 'GET' : method;
  const rest = path.slice('/api/v1'.length);
  return DEAL_CHECK_CALLS.some(([methods, pattern]) => methods.split(' ').includes(verb) && pattern.test(rest));
}

/** The settings pages whose values a viewer's pages read (dates, money, the interface, what's collected). */
const VIEWER_SETTING_PAGES = new Set<SettingsPageId>(['general', 'features', 'interface', 'collection', 'platforms', 'catalogs', 'wishlist']);

/** The settings that tell a viewer's interface what's shared with them (whether they may read the magazine scans, and whether guides are part of those). */
const VIEWER_SETTING_KEYS = new Set<SettingKey>(['security.viewersSeePaid', 'security.viewersSeeNotes', 'security.viewersSeePc', 'security.viewersSeePlay', 'security.viewersSeeCopyDetails', 'magazines.viewers', 'magazines.guides']);

/** A viewer's share of the settings: what their pages need to show the collection, nothing about the server or its services. */
export function viewerSettings(values: SettingsValues): Partial<SettingsValues> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    const def = settingDefinitions[key as SettingKey];
    if (def && def.kind !== 'secret' && (VIEWER_SETTING_PAGES.has(def.page) || VIEWER_SETTING_KEYS.has(key as SettingKey))) out[key] = value;
  }
  return out as Partial<SettingsValues>;
}

/** What this request's sender may see (set when the request came in; everything outside the API). */
export const shown = (request: FastifyRequest): Sees => request.sees ?? EVERYTHING;
