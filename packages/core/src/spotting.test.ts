import { describe, expect, it } from 'vitest';
import { wordsFromLines, type PageWord } from './magazines.js';
import { settingDefinitions } from './settings.js';
import { consolesPrinted, coversPc, issueVersion, likelyVersion, namedVersion, namesOtherConsole, scoresOn, spotBeyond, spotContext, spotIndex, spotIssue, spotTitles, spotWindow, withBeyond, type SpotCandidate, type SpotPage } from './spotting.js';

/** Words in a row, each 10 pixels tall unless given ("Super:30" is 30 tall). */
function line(text: string, y = 100): PageWord[] {
  let x = 0;
  return text.split(' ').map((t) => {
    const cut = /:(\d+)$/.exec(t);
    const word = cut ? t.slice(0, cut.index) : t;
    const height = Number(cut?.[1] ?? 10);
    const w: PageWord = { text: word, box: [x, y, x + word.length * 8, y + height] };
    x += word.length * 8 + 6;
    return w;
  });
}

const game = (title: string, platformKey = 'playstation-2', day = '2004-01-01', names?: string[]): SpotCandidate => ({ platformKey, title, day, ...(names ? { names } : {}) });

/** What a line of text finds among some games: each title's confidence. */
const conf = (text: string, games: Parameters<typeof spotTitles>[1], context?: string) =>
  Object.fromEntries(spotTitles(line(text), games, '2004-06-01', context === undefined ? undefined : spotContext([line(context)])).map((f) => [f.title, f.confidence]));

