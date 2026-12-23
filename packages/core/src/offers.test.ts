import { describe, expect, it } from 'vitest';
import { isOfferLine, multiBuyIn, offerDiscountIn } from './offers.js';

describe('multiBuyIn', () => {
  it.each([
    ['Buy 2 get 1 free', 3, 1],
    ['BUY 2, GET 1 FREE -$30.00', 3, 1],
    ['Discount (Buy two games and get one game free)', 3, 1],
    ['Buy any 3 & get 2 for free!', 5, 2],
    ['Buy 2 Get 1 -$30.00', 3, 1],
    ['Offer: buy 1 get 1', 2, 1],
    ['Buy 2 get the 3rd free', 3, 1],
    ['Buy three, get your fourth game free', 4, 1],
    ['Promo code BUY2GET1FREE', 3, 1],
    ['B2G1', 3, 1],
    ['BOGO', 2, 1],
    ['3 for 2', 3, 1],
    ['3-for-2 offer -£20.00', 3, 1],
    ['Three for the price of two', 3, 1],
    ['Any 4 games for 2', 4, 2],
  ])('%s', (line, covers, free) => {
    expect(multiBuyIn(line)).toEqual({ covers, free });
  });

  it.each([
    'Buy 2 get 1 half price',
    'Buy 2 get 1 50% off',
    'Buy 2 get 10% off',
    'Buy 2 get $10 off',
    'Buy 2 get free shipping',
    'Buy 2 get 1 free gift',
    'Buy 2 get the 5th free',
    'BOGO 50% off',
    '3 for $20',
    '3 for 20',
    '3 for 2.50',
    '2 for 3',
    '2 for 1 players',
    'Free shipping',
    'Oak Racer (Switch) × 1 Free',
    'Discount -$30.00',
    '',
  ])('no offer: %s', (line) => {
    expect(multiBuyIn(line)).toBeNull();
  });
});

describe("a multi-buy offer's discount in an order's totals", () => {
  /** Totals as the reader hands them over: each line with its amounts, money off negative. */
  const totals = (...lines: string[]) =>
    offerDiscountIn(
      lines.map((line) => ({
        line,
        amounts: [...line.matchAll(/([-−]?)\s?[$£€](\d+)\.(\d\d)/g)].map((m) => ({ cents: (m[1] ? -1 : 1) * Number(m[2]! + m[3]!) })),
      })),
    );
  const b2g1 = { covers: 3, free: 1 };

  it.each([
    ['on the offer line', ['Subtotal $90.00', 'Buy 2 get 1 free -$30.00', 'Total $60.00']],
    ['in pounds', ['Subtotal £90.00', '3 for 2 -£30.00', 'Total £60.00']],
    ['positive, called a discount', ['Subtotal $90.00', 'Discount (Buy 2 get 1 free) $30.00', 'Total $60.00']],
    ['alone on the next line', ['Subtotal', '$90.00', 'Buy 2 get 1 free', '-$30.00', 'Total', '$60.00']],
    ['under a heading and the offer', ['Discount', 'Buy 2 get 1 free', '$30.00', 'Total', '$60.00']],
    ['a plain discount above the offer', ['Subtotal $90.00', 'Discount -$30.00', 'Buy 2 get 1 free', 'Shipping $5.00', 'Total $65.00']],
    ['a plain discount below the offer', ['Subtotal $90.00', 'Buy 2 get 1 free', 'Order discount $30.00', 'Total $60.00']],
    ['a stacked discount above the offer', ['Discount', '-$30.00', 'Buy 2 get 1 free', 'Total', '$60.00']],
    ['beside a coupon of its own', ['Buy 2 get 1 free -$30.00', 'Coupon SPRING5 -$5.00', 'Total $55.00']],
  ])('is found %s', (_, lines) => {
    expect(totals(...lines)).toEqual({ offer: b2g1, discountCents: 3000 });
  });

  it.each([
    ['no offer', ['Subtotal $90.00', 'Discount -$30.00', 'Total $60.00']],
    ['an offer with no amount', ['Subtotal $90.00', 'Buy 2 get 1 free', 'Total $90.00']],
    ['an amount of nothing', ['Buy 2 get 1 free -$0.00', 'Total $90.00']],
    ["a coupon that isn't the offer's", ['Buy 2 get 1 free', 'Coupon SPRING5 -$5.00', 'Total $85.00']],
    ['a price beside the offer', ['Buy 2 get 1 free $90.00', 'Total $90.00']],
    ['a price under the offer', ['Buy 2 get 1 free', '$90.00', 'Total $90.00']],
    ['a discount further away', ['Buy 2 get 1 free', 'Shipping $5.00', 'Discount -$9.00', 'Total $86.00']],
    ['two offers', ['Buy 2 get 1 free -$30.00', 'Buy 1 get 1 free -$20.00', 'Total $90.00']],
    ['a plain discount on each side', ['Discount -$30.00', 'Buy 2 get 1 free', 'Savings -$5.00', 'Total $55.00']],
    ['nothing at all', []],
  ])('is null for %s', (_, lines) => {
    expect(totals(...lines)).toBeNull();
  });
});

describe('a line that is only an offer', () => {
  it.each(['3 for 2', 'Buy 2 get 1 free', 'Discount (3 for 2) -$30.00', 'Mix and match: 3 for 2 on all games', 'B2G1 applied', '3 for 2 $30.00 off'])('is: %s', (line) => expect(isOfferLine(line)).toBe(true));
  it.each(['Acorn 3 for 2 Quest (Switch)', 'Acorn Quest (Switch) 3 for 2 $30.00', 'Discount -$30.00', 'Oak Racer 2'])("isn't: %s", (line) => expect(isOfferLine(line)).toBe(false));
});
