import { aroundThisDate, dayIn, normalizeTitle, pickOfTheDay, priceChartingUrl, shopLinksFor, SHOPS_IN_LISTS, shopUrl, type DayPick, type ScoreComponent } from '@squirrelcade/core';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { shown } from './access.js';
import type { Db } from './db/index.js';
import type { GameStar, HeaderReviews } from './gameHeader.js';
import type { RommLink } from './romm.js';
import type { DealsService, DealView } from './deals.js';
import { appState } from './db/schema.js';
import type { CatalogService } from './catalogs.js';
import type { HistoryService } from './history.js';
import type { IgdbService } from './igdb.js';
import type { NotificationService } from './notifications.js';
import type { SettingsService } from './settings.js';
import type { WishlistService } from './wishlist.js';

/**
 * The game of the day (Settings > Notifications > Game of the day, off by default): each day, one game you don't
 * have from the top of the wishlist (core's pickOfTheDay: a draw weighted by score, with anniversary points, and
 * no repeats for a while), shown on the Wishlist page and, if you like, sent as a message at an hour you choose.
 * "Another one" passes it over and draws again. No AI and no outside service: the wishlist's own points decide.
 *
 * The day's game is worked out once and kept (1.5.1, the owner: Today waited 1.6 s for it after a start, the wishlist
 * worked out again for it each time): the first ask of the day, the half-hourly task or the start's warm-up works it out,
 * with all the card shows, and keeps it in app_state ("gotd.today"); asking again reads that, with your preference
 * read fresh. It's worked out again on a new day, after "Another one", and once the wishlist has been worked out
 * again after a change (in the background); a change that may have made it a game you have (bought, or marked Do Not
 * Recommend) is checked at once, cheaply, and a game that is no longer one to get is drawn again, as before.
 */

/** What Game of the Day shares with the game page's header (D165): its stars, and RomM's link to play it. */
export interface GotdLook {
  romm(platformKey: string, title: string): RommLink | null;
  stars(platformKey: string, platform: string, title: string, reviews: HeaderReviews | null): GameStar[];
}

/** Today's game, with what the Wishlist page's card and the message show. */
export interface GotdView {
  date: string;
  /** Which of the day's draws it is: 1 for the first, one more after each "Another one". */
  pick: number;
  platformKey: string;
  platform: string;
  title: string;
  score: number;
  priority: string;
  rank: number;
  /** The wishlist points that count most for it (the largest few). */
  reasons: ScoreComponent[];
  /** Its other points together (the rest of its reasons, before the score is fitted to the scale or capped). */
  otherPoints: number;
  /** IGDB's rating of it (critics and players together, out of 100) and how many ratings it rests on, when IGDB has one. */
  reviews: { rating: number; count: number } | null;
  /** Why it matters, from its console's history, when it has a text. */
  why: string | null;
  released: string | null;
  /** It came out around this date in a past year. */
  anniversary: boolean;
  coverId: string | null;
  preference: string | null;
  links: { name: string; url: string }[];
  /** A fresh deal on it from PriceCharting's emails (an eBay listing below the market value), when there is one. */
  deal: Pick<DealView, 'date' | 'priceCents' | 'saveCents' | 'listingTitle' | 'listingUrl'> | null;
  /** The header's stars beside its name (D165). */
  stars: GameStar[];
  /** Play on RomM, when RomM has it (Settings > Sources > RomM links games you don't own). */
  romm: RommLink | null;
}

const HISTORY_KEY = 'gotd.history';
const SENT_KEY = 'gotd.sent';
/** The day's game as the card shows it, worked out once (1.5.1). */
const TODAY_KEY = 'gotd.today';
/** How many days of picks are kept (the repeat rules look back at most a year). */
const KEEP_PICKS = 400;
/** The preference that keeps a game off the wishlist. */
const DO_NOT_RECOMMEND = 'Do Not Recommend';

/** The day's game kept in app_state: the day, and what the card shows. */
interface KeptDay {
  date: string;
  view: GotdView;
}

export class GameOfTheDayService {
  /**
   * The wishlist's stamp when this run last worked out the kept game (null: not yet since the start). While the
   * wishlist keeps that stamp nothing it depends on changed, so the kept game stands as it is.
   */
  private confirmed: string | null = null;
  /** The background refresh under way, if one is. */
  private refreshing: Promise<void> | null = null;

  constructor(
    private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly wishlist: WishlistService,
    private readonly igdb: IgdbService | null,
    private readonly history: HistoryService | null,
    private readonly notifications: Pick<NotificationService, 'notice'> | null,
    private readonly deals: DealsService | null = null,
    private readonly look: GotdLook | null = null,
    private readonly catalogs: Pick<CatalogService, 'titles'> | null = null,
  ) {}