describe('the games on a magazine page (D192, D242)', () => {
  const candidates = [
    game('Super Metroid', 'super-nintendo', '1994-04-18'),
    game('The Legend of Zelda: A Link to the Past', 'super-nintendo', '1992-04-13'),
    game('Metroid', 'nintendo-entertainment-system', '1987-08-15'),
    game('Rampage', 'sega-genesis', '1988-01-01'),
    game('Super Metroid', 'arcade', '2010-01-01'),
  ];
  it('finds titles as runs of words, the longest winning, with their boxes', () => {
    const words = [...line('This month Super Metroid blasts onto the scene'), ...line('a rampage of action and A Link to the Past fans', 120)];
    const all = spotTitles(words, candidates, '1994-06-01');
    // "rampage" written small is a word, not the game: too unsure to ask about.
    expect(all.find((f) => f.title === 'Rampage')!.confidence).toBeLessThan(0.6);
    const found = all.filter((f) => f.confidence >= 0.6);
    // Between consoles with the same title, the one whose release is nearest the cover's date.
    expect(found.map((f) => [f.platformKey, f.title, f.printed])).toEqual([
      ['super-nintendo', 'Super Metroid', 'Super Metroid'],
      ['super-nintendo', 'The Legend of Zelda: A Link to the Past', 'A Link to the Past'],
    ]);
    // Two words written as a title: sure; the subtitle alone, less so.
    expect(found[0]!.confidence).toBeCloseTo(0.86);
    expect(found[0]!.evidence).toMatchObject({ as: 'title', words: 2, times: 1, caps: true, big: false });
    expect(found[1]!.confidence).toBeCloseTo(0.71);
    expect(found[1]!.evidence.as).toBe('subtitle');
    expect(found[0]!.box).toEqual([84, 100, 186, 110]);
  });
  it("makes a big magazine's 20,000 candidates ready once, and a page then takes milliseconds (It stays snappy)", () => {
    const many = Array.from({ length: 20_000 }, (_, i) => game(`Game ${Math.floor(i / 4)}${i % 4 ? ` Part ${i % 4}` : ''}`));
    const t0 = performance.now();
    const index = spotIndex([...many, ...candidates], '1994-06-01');
    const page = Array.from({ length: 60 }, (_, k) => line('Super Metroid blasts onto the scene with Game 12 Part 2 and more', 100 + k * 20)).flat();
    const t1 = performance.now();
    for (let p = 0; p < 20; p++) spotTitles(page, index, '1994-06-01');
    const t2 = performance.now();
    expect(t1 - t0).toBeLessThan(1500);
    expect((t2 - t1) / 20).toBeLessThan(150);
    // "Game 12" begins "Game 12 Part 1": a series' name, found surer as the longer title.
    expect(spotTitles(page, index, '1994-06-01').find((f) => f.title === 'Game 12 Part 2')).toBeTruthy();
    expect(index.startsOthers.has('game 12')).toBe(true);
    expect(index.startsOthers.has('game 12 part 2')).toBe(false);
  });
  it('counts a heading, and a title named again', () => {
    const words = [...line('Super:30 Metroid:30'), ...line('In Super Metroid you play Samus', 140)];
    const found = spotTitles(words, candidates, '1994-06-01');
    expect(found.find((f) => f.title === 'Super Metroid')!.confidence).toBe(1);
    expect(found.find((f) => f.title === 'Super Metroid')!.evidence).toMatchObject({ times: 2, big: true });
    // Its box is where the page names it most surely: the heading.
    expect(found.find((f) => f.title === 'Super Metroid')!.box).toEqual([0, 100, 102, 130]);
  });
  it("is surer of a whole long title or a numbered one, less of a series' name or the start of a longer title", () => {
    const more = [game('Medal of Honor: Rising Sun'), game('Suikoden IV'), game('Final Fantasy', 'nintendo-entertainment-system', '1990-05-01'), game('Final Fantasy VI', 'super-nintendo', '1994-04-02'), game('Ridge Racer')];
    expect(conf('We loved Medal of Honor Rising Sun a lot', more)).toEqual({ 'Medal of Honor: Rising Sun': 0.9 });
    expect(conf('then Suikoden IV arrives', more)).toEqual({ 'Suikoden IV': 0.91 });
    // A series' name: unsure. The same words going on into a longer title (Ridge Racer V): less sure again.
    expect(conf('every Final Fantasy fan', more)).toEqual({ 'Final Fantasy': 0.71 });
    expect(conf('Ridge Racer V is here', more)).toEqual({ 'Ridge Racer': 0.71 });
    // "Super" before a title is another game's title.
    expect(conf('the first Super Ridge Racer', more)).toEqual({ 'Ridge Racer': 0.71 });
  });
  it('meets a title however the page spaces, joins or hyphenates it', () => {
    const games = [game('Spider-Man'), game('Mega Man X'), game('F-Zero GX'), game('ZombiU')];
    for (const text of ['Spider-Man swings in', 'Spiderman swings in', 'Spider Man swings in']) expect(Object.keys(conf(text, games)), text).toEqual(['Spider-Man']);
    expect(Object.keys(conf('then Megaman X returns', games))).toEqual(['Mega Man X']);
    expect(Object.keys(conf('F-ZERO GX and FZero GX', games))).toEqual(['F-Zero GX']);
    expect(Object.keys(conf('play Zombi U now', games))).toEqual(['ZombiU']);
    // A title broken across a line, with the hyphen the break left.
    expect(Object.keys(spotTitles([...line('the new Spider-'), ...line('Man game', 120)], games, '2004-06-01'))).toHaveLength(1);
    // Not from the middle of a hyphenated word: "X-Men" has no "Men in Black".
    expect(conf('the X-Men in Black suits', [game('Men in Black')])).toEqual({});
  });
  it('reads "&" and "and", "II" and "2", a misread "Il", the article and the possessive as the same', () => {
    const games = [game('Sonic & Knuckles'), game("Super Ghouls'n Ghosts"), game('Quake II'), game('The Quest for the Rings'), game("Tony Hawk's Pro Skater"), game("Tom Clancy's Ghost Recon Advanced Warfighter")];
    expect(Object.keys(conf('Sonic and Knuckles', games))).toEqual(['Sonic & Knuckles']);
    expect(Object.keys(conf("Super Ghouls 'N' Ghosts", games))).toEqual(["Super Ghouls'n Ghosts"]);
    for (const text of ['Quake 2 is out', 'Quake Il is out', 'Quake || is out', 'Quake ll is out']) expect(Object.keys(conf(text, games)), text).toEqual(['Quake II']);
    // "I'll" is not a number.
    expect(conf("Quake I'll play later", games)).toEqual({});
    expect(Object.keys(conf('five Quest for the Rings, four Weird Birds', games))).toEqual(['The Quest for the Rings']);
    expect(Object.keys(conf('Tony Hawk Pro Skater and Tony Hawks Pro Skater', games))).toEqual(["Tony Hawk's Pro Skater"]);
    expect(conf('In Ghost Recon Advanced Warfighter you lead', games)).toEqual({ "Tom Clancy's Ghost Recon Advanced Warfighter": 0.87 });
  });
  it("gives a game's words to the game, not to its edition, and an edition doesn't make its game a series", () => {
    const games = [game('Lollipop Chainsaw: Premium Edition'), game('Lollipop Chainsaw')];
    expect(conf('get involved with Lollipop Chainsaw? Suda said', games)).toEqual({ 'Lollipop Chainsaw': 0.86 });
    // The edition alone stands for its game.
    expect(conf('get involved with Lollipop Chainsaw? Suda said', [games[0]!])).toEqual({ 'Lollipop Chainsaw: Premium Edition': 0.84 });
  });
  it("doesn't run a title through the end of a sentence, or through a comma that isn't the title's", () => {
    const games = [game('Burnout 3'), game('Band Hero'), game('Super Mario Bros. 3'), game('Hey You, Pikachu!')];
    expect(conf('We loved Burnout. 3 more games followed', games)).toEqual({});
    expect(conf('Rock Band, Hero of the day', games)).toEqual({});
    expect(Object.keys(conf('Super Mario Bros. 3 and Hey You, Pikachu! are here', games))).toEqual(['Super Mario Bros. 3', 'Hey You, Pikachu!']);
  });
  it("takes a title of one word for a game when the issue's text never writes it small, or with more to go on", () => {
    const games = [game('Dishonored'), game('Rampage'), game('Saturn'), game('Halo'), game('Halo 2')];
    const text = 'they went on a rampage and the rampage went on';
    // Never written small: likely (a maybe); with a console named after it, or in a heading and named again: sure.
    expect(conf('then Dishonored arrived', games, text)).toEqual({ Dishonored: 0.72 });
    expect(conf('then Dishonored (PS3, 360) arrived', games, text)).toEqual({ Dishonored: 0.82 });
    expect(conf('Dishonored:30 is here and Dishonored (PS3) too', games, text).Dishonored).toBeGreaterThanOrEqual(0.85);
    // An ordinary word of the issue, a console's name, a series' name: not by a capital alone.
    expect(conf('then Rampage arrived', games, text).Rampage).toBeLessThan(0.6);
    expect(conf('the Saturn arrived', games, text).Saturn).toBeLessThan(0.6);
    expect(conf('then Halo arrived', games, text).Halo).toBeLessThan(0.6);
  });
  it("asks about two ordinary words written as a title, and is sure of two that aren't both ordinary", () => {
    const games = [game('Snail Mail'), game('Contra Force'), game('Darkwing Duck'), game('Hard Hat'), game('American Football'), game('Driver 2')];
    const text = 'send it by snail or by mail if the snail gets the mail to the driver before the other driver plays football or more football';
    expect(conf('BY SNAIL MAIL: 8840 Wilshire', games, text)).toEqual({ 'Snail Mail': 0.8 });
    expect(conf('Chessmaster Contra Force Darkwing Duck', games, text)).toEqual({ 'Contra Force': 0.86, 'Darkwing Duck': 0.86 });
    // A capital going on after it is another title's word, unless it begins a title of its own (a list of games).
    expect(conf('then Hard Hat Mack arrived', games, text)).toEqual({ 'Hard Hat': 0.78 });
    // A word always written with a capital says nothing by its capital.
    expect(conf('what it did for American Football fans', games, text)).toEqual({ 'American Football': 0.8 });
    expect(conf('then Driver 2 arrived', games, text)).toEqual({ 'Driver 2': 0.85 });
  });
  it("finds a game by its other names, when they're names of two real words", () => {
    const games = [game('Wonder Boy: The Dragon’s Trap', 'sega-master-system', '1989-01-01', ['Wonder Boy III', 'Monster World II']), game('Turnabout', 'playstation', '2000-04-06', ['U-SA'])];
    expect(conf('Psycho Fox and Wonderboy III)', games)).toEqual({ 'Wonder Boy: The Dragon’s Trap': 0.85 });
    expect(conf('Good at Best Buy stores in the USA only', games)).toEqual({});
  });
  it("finds a game by its main title's one word when that's also one of its names, given more than a passing mention", () => {
    const batman = game('Batman: The Video Game', 'nintendo-entertainment-system', '2004-02-13', ['Batman', 'Batman NES']);
    const title = 'Batman: The Video Game';
    expect(conf('Batman:30 swings into action', [batman])[title]).toBeGreaterThanOrEqual(0.6);
    expect(conf('we played Batman and then Batman again', [batman])[title]).toBeGreaterThanOrEqual(0.6);
    // The film or the comic, as often as the game.
    expect(conf('he read a Batman comic yesterday', [batman])[title] ?? 0).toBeLessThan(0.6);
    // Not when the word isn't one of its names.
    expect(conf('Batman:30 swings into action', [game(title, 'nintendo-entertainment-system', '2004-02-13')])).toEqual({});
    // Two games by the same word: the one nearest the issue, asked about and never linked by itself.
    const both = conf('Batman:30 swings into action', [batman, game('Batman: Return', 'super-nintendo', '2004-05-20', ['Batman'])]);
    expect(Object.keys(both)).toEqual(['Batman: Return']);
    expect(both['Batman: Return']).toBeLessThan(0.85);
  });
  it("doesn't take the words for a disc or a kind of game as a game's name (Clueless: CD-ROM)", () => {
    const pc = [
      game('Clueless: CD-ROM', 'pc', '1996-01-01'),
      game('Pearl Harbor Trilogy: 1941 - Red Sun Rising', 'wii', '2003-07-05', ['Episode 1']),
      game('Opus Castle: Chapter II', 'pc'),
      game('Star Trail: Shadows over Riva', 'pc'),
    ];
    expect(conf('Runs from the CD-ROM: Windows 95 CD-ROM CD ROM', pc)).toEqual({});
    expect(conf('Play Episode 1 and Chapter II today', pc)).toEqual({});
    // The whole title is still the game's, and so is a subtitle of its own.
    expect(conf('New this month: Clueless CD-ROM', pc)).toHaveProperty(['Clueless: CD-ROM']);
    expect(conf('We visit Shadows over Riva', pc)).toHaveProperty(['Star Trail: Shadows over Riva']);
  });
  it("leaves out a main title or a subtitle that several games share, but not a main title with its number", () => {
    const games = [game('Batman: Return of the Joker'), game('Spider: Return of the Joker'), game('Tomb Raider: Legend'), game('Tomb Raider: Anniversary'), game('Rayman 2: The Great Escape'), game('Rayman 2: Revolution', 'playstation-2', '2004-03-01')];
    expect(conf('Tomb Raider is back with Return of the Joker', games)).toEqual({ 'Tomb Raider: Legend': 0.5, 'Batman: Return of the Joker': 0.5 });
    expect(conf('then Rayman 2 arrived', games)).toEqual({ 'Rayman 2: Revolution': 0.71 });
  });
  describe('what the rest of the issue settles (D242)', () => {
    const page = (n: number, ...lines: string[]): SpotPage => {
      const words = lines.flatMap((l, k) => line(l, 100 + k * 40));
      return { n, text: lines.map((l) => l.replace(/:\d+( |$)/g, '$1')).join('\n'), words };
    };
    const games = [game('Dead Space', 'playstation-3'), game('Contra Force', 'nintendo-entertainment-system'), game('Final Fantasy', 'nintendo-entertainment-system'), game('Final Fantasy VII', 'playstation'), game('Star Trek: The Next Generation', 'super-nintendo')];
    // The issue writes "dead" and "space" small: Dead Space is two ordinary words, a maybe by a capital alone.
    const small = page(40, 'the dead of space and the dead of night in space');
    const find = (pages: SpotPage[], over: Partial<Parameters<typeof spotIssue>[2]> = {}) =>
      spotIssue([...pages, small], spotIndex(games, '2004-06-01'), { magazine: 'Next Generation', coverDay: '2004-06-01', linkAt: 0.85, askAt: 0.6, rules: new Map(), ...over }).map((m) => [m.page, m.title, m.state, m.confidence]);

    it('links a maybe when another page of the issue is sure of the game, or a review of it is cited for the issue', () => {
      const alone = page(9, 'then Dead Space arrived');
      expect(find([alone])).toEqual([[9, 'Dead Space', 'suggested', 0.8]]);
      // Its review's heading, the title again under it: sure there, so sure on page 9 too.
      const review = page(5, 'DEAD:30 SPACE:30', 'In Dead Space you are alone');
      expect(find([review, alone])).toEqual([
        [5, 'Dead Space', 'linked', 0.98],
        [9, 'Dead Space', 'linked', 0.9],
      ]);
      expect(find([alone], { cited: new Set(['deadspace']) })).toEqual([[9, 'Dead Space', 'linked', 0.9]]);
      // Left as each page alone says, when the issue isn't asked.
      expect(find([review, alone], { evidence: false })[1]).toEqual([9, 'Dead Space', 'suggested', 0.8]);
    });

    it('holds a maybe likely on two lesser things, for an owner who links at a lower bar', () => {
      // Named on two pages, and this page names its console: likely, under the usual bar.
      const pages = [page(9, 'then Dead Space arrived on PlayStation 3'), page(12, 'and Dead Space again')];
      expect(find(pages)[0]).toEqual([9, 'Dead Space', 'suggested', 0.82]);
      expect(find(pages, { linkAt: 0.8 })[0]![2]).toBe('linked');
    });

    it("asks about two words found once with nothing else to go on, and is sure of them when another page names the game", () => {
      expect(find([page(9, 'Chessmaster and Contra Force here')])).toEqual([[9, 'Contra Force', 'suggested', 0.84]]);
      expect(find([page(9, 'Chessmaster and Contra Force here'), page(30, 'a Contra Force tip')]).map((m) => m[2])).toEqual(['linked', 'linked']);
    });

    it("leaves out a series' name beside a game of the series, and the magazine's own name", () => {
      expect(find([page(9, 'In Final Fantasy VII every Final Fantasy fan cries')])).toEqual([[9, 'Final Fantasy VII', 'linked', 0.95]]);
      expect(find([page(9, 'Next Generation investigates the launch')])).toEqual([]);
    });

    it("keeps the owner's answers over everything", () => {
      const rules = new Map([['deadspace|Next Generation', 'not'], ['contraforce|*', 'game:nintendo-entertainment-system|Contra Force']]);
      expect(find([page(9, 'then Dead Space arrived'), page(10, 'a Contra Force tip')], { rules })).toEqual([[10, 'Contra Force', 'linked', 1]]);
    });

    describe('when a page read as Japanese names other consoles', () => {
      // Dead Space is a PlayStation 3 game here.
      const review = (n: number, ...consoles: string[]) => page(n, 'DEAD:30 SPACE:30', 'In Dead Space you are alone', ...consoles);
      const findJa = (pages: Parameters<typeof find>[0], o: Parameters<typeof find>[1] = {}) => find(pages, { ...o, japanese: true });
      const asked = [[5, 'Dead Space', 'suggested', 0.82]];
      const linked = [[5, 'Dead Space', 'linked', 0.98]];

      it('asks about a game that is on none of them, whatever bar the owner links at', () => {
        expect(findJa([review(5, 'Super Nintendo')])).toEqual(asked);
        expect(findJa([review(5, 'Super Nintendo')], { linkAt: 0.7 })).toEqual(asked);
        expect(findJa([review(5, 'Super Nintendo')], { evidence: false })).toEqual(asked);
        // The Japanese console counts as the one it is.
        expect(findJa([review(5, 'Super Famicom')])).toEqual(asked);
      });

      it('links as before with its own console there, none, or one whose games are not known', () => {
        expect(findJa([review(5)])).toEqual(linked);
        expect(findJa([review(5, 'Super Nintendo', 'PlayStation 3')])).toEqual(linked);
        expect(findJa([review(5, 'Dreamcast')])).toEqual(linked);
        expect(findJa([review(5, 'Super Nintendo', 'Dreamcast')])).toEqual(linked);
      });

      it("keeps the owner's answer and a cited review", () => {
        const rules = new Map([['deadspace|*', 'game:playstation-3|Dead Space']]);
        expect(findJa([review(5, 'Super Nintendo')], { rules })).toEqual([[5, 'Dead Space', 'linked', 1]]);
        expect(findJa([review(5, 'Super Nintendo')], { cited: new Set(['deadspace']) })).toEqual(linked);
      });

      it('settles nothing on other pages, and is not settled by them', () => {
        const alone = page(9, 'then Dead Space arrived');
        expect(findJa([review(5, 'Super Nintendo'), alone])[1]).toEqual([9, 'Dead Space', 'suggested', 0.8]);
        expect(findJa([review(5, 'Super Nintendo'), review(7), alone])).toEqual([
          [5, 'Dead Space', 'suggested', 0.82],
          [7, 'Dead Space', 'linked', 0.98],
          [9, 'Dead Space', 'linked', 0.9],
        ]);
      });

      it('changes nothing in an issue not read as Japanese', () => {
        expect(find([review(5, 'Super Nintendo')])).toEqual(linked);
        expect(find([review(5, 'Super Nintendo')], { japanese: false })).toEqual(linked);
        expect(find([review(5, 'Super Nintendo'), page(9, 'then Dead Space arrived')])[1]).toEqual([9, 'Dead Space', 'linked', 0.9]);
      });
    });
  });

  it('checks an older issue for older games', () => {
    const w = (year: number) => spotWindow({ magazine: 'Computer and Video Games', year, month: 3 }, '2, 1', [], ['1989: 6, 1', '1994: 4, 1']);
    expect([w(1984).from, w(1984).to]).toEqual(['1978-03-01', '1985-03-28']);
    expect(w(1992).from).toBe('1988-03-01');
    expect(w(2004).from).toBe('2002-03-01');
    // A magazine about one company's consoles is checked for those only.
    const np = spotWindow({ magazine: 'Nintendo Power', year: 2004, month: 3 }, '2, 1', ['Nintendo Power: nintendo']);
    expect([np.keep('nintendo-gamecube'), np.keep('playstation-2')]).toEqual([true, false]);
  });
  it('counts a well-known PC magazine as PC until its owner says otherwise', () => {
    const pc = ['PC Gamer', 'PC Gamer (UK)', 'PC Gamer US', 'The PC Gamer', 'Computer Gaming World', 'Computer Games Strategy Plus', 'PC Accelerator', 'PC Games', 'Games for Windows: The Official Magazine', 'Electronic Entertainment'];
    expect(pc.filter((m) => !coversPc(m, ['Another Magazine: nintendo']))).toEqual([]);
    // Whole names only: these aren't PC magazines, or aren't only that.
    const others = ['Nintendo Power', 'Electronic Gaming Monthly', 'Computer and Video Games', 'Official U.S. PlayStation Magazine', 'Next Generation', 'PC Gamer Presents Consoles', 'PC Engine Fan'];
    expect(others.filter((m) => coversPc(m, []))).toEqual([]);
    // The owner's own line wins, an empty one too, and also for a name with a colon in it.
    expect(['PC Gamer: consoles', 'PC Gamer:', 'pc gamer: nintendo'].filter((l) => coversPc('PC Gamer', [l]))).toEqual([]);
    expect(coversPc('Games for Windows: The Official Magazine', ['Games for Windows: The Official Magazine: microsoft'])).toBe(false);
  });
  it('looks for PC games only in a magazine that covers them', () => {
    const kept = (makers: string[]) => {
      const w = spotWindow({ magazine: 'PC Gamer', year: 1998, month: 3 }, '2, 1', makers);
      return ['nintendo-64', 'playstation', 'a-console-without-a-mark', 'pc'].filter(w.keep);
    };
    const consoles = ['nintendo-64', 'playstation', 'a-console-without-a-mark'];
    expect(kept([])).toEqual(['pc']);
    expect(kept(['Another Magazine: consoles'])).toEqual(['pc']);
    const unknown = spotWindow({ magazine: 'Next Generation', year: 1998, month: 3 }, '2, 1', ['Another Magazine: pc']);
    expect([...consoles, 'pc'].filter(unknown.keep)).toEqual(consoles);
    expect(kept(['PC Gamer:'])).toEqual(consoles);
    expect(kept(['PC Gamer: nintendo'])).toEqual(['nintendo-64']);
    expect(kept(['PC Gamer: pc'])).toEqual(['pc']);
    expect(kept(['pc gamer: Nintendo , PC'])).toEqual(['nintendo-64', 'pc']);
    expect(kept(['PC Gamer: nintendo, sony'])).toEqual(['nintendo-64', 'playstation']);
    expect(kept(['PC Gamer: consoles, pc'])).toEqual([...consoles, 'pc']);
  });
  it('checks a well-known PC magazine for every console while there is no list of PC games', () => {
    const all = ['nintendo-64', 'playstation', 'a-console-without-a-mark', 'pc'];
    const kept = (makers: string[]) => all.filter(spotWindow({ magazine: 'PC Gamer', year: 1998, month: 3 }, '2, 1', makers, [], false).keep);
    expect(kept([])).toEqual(['nintendo-64', 'playstation', 'a-console-without-a-mark']);
    // The owner's own line still applies as written.
    expect(kept(['PC Gamer: pc'])).toEqual(['pc']);
    expect(kept(['PC Gamer: nintendo'])).toEqual(['nintendo-64']);
    // It still counts as a PC magazine, so the list is downloaded for it.
    expect(coversPc('PC Gamer', [])).toBe(true);
  });
  const byDefault = (year: number) =>
    spotWindow({ magazine: 'Computer and Video Games', year, month: 3 }, settingDefinitions['magazines.spotYears'].default, [], settingDefinitions['magazines.spotYearsOlder'].default);
  it('leaves an issue through 1989 with the years it had', () => {
    expect([byDefault(1989).from, byDefault(1989).to]).toEqual(['1983-03-01', '1990-03-28']);
  });
  it('looks one more year back for an issue from 1990 on', () => {
    expect([byDefault(1990).from, byDefault(1990).to]).toEqual(['1985-03-01', '1991-03-28']);
    expect([byDefault(2004).from, byDefault(2004).to]).toEqual(['2001-03-01', '2005-03-28']);
  });
  it("reads EGM's Review Crew and Nintendo Power's ratings", () => {
    expect(scoresOn('SUPER METROID Ed 9.0 9.0 9.5 9.0 Danyon', 'Electronic Gaming Monthly')).toBe('9.0 / 9.0 / 9.5 / 9.0');
    expect(scoresOn('Page 28 of 1994 issue 59', 'Electronic Gaming Monthly')).toBeNull();
    expect(scoresOn('POWER METER G 4.5 P 4.0 C 3.5 T 4.5', 'Nintendo Power')).toBe('G 4.5 · P 4.0 · C 3.5 · T 4.5');
  });
  it("looks through a page both ways where a second read made something else of a word (D244)", () => {
    const at = (text: string, x: number, alt?: string) => ({ text, box: [x, 100, x + 80, 120] as [number, number, number, number], ...(alt === undefined ? {} : { alt }) });
    const games = [
      { platformKey: 'dreamcast', title: 'Space Channel 5', day: '2000-06-04' },
      { platformKey: 'dreamcast', title: 'Jet Grind Radio', day: '2000-10-30' },
    ];
    // The first read got a letter short ("Chanel"); the second read it right.
    const first = [at('Space', 0), at('Chanel', 100), at('5', 200), at('is', 300), at('the', 400), at('funkiest', 500), at('game', 600), at('since', 700), at('Jet', 800), at('Grind', 900), at('Radio', 1000)];
    expect(spotTitles(first, games, '2000-08-01').map((s) => s.title)).toEqual(['Jet Grind Radio']);
    const both = first.map((w) => (w.text === 'Chanel' ? at('Chanel', 100, 'Channel') : w));
    const found = spotTitles(both, games, '2000-08-01');
    expect(found.map((s) => s.title).sort()).toEqual(['Jet Grind Radio', 'Space Channel 5']);
    expect(found.find((s) => s.title === 'Space Channel 5')!.printed).toBe('Space Channel 5');
    // A game both readings name is the same game once, no surer for being read twice.
    expect(found.find((s) => s.title === 'Jet Grind Radio')).toEqual(spotTitles(first, games, '2000-08-01')[0]);
    // And a second reading that names nothing changes nothing.
    expect(spotTitles(first.map((w) => (w.text === 'funkiest' ? at('funkiest', 500, 'funkiesl') : w)), games, '2000-08-01')).toEqual(spotTitles(first, games, '2000-08-01'));
  });
  it('finds a name joined to another word by a dash', () => {
    const games = ['After Burner', 'Sky Skipper', 'Kung Fu Master', 'Tank Battalion'].map((t) => game(t));
    expect(conf('an After Burner-style shooter', games)).toHaveProperty('After Burner');
    expect(conf('out in April—Sky Skipper is next', games)).toHaveProperty('Sky Skipper');
    expect(conf('the Kung Fu Master-Disk set', games)).toHaveProperty('Kung Fu Master');
    // Lower case inside a hyphenated word is ordinary text.
    expect(conf('a 25-tank battalion rolls in', games)).toEqual({});
  });
  it('reads past a trademark sign', () => {
    const games = [game('Blades of Steel'), game('The Legendary Axe')];
    expect(conf('Blades of Steel™ is on ice', games)).toHaveProperty('Blades of Steel');
    expect(conf('play The Legendary Axe™ today', games)).toHaveProperty('The Legendary Axe');
  });
  it('finds a name run together with what follows by dots, a price or a mark', () => {
    const games = ['Sonic the Hedgehog', 'Donkey Kong', 'Racket Attack', 'Mickey Mousecapade', 'Super Scrabble', 'Skate or Die', 'Crazy Castle', 'Gold Medal Challenge'].map((t) => game(t));
    expect(conf('SONIC THE HEDGEHOG......39.00', games)).toHaveProperty('Sonic the Hedgehog');
    expect(conf('Gold Medal Challenge$39.99', games)).toHaveProperty('Gold Medal Challenge');
    expect(conf('Donkey Kong...Dan', games)).toHaveProperty('Donkey Kong');
    expect(Object.keys(conf('*Racket Attack+Mickey Mousecapade*', games)).sort()).toEqual(['Mickey Mousecapade', 'Racket Attack']);
    expect(conf('SUPER SCRABBLE(NEW)', games)).toHaveProperty('Super Scrabble');
    expect(conf('Skate or Die,0', games)).toHaveProperty('Skate or Die');
    expect(conf('Woody Woodpecker.Crazy Castle', games)).toHaveProperty('Crazy Castle');
    // A name's own marks, a speck in a word, initials and an address stay whole.
    const whole = ['MegaMan.EXE Transmission', 'Luigi’s Mansion', 'Q*bert Qubes', 'U.S.A. Basketball', 'Warhammer 40,000 Squad', 'Quake Arena'].map((t) => game(t));
    for (const [text, title] of [
      ['play MegaMan.EXE Transmission today', 'MegaMan.EXE Transmission'],
      ['LUIGI.S MANSION is here', 'Luigi’s Mansion'],
      ['Q*bert Qubes is here', 'Q*bert Qubes'],
      ['U.S.A. Basketball is here', 'U.S.A. Basketball'],
      ['Warhammer 40,000 Squad is here', 'Warhammer 40,000 Squad'],
    ] as const) expect(conf(text, whole)).toHaveProperty([title]);
    expect(conf('see www.Quake.Arena.com for more', whole)).toEqual({});
  });
  it('reads an N alone between two words as "and"', () => {
    const games = ['Ghouls ’n Ghosts', 'Lock N Chase', 'Rock and Roll Racing', 'Crash Bandicoot N. Sane Trilogy', 'U.N. Squadron', 'NBA Jam', 'Sword and Sorcery'].map((t) => game(t));
    for (const [text, title] of [
      ['GHOULS N GHOSTS is here', 'Ghouls ’n Ghosts'],
      ['Ghouls and Ghosts is here', 'Ghouls ’n Ghosts'],
      ['Rock N Roll Racing is here', 'Rock and Roll Racing'],
      ['LOCK N CHASE is here', 'Lock N Chase'],
      ['Lock ’n’ Chase is here', 'Lock N Chase'],
      ['Lock and Chase is here', 'Lock N Chase'],
      ['Crash Bandicoot N. Sane Trilogy is here', 'Crash Bandicoot N. Sane Trilogy'],
      ['U N Squadron is here', 'U.N. Squadron'],
      ['N BA Jam is here', 'NBA Jam'],
    ] as const) expect(Object.keys(conf(text, games)), text).toEqual([title]);
    expect(conf('Sword N. Sorcery wrote this', games)).toEqual({});
  });
  it('keeps a nearer game as sure when the extra years are looked at too', () => {
    const near = '2003-01-01';
    const old = (title: string) => game(title, 'playstation', '2002-06-01');
    const both = (text: string, games: ReturnType<typeof game>[], from?: string) => conf(text, spotIndex(games, '2005-01-01', from));
    // The older game has the same subtitle, or the nearer one's title at the start of its own.
    for (const [text, title, older] of [
      ['play Desert Thunder Strike tonight', 'Rogue Wing: Desert Thunder Strike', 'Iron Hawk: Desert Thunder Strike'],
      ['play Silver Harbor tonight', 'Silver Harbor', 'Silver Harbor Racing'],
    ] as const) {
      const alone = both(text, [game(title)]);
      expect(alone, text).toHaveProperty([title]);
      expect(both(text, [game(title), old(older)], near), text).toEqual(alone);
      // Without the nearer window, the older game makes it less sure.
      expect(both(text, [game(title), old(older)])[title] ?? 0, text).toBeLessThan(alone[title]!);
    }
    // The nearer game has the words when both could be meant, in either order.
    const pair = [game('Silver Harbor: Night Watch Patrol'), old('Night Watch Patrol')];
    for (const games of [pair, [...pair].reverse()]) expect(Object.keys(both('play Night Watch Patrol tonight', games, near))).toEqual(['Silver Harbor: Night Watch Patrol']);
    // An older game with a name of its own is still found, and is judged against every game.
    expect(both('play Copper Lantern tonight', [game('Silver Harbor'), old('Copper Lantern')], near)).toHaveProperty(['Copper Lantern']);
    const harbor = [old('Silver Harbor'), game('Silver Harbor Racing')];
    expect(both('play Silver Harbor tonight', harbor, near)).toEqual(both('play Silver Harbor tonight', harbor));
  });
  it('says where the window begins without the extra years', () => {
    const issue = { magazine: 'Any', year: 1998, month: 4 };
    expect(spotWindow(issue, '2, 1, 1', [])).toMatchObject({ from: '1995-04-01', near: '1996-04-01', to: '1999-04-28' });
    expect(spotWindow(issue, '2, 1', [])).toMatchObject({ from: '1996-04-01', near: '1996-04-01' });
  });
});

