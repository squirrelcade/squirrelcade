// Deal check's extension: which PriceCharting result is the listing's game (extension/rankPrices.js).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

type Product = { title: string; console: string };
const file = fileURLToPath(new URL('../../../extension/rankPrices.js', import.meta.url));
const scope: { squirrelcadeRankPrices?: (p: Product[], title: string, platform?: string, listing?: string) => Product[] } = {};
new Function('globalThis', readFileSync(file, 'utf8'))(scope);
const rank = (p: Product[], title: string, platform?: string, listing?: string) => scope.squirrelcadeRankPrices!(p, title, platform, listing).map((x) => x.title);

describe('Deal check picking PriceCharting’s product', () => {
  it('doesn’t pick a sequel the listing doesn’t name', () => {
    const products = [
      { title: 'White Knight Chronicles II', console: 'Playstation 3' },
      { title: 'White Knight Chronicles International Edition', console: 'Playstation 3' },
    ];
    expect(rank(products, 'White Knight Chronicles', 'Playstation 3', 'White Knight Chronicles International Edition - Playstation 3')[0])
      .toBe('White Knight Chronicles International Edition');
    expect(rank(products, 'White Knight Chronicles II', 'Playstation 3', 'White Knight Chronicles 2 PS3')[0]).toBe('White Knight Chronicles II');
  });

  it('prefers the listing’s console and the game’s own name', () => {
    const products = [
      { title: 'Halo 3', console: 'Xbox One' },
      { title: 'Halo 3 Limited Edition', console: 'Xbox 360' },
      { title: 'Halo 3', console: 'Xbox 360' },
    ];
    expect(rank(products, 'Halo 3', 'Xbox 360', 'Halo 3 Xbox 360 CIB')[0]).toBe('Halo 3');
  });
});
