// Squirrelcade Saves service worker (D245): handles the requests a store's page can't make itself — asking your
// Squirrelcade (with the key from options), reading PriceCharting's prices, and fetching exchange rates — plus the
// toolbar badge and local manifest update checks.
// Content scripts (amazonDept.js, content.js) are statically registered in manifest.json at document_idle on the
// supported store hosts, where they check listings automatically when Auto is on (default) and a server and key are set.
// On all other sites, nothing loads or runs until you press "Check this page" in the toolbar popup (active tab only);
// PriceCharting fetches, exchange rates, lot reads, and the game drawer only run after you click a badge button.

importScripts('rankPrices.js', 'allowed.js');

const BATCH = 50;
const FETCH_TIMEOUT_MS = 15000;
const isTimeout = (e) => e?.name === 'TimeoutError' || e?.name === 'AbortError';

// Updating itself (the owner's wish, 2026-11-24): loaded from a folder, the extension can't be updated by a store, so it
// reads its own manifest on disk now and then and reloads itself when the version there is newer than the one running.
// The next store page's bar says so.
const CHECK_MINUTES = 10;
async function checkForUpdate() {
  try {
    const res = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' });
    const onDisk = (await res.json()).version;
    if (onDisk && onDisk !== chrome.runtime.getManifest().version) {
      await chrome.storage.local.set({ updated: onDisk });
      chrome.runtime.reload();
    }
  } catch {
    // A manifest being written just now: the next check reads it whole.
  }
}
chrome.runtime.onStartup.addListener(checkForUpdate);
chrome.runtime.onInstalled.addListener(() => chrome.alarms.create('update-check', { periodInMinutes: CHECK_MINUTES }));
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'update-check') checkForUpdate();
});

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.type === 'check') {
    unlogged(_sender.tab)
      .then((nolog) => check(message.items, hostOf(_sender.tab?.url), nolog))
      .then(reply, (e) => reply({ error: String(e?.message ?? e) }));
    return true;
  }
  if (message?.type === 'prices') {
    prices(message.url, message.title, message.platform, message.listing).then(reply, (e) => reply({ error: String(e?.message ?? e) }));
    return true;
  }
  if (message?.type === 'suggestCount') {
    suggestWanted().then((wanted) => reply({ waiting: wanted.length }), () => reply({ waiting: 0 }));
    return true;
  }
  if (message?.type === 'picturesCount') {
    picturesWanted().then((wanted) => reply({ waiting: wanted.length }), () => reply({ waiting: 0 }));
    return true;
  }
  if (message?.type === 'pictures') {
    pictures().then(reply, (e) => reply({ error: String(e?.message ?? e) }));
    return true;
  }
  if (message?.type === 'suggest') {
    suggest().then(reply, (e) => reply({ error: String(e?.message ?? e) }));
    return true;
  }
  if (message?.type === 'api') {
    api(message).then(reply, (e) => reply({ status: 502, type: 'application/json', body: JSON.stringify({ error: 'error', message: String(e?.message ?? e) }) }));
    return true;
  }
  if (message?.type === 'picture') {
    picture(message.url).then(
      (dataUrl) => reply({ dataUrl }),
      (e) => reply({ dataUrl: null, error: isTimeout(e) ? 'Squirrelcade didn’t answer in time.' : String(e?.message ?? e) }),
    );
    return true;
  }
  if (message?.type === 'rate') {
    rate(message.from, message.to).then((r) => reply({ rate: r }), () => reply({ rate: null }));
    return true;
  }
  if (message?.type === 'tab' && typeof message.path === 'string' && message.path.startsWith('/lot/')) {
    // A page of Squirrelcade itself, in a new tab (a page's own window.open after a wait would be blocked).
    chrome.storage.local.get('server').then(({ server }) => {
      if (server) chrome.tabs.create({ url: server.replace(/\/$/, '') + message.path });
    });
    return false;
  }
  if (message?.type === 'badge' && _sender.tab?.id) {
    // The games found on the page, on the toolbar button.
    chrome.action.setBadgeBackgroundColor({ tabId: _sender.tab.id, color: '#2f7d4f' });
    chrome.action.setBadgeText({ tabId: _sender.tab.id, text: message.text ?? '' });
    return false;
  }
  if (message?.type === 'options') {
    chrome.runtime.openOptionsPage();
  }
  return false;
});

/** Asks Squirrelcade about the listings, 50 at a time. */
/** A tab's store, for the unsure log (its host only). */
const hostOf = (url) => {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
};

/**
 * Whether a tab's checks stay out of the unsure log: a tab in a tab group whose name is one of the options' "Don't log
 * tabs in groups named" (comma-separated, any case; default "Claude", the group an AI assistant's browsing opens its
 * tabs in), so what an assistant browses doesn't fill the log meant for your own shopping.
 */
