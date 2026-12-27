import { placeGames, type WishPlace } from './after.js';
import type { WayToPlay } from './waysToPlay.js';
import { inferFranchise, inferGenre, inferStyle } from './inference.js';
import type { ConsoleLimits, PercentTiers, SeriesRule, SettingsValues } from './settings.js';
import { shapeAt, type PointShape } from './shapes.js';
import { normalizeTitle } from './text.js';
import { alreadyHave, evenPairsOf } from './versions.js';

/**
 * Wishlist scoring (the old system's v3.4 model, rules WR-001 to WR-030 and
 * WR-038). Every point value comes from ScoringConfig, which the settings pages
 * edit; nothing about one person's taste is written here.
 */

export interface Tier {
  /** Applies when the count is at most this. */
  max: number;
  points: number;
}

/** The wishlist's points, tiers and limits, from Wishlist > Scoring. */
export interface ScoringConfig {
  /** Points per platform key; platforms not listed get otherPlatformPoints. */
  platformPoints: Record<string, number>;
  otherPlatformPoints: number;
  /** Points per genre and per subgenre/style, keyed by name (compared case-insensitively). */
  genrePoints: Record<string, number>;
  stylePoints: Record<string, number>;
  homeRegionPoints: number;
  importRegionPoints: number;
  /** Console completion: points by eligible games still missing on that console. */
  completionTiers: Tier[];
  /** Series proximity: points by games left in the series. */
  seriesTiers: Tier[];
  personalInterestPoints: Record<string, number>;
  releaseClassPoints: Record<string, number>;
  campaignPlatforms: string[];
  campaignPoints: number;
  significancePoints: Record<string, number>;
  marketUrgencyPoints: Record<string, number>;
  offbeatJapanesePoints: number;
  tieInPoints: number;
  /** Applied when the same game is owned physically on another platform (WR-038). */
  ownedElsewherePoints: number;
  ownedOnPcPoints: number;
  /** Applied when the owner can play the game in a collection, a remaster or a remake they have (1.5.1). */
  playablePoints: number;
  /** Applied when the game is in one of the owner's sets (Sets). */
  setPoints: number;
  /** Applied when the owner marked the game as a digital copy they have (D291). */
  digitalPoints?: number;
  /** The "already have it" deductions: each on its own (unset too), or only the largest (D290). */
  ownedCount?: 'each' | 'largest';
  /** No "already have it" deduction on a console with a completion campaign: it needs its own copy (D290). */
  campaignOwnCopy?: boolean;
  /** Count the owned games of every series and franchise a game is in, not only its main one (D292). */
  allSeries?: boolean;
  /** List each game once on the main list, on the console with the most acorns (D293). */
  oneVersion?: boolean;
  /** Pairs of consoles treated as equals, older first (D294), and by how much the older has to be cheaper, in cents. */
  evenPairs?: readonly (readonly [string, string])[];
  evenPriceGapCents?: number;
  /** Applied when the owner has the game's console as hardware (D301). */
  hardwarePoints?: number;
  /** Owner preference modifiers; a preference missing here excludes the game. */
  preferencePoints: Record<string, number>;
  priorityHigh: number;
  priorityMedium: number;
  masterSize: number;
  perPlatformMax: number;
  /** The limit for a console with one of its own (a watched console, D301), by platform key. */
  platformCaps?: Record<string, number>;
  consoleDiversityPenalty: number;
  franchiseDiversityPenalty: number;
  /** A console's own limit and variety penalty on the main list, by platform key; a value not set follows the two above. */
  consoleLimits?: ConsoleLimits;
  /** How many games each console's own list holds: 0 is every missing game, unset is perPlatformMax. */
  platformListSize?: number;
  /** The owner's acorns for a series, on every console or some. */
  seriesPoints?: SeriesRule[];
  /** Acorns by a game's place in its console's Top 100, and for a game of the year, for genres with at least honorsGenreMin (D312). */
  top100Points?: Tier[];
  gotyPoints?: number;
  honorsGenreMin?: number;
  inferGenres: boolean;
  /** How a game's several IGDB genres count: only the first in the fixed order (RPG first), or their points averaged. */
  genreBlend?: 'first' | 'average';
  /** Reviews: IGDB's rating turned into points, from nothing at reviewFrom up to reviewTop at reviewTo, along reviewShape. Off when reviewTop is 0 or unset. */
  reviewTop?: number;
  reviewFrom?: number;
  reviewTo?: number;
  reviewShape?: PointShape;
  /** What an unrated game counts as, and how many ratings it takes before a game's own rating fully counts. */
  reviewPrior?: number;
  reviewTrust?: number;
  /** Points by the games you own in the same series (their count, "up to" as in the other tiers). */
  seriesOwnedTiers?: Tier[];
  /** The highest score a game can have (the rest is shown as capped); 0 or unset means no cap. */
  maxScore?: number;
  /** Fit the scores to the scale when the fitRank-th best game lands far from its top (auto), or never (off, and when unset). */
  fitScale?: 'auto' | 'off';
  /** The place on the list the fit looks at (10: the top ten), and where it lands, in percent of the highest score (90). */
  fitRank?: number;
  fitTarget?: number;
  /** Console completion by percent complete (completionPercentTiers) or by games left (completionTiers, the default when unset). */
  completionBy?: 'percent' | 'left';
  completionPercentTiers?: PercentTiers;
}

