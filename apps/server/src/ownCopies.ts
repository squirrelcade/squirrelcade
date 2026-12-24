import { COMPLETENESS_LABELS, dayIn, normalizeTitle, type Completeness } from '@squirrelcade/core';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { CatalogService } from './catalogs.js';
import { CopyError, type CollectionService } from './collection.js';
import type { CopyDetailsService } from './copyDetails.js';
import type { Db } from './db/index.js';
import { copies, copyPhotos, platforms } from './db/schema.js';
import { PC_PICTURE_ID, pcPictureIds, readPcPicture, savePcPicture } from './pcPicture.js';
import type { IgdbService } from './igdb.js';
import type { PriceChartingPages } from './pcLookup.js';
import { cleanCandidates, dropPcSuggestion, pcSuggestions, prunePcSuggestions, savePcSuggestion } from './pcSuggest.js';
import { catalogTarget } from './games.js';
import type { SettingsService } from './settings.js';

/** A copy as the pages get it back after adding or changing it. */
function view(c: typeof copies.$inferSelect) {
  return {
    id: c.id,
    key: c.key,
    title: c.title,
    consoleLabel: c.consoleLabel,
    completeness: c.completeness,
    condition: COMPLETENESS_LABELS[c.completeness as Completeness] ?? c.completeness,
    costCents: c.costCents,
    estimatedCents: c.estimatedCents,
    datePurchased: c.datePurchased,
    notes: c.notes,
    store: c.store,
    source: c.source,
    addedAt: c.addedAt,
    sentAt: c.sentAt,
  };
}

const ids = (body: unknown): number[] | null => {
  const list = (body as { ids?: unknown } | null)?.ids;
  return Array.isArray(list) && list.every((x) => Number.isInteger(x)) ? (list as number[]) : null;
};

/**
 * Copies of Squirrelcade's own (0.20.0, D83): adding one (a game's drawer, and "I bought it" in Store Mode and the drawer),
 * changing one's condition, price paid, day bought and notes, taking one out (sold or removed, or undone just after),
 * and PriceCharting's side of the hub: the lines for its paste importer, and what to remove there.
 */