  enabled(): boolean {
    return this.settings.get('gotd.enabled');
  }

  private today(): string {
    return dayIn(this.settings.get('general.timeZone'));
  }

  /**
   * Today's game: the one kept for today, or a new pick (kept). Null when off or nothing can be picked. Reading the
   * kept one is a couple of small reads; working it out (the first ask of a day, or after a change once the wishlist
   * is worked out again) takes the wishlist.
   */
  current(): GotdView | null {
    if (!this.enabled()) return null;
    const kept = this.keptToday();
    if (kept) return kept;
    const date = this.today();
    const picks = this.picks();
    const pick = picks.find((p) => p.date === date && !p.skipped);
    if (pick) {
      const view = this.view(pick, date);
      // Still a game you don't have (not bought since this morning, still on the wishlist): keep it.
      if (view) return this.keep(view);
    }
    return this.draw(date, picks);
  }

  /** `current()` for a request: when the wishlist is needed, it's worked out in steps first. */
  async currentReady(): Promise<GotdView | null> {
    if (!this.enabled()) return null;
    const kept = this.keptToday();
    if (kept) return kept;
    await this.wishlist.rebuild();
    return this.current();
  }

  /** Today's game as it was kept, when it can still be shown without the wishlist; null when it has to be worked out. */
  private keptToday(): GotdView | null {
    const date = this.today();
    const pick = this.picks().find((p) => p.date === date && !p.skipped);
    const kept = pick ? this.keptFor(date, pick) : null;
    if (kept) {
      const stamp = this.wishlist.workedOut();
      // Nothing changed since it was worked out (or, just after a start, nothing known to have: the start's warm-up
      // works it out again once the wishlist is ready): as it was kept, with your preference read now.
      if (stamp === null ? this.confirmed === null : stamp === this.confirmed) return this.withPreference(kept.view);
      // Something changed and the wishlist isn't worked out again yet: still a game to get (not bought, not Do Not
      // Recommend)? Then it's shown as kept, and worked out again in the background.
      if (stamp === null && this.stillToGet(kept.view)) {
        void this.refresh();
        return this.withPreference(kept.view);
      }
    }
    return null;
  }

  /** "Another one": passes today's game over and draws another. */
  another(): GotdView | null {
    if (!this.enabled()) return null;
    const date = this.today();
    const picks = this.picks().map((p) => (p.date === date && !p.skipped ? { ...p, skipped: true } : p));
    this.save(picks);
    return this.draw(date, picks);
  }

