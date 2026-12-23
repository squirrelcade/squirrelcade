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
