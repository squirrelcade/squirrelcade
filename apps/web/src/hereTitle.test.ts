import { describe, expect, it } from 'vitest';
import { hereTitle } from './hereTitle';

describe("the title It's here starts from", () => {
  const item = { title: null, listingTitle: 'Acorn Quest Standard Edition [Import] - Nintendo Switch' };
  it('keeps a name typed in the search without picking a result', () => {
    expect(hereTitle(item, ' Acorn Quest ')).toBe('Acorn Quest');
    expect(hereTitle({ ...item, title: 'ACORN QUEST' }, 'Acorn Quest')).toBe('Acorn Quest');
  });
  it("falls back to the game's title, then the listing's", () => {
    expect(hereTitle({ ...item, title: 'ACORN QUEST' }, '  ')).toBe('ACORN QUEST');
    expect(hereTitle(item, '')).toBe(item.listingTitle);
    expect(hereTitle(null, '')).toBe('');
  });
});