  /**
   * Works out today's game in the background and keeps it: the wishlist first, a step at a time (requests go on
   * meanwhile), then the day's pick. The start's warm-up, the half-hourly task (so a new day's game is ready before the
   * first page asks) and a change since it was kept call it. One at a time: a call while one runs waits for that one.
   */
  refresh(): Promise<void> {
    this.refreshing ??= (async () => {
      try {
        await this.wishlist.rebuild();
        // Worked out (or changed again meanwhile: then the next ask or refresh does it).
        if (this.enabled() && this.wishlist.workedOut() !== null) this.current();
      } catch {
        // The next ask works it out.
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  /** The picks so far, newest first. */
  picks(): DayPick[] {
    const row = this.db.select().from(appState).where(eq(appState.key, HISTORY_KEY)).get();
    try {
      return row ? (JSON.parse(row.value) as DayPick[]) : [];
    } catch {
      return [];
    }
  }

  /**
   * The task, every hour: once the day's hour has come, the day's game goes out as a message (once a day). What
   * it did, in a line.
   */
  async send(now = new Date()): Promise<string> {
    if (!this.enabled()) return 'The game of the day is off.';
    // The day's game worked out here, in the background, so a new day's is ready before the first page asks for it.
    await this.refresh();
    const date = dayIn(this.settings.get('general.timeZone'), now);
    const sent = this.db.select().from(appState).where(eq(appState.key, SENT_KEY)).get()?.value;
    if (sent === date) return `Sent today already.`;
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: this.zone() }).format(now));
    if (hour < this.settings.get('gotd.hour')) return `Goes out at ${this.settings.get('gotd.hour')}:00.`;
    const game = this.current();
    this.writeState(SENT_KEY, date);
    if (!game) return 'No game to pick: the wishlist is empty, or every game was picked lately.';
    if (!this.settings.get('gotd.send')) return `Today's game: ${game.title} (${game.platform}); not sent (Send it as a message is off).`;
    const lines = [
      `${game.title} (${game.platform}): #${game.rank} on your wishlist, ${game.priority.toLowerCase()} priority, ${game.score} acorns.`,
      game.anniversary && game.released ? `It came out on ${game.released} (${Number(date.slice(0, 4)) - Number(game.released.slice(0, 4))} years ago this week).` : null,
      game.deal?.priceCents ? `A deal from PriceCharting: listed on eBay for $${(game.deal.priceCents / 100).toFixed(2)}${game.deal.saveCents ? `, $${(game.deal.saveCents / 100).toFixed(2)} below the market value` : ''} (${game.deal.listingUrl ?? ''}).` : null,
      game.why ? `Why it matters: ${game.why}` : null,
      game.reviews ? `Reviews: ${game.reviews.rating}/100 on IGDB (${game.reviews.count} ratings).` : null,
      game.reasons.length > 0 ? `Where its acorns come from: ${game.reasons.map((r) => `${r.label} (${r.points > 0 ? '+' : ''}${r.points})`).join('; ')}.` : null,
      `Price: ${game.links[0]?.url ?? ''}`,
    ].filter(Boolean);
    await this.notifications?.notice(`game of the day: ${game.title}`, lines.join(' '), '/wishlist');
    return `Sent: ${game.title} (${game.platform}).`;
  }

  private zone(): string {
    const zone = this.settings.get('general.timeZone');
    try {
      new Intl.DateTimeFormat('en-GB', { timeZone: zone });
      return zone || 'UTC';
    } catch {
      return 'UTC';
    }
  }

  /** Draws today's game (a new try after each pass), remembers it, and shows it. */
  private draw(date: string, picks: DayPick[]): GotdView | null {
    const top = this.wishlist.compute().master.slice(0, this.settings.get('gotd.pickFrom'));
    // A game with a fresh deal from PriceCharting's emails gets the deal points in the draw.
    const deals = this.deals?.recent() ?? [];
    const dealPoints = this.settings.get('gotd.dealPoints');
    const candidates = top.map((m) => ({
      platformKey: m.platformKey,
      title: m.title,
      score: m.score + (dealPoints > 0 && this.deals?.forGame(m.platformKey, m.title, deals) ? dealPoints : 0),
      franchise: m.franchise ?? '',
      released: this.igdb?.findByKey(m.platformKey, m.title)?.released ?? null,
    }));
    const rules = {
      repeatDays: this.settings.get('gotd.repeatDays'),
      seriesDays: this.settings.get('gotd.seriesDays'),
      pastBonus: this.settings.get('gotd.pastBonus'),
      windowDays: 7,
    };
    const tries = picks.filter((p) => p.date === date).length;
    const pick = pickOfTheDay(candidates, picks, date, rules, tries);
    if (!pick) return null;
    this.save([{ date, platformKey: pick.platformKey, title: pick.title, franchise: pick.franchise }, ...picks]);
    const view = this.view({ date, platformKey: pick.platformKey, title: pick.title, franchise: pick.franchise }, date);
    return view ? this.keep(view) : null;
  }

  /** The game kept for today, when it's the day's pick now. */
  private keptFor(date: string, pick: DayPick): KeptDay | null {
    const row = this.db.select().from(appState).where(eq(appState.key, TODAY_KEY)).get();
    if (!row) return null;
    try {
      const kept = JSON.parse(row.value) as KeptDay;
      const same = kept.date === date && kept.view?.date === date && kept.view.platformKey === pick.platformKey && normalizeTitle(kept.view.title) === normalizeTitle(pick.title);
      return same ? kept : null;
    } catch {
      return null;
    }
  }

  /** Keeps the day's game as worked out now, with the wishlist's stamp it was worked out from. */
  private keep(view: GotdView): GotdView {
    this.writeState(TODAY_KEY, JSON.stringify({ date: view.date, view } satisfies KeptDay));
    this.confirmed = this.wishlist.workedOut();
    return view;
  }

  /** A kept game with your preference as it is now (set on the card a moment ago, say). */
  private withPreference(view: GotdView): GotdView {
    return { ...view, preference: this.wishlist.preferenceOf(view.platformKey, view.title) };
  }

  /**
   * Whether a kept game is still one to get, cheaply, while the wishlist is worked out again after a change: not marked
   * Do Not Recommend, and its console's catalog still has it missing (not bought, not marked just bought). The rest
   * (hidden, its points) waits for the background refresh.
   */
  private stillToGet(view: GotdView): boolean {
    if (this.wishlist.preferenceOf(view.platformKey, view.title) === DO_NOT_RECOMMEND) return false;
    const titles = this.catalogs?.titles(view.platformKey);
    if (!titles) return this.catalogs === null;
    const key = normalizeTitle(view.title);
    return titles.find((t) => normalizeTitle(t.title) === key)?.status === 'missing';
  }

  /** What a pick shows, from the wishlist as it is now; null when it isn't on the wishlist any more. */
  private view(pick: DayPick, date: string): GotdView | null {
    const result = this.wishlist.compute();
    const entry = result.master.find((m) => m.platformKey === pick.platformKey && normalizeTitle(m.title) === normalizeTitle(pick.title));
    if (!entry) return null;
    const igdbGame = this.igdb?.findByKey(entry.platformKey, entry.title);
    const released = igdbGame?.released ?? null;
    const shops = shopLinksFor(this.settings.get('interface.shopLinks'), entry.platformKey).slice(0, SHOPS_IN_LISTS).map((s) => ({ name: s.name, url: shopUrl(s.template, entry.title, entry.platformName) }));
    const why = this.history?.enabled() ? (this.history.gameHistory(entry.platformKey, [entry.title]).why?.text ?? null) : null;
    // The game's own points, not the lines that fit or cap the total ("Fitted to the scale", "Capped at 100").
    const own = entry.components.filter((c) => !/^(Fitted to the scale|Capped at)/.test(c.label));
    const reasons = own.filter((c) => c.points > 0).sort((a, b) => b.points - a.points).slice(0, 3);
    return {
      date,
      pick: Math.max(1, this.picks().filter((p) => p.date === date).length),
      platformKey: entry.platformKey,
      platform: entry.platformName,
      title: entry.title,
      score: entry.score,
      priority: entry.priority,
      rank: entry.rank,
      reasons,
      otherPoints: own.reduce((sum, c) => sum + c.points, 0) - reasons.reduce((sum, c) => sum + c.points, 0),
      reviews: igdbGame?.rating != null && igdbGame.ratingCount ? { rating: Math.round(igdbGame.rating), count: igdbGame.ratingCount } : null,
      why,
      released,
      anniversary: aroundThisDate(released, date, 7),
      coverId: this.igdb?.coverOf(entry.platformKey, entry.title) ?? null,
      preference: this.wishlist.preferences().get(`${entry.platformKey}|${normalizeTitle(entry.title)}`) ?? null,
      links: [{ name: 'PriceCharting', url: priceChartingUrl(entry.title, entry.platformName) }, ...shops],
      deal: pickDeal(this.deals?.forGame(entry.platformKey, entry.title) ?? null),
      stars: this.look?.stars(entry.platformKey, entry.platformName, entry.title, igdbGame?.rating != null ? { score: Math.round(igdbGame.rating), count: igdbGame.ratingCount ?? null, source: 'igdb' } : null) ?? [],
      romm: this.look?.romm(entry.platformKey, entry.title) ?? null,
    };
  }

  private save(picks: DayPick[]): void {
    this.writeState(HISTORY_KEY, JSON.stringify(picks.slice(0, KEEP_PICKS)));
  }

  private writeState(key: string, value: string): void {
    this.db.insert(appState).values({ key, value }).onConflictDoUpdate({ target: appState.key, set: { value } }).run();
  }
}

/** What the card and the message show of a deal. */
function pickDeal(d: DealView | null): GotdView['deal'] {
  return d ? { date: d.date, priceCents: d.priceCents, saveCents: d.saveCents, listingTitle: d.listingTitle, listingUrl: d.listingUrl } : null;
}

/** The day's game as one person may see it: RomM's link only when the owner shares it with viewers (Settings > Security > Viewers). */
export function forViewer(game: GotdView | null, romm: boolean): GotdView | null {
  return game && !romm ? { ...game, romm: null } : game;
}

export function registerGotdRoutes(app: FastifyInstance, gotd: GameOfTheDayService): void {
  const off = { error: 'off', message: 'The game of the day is off (Settings > Notifications > Game of the day).' };
  const seen = (request: FastifyRequest, game: GotdView | null) => forViewer(game, shown(request).romm);
  app.get('/api/v1/gotd', async (request, reply) => {
    if (!gotd.enabled()) return reply.code(404).send(off);
    return { game: seen(request, await gotd.currentReady()) };
  });
  app.post('/api/v1/gotd/another', async (request, reply) => {
    if (!gotd.enabled()) return reply.code(404).send(off);
    return { game: seen(request, gotd.another()) };
  });
}