describe('titles on a page printed top to bottom', () => {
  const games: SpotCandidate[] = [{ platformKey: 'super-nintendo', title: 'Super Metroid', day: '1994-04-18' }];
  /** Columns of Japanese, 20 wide, with this text down one of them. */
  const page = (text: string, width: number) =>
    wordsFromLines([
      ...[0, 1, 2, 3].map((i) => ({ text: 'これはゲームのきじです', box: [800 - i * 40, 100, 820 - i * 40, 500] as [number, number, number, number] })),
      { text, box: [300, 100, 300 + width, 900] },
    ]);
  const sure = (words: PageWord[]) => spotTitles(words, games, '1994-06-01')[0]?.confidence ?? 0;

  it("judges a title's size by its column's width, not its box's height", () => {
    expect(sure(page('Super Metroid', 20))).toBeGreaterThan(0);
    expect(sure(page('Super Metroid', 60))).toBeGreaterThan(sure(page('Super Metroid', 20)));
  });
  it('reads what follows a title down its column', () => {
    expect(sure(page('Super Metroid 3', 20))).toBeLessThan(sure(page('Super Metroid', 20)));
  });
});

describe('a page that names another console', () => {
  const known = new Set(['playstation-2', 'game-boy-advance', 'dreamcast', 'super-nintendo']);
  const other = (on: string[], named: string[]) => namesOtherConsole(on, named, known);

  it('says so when the game came out on none of the consoles named', () => {
    expect(other(['game-boy-advance', 'dreamcast'], ['playstation-2'])).toBe(true);
    expect(other(['dreamcast'], ['playstation-2', 'game-boy-advance'])).toBe(true);
  });
  it('says nothing when one of them is its own', () => {
    expect(other(['game-boy-advance', 'dreamcast'], ['dreamcast'])).toBe(false);
    expect(other(['dreamcast'], ['playstation-2', 'dreamcast'])).toBe(false);
  });
  it('says nothing when the page names no console', () => {
    expect(other(['dreamcast'], [])).toBe(false);
  });
  it("says nothing when it names one whose games aren't known here", () => {
    expect(other(['dreamcast'], ['xbox'])).toBe(false);
    expect(other(['dreamcast'], ['playstation-2', 'xbox'])).toBe(false);
  });
  it('counts a regional console as its base console, both ways', () => {
    expect(other(['super-nintendo'], ['super-famicom'])).toBe(false);
    expect(other(['super-famicom'], ['super-nintendo'])).toBe(false);
    expect(other(['dreamcast'], ['super-famicom'])).toBe(true);
  });
});