export function registerOwnCopyRoutes(
  app: FastifyInstance,
  deps: { collection: CollectionService; catalogs: CatalogService; details: CopyDetailsService; settings: SettingsService; db: Db; igdb: IgdbService; pages: PriceChartingPages },
): void {
  const { collection } = deps;
  const fail = (reply: { code: (n: number) => { send: (b: unknown) => unknown } }, err: unknown) => {
    if (err instanceof CopyError) return reply.code(400).send({ error: 'invalid', message: err.message });
    throw err;
  };
  // A copy with details, loans or photos kept on it isn't simply undone: it's removed (sold or gone) instead.
  // One in, one out: how far over its goal the collection is after a copy came (0 at the goal), or null (under it, or no goal).
  const overGoal = () => {
    const goal = collection.goal();
    return goal && goal.remaining <= 0 ? -goal.remaining : null;
  };
  const hasExtras = (key: string) => {
    const d = deps.details.of(key);
    return d.loans.length > 0 || d.photos.length > 0 || d.details.location !== null || d.details.tags.length > 0 || d.details.sale !== null;
  };

  app.post('/api/v1/collection/copies', async (request, reply) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    if (typeof b.platformKey !== 'string' || typeof b.title !== 'string') {
      return reply.code(400).send({ error: 'invalid', message: 'Send platformKey, title and completeness, and costCents, datePurchased, store or notes if you like.' });
    }
    // Any console Squirrelcade knows, even one nothing was imported for yet (Add a game, 0.60.0).
    deps.catalogs.platform(b.platformKey);
    try {
      const copy = collection.addCopy({ platformKey: b.platformKey, title: b.title, completeness: b.completeness, costCents: b.costCents, datePurchased: b.datePurchased, notes: b.notes, store: b.store });
      return reply.code(201).send({ copy: view(copy), overGoal: overGoal() });
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Add a game (0.60.0): titles for what's typed on a console, from its catalog, IGDB's data (when set up) and the
  // collection, so a game added by hand matches the one the catalog and IGDB know. Words match at their start.
  app.get('/api/v1/collection/add/suggest', async (request) => {
    const q = request.query as { platform?: string; q?: string };
    const platformKey = String(q.platform ?? '');
    const words = normalizeTitle(String(q.q ?? '')).split(' ').filter(Boolean);
    if (!platformKey || words.length === 0) return { suggestions: [] };
    const fits = (title: string) => {
      const t = ` ${normalizeTitle(title)}`;
      return words.every((w) => t.includes(` ${w}`));
    };
    type Suggestion = { title: string; sources: ('collection' | 'catalog' | 'igdb')[]; owned: number; released: string | null };
    const found = new Map<string, Suggestion>();
    const add = (title: string, source: Suggestion['sources'][number], extra: Partial<Suggestion> = {}) => {
      const key = normalizeTitle(title);
      const s = found.get(key) ?? { title, sources: [], owned: 0, released: null };
      if (!s.sources.includes(source)) s.sources.push(source);
      s.owned += extra.owned ?? 0;
      s.released ??= extra.released ?? null;
      found.set(key, s);
    };
    const platform = deps.db.select().from(platforms).where(eq(platforms.key, platformKey)).get();
    if (platform) {
      for (const c of deps.db.select({ title: copies.title }).from(copies).where(and(eq(copies.platformId, platform.id), isNull(copies.goneAt))).all()) if (fits(c.title)) add(c.title, 'collection', { owned: 1 });
      for (const g of deps.igdb.games(platform.id)) if (fits(g.name)) add(g.name, 'igdb', { released: g.released });
    }
    for (const c of deps.catalogs.titles(platformKey) ?? []) if (fits(c.title)) add(c.title, 'catalog');
    // What starts with the words first, then what you have, then the catalog's, then the rest; shortest titles first.
    const first = normalizeTitle(String(q.q ?? ''));
    const score = (s: Suggestion) => (normalizeTitle(s.title).startsWith(first) ? 0 : 4) + (s.owned > 0 ? 0 : s.sources.includes('catalog') ? 1 : 2);
    const suggestions = [...found.values()].sort((a, b) => score(a) - score(b) || a.title.length - b.title.length || a.title.localeCompare(b.title)).slice(0, 15);
    return { suggestions };
  });

  app.put('/api/v1/collection/copies/:id', async (request, reply) => {
    try {
      const change = (request.body ?? {}) as Record<string, unknown>;
      // As when adding: a copy can move to any console Squirrelcade knows.
      if (typeof change.platformKey === 'string') deps.catalogs.platform(change.platformKey);
      const copy = collection.editCopy(Number((request.params as { id: string }).id), change);
      return copy ? { copy: view(copy) } : reply.code(404).send({ error: 'not-found', message: "That copy isn't in your collection." });
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post('/api/v1/collection/copies/:id/remove', async (request, reply) => {
    const reason = (request.body as { reason?: unknown } | null)?.reason;
    if (reason !== 'sold' && reason !== 'removed') return reply.code(400).send({ error: 'invalid', message: 'Say why: sold or removed.' });
    return collection.removeCopy(Number((request.params as { id: string }).id), reason) ? { ok: true } : reply.code(404).send({ error: 'not-found', message: "That copy isn't in your collection." });
  });

  // "I bought it" (Store Mode, and a game's drawer): a copy of the catalog game in the condition Settings > Collection
  // gives a game just bought (or the one sent). A purchase sent twice the same day (a phone that was offline) counts once.
  app.get('/api/v1/purchases', async () =>
    collection.ownCopies().map((c) => ({
      id: c.id,
      key: c.key,
      entryId: c.platformKey ? (catalogTarget(deps.catalogs, c.platformKey, c.title)?.target.id ?? null) : null,
      title: c.title,
      platformKey: c.platformKey,
      platform: c.platform,
      condition: COMPLETENESS_LABELS[c.completeness as Completeness] ?? c.completeness,
      // What was paid (asked in Store Mode right after I bought it).
      costCents: c.costCents,
      createdAt: c.addedAt,
      sentAt: c.sentAt,
    })),
  );

  app.post('/api/v1/purchases', async (request, reply) => {
    const b = (request.body ?? {}) as { entryId?: unknown; completeness?: unknown };
    if (!Number.isInteger(b.entryId)) return reply.code(400).send({ error: 'invalid', message: 'Send the entryId of the catalog game.' });
    const entry = deps.catalogs.entry(b.entryId as number);
    if (!entry) return reply.code(404).send({ error: 'not-found', message: 'No such catalog game.' });
    const today = dayIn(deps.settings.get('general.timeZone'));
    const again = collection.ownCopies().find((c) => c.platformKey === entry.platformKey && c.title === entry.title && c.dateEntered === today && c.sentAt === null);
    if (again) return reply.code(200).send({ id: again.id, key: again.key });
    try {
      const given = b.completeness !== undefined;
      const copy = collection.addCopy({
        platformKey: entry.platformKey,
        title: entry.title,
        completeness: given ? b.completeness : deps.settings.get('collection.boughtCondition'),
        datePurchased: today,
        conditionGiven: given,
      });
      return reply.code(201).send({ id: copy.id, key: copy.key, overGoal: overGoal() });
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Takes back a copy just added (a tap by mistake); one with details kept on it is removed instead.
  app.delete('/api/v1/purchases/:id', async (request) => ({ removed: collection.undoCopy(Number((request.params as { id: string }).id), hasExtras) }));

  // Send to PriceCharting, with its check (the owner, 2026-11-12): each ID's product as PriceCharting names it. The IDs
  // nothing here names yet are read from PriceCharting in the background (when Settings > Collection > Sending to
  // PriceCharting allows it); the page asks again while any is still being looked up.
  app.get('/api/v1/send/pricecharting', async () => {
    const list = collection.forPriceCharting();
    deps.pages.want([...list.toSend, ...list.toRemove].filter((c) => c.pcId !== null && c.lookup === 'pending').map((c) => c.pcId!));
    return { ...list, agreement: collection.agreement() };
  });

  // Try again: an ID whose page couldn't be read is read again now.
  app.post('/api/v1/send/pricecharting/:id/lookup', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const c = collection.forPriceCharting().toSend.find((x) => x.id === id);
    if (!c?.pcId) return reply.code(404).send({ error: 'not-found', message: 'No copy waiting to be sent has that id and a PriceCharting ID.' });
    if (!deps.pages.on()) return reply.code(409).send({ error: 'off', message: 'Looking IDs up on PriceCharting is off (Settings › Collection › Sending to PriceCharting).' });
    deps.pages.want([c.pcId], true);
    return { ok: true };
  });

  // What a game in a condition is worth, from the owner's exports: a price paid typed far above it asks first
  // (Settings > Collection > Checking prices paid). By a copy (its own product first), or by console and title.
  app.get('/api/v1/collection/known-value', async (request) => {
    const q = request.query as { copy?: string; platform?: string; title?: string; completeness?: string };
    const copyId = q.copy !== undefined && /^\d+$/.test(q.copy) ? Number(q.copy) : undefined;
    return { valueCents: collection.knownValue({ copyId, platformKey: q.platform || undefined, title: q.title || undefined, completeness: q.completeness || undefined }) };
  });

  // The file for PriceCharting's CSV importer: the copies added here whose PriceCharting product is known, with what you
  // paid, the day bought and your notes.
  app.get('/api/v1/send/pricecharting.csv', async (request, reply) => {
    const day = new Date().toISOString().slice(0, 10);
    // A folder on PriceCharting for every row, if one is given (D151): PriceCharting makes it if it doesn't exist.
    const folder = String((request.query as { folder?: unknown }).folder ?? '')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 60);
    // The copies the check leaves ticked (ids=1,2,3), else every one it starts ticked.
    const idsText = (request.query as { ids?: unknown }).ids;
    const only = typeof idsText === 'string' ? idsText.split(',').filter((x) => /^\d+$/.test(x)).map(Number) : undefined;
    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="squirrelcade-for-pricecharting-${day}.csv"`)
      .send(collection.forPriceCharting(folder, only).csv);
  });

  // A copy added here gets its PriceCharting ID (from the game's page there), so it goes in the CSV with its details.
  app.put('/api/v1/send/pricecharting/:id/product', async (request, reply) => {
    const b = (request.body ?? {}) as { pcId?: unknown; pasted?: unknown };
    const pcId = String(b.pcId ?? '').trim();
    try {
      // An empty id takes it back (D187); what was pasted with it gives its UPC to check.
      if (!collection.setPriceChartingId(Number((request.params as { id: string }).id), pcId, typeof b.pasted === 'string' ? b.pasted.slice(0, 5000) : '')) return reply.code(404).send({ error: 'not-found', message: 'No copy added here and not sent yet has that id.' });
      // Looked up at once, in the background, so the check has it by the time it's opened.
      if (pcId) deps.pages.want([pcId]);
      // Its suggestions did their job, or were passed over for a pasted ID.
      if (pcId) dropPcSuggestion(deps.db, Number((request.params as { id: string }).id));
    } catch (err) {
      if (err instanceof CopyError) return reply.code(400).send({ error: 'invalid', message: err.message });
      throw err;
    }
    return { ok: true };
  });

  // PriceCharting ID suggestions (D258): the copies with no ID that nothing was suggested for yet, for the browser
  // extension to search PriceCharting for on the owner's click, and what it found so far, for the page to offer.
  app.get('/api/v1/send/pricecharting/suggestions', async () => {
    const noId = collection.forPriceCharting().toSend.filter((c) => c.pcId === null);
    prunePcSuggestions(deps.db, new Set(noId.map((c) => c.id)));
    const suggestions = pcSuggestions(deps.db);
    return {
      wanted: noId.filter((c) => !suggestions[c.id]).map((c) => ({ id: c.id, title: c.title, platform: c.platform, platformKey: c.platformKey, barcode: c.barcode })),
      suggestions,
    };
  });

  // What a search found for one copy: up to three products. An empty list says nothing fit (or "Not it"), so it isn't
  // searched again; taking that back (DELETE) lets it be searched once more.
  app.put('/api/v1/send/pricecharting/:id/suggestions', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const candidates = cleanCandidates(((request.body ?? {}) as { candidates?: unknown }).candidates);
    if (!candidates) return reply.code(400).send({ error: 'invalid', message: 'Send the products found as a list of candidates.' });
    if (!collection.forPriceCharting().toSend.some((c) => c.id === id && c.pcId === null)) return reply.code(404).send({ error: 'not-found', message: 'No copy waiting for a PriceCharting ID has that id.' });
    savePcSuggestion(deps.db, id, candidates);
    return { ok: true };
  });
  app.delete('/api/v1/send/pricecharting/:id/suggestions', async (request) => {
    dropPcSuggestion(deps.db, Number((request.params as { id: string }).id));
    return { ok: true };
  });

  // PriceCharting's own picture of a product, beside the owner's cover photo (D261), when the owner turned it on.
  // Wanted: the products of the copies that have a photo and no kept picture yet, for the extension to read on the
  // owner's click. Have: the products whose picture is kept.
  app.get('/api/v1/send/pricecharting/pictures', async () => {
    if (deps.settings.get('collection.editionPicture') !== true) return { on: false, wanted: [], have: [] };
    const have = pcPictureIds(deps.db);
    const photographed = new Set(deps.db.select({ key: copyPhotos.copyKey }).from(copyPhotos).all().map((row) => row.key));
    const wanted = new Set<string>();
    for (const copy of deps.db.select({ key: copies.key, productId: copies.productId }).from(copies).where(isNull(copies.goneAt)).all()) {
      if (PC_PICTURE_ID.test(copy.productId) && photographed.has(copy.key) && !have.has(copy.productId)) wanted.add(copy.productId);
    }
    return { on: true, wanted: [...wanted], have: [...have] };
  });
  app.put('/api/v1/send/pricecharting/pictures/:pcId', async (request, reply) => {
    if (deps.settings.get('collection.editionPicture') !== true) return reply.code(400).send({ error: 'off', message: "Showing PriceCharting's picture is turned off in Settings." });
    const body = (request.body ?? {}) as { mime?: unknown; data?: unknown };
    const pcId = (request.params as { pcId: string }).pcId;
    if (typeof body.mime !== 'string' || typeof body.data !== 'string' || !savePcPicture(deps.db, pcId, body.mime, body.data)) {
      return reply.code(400).send({ error: 'invalid', message: 'Send a small JPEG, PNG or WebP picture for a PriceCharting product.' });
    }
    return { ok: true };
  });
  app.get('/api/v1/send/pricecharting/pictures/:pcId', async (request, reply) => {
    const picture = readPcPicture(deps.db, (request.params as { pcId: string }).pcId);
    if (!picture) return reply.code(404).send({ error: 'not-found', message: 'No picture is kept for that product.' });
    return reply.header('Cache-Control', 'private, max-age=86400').type(picture.mime).send(picture.data);
  });

  // A flagged PriceCharting ID the owner looked at and says is right (D187).
  app.post('/api/v1/send/pricecharting/:id/confirm', async (request, reply) => (collection.confirmPriceChartingId(Number((request.params as { id: string }).id)) ? { ok: true } : reply.code(404).send({ error: 'not-found', message: 'No copy waiting with a PriceCharting ID has that id.' })));

  app.post('/api/v1/send/pricecharting/sent', async (request, reply) => {
    const list = ids(request.body);
    return list ? { marked: collection.markSent(list) } : reply.code(400).send({ error: 'invalid', message: 'Send ids: the copies you pasted.' });
  });

  app.post('/api/v1/send/pricecharting/removed', async (request, reply) => {
    const list = ids(request.body);
    return list ? { marked: collection.markRemovedThere(list) } : reply.code(400).send({ error: 'invalid', message: 'Send ids: the copies you removed on PriceCharting.' });
  });
}
