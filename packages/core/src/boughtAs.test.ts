import { describe, expect, it } from 'vitest';
import { guessBoughtAs, statedCondition } from './boughtAs.js';

describe('guessBoughtAs', () => {
  it.each(['Amazon', 'amazon.com', 'Amazon.com', 'Limited Run Games', 'Video Games Plus', 'videogamesplus', 'videogamesplus.ca'])('takes a game from %s as new', (store) => {
    expect(guessBoughtAs(store, 'Hades - Nintendo Switch')).toBe('new');
  });

  it.each(['eBay', 'Mercari', 'ebay.co.uk'])('takes a game from %s as used', (store) => {
    expect(guessBoughtAs(store, 'Chrono Trigger (Super Nintendo)')).toBe('used');
  });

  it.each(['Used: Hades - Switch', 'Hades (Pre-Owned)', 'Hades, like new', 'Hades - not sealed', 'Hades opened, never played', 'Hades CIB', 'Hades disc only', 'Hades (Renewed)'])('lets "%s" win over a shop that sells new games', (listing) => {
    expect(guessBoughtAs('Amazon', listing)).toBe('used');
  });

  it.each(['Hades BRAND NEW SEALED', 'Hades factory sealed, complete in box', 'Hades - New', 'Hades (New)', 'Hades never opened', 'Hades unused', 'Hades Condition: New'])('lets "%s" win over eBay', (listing) => {
    expect(guessBoughtAs('eBay', listing)).toBe('new');
  });

  it.each(['New Super Mario Bros. Wii', 'New Nintendo 3DS XL', 'Hell Let Loose', 'Fallout 3 Complete Edition'])("doesn't take the title %s as a clue", (listing) => {
    expect(guessBoughtAs('Corner Games', listing)).toBeNull();
    expect(guessBoughtAs('Amazon', listing)).toBe('new');
    expect(guessBoughtAs('eBay', listing)).toBe('used');
  });

  it('says nothing for a shop on neither list', () => {
    expect(guessBoughtAs('GameStop', 'Hades')).toBeNull();
    expect(guessBoughtAs('Targeted Toys', 'Hades')).toBeNull();
    expect(guessBoughtAs('', 'Hades')).toBeNull();
  });

  it("goes by the owner's own lists", () => {
    const shops = { new: ['cornergames.com', ''], used: ['Amazon'] };
    expect(guessBoughtAs('Corner Games', 'Hades', shops)).toBe('new');
    expect(guessBoughtAs('Amazon', 'Hades', shops)).toBe('used');
    expect(guessBoughtAs('eBay', 'Hades', shops)).toBeNull();
  });
});

describe('statedCondition', () => {
  it('reads a value that is a condition, and nothing else', () => {
    for (const v of ['New', 'Brand New', 'new, sealed', 'Factory Sealed']) expect(statedCondition(v), v).toBe('new');
    for (const v of ['Used', 'Used - Like New', 'Pre-Owned', 'Very Good', 'Like new']) expect(statedCondition(v), v).toBe('used');
    for (const v of ['', 'New arrivals', 'see the new photos', 'Not new', 'Newcastle']) expect(statedCondition(v), v).toBeNull();
  });
});