const NOLOG_GROUPS = 'Claude';
async function unlogged(tab) {
  try {
    if (!tab || tab.groupId === undefined || tab.groupId === -1 || !chrome.tabGroups) return false;
    const { nologGroups } = await chrome.storage.local.get('nologGroups');
    const names = (nologGroups ?? NOLOG_GROUPS)
      .split(',')
      .map((n) => n.trim().toLowerCase())
      .filter(Boolean);
    if (names.length === 0) return false;
    const group = await chrome.tabGroups.get(tab.groupId);
    const title = (group?.title ?? '').trim().toLowerCase();
    return names.some((n) => title === n || title.startsWith(`${n} `));
  } catch {
    return false;
  }
}

async function check(items, store = null, nolog = false) {
  const { server, key } = await chrome.storage.local.get(['server', 'key']);
  if (!server || !key) return { error: 'Set your Squirrelcade address and key in the extension’s options.', options: true };
  const results = [];
  let preferences = [];
  for (let i = 0; i < items.length; i += BATCH) {
    let res;
    try {
      res = await fetch(new URL('api/v1/deal-check', server.endsWith('/') ? server : `${server}/`), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key },
        body: JSON.stringify({ items: items.slice(i, i + BATCH), store, ...(nolog ? { nolog: true } : {}) }),
      });
    } catch {
      return { error: `Squirrelcade didn’t answer at ${server}. It works on your home network only.` };
    }
    if (res.status === 401 || res.status === 403) return { error: 'Squirrelcade turned the key down. Check it in the extension’s options.', options: true };
    if (res.status === 404) return { error: 'This Squirrelcade is too old for Squirrelcade Saves: update it.' };
    if (!res.ok) return { error: `Squirrelcade answered ${res.status}.` };
    const answer = await res.json();
    results.push(...answer.results);
    preferences = answer.preferences ?? preferences;
  }
  return { results, preferences };
}

/**
 * One call to Squirrelcade's API with your key, for the game drawer over a store's page and the badge's acorns: only
 * paths under /api/v1/. The answer comes back as text with its status and type.
 */
async function api({ url, method = 'GET', contentType = null, body = null }) {
  const { server, key } = await chrome.storage.local.get(['server', 'key']);
  if (!server || !key) return { status: 401, type: 'application/json', body: JSON.stringify({ error: 'unauthorized', message: 'Set your Squirrelcade address and key in the extension’s options.' }) };
  const target = self.allowedCall(server, url, method);
  if (!target) return { status: 400, type: 'application/json', body: JSON.stringify({ error: 'invalid', message: 'The extension doesn’t make this call.' }) };
  try {
    const res = await fetch(target, {
      method,
      headers: { ...(contentType ? { 'content-type': contentType } : {}), 'x-api-key': key },
      body: method === 'GET' || method === 'HEAD' ? undefined : body,
      // Only a read gives up: a save could still finish on the server after it, and a lot can take longer than this.
      signal: method === 'GET' || method === 'HEAD' ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined,
    });
    return { status: res.status, type: res.headers.get('content-type') ?? '', body: await res.text() };
  } catch (e) {
    if (isTimeout(e)) return { status: 504, type: 'application/json', body: JSON.stringify({ error: 'timeout', message: 'Squirrelcade didn’t answer in time.' }) };
    throw e;
  }
}

/** A picture Squirrelcade keeps (a video's thumbnail, a magazine's page), as a data: address for the drawer's frame. */
async function picture(url) {
  const { server, key } = await chrome.storage.local.get(['server', 'key']);
  const target = server && key ? self.allowedCall(server, url) : null;
  if (!target) return null;
  const res = await fetch(target, { headers: { 'x-api-key': key }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) return null;
  const type = res.headers.get('content-type') ?? 'image/jpeg';
  if (!type.startsWith('image/')) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(binary)}`;
}

/** Today's exchange rate (Frankfurter, api.frankfurter.dev: the European Central Bank's, no account), kept for the day. */
async function rate(from, to) {
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return null;
  const day = new Date().toISOString().slice(0, 10);
  const key = `rate:${from}:${to}`;
  const kept = (await chrome.storage.local.get(key))[key];
  if (kept?.day === day) return kept.rate;
  const res = await fetch(`https://api.frankfurter.dev/v1/latest?from=${from}&to=${to}`);
  if (!res.ok) return kept?.rate ?? null;
  const r = (await res.json()).rates?.[to] ?? null;
  if (r) await chrome.storage.local.set({ [key]: { day, rate: r } });
  return r;
}

