import { describe, expect, it } from 'vitest';
import { guideBack, guideEdits, guideFilters, guideLine, guideListParams, guidePage, guidePicks, guideQuestions, guideShow, magazinesTab, noGuides } from './gameGuides';

const none = { on: true, loading: false, guides: 0, mentions: 0, cited: 0 };

describe('the Magazines & guides tab', () => {
  it('counts the guides with the magazines', () => {
    expect(magazinesTab({ ...none, guides: 2, mentions: 3, cited: 1 })).toEqual({ label: 'Magazines & guides · 6', why: null });
  });

  it("isn't empty when a guide is all there is", () => {
    expect(magazinesTab({ ...none, guides: 1 })).toEqual({ label: 'Magazines & guides · 1', why: null });
  });

  it('says there is neither a guide nor a mention, once both have answered', () => {
    expect(magazinesTab({ ...none, loading: true }).why).toBeNull();
    const t = magazinesTab(none);
    expect(t.label).toBe('Magazines & guides');
    expect(t.why).toMatch(/guide/);
    expect(t.why).toMatch(/magazines/);
  });

  it('with Leaves off, counts only what the article cites', () => {
    expect(magazinesTab({ ...none, on: false, guides: 2, mentions: 2 }).why).toMatch(/is off/);
    expect(magazinesTab({ ...none, on: false, guides: 2, cited: 1 })).toEqual({ label: 'Magazines & guides · 1', why: null });
  });
});

describe("a guide's line", () => {
  it('leaves out what is not known', () => {
    expect(guideLine({ publisher: 'Nintendo', year: 1994, pages: 116, problem: null })).toBe('Nintendo · 1994 · 116 pages');
    expect(guideLine({ publisher: null, year: null, pages: 1, problem: null })).toBe('1 page');
    expect(guideLine({ publisher: null, year: null, pages: 0, problem: null })).toBe('');
  });

  it("says why a file can't be opened", () => {
    expect(guideLine({ publisher: 'Prima', year: 2001, pages: 0, problem: 'No pages in it' })).toBe('Prima · 2001 · No pages in it');
  });
});

describe('guideBack', () => {
  it('goes back to the page the guide was opened from, or to Leaves', () => {
    expect(guideBack({ from: '/collection?game=a%7CB' })).toEqual({ to: '/collection?game=a%7CB', label: 'Back to the game' });
    expect(guideBack({ from: '/leaves/guides?q=zelda' })).toEqual({ to: '/leaves/guides?q=zelda', label: 'Strategy guides' });
    expect(guideBack(null).to).toBe('/leaves');
    expect(guideBack({ from: '//example.com' }).to).toBe('/leaves');
  });
});

describe('guidePage', () => {
  it('names the page, the scan and, when asked, a width', () => {
    expect(guidePage(4, 12, 7)).toBe('/api/v1/magazines/guides/4/pages/12?v=7');
    expect(guidePage(4, 1, 7, 90)).toBe('/api/v1/magazines/guides/4/pages/1?v=7&w=90');
  });
});

describe("the Guides list's filters", () => {
  const counts = { all: 9, unmatched: 2, suggested: 3, general: 1 };

  it('says how many guides are under each, once the list has answered', () => {
    expect(guideFilters(counts, true).map((f) => f.label)).toEqual(['All · 9', 'No game yet · 2', 'Suggested · 3', 'General · 1']);
    expect(guideFilters(undefined, true).map((f) => f.label)).toEqual(['All', 'No game yet', 'Suggested', 'General']);
  });

  it('keeps them from a viewer, whatever the address asks for', () => {
    expect(guideFilters(counts, false)).toEqual([]);
    expect(guideShow('suggested', false)).toBe('all');
    expect(guideShow('suggested', true)).toBe('suggested');
    expect(guideShow('nonsense', true)).toBe('all');
    expect(guideShow(null, true)).toBe('all');
  });

  it('keeps the search and the filter together in the address', () => {
    expect(guideListParams('zelda', 'unmatched')).toEqual({ q: 'zelda', show: 'unmatched' });
    expect(guideListParams('', 'general')).toEqual({ show: 'general' });
    expect(guideListParams('', 'all')).toEqual({});
  });

  it('asks about each suggested game, and not about the linked ones', () => {
    const guide = {
      title: 'Zelda Guide',
      games: [
        { title: 'Zelda II', source: 'owner' as const, state: 'linked' as const },
        { title: 'Zelda', source: 'name' as const, state: 'suggested' as const },
        { title: 'Zelda III', source: 'name' as const, state: 'suggested' as const },
      ],
    };
    expect(guideQuestions(guide, true)).toEqual([
      { title: 'Zelda', ask: 'Is it for Zelda?', yes: 'Yes, Zelda Guide is for Zelda', no: "No, Zelda Guide isn't for Zelda" },
      { title: 'Zelda III', ask: 'Is it for Zelda III?', yes: 'Yes, Zelda Guide is for Zelda III', no: "No, Zelda Guide isn't for Zelda III" },
    ]);
    expect(guideQuestions(guide, false)).toEqual([]);
    expect(guideQuestions({ ...guide, games: [] }, true)).toEqual([]);
  });

  it('removes only linked games, and says what marking a general book does', () => {
    const linked = { title: 'Zelda II', source: 'name' as const, state: 'linked' as const };
    const suggested = { title: 'Zelda', source: 'name' as const, state: 'suggested' as const };
    const one = guideEdits({ title: 'Zelda Guide', general: false, games: [linked] });
    expect(one.remove).toEqual([{ title: 'Zelda II', label: 'Remove Zelda II from Zelda Guide' }]);
    expect(one.general).toMatchObject({ to: true, label: 'Zelda Guide is a general book' });
    expect(one.general.note).toContain('Its game above is taken off.');
    const two = guideEdits({ title: 'Zelda Guide', general: false, games: [linked, suggested] });
    expect(two.remove).toHaveLength(1);
    expect(two.general.note).toContain('Its games above are taken off.');
    expect(guideEdits({ title: 'Zelda Guide', general: false, games: [] }).general.note).not.toContain('taken off');
    expect(guideEdits({ title: 'Top Secret Codes', general: true, games: [] }).general).toMatchObject({ to: false, label: "Top Secret Codes isn't a general book" });
  });

  it('offers each title once, without the games already linked', () => {
    const found = [{ title: 'Zelda' }, { title: 'Zelda II' }, { title: 'Zelda' }, { title: 'Zelda III' }];
    const games = [
      { title: 'Zelda II', source: 'owner' as const, state: 'linked' as const },
      { title: 'Zelda III', source: 'name' as const, state: 'suggested' as const },
    ];
    expect(guidePicks(found, games)).toEqual(['Zelda', 'Zelda III']);
  });

  it('says why a list is empty', () => {
    expect(noGuides('', 'suggested')).toBe('No suggestions are waiting for you.');
    expect(noGuides('zelda', 'suggested')).toBe('No guide here matches that.');
    expect(noGuides('zelda', 'all')).toBe('No guide matches that.');
  });
});
