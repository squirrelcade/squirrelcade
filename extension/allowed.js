// What the extension may ask Squirrelcade for: the marks and the game window's calls, nothing else, whichever key is set.
// The server holds the Deal check key to the same list (apps/server/src/access.ts); a test compares the two.
self.DEAL_CHECK_CALLS = [
  ['GET', /^\/(auth\/session|health|platforms|settings|lookup|tags|gamefly|hardware|sets|copy|game)$/],
  ['GET', /^\/game\/(summary|notes|roots|videos|releases|magazines|guides)$/],
  ['GET', /^\/collection\/(summary|goal)$/],
  ['GET', /^\/collection\/copies\/[^/]+\/(suggestion|listing|photos\.zip)$/],
  ['GET', /^\/series\/(of|games)$/],
  ['GET', /^\/videos\/(units|thumb\/[^/]+)$/],
  ['GET', /^\/magazines\/issues\/[^/]+\/(games|pages\/[^/]+(\/games)?)$/],
  ['GET', /^\/magazines\/guides\/[^/]+(\/pages\/[^/]+)?$/],
  ['GET PUT', /^\/wishlist\/details$/],
  ['GET PUT DELETE', /^\/photos\/[^/]+$/],
  ['POST', /^\/(deal-check|deal-check\/lot|purchases|copy\/tests|collection\/copies|photos|loans|loans\/[^/]+\/return)$/],
  ['POST DELETE', /^\/(deal-check\/corrections|catalogs\/decisions|game\/videos)$/],
  ['PATCH', /^\/catalogs\/entries\/[^/]+$/],
  ['PUT', /^\/(wishlist\/(snooze|preferences)|copy|game\/note|play|hardware\/[^/]+|collection\/copies\/[^/]+)$/],
  ['POST', /^\/collection\/copies\/[^/]+\/(remove|sell)$/],
  ['POST', /^\/(sets\/[^/]+\/games|game\/videos\/find|magazines\/mentions\/[^/]+\/answer|magazines\/issues\/[^/]+\/pages\/[^/]+\/mentions)$/],
  ['DELETE', /^\/(purchases|copy\/tests|magazines\/mentions)\/[^/]+$/],
  ['GET', /^\/send\/pricecharting\/suggestions$/],
  ['GET', /^\/send\/pricecharting\/pictures$/],
  ['PUT', /^\/send\/pricecharting\/pictures\/\d+$/],
  ['PUT', /^\/send\/pricecharting\/[^/]+\/suggestions$/],
];

/** The full address of an allowed call on this server, or null. Checked after the browser has resolved it, so ".." can't get out. */
self.allowedCall = (server, url, method = 'GET') => {
  if (typeof url !== 'string' || !url.startsWith('/api/v1/')) return null;
  const base = new URL(server.endsWith('/') ? server : `${server}/`);
  const target = new URL(url.slice(1), base);
  const api = `${base.pathname}api/v1`;
  if (target.origin !== base.origin || !target.pathname.startsWith(`${api}/`)) return null;
  const rest = target.pathname.slice(api.length);
  return self.DEAL_CHECK_CALLS.some(([methods, path]) => methods.split(' ').includes(method) && path.test(rest)) ? target : null;
};
