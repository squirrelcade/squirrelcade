import { normalizeTitle, StackMatcher, type StackEntry, type StackSpine } from '@squirrelcade/core';
import type { FastifyInstance } from 'fastify';
import { CHECK_ANSWERS } from './check.js';
import type { LookupService } from './lookup.js';
import type { OrderService } from './orders.js';

// A stack of games that arrived together, matched to On the way (T-6688): the titles read off the spines, top to bottom,
// in; which waiting game each one is, in the same order, out. Nothing is changed: a match is only opened from the list.

/** More spines than one photo could hold, so a request stays small. */
const MAX_SPINES = 200;
const MAX_TEXT = 300;

/** The spines of a request in stack order, or null when it isn't a list of them. A title without a score was typed, so it's sure. */
function spinesOf(value: unknown): StackSpine[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_SPINES) return null;
  const spines: StackSpine[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') return null;
    const { text, score = 1, platformKey = null } = item as { text?: unknown; score?: unknown; platformKey?: unknown };
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) return null;
    if (typeof score !== 'number' || !(score >= 0 && score <= 1)) return null;
    if (platformKey !== null && (typeof platformKey !== 'string' || platformKey.length > 100)) return null;
    spines.push({ text: text.trim(), score, ...(platformKey ? { platformKey } : {}) });
  }
  return spines;
}

/** What's waiting on On the way, as the matcher takes it, each marked when a copy is already owned on that console. */
function waiting(orders: OrderService, lookup: LookupService): StackEntry[] {
  const { copy } = lookup.offlineCopy(false);
  const keyOf = (platformKey: string, title: string) => `${platformKey}|${normalizeTitle(title)}`;
  const owned = new Set<string>();
  for (const g of copy.games) {
    const platform = copy.platforms[g.p];
    if (!platform || CHECK_ANSWERS[g.a] !== 'own') continue;
    for (const title of [g.t, ...(g.as ?? [])]) owned.add(keyOf(platform.key, title));
  }
  return orders.coming().map((c) => ({
    id: c.id,
    title: c.title,
    platformKey: c.platformKey,
    maybe: c.maybe,
    listingTitle: c.listingTitle,
    quantity: c.several ? null : c.quantity,
    hasData: c.entryId !== null,
    owned: Boolean(c.title && c.platformKey && owned.has(keyOf(c.platformKey, c.title))),
  }));
}

export function registerStackRoutes(app: FastifyInstance, orders: OrderService, lookup: LookupService): void {
  app.post('/api/v1/intake/stack', async (request, reply) => {
    if (!orders.pageOn()) return reply.code(409).send({ error: 'off', message: 'Turn on On the way first (Settings > Collection > On the way).' });
    const spines = spinesOf((request.body as { reads?: unknown } | null)?.reads);
    if (!spines) return reply.code(400).send({ error: 'invalid', message: `Send reads: 1 to ${MAX_SPINES} titles in stack order, each { text, score (0 to 1), platformKey }.` });
    return { results: new StackMatcher(waiting(orders, lookup)).match(spines) };
  });
}
