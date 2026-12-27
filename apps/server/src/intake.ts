import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { COMPLETENESS_LABELS, type Completeness, type TestResult } from '@squirrelcade/core';
import type { CopyCareService } from './copyCare.js';
import type { Db } from './db/index.js';
import { appState, copies, copyPhotos, copyTests, platforms } from './db/schema.js';
import type { ComingView } from './orders.js';
import type { RommOfOwned } from './rommRips.js';
import type { SettingsService } from './settings.js';

/** The stages a game goes through on its way in, in order. "bought" and "here" come from On the way and the collection. */
export const INTAKE_STAGES = ['bought', 'here', 'photos', 'pricecharting', 'ripped', 'recorded'] as const;
export type IntakeStage = (typeof INTAKE_STAGES)[number];
/** The stages the owner can skip for one game. */
export const SKIPPABLE = ['photos', 'pricecharting', 'ripped', 'recorded'] as const;
export type SkippableStage = (typeof SKIPPABLE)[number];

/** done; todo (yours to do); waiting (sent, no export shows it yet); skipped for this game; off (not for this game or console). */
export type StageState = 'done' | 'todo' | 'waiting' | 'skipped' | 'off';

export interface IntakeItem {
  /** "coming:12" for a game on the way, "copy:<key>" for one that's here. */
  ref: string;
  comingId: number | null;
  copy: { id: number; key: string; completeness: string; condition: string; slots: string[]; missingPhotos: string[]; pcId: string | null } | null;
  title: string;
  /** False for a purchase whose game isn't known yet: its title is the listing's. */
  named: boolean;
  platformKey: string | null;
  platform: string | null;
  cover: string | null;
  store: string | null;
  expectedOn: string | null;
  since: string;
  stages: Record<IntakeStage, StageState>;
  /** The first stage that needs the owner, or null when it only waits for the next export. */
  next: IntakeStage | null;
  /** Its last rip couldn't be read. */
  ripFailed: boolean;
  /** The last rip, when there is one: its id, its day, its note, and whether a failed one wants a replacement (D267). */
  ripId: number | null;
  rippedOn: string | null;
  ripNote: string | null;
  wantsReplacement: boolean;
}

export interface IntakeView {
  on: boolean;
  /** Whether a failed rip can be marked as wanting a replacement (collection.replaceFailedRips). */
  replaceFailed: boolean;
  /** The stages this install uses: the switched-off ones have no column. */
  stages: IntakeStage[];
  /** Games whose stage is still to do, by stage (whatever comes before it). */
  counts: Record<IntakeStage, number>;
  items: IntakeItem[];
}

const STATE_KEY = 'intake.state';
const DAY = 86_400_000;

interface State {
  /** Copies that joined the board: an export taking a copy over doesn't take an unfinished one off it. */
  joined: string[];
  skipped: Record<string, SkippableStage[]>;
}

const isSkippable = (v: unknown): v is SkippableStage => (SKIPPABLE as readonly unknown[]).includes(v);

/**
 * Acorns > Intake (D265): every game on its way in, one line each, from bought to ripped. It keeps nothing about the
 * games but which stages were skipped: every mark is read from On the way, the copy, its photos and its rips.
 */
export class IntakeService {
  constructor(
    private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly care: CopyCareService,
    private readonly coming: () => ComingView[],
    private readonly coverOf: (platformKey: string, title: string) => string | null,
    private readonly rommOfOwned: RommOfOwned,
  ) {}

  private state(): State {
    const row = this.db.select().from(appState).where(eq(appState.key, STATE_KEY)).get();
    const empty: State = { joined: [], skipped: {} };
    if (!row) return empty;
    try {
      const v = JSON.parse(row.value) as Partial<State> | null;
      const skipped: State['skipped'] = {};
      for (const [key, list] of Object.entries(v?.skipped ?? {})) if (Array.isArray(list)) skipped[key] = list.filter(isSkippable);
      return { joined: Array.isArray(v?.joined) ? v.joined.filter((k) => typeof k === 'string') : [], skipped };
    } catch {
      return empty;
    }
  }

  private save(state: State): void {
    const value = JSON.stringify(state);
    this.db.insert(appState).values({ key: STATE_KEY, value }).onConflictDoUpdate({ target: appState.key, set: { value } }).run();
  }