describe('a title out on several consoles', () => {
  const versions: SpotCandidate[] = [
    { platformKey: 'xbox', title: 'Star Raid 3', day: '2003-11-07' },
    { platformKey: 'playstation-2', title: 'Star Raid 3', day: '2004-03-24' },
    { platformKey: 'nintendo-gamecube', title: 'Star Raid 3', day: '2004-06-17' },
    { platformKey: 'sega-genesis', title: 'Old Raid', day: '2003-01-01' },
  ];
  const day = '2004-07-01';
  const issue = (text: string, rules: [string, string][] = []) => {
    const words = text.split(/\s+/).map((w, i) => ({ text: w, box: [i * 90, 100, i * 90 + 80, 130] as [number, number, number, number] }));
    return spotIssue([{ n: 4, text, words }], spotIndex(versions, day), { magazine: 'Games', coverDay: day, linkAt: 0.85, askAt: 0.6, rules: new Map(rules) }).map((m) => m.platformKey);
  };

  it('is the version on the one console the page names', () => {
    expect(issue('Star Raid 3 comes to Xbox')).toEqual(['xbox']);
    expect(issue('Star Raid 3 comes to PlayStation 2')).toEqual(['playstation-2']);
  });
  it('is the nearest release when the page names none of them, its own, or two', () => {
    expect(issue('Star Raid 3 comes home')).toEqual(['nintendo-gamecube']);
    expect(issue('Star Raid 3 comes to Dreamcast')).toEqual(['nintendo-gamecube']);
    expect(issue('Star Raid 3 comes to Xbox and GameCube')).toEqual(['nintendo-gamecube']);
    // Of the two it names, never a third.
    expect(issue('Star Raid 3 comes to Xbox, PlayStation 2')).toEqual(['playstation-2']);
  });
  it('counts two consoles in one run of words as two', () => {
    const three = versions.slice(0, 3);
    const text = 'Star Raid 3 for GameCube or for PlayStation 2';
    expect(namedVersion(three[2]!, three, ['playstation-2'], consolesPrinted(text), day)).toBeNull();
    // An issue that writes of both alike: the nearer release.
    const alike = new Map([['playstation-2', 5], ['nintendo-gamecube', 5]]);
    expect(issueVersion(three[2]!, three, ['playstation-2'], consolesPrinted(text), alike, day)).toBeNull();
  });
  it("keeps the owner's answers", () => {
    expect(issue('Star Raid 3 comes to Xbox', [['starraid3|*', 'game:playstation-2|Star Raid 3']])).toEqual(['playstation-2']);
    expect(issue('Star Raid 3 comes to Xbox', [['starraid3|*', 'notgame:xbox|Star Raid 3']])).toEqual(['nintendo-gamecube']);
  });
  it("takes the region's version the page names, else the nearest", () => {
    const both: SpotCandidate[] = [
      { platformKey: 'super-famicom', title: 'Star Raid', day: '1992-01-01' },
      { platformKey: 'super-nintendo', title: 'Star Raid', day: '1993-01-01' },
    ];
    const pick = (named: string[]) => namedVersion({ platformKey: 'arcade' }, both, named, new Set(), '1993-02-01')?.platformKey;
    expect(pick(['super-famicom'])).toBe('super-famicom');
    expect(pick(['super-nintendo'])).toBe('super-nintendo');
    expect(pick(['sega-genesis'])).toBeUndefined();
  });
  it('sees every console a line prints, and not a first PlayStation in a PlayStation 2', () => {
    expect([...consolesPrinted('SEGA MEGADRIVE & SNES, PlayStation 2')].sort()).toEqual(['playstation-2', 'sega-genesis', 'super-nintendo']);
  });
});

