// Deal check's extension: Amazon pages outside Video Games get no badges (extension/amazonDept.js).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

type Page = { alias?: string | null; category?: string | null; breadcrumb?: string | null; product?: boolean };
const file = fileURLToPath(new URL('../../../extension/amazonDept.js', import.meta.url));
const scope: { squirrelcadeAmazonOutsideGames?: (p: Page) => boolean } = {};
new Function('globalThis', readFileSync(file, 'utf8'))(scope);
const outside = (p: Page) => scope.squirrelcadeAmazonOutsideGames!(p);

describe('Deal check on Amazon pages that aren’t games', () => {
  it('leaves out a product page in another department', () => {
    expect(outside({ product: true, breadcrumb: 'Tools & Home Improvement › Lighting & Ceiling Fans › Lamps', category: 'hi' })).toBe(true);
    expect(outside({ product: true, category: 'fashion' })).toBe(true);
  });

  it('reads a product page in Video Games', () => {
    expect(outside({ product: true, breadcrumb: 'Video Games › PlayStation 5 › Games', category: 'videogames' })).toBe(false);
    expect(outside({ product: true, category: 'videogames' })).toBe(false);
    expect(outside({ product: true, breadcrumb: 'Jeux vidéo › Nintendo Switch › Jeux' })).toBe(false);
  });

  it('reads a page that doesn’t say its department', () => {
    expect(outside({ product: true })).toBe(false);
    expect(outside({})).toBe(false);
  });

  it('leaves out a search in another department, reads one in Video Games or All Departments', () => {
    expect(outside({ alias: 'garden', category: 'garden' })).toBe(true);
    expect(outside({ alias: 'toys-and-games' })).toBe(true);
    expect(outside({ alias: 'videogames' })).toBe(false);
    expect(outside({ alias: 'aps' })).toBe(false);
    expect(outside({ alias: null })).toBe(false);
  });
});