/** What scoring learns from the collection: owned games per series, by normalized series name. */
export interface ScoringContext {
  ownedInSeries?: Map<string, number>;
  /** The same, counting a game in every series and franchise it's in (D292). */
  ownedInAllSeries?: Map<string, number>;
  /** How complete each console is (percent of its counting catalog games owned), by platform key. */
  completion?: Map<string, number>;
  /** The consoles the owner has as hardware, by platform key. */
  hardware?: Set<string>;
}

/** What the wishlist knows about a game (from the user, from IGDB, or guessed from its title), for its points. */
export interface GameDetails {
  genre?: string;
  /** Every genre the game has (IGDB's, in the wishlist's names), for blending their points. */
  genres?: string[];
  /** IGDB's rating (0–100) and how many ratings it rests on. */
  rating?: number;
  ratingCount?: number;
  style?: string;
  seriesCompletes?: boolean;
  seriesRemaining?: number;
  tieIn?: boolean;
  japaneseDeveloped?: boolean;
  offbeat?: boolean;
  naPhysical?: boolean;
  personalInterest?: string;
  /** Exact target, Acceptable variant, Needs review, Physical homebrew / aftermarket, Physical proof pending, Exclude */
  releaseClass?: string;
  significance?: string;
  marketUrgency?: string;
  franchise?: string;
  /** Every series and franchise IGDB gives it (D292), and for the acorns by series (D311). */
  seriesNames?: string[];
  physicalProof?: string;
  notes?: string;
  /** 'igdb' when every value came from IGDB rather than the user. */
  source?: 'igdb';
  /** Fields filled from IGDB, for the score explanation. */
  fromIgdb?: string[];
}

/** A missing catalog game the wishlist may recommend. */
export interface WishlistCandidate {
  platformKey: string;
  platformName: string;
  title: string;
  /** True when the target is in the user's home region. */
  homeRegion: boolean;
  details?: GameDetails;
  /** Other platforms where the same game is owned physically. */
  ownedOn?: string[];
  /** PC storefronts where the same game is owned for good (the PC library). */
  ownedOnPc?: string[];
  /** Collections, remasters and remakes the owner has that it can be played in (1.5.1). */
  playable?: WayToPlay[];
  /** Where the owner has it digitally: consoles they marked (D291). */
  digitalOn?: string[];
  /** Which game this is a version of, the same on every console (D293); unset, it's a game of its own. */
  gameKey?: string;
  /** The console whose version the preference was set on, when it's another one's (D293). */
  preferenceFrom?: string;
  /** The owner's sets the game is in ("Limited Run Games"). */
  inSets?: string[];
  /** A game the owner said they're after (D302): no release class keeps it off. */
  after?: boolean;
  /** Its place on the main list, when it has one: its console's acorns and limit don't count then. */
  place?: WishPlace;
  /** The games on it, when it's a disc of several. */
  contains?: string[];
  /** Its place in its console's Top 100, and the game of the year awards it won ("BAFTA 2018"), on a console collected for (D312). */
  top100Rank?: number;
  gotyAwards?: string[];
  preference?: string;
}