describe('the version of a game an issue means, when its page settles on none (D322)', () => {
  const on = (platformKey: string, day: string): SpotCandidate => ({ platformKey, title: 'Star Raid', day });
  const snes = on('super-nintendo', '1994-09-09');
  const genesis = on('sega-genesis', '1994-09-10');
  const master = on('sega-master-system', '1994-12-01');
  const pc = on('pc', '1994-12-01');
  const arcade = on('arcade', '1994-12-01');
  const all = [snes, genesis, master, pc, arcade];
  const cover = '1995-01-01';
  const pages = new Map([['pc', 90], ['super-nintendo', 40], ['sega-genesis', 30], ['sega-master-system', 1]]);
  const pick = (found: SpotCandidate, named: string[] = [], printed: string[] = [], counts: ReadonlyMap<string, number> = pages) =>
    issueVersion(found, all, named, new Set(printed), counts, cover)?.platformKey ?? null;

  it('is on the console the issue names on the most pages', () => {
    expect(pick(master)).toBe('super-nintendo');
    expect(pick(snes)).toBeNull();
  });
  it('is one the page names, when it names any', () => {
    expect(pick(master, ['sega-genesis'])).toBe('sega-genesis');
    expect(pick(master, ['sega-genesis', 'super-nintendo'])).toBe('super-nintendo');
    // One printed loosely counts beside them, but settles nothing alone.
    expect(pick(master, ['sega-genesis'], ['super-nintendo'])).toBe('super-nintendo');
    expect(pick(master, [], ['sega-master-system'])).toBeNull();
  });
  it("leaves an arcade game be, and takes the PC's only when the page names it", () => {
    expect(pick(arcade)).toBeNull();
    expect(pick(master, ['pc'])).toBe('pc');
    expect(pick(pc)).toBeNull();
  });
  it('is the nearest release when the issue names no console', () => {
    expect(pick(snes, [], [], new Map())).toBe('sega-master-system');
  });
  it('is one that is out or soon will be, however much the issue writes of another console', () => {
    expect(likelyVersion([on('super-nintendo', '1996-01-01'), master], cover, false, pages)).toBe(master);
  });
  it("counts a regional console's pages as its base's", () => {
    expect(likelyVersion([on('super-famicom', '1994-01-01'), master], cover, true, pages).platformKey).toBe('super-famicom');
  });
  it("is told by the issue's other pages", () => {
    const line = (text: string) => text.split(/\s+/).map((w, i) => ({ text: w, box: [i * 90, 100, i * 90 + 80, 130] as [number, number, number, number] }));
    const texts = ['Star Raid is here', 'Moon Patrol for the Super Nintendo', 'Moon Patrol on Super Nintendo', 'Moon Patrol on Sega Genesis'];
    const found = (n: number) => spotIssue(texts.slice(0, n).map((text, i) => ({ n: i + 4, text, words: line(text) })), spotIndex([snes, genesis, master, { platformKey: 'super-nintendo', title: 'Moon Patrol', day: '1994-01-01' }], cover), { magazine: 'Games', coverDay: cover, linkAt: 0.85, askAt: 0.6, rules: new Map() }).filter((m) => m.title === 'Star Raid').map((m) => m.platformKey);
    expect(found(1)).toEqual(['sega-master-system']);
    expect(found(4)).toEqual(['super-nintendo']);
  });
});