const unescape = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
const cents = (s) => {
  const m = /\$\s*([\d,]+\.\d\d)/.exec(s ?? '');
  return m ? Math.round(Number(m[1].replace(/,/g, '')) * 100) : null;
};
const words = (s) => ` ${(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** The copies waiting to go to PriceCharting that have no PriceCharting ID yet and no suggestions kept. */
async function suggestWanted() {
  const res = await api({ url: '/api/v1/send/pricecharting/suggestions' });
  if (res.status !== 200) throw new Error(res.status === 401 ? 'Set your Squirrelcade address and key in the extension’s options.' : `Squirrelcade answered ${res.status}.`);
  return JSON.parse(res.body).wanted ?? [];
}

/** The products on one PriceCharting search page with their IDs: a game's own page when there was one result. */
async function searchIds(query, title, platform) {
  const res = await fetch(`https://www.pricecharting.com/search-products?type=prices&q=${encodeURIComponent(query)}`, { credentials: 'include' });
  if (!res.ok) return { stop: res.status === 403 || res.status === 429 || res.status === 503, status: res.status, found: [] };
  const html = await res.text();
  if (/id="used_price"/.test(html)) {
    const head = /<h1[^>]*id="product_name"[^>]*>([\s\S]*?)<\/h1>/.exec(html);
    const pcId = /data-product-id="(\d+)"/.exec(html)?.[1] ?? /title="(\d+)"/.exec(head?.[0] ?? '')?.[1];
    if (!pcId) return { found: [] };
    // The heading holds the title, then a link with the console's name.
    const console_ = unescape(/<a[^>]*>([\s\S]*?)<\/a>/.exec(head?.[1] ?? '')?.[1] ?? '');
    const name = unescape((head?.[1] ?? '').replace(/<a[\s\S]*$/, '')) || title;
    return { found: [{ pcId, title: name, console: console_ || (platform ?? '') }] };
  }
  const products = [];
  for (const m of html.matchAll(/<tr id="product-(\d+)"[\s\S]*?<\/tr>/g)) {
    const link = /<td class="title">\s*<a href="[^"]+"[^>]*>([\s\S]*?)<\/a>/.exec(m[0]);
    if (!link) continue;
    products.push({ pcId: m[1], title: unescape(link[1]), console: unescape(/<td class="console[^"]*">([\s\S]*?)<\/td>/.exec(m[0])?.[1] ?? '') });
    if (products.length >= 8) break;
  }
  return { found: globalThis.squirrelcadeRankPrices(products, title, platform, null).slice(0, 3) };
}

const SUGGEST_BATCH = 5;
const SUGGEST_PAUSE_MS = 1500;

/**
 * PriceCharting IDs suggested for the copies that have none: a few copies per click, one search at a time with a pause
 * between, the barcode first and the title with its console after. Squirrelcade keeps up to three per copy for you to
 * confirm on its Send to PriceCharting page; nothing is set here, and nothing runs without the click.
 */
async function suggest() {
  const wanted = await suggestWanted();
  let done = 0;
  let found = 0;
  for (const copy of wanted.slice(0, SUGGEST_BATCH)) {
    if (done) await new Promise((r) => setTimeout(r, SUGGEST_PAUSE_MS));
    let answer = copy.barcode ? await searchIds(copy.barcode, copy.title, copy.platform) : { found: [] };
    if (!answer.stop && !answer.found.length) {
      if (copy.barcode) await new Promise((r) => setTimeout(r, SUGGEST_PAUSE_MS));
      answer = await searchIds(`${copy.title} ${copy.platform ?? ''}`.trim(), copy.title, copy.platform);
    }
    if (answer.stop) {
      return { done, found, left: wanted.length - done, error: `PriceCharting wants a security check first (it answered ${answer.status}). Open PriceCharting once, then try again.`, url: 'https://www.pricecharting.com/' };
    }
    if (answer.status) return { done, found, left: wanted.length - done, error: `PriceCharting answered ${answer.status}.` };
    const candidates = answer.found.map(({ pcId, title, console }) => ({ pcId, title, console }));
    const saved = await api({ url: `/api/v1/send/pricecharting/${encodeURIComponent(copy.id)}/suggestions`, method: 'PUT', contentType: 'application/json', body: JSON.stringify({ candidates }) });
    if (saved.status >= 400 && saved.status !== 404) return { done, found, left: wanted.length - done, error: `Squirrelcade answered ${saved.status}.` };
    done += 1;
    if (candidates.length) found += 1;
  }
  return { done, found, left: wanted.length - done };
}

/** Where PriceCharting keeps its products' pictures: only addresses that start with this are ever fetched. */
const PC_IMAGES = 'https://storage.googleapis.com/images.pricecharting.com/';
const PICTURES_BATCH = 5;

/** The PriceCharting products whose picture Squirrelcade would like (the setting is on, the copy has a photo, none kept). */
async function picturesWanted() {
  const res = await api({ url: '/api/v1/send/pricecharting/pictures' });
  if (res.status !== 200) return [];
  const answer = JSON.parse(res.body);
  return answer.on ? (answer.wanted ?? []) : [];
}

