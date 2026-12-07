// Squirrelcade Deal check: whether an Amazon page is outside Video Games, so Deal check puts no badges on it (a lamp's
// page, a search in Garden). Plain words in, a yes or no out, so it can be tested away from a browser.
// content.js asks it with what the page shows: the department the search was in (the address's `i`, such as
// "videogames"; "aps" is All Departments), the department under Amazon's search bar (#nav-subnav's data-category) and
// a product page's breadcrumb ("Video Games › PlayStation 5 › Games").
(() => {
  // Video Games in the languages of the Amazon stores Deal check reads.
  const GAME_WORDS = /video ?-?games?|jeux vid[ée]o|videospiele|videojuegos|videogiochi|ビデオゲーム|テレビゲーム/i;
  const ALL = /^(aps|all|stripbooks-?all)?$/i;

  /** True when the page is plainly outside Video Games; false when it's in it, or when nothing on it says. */
  function amazonOutsideGames({ alias = '', category = '', breadcrumb = '', product = false } = {}) {
    alias = (alias ?? '').trim();
    category = (category ?? '').trim();
    breadcrumb = (breadcrumb ?? '').replace(/\s+/g, ' ').trim();
    if (product) {
      // A product's own department: its breadcrumb first, then the bar's department.
      if (breadcrumb) return !GAME_WORDS.test(breadcrumb);
      if (category) return !GAME_WORDS.test(category);
      return false;
    }
    // A search: the department it was made in. All Departments is read listing by listing.
    if (!ALL.test(alias)) return !GAME_WORDS.test(alias);
    return false;
  }

  globalThis.squirrelcadeAmazonOutsideGames = amazonOutsideGames;
})();