/** One line of a game's score: what the points are for, and how many. */
export interface ScoreComponent {
  label: string;
  points: number;
}

/** A candidate with its score, its priority band and the lines that add up to the score. */
export interface ScoredCandidate extends WishlistCandidate {
  score: number;
  priority: 'High' | 'Medium' | 'Low';
  components: ScoreComponent[];
  flags: string[];
  franchise: string;
  /** What breaks ties, in order: the acorns, the total before the cap, your preference, then the old system's order. */
  tie: number[];
}

/** A game on the master list: its rank, and its score after the diversity penalties. */
export interface MasterEntry extends ScoredCandidate {
  rank: number;
  masterScore: number;
  consolePenalty: number;
  franchisePenalty: number;
}

/** The scoring configuration the settings pages describe. */
export function scoringConfig(s: SettingsValues): ScoringConfig {
  return {
    platformPoints: s['wishlist.platformPoints'],
    otherPlatformPoints: s['wishlist.otherPlatformPoints'],
    genrePoints: s['wishlist.genrePoints'],
    stylePoints: s['wishlist.stylePoints'],
    homeRegionPoints: s['wishlist.homeRegionPoints'],
    importRegionPoints: s['wishlist.importRegionPoints'],
    completionTiers: s['wishlist.completionTiers'],
    seriesTiers: s['wishlist.seriesTiers'],
    personalInterestPoints: s['wishlist.personalInterestPoints'],
    releaseClassPoints: s['wishlist.releaseClassPoints'],
    campaignPlatforms: s['wishlist.campaignPlatforms'],
    campaignPoints: s['wishlist.campaignPoints'],
    significancePoints: s['wishlist.significancePoints'],
    marketUrgencyPoints: s['wishlist.marketUrgencyPoints'],
    offbeatJapanesePoints: s['wishlist.offbeatJapanesePoints'],
    tieInPoints: s['wishlist.tieInPoints'],
    ownedElsewherePoints: s['wishlist.ownedElsewherePoints'],
    ownedOnPcPoints: s['wishlist.ownedOnPcPoints'],
    playablePoints: s['wishlist.playablePoints'],
    setPoints: s['wishlist.setPoints'],
    digitalPoints: s['wishlist.digitalPoints'],
    ownedCount: s['wishlist.ownedCount'],
    campaignOwnCopy: s['wishlist.campaignOwnCopy'],
    allSeries: s['wishlist.allSeries'],
    oneVersion: s['wishlist.oneVersion'],
    evenPairs: evenPairsOf(s),
    evenPriceGapCents: Math.round(s['wishlist.evenPriceGap'] * 100),
    hardwarePoints: s['wishlist.hardwarePoints'],
    preferencePoints: s['wishlist.preferencePoints'],
    priorityHigh: s['wishlist.priorityHigh'],
    priorityMedium: s['wishlist.priorityMedium'],
    masterSize: s['wishlist.masterSize'],
    perPlatformMax: s['wishlist.perPlatformMax'],
    consoleDiversityPenalty: s['wishlist.consoleDiversityPenalty'],
    franchiseDiversityPenalty: s['wishlist.franchiseDiversityPenalty'],
    consoleLimits: s['wishlist.consoleLimits'],
    platformListSize: s['wishlist.platformListSize'],
    seriesPoints: s['wishlist.seriesPoints'],
    top100Points: s['wishlist.top100Points'],
    gotyPoints: s['wishlist.gotyPoints'],
    honorsGenreMin: s['wishlist.honorsGenreMin'],
    inferGenres: s['wishlist.inferGenres'],
    genreBlend: s['wishlist.genreBlend'],
    reviewTop: s['wishlist.reviewTop'],
    reviewFrom: s['wishlist.reviewFrom'],
    reviewTo: s['wishlist.reviewTo'],
    reviewShape: s['wishlist.reviewShape'],
    reviewPrior: s['wishlist.reviewPrior'],
    reviewTrust: s['wishlist.reviewTrust'],
    seriesOwnedTiers: s['wishlist.seriesOwnedTiers'],
    maxScore: s['wishlist.maxScore'],
    fitScale: s['wishlist.fitScale'],
    fitRank: s['wishlist.fitRank'],
    fitTarget: s['wishlist.fitTarget'],
    completionBy: s['wishlist.completionBy'],
    completionPercentTiers: s['wishlist.completionPercentTiers'],
  };
}