  private live() {
    return this.db
      .select({ copy: copies, platformKey: platforms.key, platform: platforms.name })
      .from(copies)
      .leftJoin(platforms, eq(platforms.id, copies.platformId))
      .where(isNull(copies.goneAt))
      .all();
  }

  /** Remembers the copies that began in Squirrelcade, and forgets the ones that left. Called whenever the collection changes. */
  remember(): void {
    const state = this.state();
    const joined = new Set(state.joined);
    const next = new Set<string>();
    const live = new Set<string>();
    for (const { copy } of this.live()) {
      live.add(copy.key);
      if (copy.source === 'squirrelcade' || copy.sentAt !== null || joined.has(copy.key)) next.add(copy.key);
    }
    const skipped = Object.fromEntries(Object.entries(state.skipped).filter(([key]) => live.has(key)));
    const same = next.size === joined.size && [...next].every((k) => joined.has(k)) && Object.keys(skipped).length === Object.keys(state.skipped).length;
    if (!same) this.save({ joined: [...next], skipped });
  }

  /** Skips a stage for one copy, or takes the skip back. False when there's no such copy. */
  skip(key: string, stage: SkippableStage, skip: boolean): boolean {
    if (!this.db.select({ id: copies.id }).from(copies).where(and(eq(copies.key, key), isNull(copies.goneAt))).get()) return false;
    const state = this.state();
    const stages = new Set(state.skipped[key] ?? []);
    if (skip) stages.add(stage);
    else stages.delete(stage);
    if (stages.size > 0) state.skipped[key] = [...stages];
    else delete state.skipped[key];
    this.save(state);
    return true;
  }

  /** Whether the page is on. */
  on(): boolean {
    return this.settings.get('intake.page');
  }