describe('the version of a game a magazine means (D320)', () => {
  const NES = 'nintendo-entertainment-system';
  const on = (platformKey: string, day: string | null, title = 'Star Raid'): SpotCandidate => ({ platformKey, title, day });
  const nes = on(NES, '1987-06-01');
  const famicom = on('famicom', '1989-01-01');
  const cover = '1989-01-01';
  /** What a page's text links, in any order of the candidates. */
  const issue = (text: string, games: SpotCandidate[], japanese = false) => {
    const found = [games, [...games].reverse()].map((list) =>
      spotIssue([{ n: 4, text, words: line(text) }], spotIndex(list, cover, undefined, japanese), { magazine: 'Games', coverDay: cover, linkAt: 0.85, askAt: 0.1, rules: new Map() }).map((m) => `${m.platformKey}|${m.title}`));
    expect(found[1]).toEqual(found[0]);
    return found[0];
  };

  it("is the magazine's own region's, however near the other's release", () => {
    expect(likelyVersion([famicom, nes], cover)).toBe(nes);
    expect(likelyVersion([on('famicom-disk-system', cover), nes], cover)).toBe(nes);
    expect(likelyVersion([famicom, nes], cover, true)).toBe(famicom);
    expect(likelyVersion([on(NES, cover), on('famicom', '1986-01-01')], cover, true).platformKey).toBe('famicom');
    // Out in one region alone: that one.
    expect(likelyVersion([famicom], cover)).toBe(famicom);
  });
  it('is one that is out or soon will be, before one a long way off', () => {
    const later = on('game-boy', '1989-08-01');
    expect(likelyVersion([later, on(NES, '1987-01-01')], cover).platformKey).toBe(NES);
    expect(likelyVersion([on('game-boy', '1989-03-01'), on(NES, '1987-01-01')], cover).platformKey).toBe('game-boy');
    expect(likelyVersion([on('game-boy', null), later], cover)).toBe(later);
  });
  it("is a console's before a Game & Watch", () => {
    expect(likelyVersion([on('game-and-watch', '1988-12-01'), nes], cover)).toBe(nes);
  });
  it('is found on the page so, and in a Japanese magazine the other way', () => {
    expect(issue('Star Raid is here', [nes, famicom])).toEqual([`${NES}|Star Raid`]);
    expect(issue('Star Raid is here', [nes, famicom], true)).toEqual(['famicom|Star Raid']);
  });
  it("is the NES's when the page names the NES and the Famicom's was found, but not in a Japanese magazine", () => {
    const pick = (found: SpotCandidate, japanese = false) => namedVersion(found, [nes, famicom], [NES], new Set(), cover, japanese)?.platformKey;
    expect(pick(famicom)).toBe(NES);
    expect(pick(nes)).toBeUndefined();
    expect(pick(famicom, true)).toBeUndefined();
  });
  it("doesn't take a word of other games' titles for a Game & Watch", () => {
    const zelda = on('game-and-watch', '1989-08-01', 'Zelda');
    expect(issue('Zelda', [zelda, on(NES, '1987-08-22', 'The Legend of Zelda')])).not.toContain('game-and-watch|Zelda');
    expect(issue('Zelda', [zelda, nes])).toContain('game-and-watch|Zelda');
  });
});