/**
 * A game's rating as the wishlist counts it: IGDB's, pulled toward the "unrated" value until enough
 * people rated it (a Bayesian average), so one enthusiastic rating doesn't beat a classic.
 */
export function trustedRating(rating: number | undefined, count: number | undefined, config: Pick<ScoringConfig, 'reviewPrior' | 'reviewTrust'>): number {
  const prior = config.reviewPrior ?? 65;
  const trust = Math.max(1, config.reviewTrust ?? 10);
  const n = count ?? 0;
  return typeof rating === 'number' && n > 0 ? (rating * n + prior * trust) / (n + trust) : prior;
}

/** The review points for a trusted rating: none at reviewFrom or below, reviewTop at reviewTo or above, reviewShape in between. */
export function reviewPoints(rating: number, config: Pick<ScoringConfig, 'reviewTop' | 'reviewFrom' | 'reviewTo' | 'reviewShape'>): number {
  const top = config.reviewTop ?? 0;
  const from = config.reviewFrom ?? 50;
  const to = config.reviewTo ?? 90;
  if (top === 0 || rating <= from) return 0;
  return Math.round(top * shapeAt(config.reviewShape ?? 'linear', to > from ? (to - rating) / (to - from) : 0));
}

const lower = (map: Record<string, number>) => new Map(Object.entries(map).map(([k, v]) => [normalizeTitle(k), v]));

/** The points of the highest "at least" tier a percentage reaches. */
function percentPoints(tiers: PercentTiers, percent: number | undefined): number {
  if (percent === undefined || !Number.isFinite(percent)) return 0;
  return [...tiers].sort((a, b) => b.min - a.min).find((t) => percent >= t.min)?.points ?? 0;
}

/** Points from count tiers: the first tier whose "up to" covers the count (0 when none does, or no count). */
export function tierPoints(tiers: Tier[], count: number | undefined): number {
  if (count === undefined || !Number.isFinite(count) || count < 1) return 0;
  const tier = [...tiers].sort((a, b) => a.max - b.max).find((t) => count <= t.max);
  return tier?.points ?? 0;
}

/** The fit's defaults (Wishlist > Scoring): the scale's goal is a top ten at 90% or more of the highest score. */
export const FIT_RANK = 10;
export const FIT_TARGET = 90;

/**
 * How much the scores are fitted to the scale: the factor that puts the fitRank-th best total at fitTarget% of
 * the highest score, when it's more than 5 points of percent below that or above the top; 1 when it's already
 * in that band, with no cap, or with fitting off. The order of the games never changes.
 */
export function fitFactor(totals: number[], config: Pick<ScoringConfig, 'maxScore' | 'fitScale' | 'fitRank' | 'fitTarget'>): number {
  const top = config.maxScore ?? 0;
  if (config.fitScale !== 'auto' || top <= 0 || totals.length === 0) return 1;
  const rank = Math.max(1, Math.round(config.fitRank ?? FIT_RANK));
  const target = Math.min(100, Math.max(1, config.fitTarget ?? FIT_TARGET)) / 100;
  const anchor = [...totals].sort((a, b) => b - a)[Math.min(rank, totals.length) - 1]!;
  if (anchor <= 0 || (anchor >= top * (target - 0.05) && anchor <= top)) return 1;
  return (top * target) / anchor;
}

