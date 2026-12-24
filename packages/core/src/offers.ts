/** A multi-buy offer: how many games it covers, and how many of those are free. */
export interface MultiBuy {
  covers: number;
  free: number;
}

const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const NUM = String.raw`(10|[1-9]|${WORDS.join('|')})`;
const NTH = String.raw`(10th|1st|2nd|3rd|[4-9]th|${ORDINALS.join('|')})`;
const THINGS = String.raw`(?:\s+(?:video\s+)?(?:games?|items?|titles?|products?))?`;
/** Free, and it's a game that's free: not the shipping or a gift. */
const FREE = String.raw`(?:for\s+)?free\b(?!\s+(?:shipping|delivery|postage|gifts?)\b)`;
/** Nothing after the count, or just the amount: "Buy 2 get 1 -$30.00". "1 half price" and "10% off" are other offers. */
const BARE = String.raw`(?=\s*(?:$|[).!:;*|]|[-−–]?\s*(?:US)?[$£€]))`;

const BUY = String.raw`\bbuy\s+(?:any\s+)?${NUM}${THINGS}\s*[,&+]?\s*(?:and\s+)?get\s+`;
const BUY_GET = new RegExp(String.raw`${BUY}(?:any\s+)?${NUM}${THINGS}(?:\s+${FREE}|${BARE})`, 'i');
const BUY_GET_NTH = new RegExp(String.raw`${BUY}(?:the\s+|your\s+)?${NTH}${THINGS}\s+${FREE}`, 'i');
/** As a code: B2G1, BUY2GET1FREE. */
const CODE = /\bb(?:uy)?([1-9])g(?:et)?([1-9])(?:f|free)?\b/i;
const BOGO = /\bbogo(?:f|\s+free)?\b(?!\s*(?:\d+\s*%|half))/i;
/** "3 for 2", but not "3 for $20", "3 for 2.50" or "3 for 2 players". */
const FOR = new RegExp(
  String.raw`(?<![$£€.,\d])\b${NUM}${THINGS}[\s-]+for[\s-]+(?:the\s+price\s+of\s+)?${NUM}\b(?![.,]?\d|\s*%|\s*(?:players?|people|persons?|days?|weeks?|months?|years?|dollars?|pounds?|euros?)\b)`,
  'i',
);

const count = (s: string): number => {
  const word = s.toLowerCase();
  const named = Math.max(WORDS.indexOf(word), ORDINALS.indexOf(word));
  return named >= 0 ? named + 1 : parseInt(word, 10);
};

/**
 * The multi-buy offer a line of an order email names ("Buy 2 get 1 free", "3 for 2"), or null. It reads the
 * words only: whether the order used the offer, and on which games, is for the caller to work out.
 */
export function multiBuyIn(line: string): MultiBuy | null {
  const buy = BUY_GET.exec(line) ?? CODE.exec(line);
  if (buy) {
    const free = count(buy[2]!);
    return { covers: count(buy[1]!) + free, free };
  }
  const nth = BUY_GET_NTH.exec(line);
  // "Buy 2 get the 3rd free": the free one has to be the next one along.
  if (nth) return count(nth[2]!) === count(nth[1]!) + 1 ? { covers: count(nth[2]!), free: 1 } : null;
  if (BOGO.test(line)) return { covers: 2, free: 1 };
  const many = FOR.exec(line);
  if (many) {
    const covers = count(many[1]!);
    const free = covers - count(many[2]!);
    if (free > 0) return { covers, free };
  }
  return null;
}

/** A line of an order's totals with the amounts read from it (money off is negative). */
export interface TotalsLine {
  line: string;
  amounts: readonly { cents: number }[];
}

const MONEY_OFF = /\b(discounts?|savings|you saved|promo(tion)?s?)\b/i;
// A discount with no name of its own: "Discount", "Order discount", "You saved". "Coupon SPRING5" is something else.
const PLAIN_DISCOUNT = /^\W*((order|total|item|items|multi-?\s?buy|bundle)\s+)?(discounts?|savings|you saved|promo(tion)?s?)(\s+applied)?\W*$/i;
const MONEY = /(?:\b[A-Z]{2,3}\s?)?[$£€¥]?\s*\d[\d.,]*(?:\s*[A-Z]{3}\b)?/g;

