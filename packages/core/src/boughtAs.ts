import { orderStore } from './orders.js';

/** How a game just bought most likely comes: new (sealed) or used; null when neither the shop nor the listing says. */
export type BoughtAs = 'new' | 'used' | null;

/** Shops that sell new games, by name or web address. A shop that sells both (GameStop) is on neither list: its listing says. */
export const NEW_SHOPS_DEFAULT = ['Amazon', 'Target', 'Walmart', 'Best Buy', 'Limited Run Games', 'Super Rare Games', 'Fangamer', 'Play-Asia', 'Video Games Plus'] as const;
/** Shops where people sell what they have, by name or web address. */
export const USED_SHOPS_DEFAULT = ['eBay', 'Mercari'] as const;

// "New" alone says nothing in a listing ("New Super Mario Bros.", "New Nintendo 3DS"), nor do "loose" and
// "complete" ("Hell Let Loose", "Complete Edition"): each counts only in words a seller would use.
const UNTOUCHED = /\b(?:never|not)[ -](?:been[ -])?(?:used|opened|played)\b|\bun(?:used|opened|played)\b/gi;
const NOT_NEW = /\b(?:not|isn'?t|no longer)[ -](?:factory[ -])?(?:sealed|(?:brand[ -])?new)\b|\bunsealed\b|\bre-?sealed\b|\blike[ -]new\b/i;
const USED = /\b(?:used|pre-?owned|pre-?played|second[ -]?hand|opened|open[ -]box|refurbished|renewed)\b/i;
const NEW = /\b(?:sealed|brand[ -]?new|b?nib|new in (?:box|package|(?:shrink[ -]?)?wrap)|condition:? *new)\b|[-–—,|([/]\s*new\s*[)\]]?\s*$/i;
const HANDLED = /\bcib\b|\bcomplete (?:in|with) (?:the )?(?:original )?(?:box|case|manual)\b|\bloose (?:cart(?:ridge)?|dis[ck]|game)\b|[-–—,|([]\s*loose\s*[)\]]?\s*$|\b(?:cart(?:ridge)?|dis[ck]|game) only\b|\b(?:no|missing) (?:box|case|manual)\b|\b(?:very )?good condition\b|\btested\b/i;

/** What a listing's own words say. */
function fromWords(listing: string): BoughtAs {
  const text = listing.replace(/’/g, "'");
  if (NOT_NEW.test(text)) return 'used';
  const rest = text.replace(UNTOUCHED, ' ');
  if (USED.test(rest)) return 'used';
  if (rest !== text || NEW.test(text)) return 'new';
  return HANDLED.test(text) ? 'used' : null;
}

/** A shop as it's compared: a web address by its shop's name, in lower-case words. */
function shopWords(shop: string): string {
  const s = shop.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const name = /^[^\s@]+\.[a-z]{2,}$/i.test(s) ? orderStore(`shop@${s}`) : s;
  return name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function isOneOf(store: string, shops: readonly string[]): boolean {
  const mine = shopWords(store);
  if (!mine) return false;
  return shops.some((shop) => {
    const s = shopWords(shop);
    return s !== '' && (mine.startsWith(`${s} `) || mine.replace(/ /g, '') === s.replace(/ /g, ''));
  });
}

/**
 * The best guess of whether a game bought is new or used, from its listing and its shop. The listing's own words
 * win ("used" from a shop that sells new games, "brand new sealed" on eBay); without any, the shop decides.
 */
export function guessBoughtAs(store: string, listing: string, shops: { new: readonly string[]; used: readonly string[] } = { new: NEW_SHOPS_DEFAULT, used: USED_SHOPS_DEFAULT }): BoughtAs {
  const said = fromWords(listing);
  if (said) return said;
  if (isOneOf(store, shops.used)) return 'used';
  return isOneOf(store, shops.new) ? 'new' : null;
}

const NEW_WORDS =
  /^(?:(?:brand[ -])?new|(?:factory |new |brand new )*(?:factory )?sealed|(?:brand )?new(?:,| &| and| -|\/)? ?(?:factory )?sealed|(?:brand )?new in (?:the )?(?:box|package|packaging|wrap|shrink ?wrap))$/i;
const USED_WORDS =
  /^(?:(?:used|pre-?\s?owned|pre-?\s?played|second[ -]?hand)(?:\s*[-–—:,/]\s*(?:like new|very good|good|acceptable|fair|poor))?|like new|very good|good|acceptable|fair|poor|(?:seller |manufacturer |certified )?refurbished|renewed|open(?:ed)? box|complete in box|cib|loose)$/i;

/**
 * What an email's own condition wording means, such as "Brand New" or "Used - Like New". The whole
 * value has to be a condition: a sentence that only holds the word "new" says nothing.
 */
export function statedCondition(value: string): BoughtAs {
  const said = value.replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');
  if (NEW_WORDS.test(said)) return 'new';
  return USED_WORDS.test(said) ? 'used' : null;
}