/** The priority band (High, Medium or Low) a score falls in. */
export function priorityFor(score: number, config: Pick<ScoringConfig, 'priorityHigh' | 'priorityMedium'>): ScoredCandidate['priority'] {
  return score >= config.priorityHigh ? 'High' : score >= config.priorityMedium ? 'Medium' : 'Low';
}

/**
 * Finds the owner's series rules a game falls under: by IGDB's series and franchises (and the one the owner gave it),
 * else by its title; a rule's name matches whole words ("Mario" finds "Mario Kart", not "Marionette").
 */
function seriesMatcher(rules: SeriesRule[]): (c: WishlistCandidate) => SeriesRule[] {
  const ready = rules
    .map((rule) => ({ rule, name: ` ${normalizeTitle(rule.series)} `, only: rule.only?.length ? new Set(rule.only) : null, not: new Set(rule.not ?? []) }))
    .filter((r) => r.name.trim() && r.rule.points !== 0);
  if (ready.length === 0) return () => [];
  // Many games share a series: each name is made ready once.
  const known = new Map<string, string>();
  const words = (name: string) => {
    let w = known.get(name);
    if (w === undefined) known.set(name, (w = ` ${normalizeTitle(name)} `));
    return w;
  };
  return (c) => {
    const here = ready.filter((r) => (!r.only || r.only.has(c.platformKey)) && !r.not.has(c.platformKey));
    if (here.length === 0) return [];
    const series = [...(c.details?.seriesNames ?? []), ...(c.details?.franchise?.trim() ? [c.details.franchise] : [])];
    const names = series.length > 0 ? series.map(words) : [` ${normalizeTitle(c.title)} `];
    return here.filter((r) => names.some((n) => n.includes(r.name))).map((r) => r.rule);
  };
}

/**
 * Scores wishlist candidates. Candidates the rules keep off the wishlist
 * (not a standard physical target, homebrew without proof, "do not recommend")
 * are dropped. `remaining` is the number of eligible games still missing per
 * platform, for console-completion points.
 */