/**
 * What a multi-buy offer took off, when an order's totals show it: "Buy 2 get 1 free -$30.00", "Discount (3 for 2)
 * $30.00", or the offer's words on a line of their own beside a plain "Discount -$30.00". Null when no offer has an
 * amount, or more than one amount could be the offer's.
 */
export function offerDiscountIn(lines: readonly TotalsLine[]): { offer: MultiBuy; discountCents: number } | null {
  const words = (i: number) => (lines[i]?.line ?? '').replace(MONEY, ' ');
  const plain = (i: number) => PLAIN_DISCOUNT.test(words(i));
  const alone = (i: number) => lines[i]?.amounts.length === 1 && !/[a-z]/i.test(words(i));
  const bare = (i: number) => lines[i]?.amounts.length === 0;
  /** The line's one amount off. A positive amount only counts where the words call it a discount. */
  const off = (i: number, called: boolean): number | null => {
    const amounts = lines[i]!.amounts;
    const less = amounts.filter((a) => a.cents < 0);
    if (less.length === 1) return -less[0]!.cents;
    return called && amounts.length === 1 && amounts[0]!.cents > 0 ? amounts[0]!.cents : null;
  };

  const found = new Map<number, { offer: MultiBuy; discountCents: number }>();
  lines.forEach(({ line }, i) => {
    const offer = multiBuyIn(line);
    if (!offer) return;
    const add = (at: number, called: boolean) => {
      const discountCents = off(at, called);
      if (discountCents) found.set(at, { offer, discountCents });
    };
    if (!bare(i)) return add(i, MONEY_OFF.test(line));
    // The offer's words have no amount of their own: it's on the line under them, or on a plain discount beside them.
    if (alone(i + 1)) return add(i + 1, MONEY_OFF.test(line) || (bare(i - 1) && plain(i - 1)));
    for (const j of [i - 1, i + 1]) if (lines[j] && !bare(j) && plain(j)) add(j, true);
    if (alone(i - 1) && bare(i - 2) && plain(i - 2)) add(i - 1, true);
  });
  return found.size === 1 ? [...found.values()][0]! : null;
}

/** The other words a line about an offer has: "Discount (3 for 2)", "Mix and match: 3 for 2 on all games". */
const OFFER_WORDS =
  /\b(?:discounts?|offers?|deals?|promo(?:tion)?s?|sale|specials?|appl(?:ied|ies)|savings?|you|saved?|off|on|in|with|all|any|your|the|this|mix|and|match|free|code|coupon|multi|buy|bundle|order|total|games?|items?|titles?|cheapest|is)\b/gi;

/** Whether a line is only about a multi-buy offer. A title that has an offer's words in it ("Acorn 3 for 2 Quest") isn't. */
export function isOfferLine(line: string): boolean {
  if (!multiBuyIn(line)) return false;
  let rest = line;
  for (const words of [BUY_GET, BUY_GET_NTH, CODE, BOGO, FOR]) rest = rest.replace(words, ' ');
  return !/[\p{L}\d]/u.test(rest.replace(MONEY, ' ').replace(OFFER_WORDS, ' '));
}

/** A multi-buy offer an order used. */
export interface OrderOffer {
  /** The places in the order's items of the games it covers; none when the email doesn't make that clear. */
  items: number[];
  /** What was paid for those games together, before tax and shipping; null when that isn't clear. */
  paidCents: number | null;
}

/** An item as an email shows it: the line its title is on and the line its price is on. */
export interface OfferItem {
  priceCents: number | null;
  quantity: number;
  from: number;
  at: number;
  /** Its price was reduced to nothing ("$30.00 $0.00"). */
  reduced: boolean;
}

/**
 * The multi-buy offer an order used, or null when its email doesn't clearly show one: an offer that's only advertised
 * (nothing free, nothing taken off) doesn't count, and nor does a gift with no offer named. The offer's games are the ones
 * marked with it; with too few marked, all of the order's, but only when their number fits the offer (three or six for "3 for 2").
 * lines: the email's, up to the order's total. goods: what the order's items came to, as its total may have it.
 */