/**
 * PriceCharting's own picture of a few products (one click, a few at a time, a pause between them), for Squirrelcade
 * to show beside your photo of the cover: the small one from the product's page. Nothing runs without the click.
 */
async function pictures() {
  const wanted = await picturesWanted();
  let done = 0;
  let found = 0;
  const left = () => wanted.length - done;
  for (const pcId of wanted.slice(0, PICTURES_BATCH)) {
    if (!/^\d{1,12}$/.test(String(pcId))) { done += 1; continue; }
    if (done) await new Promise((r) => setTimeout(r, SUGGEST_PAUSE_MS));
    const page = await fetch(`https://www.pricecharting.com/game/${pcId}`, { credentials: 'include', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if ([403, 429, 503].includes(page.status)) {
      return { done, found, left: left(), error: `PriceCharting wants a security check first (it answered ${page.status}). Open PriceCharting once, then try again.`, url: 'https://www.pricecharting.com/' };
    }
    done += 1;
    if (!page.ok || new URL(page.url).hostname !== 'www.pricecharting.com') continue;
    const hash = /https:\/\/storage\.googleapis\.com\/images\.pricecharting\.com\/([A-Za-z0-9_-]{6,80})\/\d+\.jpg/.exec(await page.text())?.[1];
    if (!hash) continue;
    const image = await fetch(`${PC_IMAGES}${hash}/240.jpg`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    const mime = (image.headers.get('content-type') ?? '').split(';')[0];
    if (!image.ok || !['image/jpeg', 'image/png', 'image/webp'].includes(mime)) continue;
    const bytes = new Uint8Array(await image.arrayBuffer());
    if (!bytes.length || bytes.length > 400000) continue;
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const saved = await api({ url: `/api/v1/send/pricecharting/pictures/${pcId}`, method: 'PUT', contentType: 'application/json', body: JSON.stringify({ mime, data: btoa(binary) }) });
    if (saved.status >= 400) return { done, found, left: left(), error: `Squirrelcade answered ${saved.status}.` };
    found += 1;
  }
  return { done, found, left: left() };
}

/**
 * PriceCharting's loose, complete and new prices, read from its search page (one page, when you click the button):
 * the products it lists, best first (the console and title that match the listing's).
 */
async function prices(url, title, platform, listing) {
  let target;
  try {
    if (typeof url !== 'string') throw new TypeError();
    target = new URL(url);
  } catch {
    return { error: 'Only https://www.pricecharting.com addresses are allowed.' };
  }
  if (target.protocol !== 'https:' || target.host !== 'www.pricecharting.com' || target.username || target.password) {
    return { error: 'Only https://www.pricecharting.com addresses are allowed.' };
  }
  // PriceCharting sits behind Cloudflare, which refuses a request that carries no cookies with a security check
  // (a 403 "Just a moment" page). Sending the browser's own PriceCharting cookies (only to PriceCharting) lets the
  // clearance it gave you on an earlier visit count.
  const res = await fetch(target.href, { credentials: 'include' });
  if (!res.ok) {
    const check = res.status === 403 || res.status === 429 || res.status === 503;
    return {
      error: check
        ? `PriceCharting wants a security check first (it answered ${res.status}). Open PriceCharting once with the link below, then try again.`
        : `PriceCharting answered ${res.status}.`,
      url: target.href,
    };
  }
  const html = await res.text();
  // One result: PriceCharting goes straight to the game's page.
  if (/id="used_price"/.test(html)) {
    const cell = (id) => cents(new RegExp(`id="${id}"[\\s\\S]*?<span class="price js-price">([^<]*)<`).exec(html)?.[1]);
    const name = unescape(/<h1[^>]*id="product_name"[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? title);
    return { url: res.url, products: [{ title: name, console: platform ?? '', url: res.url, loose: cell('used_price'), cib: cell('complete_price'), new: cell('new_price') }] };
  }
  const products = [];
  for (const m of html.matchAll(/<tr id="product-\d+"[\s\S]*?<\/tr>/g)) {
    const row = m[0];
    const link = /<td class="title">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(row);
    if (!link) continue;
    const price = (cls) => cents(new RegExp(`class="price numeric ${cls}"[\\s\\S]*?<span class="js-price">([^<]*)<`).exec(row)?.[1]);
    products.push({
      title: unescape(link[2]),
      console: unescape(/<td class="console[^"]*">([\s\S]*?)<\/td>/.exec(row)?.[1] ?? ''),
      url: new URL(link[1], 'https://www.pricecharting.com/').href,
      loose: price('used_price'),
      cib: price('cib_price'),
      new: price('new_price'),
    });
    if (products.length >= 8) break;
  }
  return { url: target.href, products: globalThis.squirrelcadeRankPrices(products, title, platform, listing).slice(0, 3) };
}