export function scoreCandidates(candidates: WishlistCandidate[], remaining: Map<string, number>, config: ScoringConfig, context: ScoringContext = {}): ScoredCandidate[] {
  const genres = lower(config.genrePoints);
  const styles = lower(config.stylePoints);
  const interest = lower(config.personalInterestPoints);
  const releaseClasses = lower(config.releaseClassPoints);
  const significance = lower(config.significancePoints);
  const urgency = lower(config.marketUrgencyPoints);
  const preferences = lower(config.preferencePoints);
  const campaigns = new Set(config.campaignPlatforms);
  const seriesRules = seriesMatcher(config.seriesPoints ?? []);
  const scored: ScoredCandidate[] = [];

  for (const c of candidates) {
    const d = c.details;
    const releaseClass = d?.releaseClass?.trim() || 'Exact target';
    const rc = releaseClass.toLowerCase();
    if (!c.after && (rc === 'exclude' || rc === 'physical proof pending')) continue;
    const homebrew = rc === 'physical homebrew / aftermarket';
    if (homebrew && !d?.physicalProof && !c.after) continue;
    const preference = c.preference?.trim();
    if (preference && !preferences.has(normalizeTitle(preference))) continue;

    const components: ScoreComponent[] = [];
    const flags: string[] = [];
    const add = (label: string, points: number, always = false) => {
      if (points !== 0 || always) components.push({ label, points });
      return points;
    };

    const platform = c.place ? 0 : add(c.platformName, config.platformPoints[c.platformKey] ?? config.otherPlatformPoints, true);
    const region = add(c.homeRegion ? 'Home region' : 'Import', c.homeRegion ? config.homeRegionPoints : config.importRegionPoints);
    if (!c.homeRegion) flags.push('Import: check region');

    // Titles are only guessed from when nobody curated the game (IGDB's gaps can be guessed too).
    const guessable = config.inferGenres && (!d || d.source === 'igdb');
    const fromIgdb = new Set(d?.fromIgdb ?? []);
    const inferred = guessable && !d?.genre?.trim() ? inferGenre(c.title) : null;
    const genre = d?.genre?.trim() || inferred?.genre || '';
    const inferredStyle = guessable && !d?.style?.trim() && genre ? inferStyle(c.title, genre) : null;
    const style = d?.style?.trim() || inferredStyle?.style || '';
    const genreNote = inferred ? ' (guessed from title)' : fromIgdb.has('genre') ? ' (IGDB)' : '';
    // IGDB often gives a game several genres; averaged, an RPG that is also a racing game isn't simply an RPG.
    const blend = config.genreBlend === 'average' && fromIgdb.has('genres') && (!d?.genre?.trim() || fromIgdb.has('genre')) && d?.genres?.length ? d.genres : null;
    const genrePoints = blend
      ? add(
          `${blend.join(', ')} (IGDB${blend.length > 1 ? ', averaged' : ''})`,
          Math.round(blend.reduce((sum, g) => sum + (genres.get(normalizeTitle(g)) ?? 0), 0) / blend.length),
          true,
        )
      : genre
        ? add(`${genre}${genreNote}`, genres.get(normalizeTitle(genre)) ?? 0, true)
        : 0;
    if (!genre && !blend) components.push({ label: 'Genre unknown', points: 0 });
    const styleNote = inferredStyle ? ' (guessed)' : fromIgdb.has('style') ? ' (IGDB)' : '';
    add(`${style}${styleNote}`, style ? (styles.get(normalizeTitle(style)) ?? 0) : 0);
    if (!d) flags.push('No game details yet');
    if (inferred) flags.push(`Genre guessed from "${inferred.evidence}"`);

    const percent = context.completion?.get(c.platformKey);
    const completion = homebrew
      ? 0
      : config.completionBy === 'percent'
        ? add(`Near complete (${percent ?? 0}% owned)`, percentPoints(config.completionPercentTiers ?? [], percent))
        : add(`Near complete (${remaining.get(c.platformKey)} left)`, tierPoints(config.completionTiers, remaining.get(c.platformKey)));
    const campaign = add('Completion campaign', campaigns.has(c.platformKey) ? config.campaignPoints : 0);
    const seriesCount = d?.seriesRemaining ?? (d?.seriesCompletes ? 1 : undefined);
    const series = add('Series proximity', tierPoints(config.seriesTiers, seriesCount));
    const franchise = d?.franchise?.trim() || inferFranchise(c.title);
    // With every series counted (D292), the one the owner has the most of speaks for the game.
    const ownedInSeries = config.allSeries
      ? Math.max(0, ...[franchise, ...(d?.seriesNames ?? [])].filter(Boolean).map((f) => context.ownedInAllSeries?.get(normalizeTitle(f)) ?? 0))
      : franchise
        ? (context.ownedInSeries?.get(normalizeTitle(franchise)) ?? 0)
        : 0;
    add(`Series you collect (${ownedInSeries} owned)`, tierPoints(config.seriesOwnedTiers ?? [], ownedInSeries));
    for (const r of seriesRules(c)) add(`Your acorns for ${r.series}`, r.points);
    if (genrePoints >= (config.honorsGenreMin ?? 0)) {
      if (c.top100Rank !== undefined) add(`Top 100: number ${c.top100Rank}`, tierPoints(config.top100Points ?? [], c.top100Rank));
      if (c.gotyAwards?.length) add(`Game of the year: ${c.gotyAwards.join(', ')}`, config.gotyPoints ?? 0);
    }
    const trusted = config.reviewTop ? trustedRating(d?.rating, d?.ratingCount, config) : undefined;
    if (trusted !== undefined) {
      const rated = typeof d?.rating === 'number' && (d.ratingCount ?? 0) > 0;
      add(rated ? `Reviews: ${Math.round(d!.rating!)} on IGDB (${d!.ratingCount} rating${d!.ratingCount === 1 ? '' : 's'})` : 'Reviews: not rated on IGDB', reviewPoints(trusted, config));
    }
    add('Movie/TV tie-in', d?.tieIn ? config.tieInPoints : 0);
    const market = add('Market urgency', d?.marketUrgency ? (urgency.get(normalizeTitle(d.marketUrgency)) ?? 0) : 0);
    const offbeat = add('Offbeat Japanese release', d?.japaneseDeveloped && d.offbeat && d.naPhysical ? config.offbeatJapanesePoints : 0);
    const personal = add(`Personal interest: ${d?.personalInterest ?? ''}`, d?.personalInterest ? (interest.get(normalizeTitle(d.personalInterest)) ?? 0) : 0);
    add(`Release class: ${releaseClass}`, releaseClasses.get(normalizeTitle(releaseClass)) ?? 0);
    if (rc === 'needs review') flags.push('Release class needs review');
    const sig = add(`Platform significance: ${d?.significance ?? ''}`, d?.significance ? (significance.get(normalizeTitle(d.significance)) ?? 0) : 0);
    for (const have of alreadyHave(c, config)) add(have.label, have.points);
    if (c.inSets && c.inSets.length > 0 && config.setPoints !== 0) add(`In your ${c.inSets.length === 1 ? 'set' : 'sets'} ${c.inSets.join(', ')}`, config.setPoints);
    if (config.hardwarePoints && context.hardware?.has(c.platformKey)) add('You have the console', config.hardwarePoints);
    const preferred = preference ? add(`Your preference: ${preference}${c.preferenceFrom ? ` (set on ${c.preferenceFrom})` : ''}`, preferences.get(normalizeTitle(preference)) ?? 0) : 0;

    const total = components.reduce((sum, x) => sum + x.points, 0);
    scored.push({
      ...c,
      // The points as they add up; finished below, once every game's total is known.
      score: total,
      priority: 'Low',
      components,
      flags,
      franchise,
      // Equal scores (many games at the most acorns): the full total, then the owner's own preference, then the old
      // system's order and the better-reviewed game (never simply the title).
      tie: [total, total, preferred, completion, campaign, personal, series, sig, genrePoints, market, offbeat, platform, region, trusted ?? 0],
    });
  }

  // Fitted to the scale if need be (a line of its own), then kept on the scale's 0 to maxScore: points beyond
  // the top show as capped, so the lines still add up.
  const factor = fitFactor(scored.map((s) => s.score), config);
  for (const s of scored) {
    let total = s.score;
    if (factor !== 1) {
      const fitted = Math.round(total * factor);
      if (fitted !== total) s.components.push({ label: `Fitted to the scale (×${factor.toFixed(2)})`, points: fitted - total });
      total = fitted;
    }
    if (config.maxScore && total > config.maxScore) s.components.push({ label: `Capped at ${config.maxScore}`, points: config.maxScore - total });
    s.score = Math.max(0, Math.min(total, config.maxScore || total));
    s.priority = priorityFor(s.score, config);
    s.tie[0] = s.score;
    s.tie[1] = total;
  }
  return scored;
}