describe('well-known games from outside the years looked in', () => {
  const day = '2007-12-01';
  const rated = (known: number, ...of: Parameters<typeof game>): SpotCandidate => ({ ...game(...of), known });
  const own = [rated(900, "Uncharted: Drake's Fortune", 'playstation-3', '2007-11-19'), rated(900, 'Mass Effect', 'xbox-360', '2007-11-20')];
  const all = [
    ...own,
    rated(1500, 'Chrono Trigger', 'super-nintendo', '1995-03-11'),
    rated(1500, 'Grand Theft Auto IV', 'playstation-3', '2008-04-29'),
    rated(1500, 'God of War III', 'playstation-3', '2010-03-16'),
    rated(500, 'God of War III', 'playstation-4', '2015-07-14'),
    rated(400, 'Street Fighter II: The World Warrior', 'super-nintendo', '1992-06-10'),
    rated(900, 'Marvel Heroes Unlimited Club', 'playstation-4', '2015-01-01'),
    rated(3, 'Obscure Quest Saga', 'super-nintendo', '1993-01-01'),
    game('System Shock 2', 'pc', '1999-08-11'),
    game('Crimson', 'pc', '2001-10-10'),
  ];
  const beyond = spotBeyond(all, 20);
  const index = spotIndex(own, day);
  const read = (texts: string[], keep: (key: string) => boolean = () => true, on = true) =>
    spotIssue(
      texts.map((text, i) => ({ n: i + 1, text, words: line(text) })),
      on ? withBeyond(index, beyond, day, keep) : index,
      { magazine: 'Games', coverDay: day, linkAt: 0.85, askAt: 0.6, rules: new Map() },
    ).map((m) => [m.page, m.title, m.platformKey, m.state]);

  it('links the ones many people know, by their whole names', () => {
    const page = ['the sequel to God of War III is coming'];
    expect(read(page)).toEqual([[1, 'God of War III', 'playstation-3', 'linked']]);
    expect(read(page, undefined, false)).toEqual([]);
  });

  it('leaves out the ones few people know, and those out years after the issue', () => {
    expect(read(['the Obscure Quest Saga game', 'the Marvel Heroes Unlimited Club game'])).toEqual([]);
  });

  it("finds a PC game by a name that's no ordinary word, where the magazine writes of PC games", () => {
    expect(read(['fans of System Shock 2 and a Crimson sky'])).toEqual([[1, 'System Shock 2', 'pc', 'linked']]);
    expect(read(['fans of System Shock 2 and a Crimson sky'], (key) => key !== 'pc')).toEqual([]);
  });

  it('never asks about one it is unsure of', () => {
    expect(read(['we still love Chrono Trigger here'])).toEqual([]);
  });

  it('reads initials and a number where the issue writes the name out too', () => {
    expect(read(['the new GTA IV looks great'])).toEqual([]);
    expect(read(['the new GTA IV looks great', 'our review of Grand Theft Auto IV here'])).toEqual([
      [1, 'Grand Theft Auto IV', 'playstation-3', 'linked'],
      [2, 'Grand Theft Auto IV', 'playstation-3', 'linked'],
    ]);
  });
});

describe('names that nearly match', () => {
  const titles = (text: string, games: SpotCandidate[]) => Object.keys(conf(text, games));
  it("is the plain game, not its edition, where the console had it before", () => {
    const edition = game('Gears of War 2: Game of the Year Edition', 'xbox-360', '2009-09-01');
    const all = [edition, { ...game('Gears of War 2', 'xbox-360', '2008-11-07'), known: 900 }];
    const index = withBeyond(spotIndex([edition], '2009-10-01'), spotBeyond(all, 20), '2009-10-01', () => true);
    const text = 'we played Gears of War 2 all night';
    const found = spotIssue([{ n: 1, text, words: line(text) }], index, { magazine: 'Games', coverDay: '2009-10-01', linkAt: 0.85, askAt: 0.6, rules: new Map() });
    expect(found.map((m) => m.title)).toEqual(['Gears of War 2']);
  });

  it('is not a name with Japanese text in the middle of it', () => {
    const games = [game('Chrono Trigger', 'super-nintendo', '1995-03-11')];
    expect(titles('Chrono Trigger', games)).toEqual(['Chrono Trigger']);
    expect(titles('Chrono 日本 Trigger', games)).toEqual([]);
  });
});
