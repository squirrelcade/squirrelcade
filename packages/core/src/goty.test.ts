import { describe, expect, it } from 'vitest';
import { gameOfTheYearWins, gotyYear } from './goty.js';

/** Shaped like Wikipedia's "List of Game of the Year awards", with made-up winners. */
const ARTICLE = `
==Awards==
===Some Magazine===
{| class="wikitable"
|-
| 2001 || ''[[Not Counted]]''
|}
===[[British Academy Games Awards|BAFTA Games Awards]]===
{| class="wikitable sortable"
! Year !! Game !! Genre
|-
| rowspan="2" | 1997/1998<ref name="a">Ref with ''italics''</ref>
| Console: ''[[Moon Quest (1997 video game)|Moon Quest]]'' || Role-playing
|-
| Computer: ''Star {{Not a typo|Hop|Per}}'' || Platformer
|-
| [[15th Awards|2019]] || ''[[Sun Quest]]'' || Role-playing
|}
===The Game Awards===
{| class="wikitable"
|-
! Year !! Game
|-
! 2018
| ''[[Moon Quest (2018 video game)|Moon Quest]]''
|}
`;

describe('games of the year', () => {
  it("reads the five awards' winners, with years that span rows or link to the ceremony", () => {
    expect(gameOfTheYearWins(ARTICLE)).toEqual([
      { award: 'BAFTA', year: '1997/1998', title: 'Moon Quest' },
      { award: 'BAFTA', year: '1997/1998', title: 'Star HopPer' },
      { award: 'BAFTA', year: '2019', title: 'Sun Quest' },
      { award: 'The Game Awards', year: '2018', title: 'Moon Quest' },
    ]);
    expect(gotyYear({ year: '1997/1998' })).toBe(1997);
    expect(gameOfTheYearWins('No tables here')).toEqual([]);
  });
});
