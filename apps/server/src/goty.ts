import { GOTY_ARTICLE, gameOfTheYearWins, matchKey, type GotyWin } from '@squirrelcade/core';
import { eq } from 'drizzle-orm';
import type { Db } from './db/index.js';
import { appState } from './db/schema.js';
import type { SettingsService } from './settings.js';
import { keysOf } from './titleIndex.js';
import type { WikipediaClient } from './wikipedia.js';

const STATE = 'goty.wins';
/** Fewer winners than this means the article changed shape: what's kept stays. */
const MIN_WINS = 50;

/** The winners ready to look up by a game's names (its own title first, which may carry an edition). */
export interface GotyIndex {
  of(names: readonly string[]): GotyWin[];
}

function indexOf(wins: GotyWin[]): GotyIndex {
  const byKey = new Map<string, GotyWin[]>();
  for (const w of wins) {
    for (const k of new Set([w.title, w.article ?? ''].map((n) => matchKey(n)).filter(Boolean))) byKey.set(k, [...(byKey.get(k) ?? []), w]);
  }
  return {
    of(names) {
      if (byKey.size === 0) return [];
      const keys = new Set([...names.map((n) => matchKey(n)), ...keysOf(names[0] ?? '')]);
      return [...new Set([...keys].flatMap((k) => byKey.get(k) ?? []))];
    },
  };
}

/**
 * The games of the year (D312), from Wikipedia's list: read in the background while the wishlist gives acorns for them,
 * and kept, so the wishlist only looks them up.
 */
export class GotyService {
  private kept: { revision: number; wins: GotyWin[]; index: GotyIndex } | null = null;

  constructor(
    private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly wikipedia: WikipediaClient,
    private readonly onChange: () => void,
  ) {}

  wanted(): boolean {
    return this.settings.get('wishlist.gotyPoints') !== 0;
  }

  known(): boolean {
    return this.load().wins.length > 0;
  }

  index(): GotyIndex {
    return this.load().index;
  }

  async read(): Promise<string> {
    const article = await this.wikipedia.article(GOTY_ARTICLE);
    if (!article) throw new Error(`Wikipedia has no "${GOTY_ARTICLE}" now; the winners read before are kept.`);
    const wins = gameOfTheYearWins(article.wikitext);
    if (wins.length < MIN_WINS) throw new Error(`Only ${wins.length} winners could be read from Wikipedia's "${GOTY_ARTICLE}", so the ones read before are kept.`);
    // Compared by the winners, not the revision: a version that reads the article better takes effect too.
    if (JSON.stringify(wins) === JSON.stringify(this.load().wins)) return 'Nothing new to read';
    const value = JSON.stringify({ revision: article.revision, wins });
    this.db.insert(appState).values({ key: STATE, value }).onConflictDoUpdate({ target: appState.key, set: { value } }).run();
    this.kept = null;
    this.onChange();
    return `${wins.length} games of the year read`;
  }

  private load(): NonNullable<GotyService['kept']> {
    if (this.kept) return this.kept;
    let state: { revision: number; wins: GotyWin[] } = { revision: 0, wins: [] };
    try {
      const row = this.db.select().from(appState).where(eq(appState.key, STATE)).get();
      if (row) state = JSON.parse(row.value) as typeof state;
    } catch {
      // Unreadable: read again at the next run.
    }
    this.kept = { ...state, index: indexOf(state.wins) };
    return this.kept;
  }
}