export function orderOfferIn(lines: readonly TotalsLine[], items: readonly OfferItem[], goods: { cents: readonly number[]; discountCents: number | null } | null): OrderOffer | null {
  if (items.length === 0) return null;
  const unclear: OrderOffer = { items: [], paidCents: null };
  const units = (list: readonly OfferItem[]) => list.reduce((sum, item) => sum + item.quantity, 0);
  const last = Math.max(...items.map((item) => item.at));
  const offers: MultiBuy[] = [];
  const marked = new Set<number>();
  let markedOff = 0;
  lines.forEach(({ line, amounts }, i) => {
    const offer = multiBuyIn(line);
    const off = amounts.length > 0 && amounts.every((a) => a.cents < 0);
    if (!offer || (!off && !isOfferLine(line))) return;
    offers.push(offer);
    // Between an item's title and its price, else under the item before it.
    let of = items.findIndex((item) => item.from < i && i <= item.at);
    if (of < 0) items.forEach((item, n) => { if (item.at < i && (of < 0 || item.at > items[of]!.at)) of = n; });
    if (of < 0) return;
    marked.add(of);
    if (off) markedOff -= amounts[0]!.cents;
  });
  const inTotals = offerDiscountIn(lines.slice(last + 1));
  if (inTotals) offers.push(inTotals.offer);
  const offer = offers[0];
  // Reduced to nothing, but no offer named: there was one, and which games it covers isn't said.
  if (!offer) return items.some((item) => item.reduced) ? unclear : null;
  const free = items.some((item) => item.priceCents === 0);
  if (!free && !markedOff && !inTotals) return null;
  if (offers.some((o) => o.covers !== offer.covers || o.free !== offer.free)) return unclear;

  const all = items.map((_, n) => n);
  const byMarks = units(all.filter((n) => marked.has(n)).map((n) => items[n]!)) >= offer.covers;
  if (!byMarks && units(items) % offer.covers !== 0) return unclear;
  const covered = byMarks ? all.filter((n) => marked.has(n)) : all;
  if (covered.some((n) => items[n]!.priceCents === null)) return { items: covered, paidCents: null };
  const sum = (list: readonly number[]) => list.reduce((cents, n) => cents + (items[n]!.priceCents ?? 0) * items[n]!.quantity, 0);
  const shown = sum(covered);
  const off = markedOff || inTotals?.discountCents || 0;
  if (off === 0) return { items: covered, paidCents: shown };

  // The prices shown may have the offer taken off already: the order's total tells.
  let takeOff: boolean | null = covered.some((n) => items[n]!.priceCents === 0) ? false : inTotals ? true : null;
  if (goods) {
    const other = goods.discountCents ?? 0;
    const sums = goods.cents.flatMap((cents) => [cents, ...(other !== off ? [cents + other] : []), ...(other > off ? [cents + other - off] : [])]);
    // A price for several, shared out, can be a cent out for each.
    const comesTo = (cents: number) => sums.some((s) => Math.abs(s - cents) <= units(items));
    const before = comesTo(sum(all) - off);
    const already = comesTo(sum(all));
    takeOff = before === already ? null : before;
  }
  const paidCents = takeOff === null ? null : shown - (takeOff ? off : 0);
  return { items: covered, paidCents: paidCents !== null && paidCents > 0 ? paidCents : null };
}

/**
 * An order's items with what was paid for its offer's games spread evenly over them, a free one included. Prices are for
 * one copy, so the cents that don't divide go to whole lines, those with the most copies first; they add up to the cent
 * unless no line's copies fit what's left. The same items come back when it isn't clear what the offer covers or cost.
 */
export function spreadOffer<T extends { priceCents: number | null; quantity: number }>(items: readonly T[], offer: OrderOffer | null | undefined): readonly T[] {
  if (!offer || offer.paidCents === null) return items;
  const covered = [...new Set(offer.items)].filter((i) => items[i] && items[i].quantity > 0);
  const copies = covered.reduce((sum, i) => sum + items[i]!.quantity, 0);
  if (!copies) return items;
  const each = Math.floor(offer.paidCents / copies);
  let left = offer.paidCents - each * copies;
  const spread = [...items];
  for (const i of covered.sort((a, b) => items[b]!.quantity - items[a]!.quantity || a - b)) {
    const item = items[i]!;
    const extra = item.quantity <= left ? 1 : 0;
    left -= extra * item.quantity;
    spread[i] = { ...item, priceCents: each + extra };
  }
  return spread;
}
