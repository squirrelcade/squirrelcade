import { describe, expect, it } from 'vitest';
import { wikiGames, wikiHeadingGames } from '@squirrelcade/core';
import { wikiCatalogEntries } from './wikipedia.js';

/** D303: consoles whose games have no table (the Channel F), or mostly came out elsewhere (the Pippin). */
describe('new built-in consoles', () => {
  const options = { region: 'north-america', includeDigitalOnly: false, includeUnlicensed: false };

  it('reads the Channel F\'s cartridges from the page\'s headings', () => {
    const html = `<h2 id="Videocarts">Videocarts</h2>
      <h3 id="a"><i>Videocart-1: Tic-Tac-Toe / Shooting Gallery / Doodle</i></h3><p>It holds three games.</p>
      <div class="mw-heading"><h3 id="b">Videocart-2: Desert Fox / Shooting Gallery</h3><span>[edit]</span></div>
      <h3 id="c">Videocart 9: Drag Strip</h3><h3>Videocart-6: Math Quiz I (Addition &amp; Subtraction)</h3>
      <h2>References</h2>`;
    expect(wikiGames(html)).toEqual([]);
    const games = wikiHeadingGames(html, 'fairchild-channel-f');
    // A game on two cartridges names neither.
    expect(games.map((g) => g.titles)).toEqual([
      ['Tic-Tac-Toe / Shooting Gallery / Doodle', 'Videocart-1', 'Tic-Tac-Toe', 'Doodle'],
      ['Desert Fox / Shooting Gallery', 'Videocart-2', 'Desert Fox'],
      ['Drag Strip', 'Videocart-9'],
      ['Math Quiz I (Addition & Subtraction)', 'Videocart-6'],
    ]);
    expect(wikiCatalogEntries(games, options).entries.map((e) => e.targetStatus)).toEqual(['required', 'required', 'required', 'required']);
    // Only a console known to list its games in headings is read that way.
    expect(wikiHeadingGames(html, 'vectrex')).toEqual([]);
  });

  it('takes every region\'s games for the Pippin, and still leaves other regions out elsewhere', () => {
    const html = `<h3>Commercially released games</h3><table class="wikitable"><tr><th>Title</th><th>Regions released</th></tr>
      <tr><td>Harbor Lights</td><td>NA</td></tr><tr><td>Paper Lanterns</td><td>JP</td></tr><tr><td>Both Coasts</td><td>JP, NA</td></tr><tr><td>Never Out</td><td></td></tr></table>`;
    const every = wikiCatalogEntries(wikiGames(html), { ...options, everyRegion: true });
    expect(every.entries.map((e) => [e.title, e.region, e.targetStatus])).toEqual([
      ['Harbor Lights', 'north-america', 'required'],
      ['Paper Lanterns', 'japan', 'required'],
      ['Both Coasts', 'north-america', 'required'],
    ]);
    expect(every.skipped.region).toBe(1);
    expect(wikiCatalogEntries(wikiGames(html), options).entries.map((e) => e.title)).toEqual(['Harbor Lights', 'Both Coasts']);
  });
});