const compare = (a: ScoredCandidate, b: ScoredCandidate, order: Map<string, number>) => {
  for (let i = 0; i < a.tie.length; i++) {
    const diff = (b.tie[i] ?? 0) - (a.tie[i] ?? 0);
    if (diff !== 0) return diff;
  }
  const oa = order.get(a.platformKey) ?? 999;
  const ob = order.get(b.platformKey) ?? 999;
  return oa - ob || a.title.localeCompare(b.title);
};

/** Platform order for ties: highest platform points first. */
function platformOrder(config: ScoringConfig): Map<string, number> {
  return new Map(
    Object.entries(config.platformPoints)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([k], i) => [k, i]),
  );
}

/** The best candidates per platform by score, for the per-console lists; a limit of 0 keeps every one, and a game with a place of its own comes on top of the limit. */
export function topByPlatform(scored: ScoredCandidate[], config: ScoringConfig, limit = config.platformListSize ?? config.perPlatformMax): Map<string, ScoredCandidate[]> {
  const order = platformOrder(config);
  const groups = new Map<string, ScoredCandidate[]>();
  for (const c of scored) {
    const list = groups.get(c.platformKey);
    if (list) list.push(c);
    else groups.set(c.platformKey, [c]);
  }
  for (const [key, list] of groups) {
    let count = 0;
    groups.set(key, list.sort((a, b) => compare(a, b, order)).filter((c) => c.place || count++ < (limit || Infinity)));
  }
  return groups;
}

