import { money } from './format';

/**
 * What On the way says about an item's price. An email that prices no item (Walmart's, with several
 * things in the order) leaves it unknown: the order's total goes beside it, never a share of it.
 */
export function itemPriceSaid(item: { itemCents: number | null; orderCents: number | null }, currency: string): string {
  if (item.itemCents !== null) return `item ${money(item.itemCents, currency)}`;
  if (item.orderCents !== null) return `price unknown · the whole order was ${money(item.orderCents, currency)}`;
  return 'no price in the email';
}
