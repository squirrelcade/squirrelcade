// Squirrelcade Deal check: which of PriceCharting's search results is the listing's game, best first. Plain words in,
// an order out, so it can be tested away from a browser (background.js loads it with importScripts).
(() => {
  const words = (s) => ` ${(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const NUMERAL = /^(?:[2-9]|1\d|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii|xiii)$/;

  /**
   * The products ordered best first: the game's own name, then the listing's console, then the words a product adds to
   * the name. A sequel's numeral the listing doesn't have counts hard against it (White Knight Chronicles International
   * Edition isn't White Knight Chronicles II), and a word the listing has counts for it.
   */
  function rankPrices(products, title, platform, listing) {
    const t = words(title);
    const p = words(platform);
    const seen = new Set(words(`${title} ${listing ?? ''}`).trim().split(' '));
    const extra = (x) =>
      words(x.title).trim().split(' ').filter((w) => w && !t.includes(` ${w} `))
        .reduce((n, w) => n + (seen.has(w) ? 1 : NUMERAL.test(w) ? -4 : -0.5), 0);
    const score = (x) => (words(x.title) === t ? 2 : 0) + (platform && words(x.console) === p ? 3 : 0) + extra(x);
    return [...products].sort((a, b) => score(b) - score(a));
  }

  globalThis.squirrelcadeRankPrices = rankPrices;
})();
