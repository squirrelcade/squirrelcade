import { describe, expect, it } from 'vitest';
import { itemPriceSaid } from './comingPrice';

describe('itemPriceSaid', () => {
  it("says the item's own price, without the order's total", () => {
    expect(itemPriceSaid({ itemCents: 2000, orderCents: 5000 }, 'USD')).toBe('item $20.00');
  });
  it("keeps an unknown price unknown, with the whole order's total beside it", () => {
    expect(itemPriceSaid({ itemCents: null, orderCents: 5000 }, 'USD')).toBe('price unknown · the whole order was $50.00');
  });
  it('says when the email gave no price at all', () => {
    expect(itemPriceSaid({ itemCents: null, orderCents: null }, 'USD')).toBe('no price in the email');
  });
});