/** A platform and franchise's candidates, best first; index is the next one not yet picked. */
interface Bucket {
  platformKey: string;
  franchise: string;
  rows: ScoredCandidate[];
  index: number;
}

/**
 * The master list: picks one game at a time, each time taking the highest
 * score after subtracting a penalty for every game already picked from the same
 * platform and franchise, with at most perPlatformMax games per platform (WR-028).
 * A console can have its own limit (0: none), penalty and penalty ceiling (consoleLimits).
 * Games with a place of their own (D302) then go to it, outside those limits and penalties.
 */
export function selectMaster(scored: ScoredCandidate[], config: ScoringConfig): MasterEntry[] {
  const placed = scored.filter((c) => c.place);
  if (placed.length === 0) return pickMaster(scored, config);
  return placeGames(pickMaster(scored.filter((c) => !c.place), config), placed, config.masterSize);
}

function pickMaster(scored: ScoredCandidate[], config: ScoringConfig): MasterEntry[] {
  const order = platformOrder(config);
  // Candidates in the same platform and franchise always get the same penalty, so
  // each bucket is sorted once and only its best remaining row competes.
  const buckets = new Map<string, Bucket>();
  for (const c of scored) {
    const key = `${c.platformKey}\u0000${c.franchise}`;
    const b = buckets.get(key) ?? { platformKey: c.platformKey, franchise: c.franchise, rows: [], index: 0 };
    b.rows.push(c);
    buckets.set(key, b);
  }
  for (const b of buckets.values()) b.rows.sort((a, c) => compare(a, c, order));
  const limitsOf = (key: string) => {
    const own = config.consoleLimits?.[key];
    return { max: own?.max === undefined && config.platformCaps?.[key] !== undefined ? config.platformCaps[key] : (own?.max ?? config.perPlatformMax) || Infinity, penalty: own?.penalty ?? config.consoleDiversityPenalty, ceiling: own?.ceiling ?? Infinity };
  };
  const limits = new Map([...new Set(scored.map((c) => c.platformKey))].map((key) => [key, limitsOf(key)]));
  const perPlatform = new Map<string, number>();
  const perFranchise = new Map<string, number>();
  const result: MasterEntry[] = [];
  while (result.length < config.masterSize) {
    let best: { bucket: Bucket; row: ScoredCandidate; masterScore: number; consolePenalty: number; franchisePenalty: number } | null = null;
    for (const bucket of buckets.values()) {
      if (bucket.index >= bucket.rows.length) continue;
      const count = perPlatform.get(bucket.platformKey) ?? 0;
      const limit = limits.get(bucket.platformKey)!;
      if (count >= limit.max) continue;
      const row = bucket.rows[bucket.index]!;
      const consolePenalty = Math.min(count * limit.penalty, limit.ceiling);
      const franchisePenalty = bucket.franchise ? (perFranchise.get(bucket.franchise) ?? 0) * config.franchiseDiversityPenalty : 0;
      const masterScore = row.score - consolePenalty - franchisePenalty;
      if (!best || masterScore > best.masterScore || (masterScore === best.masterScore && compare(row, best.row, order) < 0)) {
        best = { bucket, row, masterScore, consolePenalty, franchisePenalty };
      }
    }
    if (!best) break;
    best.bucket.index++;
    perPlatform.set(best.bucket.platformKey, (perPlatform.get(best.bucket.platformKey) ?? 0) + 1);
    if (best.bucket.franchise) perFranchise.set(best.bucket.franchise, (perFranchise.get(best.bucket.franchise) ?? 0) + 1);
    const { row, masterScore, consolePenalty, franchisePenalty } = best;
    result.push({ ...row, rank: result.length + 1, masterScore, consolePenalty, franchisePenalty });
  }
  return result;
}
