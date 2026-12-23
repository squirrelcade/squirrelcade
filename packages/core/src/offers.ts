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
