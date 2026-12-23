import { describe, expect, it } from 'vitest';
import { multiBuyIn } from './offers.js';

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