  view(now = Date.now()): IntakeView {
    const counts = Object.fromEntries(INTAKE_STAGES.map((s) => [s, 0])) as Record<IntakeStage, number>;
    const s = this.settings;
    const use = { photos: s.get('intake.photos'), pricecharting: s.get('intake.pricecharting'), rips: s.get('intake.rips') };
    const ripConsoles = new Set(s.get('collection.ripConsoles'));
    const stages = INTAKE_STAGES.filter((stage) => {
      if (stage === 'photos') return use.photos;
      if (stage === 'pricecharting') return use.pricecharting;
      if (stage === 'ripped' || stage === 'recorded') return use.rips && ripConsoles.size > 0;
      return true;
    });
    if (!s.get('intake.page')) return { on: false, replaceFailed: false, stages, counts, items: [] };

    const later = (platformKey: string | null, stage: 'photos' | 'pricecharting' | 'rips'): StageState => {
      if (!use[stage]) return 'off';
      return stage === 'rips' && platformKey !== null && !ripConsoles.has(platformKey) ? 'off' : 'todo';
    };
    const items: IntakeItem[] = [];
    if (s.get('orders.page')) {
      for (const c of this.coming()) {
        const named = c.title !== null && c.platformKey !== null;
        const rip = later(c.platformKey, 'rips');
        items.push({
          ref: `coming:${c.id}`,
          comingId: c.id,
          copy: null,
          title: c.title ?? c.listingTitle,
          named,
          platformKey: c.platformKey,
          platform: c.platform,
          cover: named ? this.coverOf(c.platformKey!, c.title!) : null,
          store: c.store,
          expectedOn: c.expectedOn,
          since: c.orderDate ?? c.createdAt,
          stages: { bought: 'done', here: 'todo', photos: later(c.platformKey, 'photos'), pricecharting: later(c.platformKey, 'pricecharting'), ripped: rip, recorded: rip },
          next: 'here',
          ripFailed: false,
          ripId: null,
          rippedOn: null,
          ripNote: null,
          wantsReplacement: false,
        });
      }
    }

    const { joined, skipped } = this.state();
    const known = new Set(joined);
    const days = s.get('intake.days');
    const oldest = days > 0 ? new Date(now - days * DAY).toISOString() : '';
    const rows = this.live().filter(({ copy }) => (copy.source === 'squirrelcade' || copy.sentAt !== null || known.has(copy.key)) && copy.addedAt >= oldest);
    const photos = new Map<string, Set<string>>();
    const rips = new Map<string, typeof copyTests.$inferSelect>();
    if (rows.length > 0) {
      for (const p of this.db.select({ copyKey: copyPhotos.copyKey, slot: copyPhotos.slot }).from(copyPhotos).where(isNotNull(copyPhotos.slot)).all()) {
        const have = photos.get(p.copyKey) ?? new Set<string>();
        have.add(p.slot!);
        photos.set(p.copyKey, have);
      }
      // The latest one wins.
      for (const t of this.db.select().from(copyTests).where(eq(copyTests.kind, 'rip')).orderBy(asc(copyTests.testedAt), asc(copyTests.id)).all()) rips.set(t.copyKey, t);
    }
    for (const { copy: c, platformKey, platform } of rows) {
      const skips = new Set<IntakeStage>(skipped[c.key] ?? []);
      const slots = this.care.slotsOf(c, platformKey);
      const missingPhotos = slots.filter((slot) => !photos.get(c.key)?.has(slot));
      const lastRip = rips.get(c.key);
      const rip = lastRip?.result as TestResult | undefined;
      const ripFailed = rip === 'broken';
      const canRip = use.rips && platformKey !== null && ripConsoles.has(platformKey);
      const recorded = rip !== undefined && !ripFailed;
      const inRomm = canRip && !recorded && !ripFailed && this.rommOfOwned(platformKey, c.title, c.productId)?.possible === false;
      const states: Record<IntakeStage, StageState> = {
        bought: 'done',
        here: 'done',
        photos: !use.photos ? 'off' : missingPhotos.length === 0 ? 'done' : 'todo',
        pricecharting: !use.pricecharting ? 'off' : c.source !== 'squirrelcade' ? 'done' : c.sentAt === null ? 'todo' : 'waiting',
        ripped: !canRip ? 'off' : recorded || inRomm ? 'done' : 'todo',
        recorded: !canRip ? 'off' : recorded ? 'done' : 'todo',
      };
      // Skipping the rip skips recording it too: there's nothing to record.
      if (skips.has('ripped')) skips.add('recorded');
      for (const stage of SKIPPABLE) if (skips.has(stage) && (states[stage] === 'todo' || states[stage] === 'waiting')) states[stage] = 'skipped';
      // Done with every stage: it leaves the board.
      if (!INTAKE_STAGES.some((stage) => states[stage] === 'todo' || states[stage] === 'waiting')) continue;
      items.push({
        ref: `copy:${c.key}`,
        comingId: null,
        copy: { id: c.id, key: c.key, completeness: c.completeness, condition: COMPLETENESS_LABELS[c.completeness as Completeness] ?? c.completeness, slots, missingPhotos, pcId: c.productId !== null && /^\d{1,12}$/.test(c.productId) ? c.productId : null },
        title: c.title,
        named: true,
        platformKey,
        platform: platform ?? c.consoleLabel,
        cover: platformKey === null ? null : this.coverOf(platformKey, c.title),
        store: c.store,
        expectedOn: null,
        since: c.addedAt,
        stages: states,
        next: INTAKE_STAGES.find((stage) => states[stage] === 'todo') ?? null,
        ripFailed,
        ripId: lastRip?.id ?? null,
        rippedOn: lastRip?.testedAt ?? null,
        ripNote: lastRip?.note ?? null,
        wantsReplacement: ripFailed && lastRip?.wantsReplacement === true,
      });
    }
    // A game that isn't here yet has nothing to photograph, send or rip: it only counts as on the way.
    for (const item of items) {
      if (item.copy === null) counts.here++;
      else for (const stage of SKIPPABLE) if (item.stages[stage] === 'todo') counts[stage]++;
    }
    items.sort((a, b) => b.since.localeCompare(a.since) || a.title.localeCompare(b.title));
    return { on: true, replaceFailed: s.get('collection.replaceFailedRips'), stages, counts, items };
  }
}

export function registerIntakeRoutes(app: FastifyInstance, intake: IntakeService): void {
  app.get('/api/v1/intake', async () => intake.view());
  app.post('/api/v1/intake/skip', async (request, reply) => {
    const body = (request.body ?? {}) as { key?: unknown; stage?: unknown; skip?: unknown };
    if (typeof body.key !== 'string' || !isSkippable(body.stage)) return reply.code(400).send({ error: 'invalid', message: 'Say which copy, and which stage to skip.' });
    if (!intake.skip(body.key, body.stage, body.skip !== false)) return reply.code(404).send({ error: 'not_found', message: "That copy isn't in your collection any more." });
    return { ok: true };
  });
}
