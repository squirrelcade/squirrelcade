import { describe, expect, it } from 'vitest';
import { isAmazonOrderEmail } from './amazon.js';
import {
  evenShopOf,
  evenShare,
  gamesOnLine,
  gmailOrderSearch,
  gmailPurchaseSearch,
  senderDomain,
  storesSeen,
  itemCost,
  orderItemFor,
  orderItemScore,
  orderSearchTitles,
  ordersFromAnswer,
  orderStore,
  orderText,
  orderTextForModel,
  purchaseSubject,
  readOrderEmail,
  lotGames,
  severalGames,
  splitEvenly,
  NOT_PURCHASE_SUBJECTS_DEFAULT,
  PURCHASE_SUBJECTS_DEFAULT,
  type FoundOrder,
  withEmailOffer,
  offerCosts,
} from './orders.js';

// Made-up emails in the shapes the stores send (no one's real order).
const EBAY_HTML = `<html><head><style>td{color:red}</style></head><body>
<table><tr><td>Order confirmed</td></tr>
<tr><td><a href="https://click.ebay.com/ck?loc=https%3A%2F%2Fwww.ebay.com%2Fitm%2F395512345678%3Fmkevt%3D1">Okami (Sony PlayStation 2, 2006) CIB Complete Tested</a></td></tr>
<tr><td>Order number:</td><td>12-34567-89012</td></tr>
<tr><td>Item price</td><td>$24.99</td></tr>
<tr><td>Quantity</td><td>1</td></tr>
<tr><td>Shipping</td><td>$4.99</td></tr>
<tr><td>Sales tax</td><td>$2.16</td></tr>
<tr><td>Order total</td><td>$32.14</td></tr>
<tr><td>Ship to</td><td>Pat Example<br>123 Main St<br>Springfield, ST 00000</td></tr>
</table></body></html>`;

const AMAZON_HTML = `<table>
<tr><td>Thanks for your order, Pat!</td></tr>
<tr><td>Order #112-1234567-7654321</td></tr>
<tr><td>Metroid Prime 4: Beyond - Nintendo Switch 2</td><td>Qty: 1</td><td>$69.99</td></tr>
<tr><td>Mario Kart World (Nintendo Switch 2)</td><td>Qty: 2</td><td>$159.98</td></tr>
<tr><td>Item(s) Subtotal:</td><td>$229.97</td></tr>
<tr><td>Shipping &amp; Handling:</td><td>$0.00</td></tr>
<tr><td>Estimated tax to be collected:</td><td>$18.40</td></tr>
<tr><td>Grand Total:</td><td>$248.37</td></tr>
</table>`;

const SHOPIFY_HTML = `<div>Order #LRG123456 confirmed</div><div>Thank you for your purchase!</div>
<table><tr><td>Shantae Advance: Risky Revolution (Switch) × 1</td><td>$34.99</td></tr>
<tr><td>Wild Guns Reloaded Classic Edition × 1</td><td>$59.99</td></tr></table>
<table><tr><td>Subtotal</td><td>$94.98</td></tr><tr><td>Discount</td><td>-$9.50</td></tr><tr><td>Shipping</td><td>$12.00</td></tr><tr><td>Taxes</td><td>$7.60</td></tr><tr><td>Total</td><td>$105.08 USD</td></tr></table>`;

const mail = (subject: string, from: string, html: string, fromName = '') => ({ subject, from, fromName, day: '2026-10-03', text: orderText(html) });

describe('order emails', () => {
  it("reads a single-item eBay purchase, with its listing and its order's amounts", () => {
    const order = readOrderEmail({ ...mail('Order confirmed: Okami (Sony PlayStation 2, 2006) CIB Complete Tested', 'ebay@ebay.com', EBAY_HTML), links: 'https://click.ebay.com/ck?loc=https%3A%2F%2Fwww.ebay.com%2Fitm%2F395512345678%3Fmkevt%3D1' })!;
    expect(order).toMatchObject({
      store: 'eBay',
      date: '2026-10-03',
      orderNumber: '12-34567-89012',
      currency: 'USD',
      items: [{ title: 'Okami (Sony PlayStation 2, 2006) CIB Complete Tested', priceCents: 2499, quantity: 1 }],
      taxCents: 216,
      shippingCents: 499,
      totalCents: 3214,
      link: 'https://www.ebay.com/itm/395512345678',
      readBy: 'plain',
    });
    // Looked for by the game's title, the same.
    const found = readOrderEmail(mail('Order confirmed: Okami (Sony PlayStation 2, 2006) CIB Complete Tested', 'ebay@ebay.com', EBAY_HTML), 'Okami')!;
    expect(found.items[0]).toMatchObject({ priceCents: 2499 });
  });

  it('finds the game asked for among several items, each with its price for one', () => {
    const m = mail('Your Amazon.com order of "Metroid Prime 4: Beyond..." and 1 more item', 'auto-confirm@amazon.com', AMAZON_HTML);
    const mario = readOrderEmail(m, 'Mario Kart World')!;
    // The game asked for first, then the order's other items (its tax and shipping are shared over them all).
    expect(mario.items).toEqual([{ title: 'Mario Kart World (Nintendo Switch 2)', priceCents: 7999, quantity: 2 }, { title: 'Metroid Prime 4: Beyond - Nintendo Switch 2', priceCents: 6999, quantity: 1 }]);
    expect(mario).toMatchObject({ store: 'Amazon', orderNumber: '112-1234567-7654321', taxCents: 1840, shippingCents: 0, totalCents: 24837 });
    const metroid = readOrderEmail(m, 'Metroid Prime 4: Beyond')!;
    expect(metroid.items[0]).toMatchObject({ priceCents: 6999, quantity: 1 });
    // Not asked for one: every line with a price that isn't the summary's.
    expect(readOrderEmail(m)!.items.map((i) => [i.priceCents, i.quantity])).toEqual([[6999, 1], [7999, 2]]);
  });

  it("shares an order's tax, shipping and discount out by the items' prices, as the setting counts the price paid", () => {
    const order: FoundOrder = { store: 'Limited Run Games', date: '2026-10-03', orderNumber: 'LRG123456', currency: 'USD', items: [{ title: 'A', priceCents: 2000, quantity: 1 }, { title: 'B', priceCents: 3000, quantity: 2 }], taxCents: 800, shippingCents: 1000, discountCents: 400, totalCents: 9400, link: null, readBy: 'plain' };
    // B is 3000 of the 8000 for each copy: 3/8 of the tax, the shipping and the discount.
    expect(itemCost(order, 1, 'item')).toEqual({ itemCents: 3000, taxCents: 300, shippingCents: 375, discountCents: 150, paidCents: 3000 });
    expect(itemCost(order, 1, 'tax').paidCents).toBe(3300);
    expect(itemCost(order, 1, 'all').paidCents).toBe(3525);
    expect(itemCost(order, 0, 'all').paidCents).toBe(2000 + 200 + 250 - 100);
    // No price for the item: no price paid.
    expect(itemCost({ ...order, items: [{ title: 'C', priceCents: null, quantity: 1 }] }, 0, 'all').paidCents).toBeNull();
  });

  it("shares a listed shop's order out evenly over its games, before shipping, tax and discounts", () => {
    const shops = ['Box Shop = 3', 'Pair Shop=2 BOX#'];
    expect(evenShopOf('box shop', shops)).toEqual({ games: 3, mark: null });
    expect(evenShopOf('Pair Shop', shops)).toEqual({ games: 2, mark: 'BOX#' });
    expect(evenShopOf('Other Shop', shops)).toBeNull();
    expect(evenShopOf(null, shops)).toBeNull();
    expect(evenShopOf('Box Shop', ['Box Shop', 'Box Shop = none'])).toBeNull();

    expect(evenShare(6000, 3)).toBe(2000);
    expect(evenShare(10000, 3)).toBe(3333);
    expect(evenShare(6000, 2)).toBe(3000);
    // A free order is free; one without a known price has none.
    expect(evenShare(0, 1)).toBe(0);
    expect(evenShare(null, 3)).toBeNull();
    const shop = { games: 3, mark: null };
    // Only a set on one line is more than its quantity.
    expect(gamesOnLine('A', 1, shop)).toBe(1);
    expect(gamesOnLine('A', 2, shop)).toBe(2);
    expect(gamesOnLine('PS3 Bundle - A, B, C', 1, shop)).toBe(3);

    const order: FoundOrder = { store: 'Box Shop', date: '2026-10-03', orderNumber: 'BOX1', currency: 'GBP', items: [{ title: 'A', priceCents: 1000, quantity: 1 }, { title: 'B', priceCents: 2500, quantity: 2 }], taxCents: 800, shippingCents: 1000, discountCents: 400, totalCents: 7400, link: null, readBy: 'plain' };
    for (const counts of ['item', 'tax', 'all'] as const) {
      expect(itemCost(order, 0, counts, shop).paidCents).toBe(2000);
      expect(itemCost(order, 1, counts, shop).paidCents).toBe(2000);
    }
    // The item's own price is still told.
    expect(itemCost(order, 1, 'all', shop).itemCents).toBe(2500);
    // A free game takes its share of what the others cost.
    const free = { ...order, items: [{ title: 'A', priceCents: 3000, quantity: 2 }, { title: 'B', priceCents: 0, quantity: 1 }] };
    expect(itemCost(free, 0, 'all', shop).paidCents).toBe(2000);
    expect(itemCost(free, 1, 'all', shop).paidCents).toBe(2000);
    // The set as one line, not yet split into its games: one game's share.
    const set = { ...order, items: [{ title: 'PS3 Bundle - A, B, C', priceCents: 6000, quantity: 1 }] };
    expect(itemCost(set, 0, 'all', shop)).toMatchObject({ itemCents: 6000, paidCents: 2000 });
  });

  it('counts the games a line from such a shop names', () => {
    const shop = { games: 4, mark: 'BOX#' };
    const count = (title: string, quantity = 1) => gamesOnLine(title, quantity, shop);
    // A game that isn't named yet tells a set, with or without the shop's mark.
    for (const mark of ['BOX#', null]) {
      expect(gamesOnLine('[CLUB] BOX#12: The Lantern Saga, Game #62, Game #63 (Switch) - Exclusive Slipcover!', 1, { games: 4, mark })).toBe(3);
      expect(gamesOnLine('CLUB - [Special Edition] SW2 BOX#02: Lantern (Switch 2) & SW2#04 (Switch 2 Edition)', 1, { games: 4, mark })).toBe(2);
      expect(gamesOnLine('CLUB - [Special Edition] SW2 BOX#02: Lantern (Switch 2) &amp; SW2#04 (Switch 2 Edition)', 1, { games: 4, mark })).toBe(2);
    }
    expect(count('box#13: Lantern, Harbor, and Meadow (Switch) - Slipcover & Poster')).toBe(3);
    expect(count('BOX#13: Lantern and Harbor (Switch)', 2)).toBe(4);
    expect(count('Bundle, pack of 5 (Switch)')).toBe(5);
    // A set that doesn't show how many is the shop's number.
    expect(count('[CLUB] BOX#14 (Switch) - Exclusive Slipcover!')).toBe(4);
    expect(count('Winter Bundle (Switch)')).toBe(4);
    // One game, whatever its title holds.
    expect(count('Lantern & Harbor (Switch)')).toBe(1);
    expect(count('Lantern &amp; Harbor (Switch)')).toBe(1);
    expect(count('SW2#03: Lantern, Harbor and Meadow (Switch 2)')).toBe(1);
    expect(count('Game #62 (Switch)', 2)).toBe(2);
  });

  it("reads a Shopify store's order: its items, discount, shipping and taxes", () => {
    const order = readOrderEmail(mail('Order #LRG123456 confirmed', 'store@limitedrungames.com', SHOPIFY_HTML), 'Wild Guns Reloaded')!;
    expect(order).toMatchObject({ store: 'Limited Run Games', orderNumber: 'LRG123456', discountCents: 950, shippingCents: 1200, taxCents: 760, totalCents: 10508 });
    expect(order.items).toEqual([{ title: 'Wild Guns Reloaded Classic Edition', priceCents: 5999, quantity: 1 }, { title: 'Shantae Advance: Risky Revolution (Switch)', priceCents: 3499, quantity: 1 }]);
  });

  it("isn't fooled by an ad that names the game", () => {
    const ad = mail('Okami HD is 50% off this weekend!', 'deals@games.example', '<p>Okami HD now $9.99. Shop now!</p>');
    expect(readOrderEmail(ad, 'Okami HD')).toBeNull();
  });

  it('names stores by their address, else by the sender', () => {
    expect(orderStore('ebay@ebay.com')).toBe('eBay');
    expect(orderStore('no-reply@mail.mercari.com')).toBe('Mercari');
    expect(orderStore('orders@shop.example.com', 'Retro Corner')).toBe('Retro Corner');
    expect(orderStore('noreply@retrocorner.example')).toBe('retrocorner');
  });

  it("scores an order's item against a game's title: listing words don't count, a sequel's number does", () => {
    expect(orderItemScore('Okami (Sony PlayStation 2, 2006) CIB Complete Tested', 'Okami')).toBe(1);
    expect(orderItemScore('Final Fantasy VII Remake PS4', 'Final Fantasy 7 Remake')).toBe(1);
    expect(orderItemScore('Halo 3 Xbox 360 Complete', 'Halo')).toBeLessThan(0.75);
    expect(orderItemScore('Super Mario Odyssey', 'Mario Kart 8 Deluxe')).toBeLessThan(0.75);
    const order = readOrderEmail(mail('x', 'auto-confirm@amazon.com', AMAZON_HTML))!;
    expect(orderItemFor(order, 'Mario Kart World')).toBe(1);
    expect(orderItemFor(order, 'Zelda')).toBeNull();
  });

  it("searches Gmail with the title as a phrase and the order words, and a subtitle's main title too", () => {
    expect(gmailOrderSearch("Uncharted 3: Drake's Deception", ['order', 'receipt', 'order confirmation'], 365, 5)).toBe('"uncharted 3 drakes deception" {order receipt "order confirmation"} newer_than:365d smaller:5M');
    expect(orderSearchTitles("Uncharted 3: Drake's Deception")).toEqual(["Uncharted 3: Drake's Deception", 'Uncharted 3']);
    expect(orderSearchTitles('Okami')).toEqual(['Okami']);
  });

  it("checks the AI model's answer: purchases only, numbers as cents, a real day", () => {
    const mails = [mail('a', 'ebay@ebay.com', EBAY_HTML), mail('b', 'x@example.com', '<p>hi</p>')];
    const answer = {
      orders: [
        { email: 1, purchase: true, store: 'eBay', date: '2026-10-02', orderNumber: '12-34567-89012', currency: 'usd', items: [{ title: 'Okami PS2', price: 24.99, quantity: 1 }, { title: 'Bad', price: 'lots' }], tax: 2.16, shipping: 4.99, total: 32.14 },
        { email: 2, purchase: false },
        { email: 7, purchase: true, items: [{ title: 'Nothing' }] },
      ],
    };
    const [one, two] = ordersFromAnswer(answer, mails);
    expect(one).toMatchObject({ store: 'eBay', date: '2026-10-02', currency: 'USD', items: [{ title: 'Okami PS2', priceCents: 2499, quantity: 1 }, { title: 'Bad', priceCents: null, quantity: 1 }], taxCents: 216, shippingCents: 499, totalCents: 3214, readBy: 'ai' });
    expect(two).toBeNull();
    expect(ordersFromAnswer('nonsense', mails)).toEqual([null, null]);
  });

  it("leaves addresses, phone numbers and the lines of a postal address out of what goes to a model", () => {
    const text = orderTextForModel(orderText(`${EBAY_HTML}<p>Questions? pat@example.com or 555-123-4567</p>`));
    expect(text).toContain('Order total\t$32.14');
    expect(text).not.toMatch(/123 Main St|Springfield|pat@example\.com|555-123-4567/);
  });

  it("isn't fooled by a title's last letters, a title's X, a unit price, Amazon's \"Total before tax\" or an item without a price", () => {
    // "Zelda $24.99" is US dollars (no Australian "a"), and the title stays whole.
    const zelda = readOrderEmail(mail('Order confirmed', 'ebay@ebay.com', '<table><tr><td>The Legend of Zelda</td><td>$24.99</td></tr><tr><td>Order total</td><td>$27.99</td></tr></table>'), 'The Legend of Zelda')!;
    expect(zelda.items[0]).toMatchObject({ title: 'The Legend of Zelda', priceCents: 2499 });
    // Mega Man X4 is one game, not four.
    const megaMan = readOrderEmail(mail('Thanks for your order', 'orders@shop.example.com', '<table><tr><td>Mega Man X4 (PS1)</td><td>$29.99</td></tr></table>'), 'Mega Man X4')!;
    expect(megaMan.items[0]).toMatchObject({ priceCents: 2999, quantity: 1 });
    // A unit price is for one, whatever the quantity.
    const unit = readOrderEmail(mail('Thanks for your order', 'orders@shop.example.com', '<table><tr><td>Okami HD</td></tr><tr><td>Unit price</td><td>$25.00</td></tr><tr><td>Quantity: 2</td></tr></table>'), 'Okami HD')!;
    expect(unit.items[0]).toMatchObject({ priceCents: 2500, quantity: 2 });
    // Amazon: "Items:" and "Total before tax" are the items' total, not an item or the tax.
    const amazon = readOrderEmail(mail('Ordered: "Okami HD"', 'auto-confirm@amazon.com', '<table><tr><td>Okami HD</td><td>$19.99</td></tr><tr><td>Items:</td><td>$19.99</td></tr><tr><td>Total before tax:</td><td>$19.99</td></tr><tr><td>Estimated tax to be collected:</td><td>$1.60</td></tr><tr><td>Order total:</td><td>$21.59</td></tr></table>'), 'Okami HD')!;
    expect(amazon).toMatchObject({ taxCents: 160, totalCents: 2159, items: [{ priceCents: 1999 }] });
    expect(itemCost(amazon, 0, 'tax').paidCents).toBe(2159);
    // An item without a price: the tax and shipping go equally to each copy.
    const unpriced: FoundOrder = { store: 'x', date: null, orderNumber: null, currency: null, items: [{ title: 'A', priceCents: 2000, quantity: 1 }, { title: 'B', priceCents: null, quantity: 1 }], taxCents: 800, shippingCents: 1000, discountCents: null, totalCents: null, link: null, readBy: 'plain' };
    expect(itemCost(unpriced, 0, 'all').paidCents).toBe(2000 + 400 + 500);
    // Gmail's phrase keeps a title's words, "&" left out as Gmail leaves it out.
    expect(gmailOrderSearch('Ratchet & Clank', ['order'], 30, 5)).toBe('"ratchet clank" {order} newer_than:30d smaller:5M');
  });

  it("tells a purchase's subject from a shipping notice's or a sale's", () => {
    const yes = PURCHASE_SUBJECTS_DEFAULT;
    const no = NOT_PURCHASE_SUBJECTS_DEFAULT;
    expect(purchaseSubject('Order confirmed: Okami PS2', yes, no)).toBe(true);
    // Walmart's, for a delivery and a preorder.
    expect(purchaseSubject('Thanks for your delivery order, Pat', yes, no)).toBe(true);
    expect(purchaseSubject('Pat, thanks for your preorder', yes, no)).toBe(true);
    expect(purchaseSubject('Your order has shipped: Okami PS2', yes, no)).toBe(false);
    expect(purchaseSubject('You made the sale for Halo 3', yes, no)).toBe(false);
    expect(purchaseSubject('New items from sellers you follow', yes, no)).toBe(false);
    // The words not counted are whole words, outside the item's own name.
    expect(purchaseSubject('Order confirmed: Overwatch Origins Edition', yes, no)).toBe(true);
    expect(purchaseSubject('Order confirmed: Watch Dogs PS4', yes, no)).toBe(true);
    expect(purchaseSubject('You purchased Returnal PS5', yes, no)).toBe(true);
    expect(purchaseSubject('Order confirmed: Toy Soldiers', yes, no)).toBe(true);
  });
});

// Made-up emails in the shapes the stores sent in 2026 (and Limited Run Games in 2023): their HTML breaks its lines
// inside a cell, as the real ones do. No one's real order, name, address or number.
const EBAY_2026 = `<div>ETA: Mon, Oct 5 - Fri, Oct 9. Look out for an update with the shipping confirmation.</div>
<div>&zwnj; &zwnj; &shy; &zwnj;</div>
<h3>Your order will ship to:</h3>
<p>Pat Example<br>1 Example Way<br>Springfield, 00000 ST<br>United States</p>
<h2>Your order details</h2>
<p><a href="https://www.ebay.com/itm/123456789012">Chrono Trigger (Nintendo DS, 2008) Complete CIB Tested</a></p>
<table><tr><td>
<h4>
Price:
</h4>
<p><b>$21.50</b></p></td><td><p><b>$21.50</b></p></td></tr>
<tr><td><h4>Item ID:</h4><p>123456789012</p></td></tr>
<tr><td><h4>Order number:</h4><p>01-23456-78901</p></td></tr></table>
<h2>Popular in your interests</h2>
<div>Chrono Cross (Pla…</div><div>$40.00</div><div>Or Best Offer</div>
<div>Lot Of 5 (Nin…</div><div>$25.00</div><div>Buy it now</div><div>Free shipping</div>
<h2>Sponsored items to complement your purchase</h2>
<div>Chrono Trigger (S…</div><div>$90.00</div><div>Buy it now</div>
<h3>Order total:</h3>
<table>
<tr>
<th>
Subtotal
</th>
<td>
$21.50
</td>
</tr>
<tr><th>
Shipping
</th><td>
$5.00
</td></tr>
<tr><th>
Sales tax
</th><td>
$1.60
</td></tr>
<tr><th>
Total charged to
<img alt="card">
</th><td>
$28.10
</td></tr>
</table>
<p>&copy; 1995-2026 eBay Inc. or its affiliates</p>`;

const MERCARI_2026 = `<p>Your order is confirmed.</p>
<p>The seller has confirmed your order for Okami HD Nintendo Switch Game ! Expect a shipping confirmation email soon.</p>
<h3>Item details</h3>
<p>Okami HD Nintendo Switch Game</p>
<p>ID: m12345678901</p>
<table><tr><td>
<p>Item price</p><div></div><p>Buyer protection fee</p><div></div><p>Tax</p>
</td><td align="right">
<p>$30.00</p><div></div><p>$1.20</p><div></div><p>$2.40</p>
</td></tr></table>
<table><tr><td>Total amount paid</td><td>$33.60</td></tr></table>
<p>Shipping from</p><p>Example City, ST</p>`;

const AMAZON_2026 = `<div>Ordered 1 item: Video Games</div>
<p>Thanks for your order!</p>
<p>Arriving October 25</p>
<p>1 item: Video Games</p>
<p>Pat - Springfield, ST</p>
<p>Order # &#8235;123-4567890-1234567</p>
<table><tr><td>Grand Total:</td><td>$31.82</td></tr></table>`;

const gameStopItem = (title: string, price: string) => `<table><tr><td><img></td><td>
<p>
${title}
</p>
<table><tr><td><p></p></td></tr><tr><td><p>
QTY: 1
</p></td><td><p><strong>${price}</strong></p></td></tr></table></td></tr></table>`;
const GAMESTOP_2026 = `<p>Thank you for your order, Pat</p>
<p>Order Number: 1100000000000001</p>
<p>Order Date: 10/1/26</p>
<div><p>Order Total</p><p>$43.20</p></div>
<p>Total Savings <span>$10.00</span></p>
<p>SHIP TO HOME</p><p>Shipping to</p><p>1 EXAMPLE WAY,</p><p>SPRINGFIELD, ST, 00000</p>
${gameStopItem('Okami HD - Nintendo Switch', '$20.00')}
${gameStopItem('Call of Duty: World at War - Wii', '$12.00')}
${gameStopItem('Ghost Trick: Phantom Detective - PlayStation 4', '$18.00')}
<p>We will send you tracking information when your order has shipped.</p>
<p>ORDER SUMMARY</p>
<table><tr><td><p>Subtotal</p></td><td><p>$50.00</p></td></tr>
<tr><td><p>Total Discount</p></td><td><p>$10.00</p></td></tr>
<tr><td><p>Shipping &amp; Handling</p></td><td><p>$0.00</p></td></tr>
<tr><td><p>Total Fees</p></td><td><p>$0.00</p></td></tr>
<tr><td><p>Estimated Tax</p></td><td><p>$3.20</p></td></tr></table>
<table><tr><td><p>Estimated Total</p></td><td><p>$43.20</p></td></tr></table>
<p>Total Savings <span>$10.00</span></p>
<p>Payment Method</p><p>Other</p><p>Amount: $43.20</p>`;

const LRG_2023 = `<p>Your order is CONFIRMED!</p>
<p>Order No. #1234567</p><p>October 1, 2023</p>
<h3>Items ordered</h3>
<table><tr><td>
<p>Switch Limited Run #88: River City Girls</p>
<p>esrb_rating: esrb-t.svg</p>
<p>esrb_list: Violence|Language|</p>
<p>upsell_id: 40000000000000</p>
<p>upsell_title: Protective Case</p>
<p>upsell_price: 1999</p>
</td><td><p>x 1</p></td><td><p>$34.99</p></td></tr></table>
<table><tr><td>Subtotal</td><td>$34.99</td></tr>
<tr><td>Calculated Shipping Rate</td><td>$6.00</td></tr>
<tr><td>Example County Tax (0.5%)</td><td>$0.17</td></tr>
<tr><td>Example State Tax (5.6%)</td><td>$1.96</td></tr>
<tr><td>Total</td><td>$43.12</td></tr></table>
<p>Payment Info</p><p>Mastercard (••••0000)</p><p>$43.12</p>
<p>Shipping Address</p><p>Pat Example</p><p>1 Example Way</p><p>Springfield, ST 00000</p><p>United States</p><p>Tel. +15550000000</p>
<p>Customer</p><p>Pat Example</p><p>1 Example Way</p><p>Springfield, ST 00000</p><p>United States</p>
<p>Copyright © 2023</p><p>$34.99</p><p>Shipping</p><p>$6.00</p><p>Example County Tax</p><p>$0.17</p><p>Example State Tax</p><p>$1.96</p><p>Total</p><p>$43.12 USD</p>
<p>Payment Method</p><p>Ending in 0000 — $43.12</p>`;

const LRG_2025 = `<h3>Items ordered</h3>
<table><tr><th><img alt="Blaster Master Zero Trilogy - Switch"></th><th><table><tbody><tr><th>
<p> <a href="https://limitedrungames.example/item"> Blaster Master Zero Trilogy (Switch, PS5) </a> <br/>
<span>Switch</span> <br/>
<span>🟣 Estimated ship date Jan 1 – Mar 31, 2027</span> </p></th>
<th><p>x 1</p></th>
<th><p> $29.99 </p></th></tr></tbody></table></th></tr>
<tr><th><table><tbody><tr><th>Subtotal</th><th>$29.99</th></tr>
<tr><th>Calculated Shipping Rate</th><th>$7.00</th></tr>
<tr><th>Example State Tax (5.6%)</th><th>$1.68</th></tr>
<tr><th>Example County Tax (0.5%)</th><th>$0.15</th></tr>
<tr><th>Total</th><th>$38.82</th></tr></tbody></table></th></tr></table>
<p>Payment Info</p><p>Example payments</p><p>$38.82</p>`;

const SRG_2026 = `<span class="order-number__text">
Order #100001
</span>
<h2>Thank you for your purchase! </h2>
<h3>Order summary</h3>
<table><tr><td><img></td><td>
<span>[CLUB] PB#12: Lone Ruin, Game #120 (Switch) - Exclusive Slipcover! × 1</span><br/>
</td><td>
<p>
£40.00
</p>
</td></tr></table>
<table><tr><td><p><span>Subtotal</span></p></td><td><strong>£40.00</strong></td></tr>
<tr><td><p><span>Shipping</span></p></td><td><strong>£9.99</strong></td></tr>
<tr><td><p><span>Duties</span></p></td><td><strong>£4.00</strong></td></tr>
<tr><td><p><span>Taxes</span></p></td><td><strong>£0.00</strong></td></tr></table>
<table><tr><td><p><span>Total</span></p></td><td><strong>£53.99 GBP</strong></td></tr></table>`;

describe("the stores' real emails, as they're shaped", () => {
  it("reads eBay's: the whole title the subject cuts short, its line breaks inside a cell, and not its suggestions", () => {
    const text = orderText(EBAY_2026);
    expect(text).toContain('Subtotal\t$21.50');
    expect(text).not.toMatch(/&zwnj;|&shy;/);
    const m = { subject: 'Order confirmed: Chrono Trigger (Nintendo DS, 2...', from: 'ebay@ebay.com', day: '2026-10-03', text, links: 'https://www.ebay.com/itm/123456789012' };
    expect(readOrderEmail(m)).toMatchObject({
      store: 'eBay',
      orderNumber: '01-23456-78901',
      items: [{ title: 'Chrono Trigger (Nintendo DS, 2008) Complete CIB Tested', priceCents: 2150, quantity: 1 }],
      taxCents: 160,
      shippingCents: 500,
      totalCents: 2810,
      link: 'https://www.ebay.com/itm/123456789012',
    });
    // Its suggestions' prices aren't other items of the order (they'd take a share of its tax and shipping).
    expect(readOrderEmail(m, 'Chrono Trigger')!.items).toEqual([{ title: 'Chrono Trigger (Nintendo DS, 2008) Complete CIB Tested', priceCents: 2150, quantity: 1 }]);
    expect(purchaseSubject(m.subject, PURCHASE_SUBJECTS_DEFAULT, NOT_PURCHASE_SUBJECTS_DEFAULT)).toBe(true);
  });

  it("reads Mercari's labels and amounts in two columns, and its listing by its ID", () => {
    const order = readOrderEmail(mail('You purchased: Okami HD Nintendo Switch Game', 'no-reply@alerts.us.mercari.com', MERCARI_2026), 'Okami HD')!;
    expect(order).toMatchObject({ store: 'Mercari', items: [{ title: 'Okami HD Nintendo Switch Game', priceCents: 3000, quantity: 1 }], taxCents: 240, totalCents: 3360, link: 'https://www.mercari.com/us/item/m12345678901/' });
    expect(readOrderEmail(mail('You purchased: Okami HD Nintendo Switch Game', 'no-reply@alerts.us.mercari.com', MERCARI_2026))!.items[0]!.priceCents).toBe(3000);
  });

  it("finds nothing in Amazon's confirmation that names only a department", () => {
    const m = mail('Ordered 1 item: Video Games', 'auto-confirm@amazon.com', AMAZON_2026);
    // Its order number has a writing direction's mark before it, taken out.
    expect(m.text).toContain('Order # 123-4567890-1234567');
    expect(readOrderEmail(m)).toBeNull();
    expect(readOrderEmail(m, 'Okami HD')).toBeNull();
  });

  it("reads GameStop's items, each with its count on a line between it and its price", () => {
    const m = mail('Thank you for your order!', 'notifications@info.gamestop.com', GAMESTOP_2026);
    const order = readOrderEmail(m)!;
    expect(order).toMatchObject({ store: 'GameStop', orderNumber: '1100000000000001', taxCents: 320, shippingCents: 0, discountCents: 1000, totalCents: 4320 });
    // "Call of Duty" is a game, not a duty.
    expect(order.items.map((i) => [i.title, i.priceCents, i.quantity])).toEqual([
      ['Okami HD - Nintendo Switch', 2000, 1],
      ['Call of Duty: World at War - Wii', 1200, 1],
      ['Ghost Trick: Phantom Detective - PlayStation 4', 1800, 1],
    ]);
    const ghost = readOrderEmail(m, 'Ghost Trick: Phantom Detective')!;
    expect(ghost.items.map((i) => i.priceCents)).toEqual([1800, 2000, 1200]);
    // 1800 of the 5000: its share of the tax and of the discount.
    expect(itemCost(ghost, 0, 'all')).toMatchObject({ taxCents: 115, discountCents: 360, paidCents: 1800 + 115 - 360 });
    // What goes to a model keeps the item after the two lines of the address.
    const forModel = orderTextForModel(m.text);
    expect(forModel).toContain('Okami HD - Nintendo Switch');
    expect(forModel).not.toMatch(/EXAMPLE WAY|SPRINGFIELD/);
  });

  it("reads Limited Run Games' older emails: an item's properties left out, its taxes added up, not its footer's repeat", () => {
    const m = mail('Limited Run Games - Order #1234567 Confirmed', 'orders@limitedrungames.com', LRG_2023);
    const plain = readOrderEmail(m)!;
    expect(plain).toMatchObject({ store: 'Limited Run Games', orderNumber: '1234567', items: [{ title: 'Switch Limited Run #88: River City Girls', priceCents: 3499, quantity: 1 }], taxCents: 213, shippingCents: 600, totalCents: 4312 });
    // A release's number isn't a sequel's ("#88").
    expect(readOrderEmail(m, 'River City Girls')!.items).toEqual([{ title: 'Switch Limited Run #88: River City Girls', priceCents: 3499, quantity: 1 }]);
    expect(purchaseSubject(m.subject, PURCHASE_SUBJECTS_DEFAULT, NOT_PURCHASE_SUBJECTS_DEFAULT)).toBe(true);
    const forModel = orderTextForModel(m.text);
    expect(forModel).not.toMatch(/Pat Example|Example Way|Springfield|5550000000/);
    expect(forModel).toContain('Copyright © 2023');
  });

  it("reads a Shopify store's newer emails: past an item's console and its ship date, from Shopify's own address", () => {
    const m = { ...mail('Limited Run Games - Order #7654321 Confirmed', 'store+00000@t.shopifyemail.com', LRG_2025), fromName: 'Limited Run Games' };
    const order = readOrderEmail(m)!;
    expect(order).toMatchObject({ store: 'Limited Run Games', items: [{ title: 'Blaster Master Zero Trilogy (Switch, PS5)', priceCents: 2999, quantity: 1 }], taxCents: 183, shippingCents: 700, totalCents: 3882 });
    expect(readOrderEmail(m, 'Blaster Master Zero Trilogy')!.items).toEqual([{ title: 'Blaster Master Zero Trilogy (Switch, PS5)', priceCents: 2999, quantity: 1 }]);
  });

  it("reads Super Rare Games': its price on a line of its own, duties as a tax, a total in pounds", () => {
    const m = mail('Order #100001 confirmed', 'help@superraregames.com', SRG_2026);
    const order = readOrderEmail(m, 'Lone Ruin')!;
    expect(order).toMatchObject({ store: 'Super Rare Games', orderNumber: '100001', currency: 'GBP', items: [{ title: '[CLUB] PB#12: Lone Ruin, Game #120 (Switch) - Exclusive Slipcover!', priceCents: 4000, quantity: 1 }], taxCents: 400, shippingCents: 999, totalCents: 5399 });
    expect(readOrderEmail(m)!.items).toEqual(order.items);
    expect(purchaseSubject(m.subject, PURCHASE_SUBJECTS_DEFAULT, NOT_PURCHASE_SUBJECTS_DEFAULT)).toBe(true);
    // A listing's year isn't a sequel's number either.
    expect(orderItemScore('Okami PS2 2006 CIB Complete', 'Okami')).toBe(1);
  });
});

describe('Find my stores', () => {
  it("names a sender's store by its web domain", () => {
    expect(senderDomain('notifications@info.gamestop.com')).toBe('gamestop.com');
    expect(senderDomain('ebay@reply.ebay.com')).toBe('ebay.com');
    expect(senderDomain('auto-confirm@amazon.co.uk')).toBe('amazon.co.uk');
    expect(senderDomain('help@superraregames.com')).toBe('superraregames.com');
    expect(senderDomain('not an address')).toBeNull();
  });

  it('searches Gmail for a purchase word in the subject, within the days', () => {
    expect(gmailPurchaseSearch(['order confirmed', 'receipt'], 365)).toBe('{subject:"order confirmed" subject:receipt} newer_than:365d');
  });

  it('lists the stores of purchase emails: the ones Squirrelcade reads first, then the most emails', () => {
    const yes = ['order confirmed', 'receipt', 'purchased', 'thank you for your order'];
    const no = ['shipped', 'delivered'];
    const at = (d: number) => new Date(Date.UTC(2026, 9, d)).toISOString();
    const stores = storesSeen(
      [
        { from: 'receipts@pizza.example', fromName: 'Pizza Place', subject: 'Your receipt from Pizza Place', date: at(1) },
        { from: 'receipts@pizza.example', fromName: 'Pizza Place', subject: 'Your receipt from Pizza Place', date: at(5) },
        { from: 'notifications@info.gamestop.com', fromName: 'GameStop', subject: 'Thank you for your order!', date: at(3) },
        { from: 'ebay@ebay.com', fromName: 'eBay', subject: 'Order confirmed: Okami PS2', date: at(2) },
        { from: 'ebay@ebay.com', fromName: 'eBay', subject: 'Your order has shipped: Okami PS2', date: at(4) },
        { from: 'news@shop.example', fromName: 'Shop', subject: 'New arrivals this week', date: at(6) },
      ],
      yes,
      no,
    );
    expect(stores).toEqual([
      { domain: 'ebay.com', name: 'eBay', emails: 1, lastSubject: 'Order confirmed: Okami PS2', lastDate: at(2), known: true },
      { domain: 'gamestop.com', name: 'GameStop', emails: 1, lastSubject: 'Thank you for your order!', lastDate: at(3), known: true },
      { domain: 'pizza.example', name: 'Pizza Place', emails: 2, lastSubject: 'Your receipt from Pizza Place', lastDate: at(5), known: false },
    ]);
  });
});

describe('several games, one price (D173)', () => {
  const day = '2026-02-13';
  it("reads GameFly's items, each under Item: with its Price: below", () => {
    const text = `ORDER CONFIRMATION\n\nThanks for shopping with GameFly! Your purchase details are listed below.\n\nOrder Number: 11112222\nOrder Submitted: 2/13/2026\n\n  Shipping Method: Standard $4.96\n\n  Order Summary\n\n    Item: Star Squirrel Saga (PS5)\n    Price: $29.99\n    Tracking Number: N/A\n\n    Item: Acorn Detective: Death on the River (Switch)\n    Price: $24.99\n    Tracking Number: N/A\n\nSubtotal: $54.98\nTax: $3.36\nShipping: $4.96\nOrder Total: $63.30\n`;
    const order = readOrderEmail({ subject: 'Your GameFly Order Has Been Confirmed', from: 'support@gamefly.com', fromName: 'GameFly', day, text });
    expect(order?.items).toEqual([
      { title: 'Star Squirrel Saga (PS5)', priceCents: 2999, quantity: 1 },
      { title: 'Acorn Detective: Death on the River (Switch)', priceCents: 2499, quantity: 1 },
    ]);
    expect(order).toMatchObject({ orderNumber: '11112222', taxCents: 336, shippingCents: 496, currency: 'USD' });
    expect(purchaseSubject('Your GameFly Order Has Been Confirmed', PURCHASE_SUBJECTS_DEFAULT, NOT_PURCHASE_SUBJECTS_DEFAULT)).toBe(true);
    expect(purchaseSubject('GameFly Order Status Update', PURCHASE_SUBJECTS_DEFAULT, NOT_PURCHASE_SUBJECTS_DEFAULT)).toBe(false);
  });

  it("reads a Super Rare Games pack whose title wraps onto a second line, in pounds", () => {
    const text = `Thank you for your purchase!\n\nSuper Rare Games\n\nOrder #400001\n\nOrder summary\n-------------\n\n[CLUB] PB#50: Nut Hunter, Game #170, Game\n#171 (Switch) - Exclusive Slipcover! × 1\n\n£93.00\n\nSubtotal\n\n£93.00\n\nShipping\n\n£14.49\n\nDuties\n\n£9.30\n\nTaxes\n\n£0.00\n\nTotal\n\n£116.79 GBP\n`;
    const order = readOrderEmail({ subject: 'Order #400001 confirmed', from: 'help@superraregames.com', fromName: 'Super Rare Games', day, text });
    expect(order?.items).toEqual([{ title: '[CLUB] PB#50: Nut Hunter, Game #170, Game #171 (Switch) - Exclusive Slipcover!', priceCents: 9300, quantity: 1 }]);
    expect(order).toMatchObject({ currency: 'GBP', shippingCents: 1449 });
    expect(severalGames(order!.items[0]!.title)).toBe(true);
  });

  it("guesses a lot's games from its listing, and shares a price out to the cent", () => {
    expect(lotGames('Xbox One / Series X Game Lot - Avatar, Aliens, Deus Ex, Rocket League')).toEqual(['Avatar', 'Aliens', 'Deus Ex', 'Rocket League']);
    expect(lotGames('Okami HD (Switch)')).toEqual([]);
    expect(severalGames('Xbox One Game Lot of 17')).toBe(true);
    expect(severalGames('Mafia III Deluxe Edition (Xbox One)')).toBe(false);
    // Real listings' brackets and genres aren't lists of games.
    expect(severalGames('Halo: Infinite (Microsoft Xbox One/Xbox Series X, 2021)')).toBe(false);
    expect(severalGames("Akiba's Beat PS4 (Sony PlayStation 4, 2016) CIB Complete w/ Manual")).toBe(false);
    expect(severalGames('Happy Feet Two PS3 Action & Adventure 3D Compatible w/ Manual')).toBe(false);
    expect(lotGames('Halo: Infinite (Microsoft Xbox One/Xbox Series X, 2021)')).toEqual([]);
    expect(splitEvenly(1001, 3)).toEqual([334, 334, 333]);
    expect(splitEvenly(9300, 3).reduce((a, b) => a + b, 0)).toBe(9300);
  });
});

describe('what goes to the model keeps an order\'s items (D241)', () => {
  // A Shopify store's email with a note about the shipping address above the order's items (made up, in Super Rare Games' shape).
  const NOTE_HTML = `<h2>Thank you for your purchase!</h2><p>Hi Pat, thanks for your order!</p>
<p>Please double check your shipping address is correct, as we've recently had some autofill issues. If an adjustment is needed, let us know and we can change it!</p>
<table><tr><td><a href="https://store.example/orders/1">View your order</a></td></tr><tr><td>or <a href="https://store.example">Visit our store</a></td></tr></table>
<h3>Order summary</h3>
<table><tr><td><table><tr><td><span>CLUB - [Special Edition] SW2 PB#01: Example Quest (Switch 2) &amp; SW2#02 (Switch 2 Edition) × 1</span></td><td><p>£50.00</p></td></tr></table></td></tr></table>
<table><tr><td><p>Subtotal</p></td><td><strong>£50.00</strong></td></tr><tr><td><p>Shipping</p></td><td><strong>£10.00</strong></td></tr><tr><td><p>Total</p></td><td><strong>£60.00 GBP</strong></td></tr></table>
<h3>Customer information</h3><table><tr><td><h4>Shipping address</h4><p>Pat Example<br>1 Example Way<br>Springfield ST 00000<br>United States</p></td></tr></table>`;

  it("a sentence about the shipping address isn't an address's label: the item under it stays, the address still goes", () => {
    const m = mail('Order #123456 confirmed', 'help@superraregames.com', NOTE_HTML);
    const forModel = orderTextForModel(m.text);
    expect(forModel).toContain('Example Quest (Switch 2)');
    expect(forModel).toContain('£50.00');
    expect(forModel).not.toMatch(/Pat Example|Example Way|Springfield/);
    // A label still starts an address, on its own line or before a colon; an item's line never is one of its lines.
    expect(orderTextForModel('Ship to: Pat Example\n1 Example Way\nSpringfield, ST 00000\nOkami (PS2)\t$19.99')).toBe('Ship to: [address]\nOkami (PS2)\t$19.99');
    expect(orderTextForModel('Your order will ship to:\nPat Example\nOkami (PS2) × 1\n$19.99')).toBe('Your order will ship to: [address]\nOkami (PS2) × 1\n$19.99');
  });

  it("keeps the model's word for whether each item is a game", () => {
    const read = ordersFromAnswer(
      { orders: [{ email: 1, purchase: true, store: 'eBay', items: [{ title: 'Okami PS2', price: 24.99, game: true }, { title: 'Wireless Gaming Mouse', price: 69.99, game: false }, { title: 'Halo 3', game: 'yes' }] }] },
      [{ from: 'ebay@ebay.com', day: '2026-11-01', text: '' }],
    );
    expect(read[0]!.items.map((i) => i.game)).toEqual([true, false, undefined]);
  });

  it("knows Amazon's order email, which names departments only", () => {
    expect(isAmazonOrderEmail({ from: 'auto-confirm@amazon.com', subject: 'Ordered 2 items: Automotive, Electrical Supplies' })).toBe(true);
    expect(isAmazonOrderEmail({ from: 'auto-confirm@amazon.com', subject: 'Your Amazon.com order of "Okami HD"' })).toBe(false);
    expect(isAmazonOrderEmail({ from: 'ebay@ebay.com', subject: 'Ordered 1 item: Video Games' })).toBe(false);
  });

  describe('a condition the email states', () => {
    const table = (...rows: string[][]) => `<table>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
    const read = (html: string, subject = 'Order #EX100 confirmed', from = 'orders@shop.example') =>
      readOrderEmail(mail(subject, from, html))?.items.map((i) => [i.title, i.condition]);

    it('goes to the item it stands with', () => {
      expect(read(table(['Example Quest (PS3)', '$20.00'], ['Condition: Brand New'], ['Sample Racer (PS2)', '$12.00'], ['Condition: Used - Very Good'], ['Total', '$32.00']))).toEqual([
        ['Example Quest (PS3)', 'new'],
        ['Sample Racer (PS2)', 'used'],
      ]);
      expect(read(table(['Example Quest (PS3)', '$20.00'], ['Sample Racer (PS2)', '$12.00'], ['Condition: Used'], ['Total', '$32.00']))).toEqual([
        ['Example Quest (PS3)', undefined],
        ['Sample Racer (PS2)', 'used'],
      ]);
    });

    it('stays with its own item when another one is free', () => {
      const free = ['Oak Racer (Switch) × 1', 'Free'];
      const paid = ['Acorn Quest (Switch) × 1', '$30.00'];
      const wanted = [
        ['Acorn Quest (Switch)', 'new'],
        ['Oak Racer (Switch)', 'used'],
      ];
      expect(read(table(free, ['Condition: Used'], paid, ['Condition: New'], ['Total', '$30.00']))).toEqual(wanted);
      expect(read(table(paid, ['Condition: New'], free, ['Condition: Used'], ['Total', '$30.00']))).toEqual(wanted);
    });

    it('is read with its value in the next cell or line, and is never the title', () => {
      expect(read(table(['Example Quest (PS3)', '$20.00'], ['Condition', 'New'], ['Total', '$20.00']))).toEqual([['Example Quest (PS3)', 'new']]);
      expect(read('<p>Example Quest (PS3)</p><p>Condition:</p><p>Pre-owned</p><p>$20.00</p><p>Total: $20.00</p>')).toEqual([['Example Quest (PS3)', 'used']]);
    });

    it("doesn't come from the word new elsewhere, or from a condition it can't read", () => {
      for (const line of ['New arrivals every week', 'Thanks for being a new customer!', 'New', 'Condition: see the listing for new photos', 'Terms and conditions: new'])
        expect(read(table(['Example Quest (PS3)', '$20.00'], [line], ['Total', '$20.00'])), line).toEqual([['Example Quest (PS3)', undefined]]);
      expect(read(table(['Example Quest (PS3)', '$20.00'], ['Total', '$20.00'], ['You may also like'], ['Sample Racer (PS2)', '$12.00'], ['Condition: New']))![0]).toEqual(['Example Quest (PS3)', undefined]);
    });

    it("keeps the model's only when the email states the same", () => {
      const ai = (text: string, condition: unknown) =>
        ordersFromAnswer({ orders: [{ email: 1, purchase: true, store: 'Shop', items: [{ title: 'Example Quest', price: 20, condition }] }] }, [{ from: 'orders@shop.example', day: '2026-11-01', text }])[0]!.items[0]!.condition;
      expect(ai('Example Quest\nCondition: Brand New', 'new')).toBe('new');
      expect(ai('Example Quest\nNew arrivals every week', 'new')).toBeUndefined();
      expect(ai('Example Quest\nCondition: Used', 'new')).toBeUndefined();
      expect(ai('Example Quest\nCondition: Used', 7)).toBeUndefined();
    });
  });
});

describe("an order's free items", () => {
  const read = (lines: string[], wanted?: string) =>
    readOrderEmail({ from: 'Example Games <orders@examplegames.com>', subject: 'Order #70001 confirmed', day: '2026-03-02', text: lines.join('\n') } as Parameters<typeof readOrderEmail>[0], wanted);
  const totals = ['Subtotal $30.00', 'Shipping Free', 'Tax $0.00', 'Total $30.00 USD'];
  const items = (lines: string[], wanted?: string) => read(lines, wanted)?.items;
  const paid = { title: 'Acorn Quest (Switch)', priceCents: 3000, quantity: 1 };
  const gift = { title: 'Oak Racer (Switch)', priceCents: 0, quantity: 1 };

  it('keeps a free physical game, after the paid ones', () => {
    expect(items(['Oak Racer (Switch) × 1 Free', 'Acorn Quest (Switch) × 1 $30.00', ...totals])).toEqual([paid, gift]);
    expect(items(['Acorn Quest (Switch) × 1', '$30.00', 'Oak Racer (Switch) × 1', 'Free', ...totals])).toEqual([paid, gift]);
  });
  it('keeps a game at 0.00', () => {
    expect(items(['Acorn Quest (Switch) × 1 $30.00', 'Oak Racer (Switch) × 1 $0.00', ...totals])).toEqual([paid, gift]);
    expect(items(['Acorn Quest (Switch) × 1', '$30.00', 'Oak Racer (Switch) × 1', '$0.00', ...totals])).toEqual([paid, gift]);
  });
  it('drops a free download key, but not a game-key card', () => {
    for (const key of ['Oak Racer - STEAMKEY (PC)', 'Oak Racer Key (SWITCH 2) The Americas', 'Oak Racer Steam Key'])
      for (const price of ['Free', '$0.00']) expect(items([`${key} × 1 ${price}`, 'Acorn Quest (Switch) × 1 $30.00', ...totals])).toEqual([paid]);
    expect(items(['Acorn Quest (Switch) × 1 $30.00', 'Oak Racer Game-Key Card (Switch 2) × 1 Free', ...totals])).toHaveLength(2);
  });
  it('keeps a free item only when it names a console', () => {
    for (const extra of ['Acorn Sticker × 1 Free', 'Oak Racer Poster × 1 $0.00', 'Oak Racer Pin Badge × 1 Free'])
      expect(items(['Acorn Quest (Switch) × 1 $30.00', extra, ...totals])).toEqual([paid]);
    expect(items(['Acorn Quest (Switch) × 1 $30.00', 'Oak Racer × 1', 'Switch', 'Free', ...totals])).toHaveLength(2);
  });
  it("isn't misled by free shipping, a title ending in Free, or an order with nothing paid", () => {
    expect(items(['Acorn Quest (Switch) × 1 $30.00', 'Shipping', 'Free', 'Total $30.00 USD'])).toEqual([paid]);
    expect(items(['Born Free', '$30.00', ...totals])).toEqual([{ title: 'Born Free', priceCents: 3000, quantity: 1 }]);
    expect(items(['Oak Racer (Switch) × 1 Free', 'Total $0.00 USD']) ?? []).toEqual([]);
  });
  it("never gives a free game the next item's price", () => {
    const lines = ['Oak Racer (Switch) × 1 Free', 'Acorn Quest (Switch) × 1 $30.00', ...totals];
    expect(items(lines, 'Oak Racer') ?? []).toEqual([]);
    expect(items(lines, 'Acorn Quest')).toEqual([paid, gift]);
  });
  it('reads an old price followed by 0.00 or Free as free', () => {
    for (const price of ['$30.00 $0.00', '$30.00 Free']) {
      expect(items([`Oak Racer (Switch) × 1 ${price}`, 'Acorn Quest (Switch) × 1 $30.00', ...totals])).toEqual([paid, gift]);
      expect(items(['Acorn Quest (Switch) × 1', '$30.00', 'Oak Racer (Switch) × 1', price, ...totals])).toEqual([paid, gift]);
    }
    // It was for sale, so it counts without its console named.
    expect(items(['Acorn Quest (Switch) × 1 $30.00', 'Oak Racer × 1 $30.00 $0.00', ...totals])).toEqual([paid, { ...gift, title: 'Oak Racer' }]);
    expect(items(['Oak Racer (Switch) × 1 $30.00 $0.00', 'Acorn Quest (Switch) × 1 $30.00', ...totals], 'Oak Racer')).toEqual([gift, paid]);
  });
  it("doesn't read free shipping, a tax of 0.00, or an order with nothing paid as a reduced price", () => {
    expect(items(['Acorn Quest (Switch) × 1 $30.00 Free shipping', ...totals])).toEqual([paid]);
    const both = [paid, { ...gift, priceCents: 1000 }];
    const lines = ['Acorn Quest (Switch) × 1 $30.00', 'Oak Racer (Switch) × 1 $10.00 $0.00'];
    expect(items(['Item Price Tax', ...lines, 'Total $40.00 USD'])).toEqual(both);
    expect(items([...lines, 'Subtotal $40.00', 'Total $40.00 USD'])).toEqual(both);
    expect(items(['Oak Racer (Switch) × 1 $10.00 $0.00', 'Total $10.00 USD'])).toEqual([both[1]]);
  });
});

describe('the offer on an order the AI read', () => {
  const mail = {
    from: 'Example Games <orders@examplegames.com>',
    subject: 'Order #70001 confirmed',
    day: '2026-03-02',
    text: ['Acorn Quest (Switch) × 1 $30.00', 'Oak Racer (Switch) × 1 $30.00', 'Elm Saga (Switch) × 1 $24.00', 'Subtotal $84.00', '3 for 2 -$24.00', 'Shipping $5.00', 'Tax $2.00', 'Total $67.00 USD'].join('\n'),
  } as Parameters<typeof withEmailOffer>[1];
  const [elm, acorn, oak] = [{ title: 'Elm Saga', price: 24 }, { title: 'Acorn Quest (Nintendo Switch)', price: 30 }, { title: 'Oak Racer (Switch)', price: 30 }];
  const ai = (items: Record<string, unknown>[], more: Record<string, unknown> = {}) =>
    ordersFromAnswer({ orders: [{ email: 1, purchase: true, currency: 'USD', items, tax: 2, shipping: 5, discount: 24, total: 67, ...more }] }, [mail])[0]!;
  const offer = (items: Record<string, unknown>[], more?: Record<string, unknown>) => withEmailOffer(ai(items, more), mail).offer;

  it("is the email's, by the AI's own item order", () => {
    expect(offer([elm, acorn, oak])).toEqual({ items: [0, 1, 2], paidCents: 6000 });
    // A thing that isn't a game keeps out of it, wherever the AI lists it.
    const order = withEmailOffer(ai([{ title: 'Sticker sheet', price: 0, game: false }, elm, acorn, oak]), mail);
    expect(order.offer).toEqual({ items: [1, 2, 3], paidCents: 6000 });
    expect(offerCosts(order)?.(1)).toMatchObject({ itemCents: 2000, shippingCents: null });
  });
  it("stays off when the AI's games don't clearly match the email's", () => {
    const same = (items: Record<string, unknown>[], more?: Record<string, unknown>) => {
      const order = ai(items, more);
      expect(withEmailOffer(order, mail)).toBe(order);
    };
    same([acorn, oak]);
    same([acorn, oak, { title: 'Fir Tales', price: 24 }]);
    same([acorn, oak, elm, { title: 'Fir Tales', price: 20 }]);
    same([acorn, acorn, oak, elm]);
    same([acorn, oak, { ...elm, quantity: 2 }]);
    same([acorn, oak, elm], { currency: 'GBP' });
    // The offer is already off these prices.
    same([{ ...acorn, price: 20 }, { ...oak, price: 20 }, { ...elm, price: 20 }], { discount: null });
  });
  it('leaves an order alone when its email has no offer', () => {
    const order = ai([acorn, oak, elm]);
    expect(withEmailOffer(order, { ...mail, text: mail.text.replace('3 for 2', 'Discount') })).toBe(order);
  });
});

describe("an order's multi-buy offer", () => {
  const read = (lines: string[], wanted?: string) =>
    readOrderEmail({ from: 'Example Games <orders@examplegames.com>', subject: 'Order #70001 confirmed', day: '2026-03-02', text: lines.join('\n') } as Parameters<typeof readOrderEmail>[0], wanted);
  const offer = (lines: string[], wanted?: string) => read(lines, wanted)?.offer;
  const [acorn, oak, elm, fir] = ['Acorn Quest (Switch) × 1', 'Oak Racer (Switch) × 1', 'Elm Saga (Switch) × 1', 'Fir Tales (Switch) × 1'];
  const three = [`${acorn} $30.00`, `${oak} $30.00`, `${elm} $24.00`];
  const total = (cents: string) => ['Shipping $5.00', 'Tax $2.00', `Total $${cents} USD`];

  it("takes the totals' discount off all the games when their number fits", () => {
    const all = { items: [0, 1, 2], paidCents: 6000 };
    expect(offer([...three, 'Subtotal $84.00', '3 for 2 -$24.00', ...total('67.00')])).toEqual(all);
    expect(offer([...three, 'Subtotal $84.00', 'Discount (Buy 2 get 1 free) -$24.00', ...total('67.00')])).toEqual(all);
    expect(offer([...three, '3 for 2 -$24.00', ...total('67.00')])).toEqual(all);
    expect(offer([...three, 'Subtotal $84.00', '3 for 2 -$24.00', ...total('67.00')], 'Oak Racer')).toEqual(all);
    // The item prices stay as the email has them.
    expect(read([...three, 'Subtotal $84.00', '3 for 2 -$24.00', ...total('67.00')])?.items.map((i) => i.priceCents)).toEqual([3000, 3000, 2400]);
  });
  it("counts copies, and says nothing of which games when the number doesn't fit", () => {
    expect(offer(['Acorn Quest (Switch) × 2 $60.00', `${oak} $24.00`, '3 for 2 -$24.00', ...total('67.00')])).toEqual({ items: [0, 1], paidCents: 6000 });
    expect(offer([...three, `${fir} $20.00`, '3 for 2 -$20.00', ...total('91.00')])).toEqual({ items: [], paidCents: null });
  });
  it('uses the games marked with the offer', () => {
    const lines = [acorn, '3 for 2 (-$8.00)', '$30.00', oak, '3 for 2 (-$8.00)', '$30.00', elm, '3 for 2 (-$8.00)', '$24.00', fir, '$20.00'];
    expect(read([...lines, ...total('87.00')])?.items).toHaveLength(4);
    expect(offer([...lines, ...total('87.00')])).toEqual({ items: [0, 1, 2], paidCents: 6000 });
    // The prices shown have it off already.
    expect(offer([...lines, ...total('111.00')])).toEqual({ items: [0, 1, 2], paidCents: 8400 });
    // The total fits neither way.
    expect(offer([...lines, ...total('99.00')])).toEqual({ items: [0, 1, 2], paidCents: null });
  });
  it('reads a game the offer made free', () => {
    const lines = [`${acorn} $30.00`, `${oak} $30.00`, elm, 'Buy 2 get 1 free', '$0.00', ...total('67.00')];
    expect(read(lines)?.items.map((i) => i.title)).toEqual(['Acorn Quest (Switch)', 'Oak Racer (Switch)', 'Elm Saga (Switch)']);
    expect(offer(lines)).toEqual({ items: [0, 1, 2], paidCents: 6000 });
    // Reduced to nothing, with no offer named: which games isn't said.
    expect(offer([`${acorn} $30.00`, `${oak} $30.00`, `${elm} $24.00 $0.00`, ...total('67.00')])).toEqual({ items: [], paidCents: null });
  });
  it('leaves out an offer the order only advertises, a gift, and a title with the words in it', () => {
    expect(offer(['3 for 2 on all games', ...three, ...total('91.00')])).toBeUndefined();
    expect(offer([...three.slice(0, 2), `${elm} Free`, ...total('67.00')])).toBeUndefined();
    const titled = read(['Acorn 3 for 2 Quest (Switch) × 1 $30.00', `${oak} $30.00`, ...total('67.00')]);
    expect(titled?.items.map((i) => i.title)).toEqual(['Acorn 3 for 2 Quest (Switch)', 'Oak Racer (Switch)']);
    expect(titled?.offer).toBeUndefined();
  });
  it("doesn't choose between two offers, and allows for another coupon", () => {
    expect(offer([acorn, 'Buy 1 get 1 free', '$30.00', `${oak} $30.00`, `${elm} $24.00`, '3 for 2 -$24.00', ...total('67.00')])).toEqual({ items: [], paidCents: null });
    expect(offer([...three, 'Subtotal $84.00', '3 for 2 -$24.00', 'Coupon -$10.00', ...total('57.00')])).toEqual({ items: [0, 1, 2], paidCents: 6000 });
  });
});

describe("an order whose items are only in its pictures' words (Walmart's)", () => {
  const picture = (alt: string) => `<td><img src="https://example.com/p.jpg" width="80" alt="${alt}"></td>`;
  const html = (...alts: string[]) => `<html><body>
<img alt="Walmart logo" src="https://example.com/logo.png">
<p>Thanks for your delivery order, Pat</p>
<p>Order number: 1234567-12345678</p>
<p>We\u2019re on it! Okami PlaySt... + 1 item</p>
<table><tr>${alts.map(picture).join('')}</tr></table>
<table><tr><td>You saved</td><td>$7.00</td></tr></table>
<table><tr><td>Order total</td><td>$64.80</td></tr></table>
<table><tr><td><img alt="Visa card" src="https://example.com/v.png"> Ending in 0000</td><td>$40.00</td></tr>
<tr><td>Gift card</td><td>$24.80</td></tr></table>
<img alt="5 stars" src="https://example.com/s.png"><img alt="quantity discounts" src="https://example.com/q.png">
</body></html>`;
  const walmart = (...alts: string[]) => mail('Thanks for your delivery order, Pat', 'help@walmart.com', html(...alts), 'Walmart.com');
  const two = walmart('quantity 1 item Okami PlayStation 2', 'quantity 2 item Ico &amp; Shadow of the Colossus PlayStation 3');

  it('reads every item and its count, each price unknown, beside the total', () => {
    const order = readOrderEmail(two)!;
    expect(order.items).toEqual([
      { title: 'Okami PlayStation 2', priceCents: null, quantity: 1 },
      { title: 'Ico & Shadow of the Colossus PlayStation 3', priceCents: null, quantity: 2 },
    ]);
    expect(order).toMatchObject({ store: 'Walmart', currency: 'USD', totalCents: 6480 });
  });

  it('gives a wanted game no price from the total, a saving or a card, and nothing for a game not in the order', () => {
    const order = readOrderEmail(two, 'Okami')!;
    expect(order.items.map((it) => it.priceCents)).toEqual([null, null]);
    expect(orderItemFor(order, 'Okami')).toBe(0);
    expect(readOrderEmail(two, 'Rez Infinite')).toBeNull();
    expect(readOrderEmail(walmart('quantity 1 item Okami PlayStation 2'), 'Okami')!.items).toEqual([{ title: 'Okami PlayStation 2', priceCents: null, quantity: 1 }]);
  });

  it("keeps the order's other things too (which of them are games is decided later)", () => {
    expect(readOrderEmail(walmart('quantity 1 item Okami PlayStation 2', 'quantity 3 item Green Garden Hose 50 ft'))!.items[1]).toEqual({ title: 'Green Garden Hose 50 ft', priceCents: null, quantity: 3 });
  });

  it("leaves other pictures' words out, and gives the model the items", () => {
    expect(two.text).not.toMatch(/logo|Visa|stars|discounts/);
    expect(orderTextForModel(two.text)).toContain('quantity 2 item Ico & Shadow of the Colossus PlayStation 3');
    const plain = '<p>Order</p><img alt="Okami PS2"><img alt="Qty 2"><img alt="Total quantity 2 item list"><img data-alt="quantity 2 item Okami"><p>Thanks</p>';
    expect(orderText(plain)).toBe('Order\nThanks');
  });

  it("prices one game named by the subject as if its picture said nothing", () => {
    const page = (alt: string) => `<p>Thanks for your order</p>${picture(alt)}<table><tr><td>Subtotal</td><td>$20.00</td></tr><tr><td>Order total</td><td>$21.60</td></tr></table>`;
    const read = (alt: string, wanted?: string) => readOrderEmail(mail('Order confirmed: Okami PlayStation 2', 'help@walmart.com', page(alt), 'Walmart.com'), wanted)!;
    for (const wanted of [undefined, 'Okami']) {
      const plain = read('', wanted);
      expect(plain.items[0]!.priceCents).not.toBeNull();
      expect(read('quantity 1 item Okami PlayStation 2', wanted)).toEqual(plain);
    }
  });

  it("takes the prices beside the items' own names, and leaves the rest unknown", () => {
    const row = (title: string, price: string) => `<tr><td>${title}</td><td>${price}</td></tr>`;
    const priced = mail('Thanks for your order, Pat', 'help@walmart.com', `<table><tr>${['Okami PlayStation 2', 'Rez Infinite PlayStation 4', 'Ico PlayStation 2'].map((t) => picture(`quantity 1 item ${t}`)).join('')}</tr></table>
<table>${row('Okami PlayStation 2', '$20.00')}${row('Rez Infinite PlayStation 4', '$30.00')}${row('Order total', '$64.80')}</table>`, 'Walmart.com');
    for (const wanted of [undefined, 'Okami', 'Ico']) {
      const order = readOrderEmail(priced, wanted)!;
      expect(order.items.map((it) => [it.title, it.priceCents])).toEqual([['Okami PlayStation 2', 2000], ['Rez Infinite PlayStation 4', 3000], ['Ico PlayStation 2', null]]);
      expect(order.totalCents).toBe(6480);
    }
  });

  it('reads the total beside the note on what it includes, not as a tax', () => {
    const noted = (heading: string, note: string) =>
      readOrderEmail(
        mail(
          'Thanks for your order, Pat',
          'help@walmart.com',
          `<p>Order number: 1234567-12345678</p><table><tr>${picture('quantity 1 item Okami PlayStation 2')}${picture('quantity 1 item Ico PlayStation 2')}</tr></table>
<p>${heading}</p><table><tr><td>${note}</td><td>$64.80</td></tr></table><table><tr><td>You saved a total of</td><td>$7.00</td></tr></table>`,
          'Walmart.com',
        ),
      )!;
    for (const note of ['Includes all fees, taxes and discounts', 'Includes all fees, taxes, discounts and driver tip']) {
      const order = noted('Order total', note);
      expect(order).toMatchObject({ totalCents: 6480, taxCents: null, discountCents: 700 });
      expect(order.items.map((it) => it.priceCents)).toEqual([null, null]);
    }
    // Without "Order total" right above, or with another note, the line reads as it always has.
    expect(noted('Your order', 'Includes all fees, taxes and discounts')).toMatchObject({ totalCents: null, taxCents: 6480 });
    expect(noted('Order total', 'Sales tax')).toMatchObject({ totalCents: null, taxCents: 6480 });
  });

  describe('with the priced rows in another order than the pictures', () => {
    const okami = 'Okami PlayStation 2';
    const rez = 'Rez Infinite PlayStation 4';
    const ico = 'Ico PlayStation 2';
    const row = (...cells: string[]) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
    const order = (pictures: string[], ...rows: string[]) =>
      readOrderEmail(mail('Thanks for your order, Pat', 'help@walmart.com', `<table><tr>${pictures.map((t) => picture(`quantity 1 item ${t}`)).join('')}</tr></table><table>${rows.join('')}</table>`, 'Walmart.com'))!;

    it('keeps each condition with its own game', () => {
      const rows = [row(okami, '$20.00'), row('Condition: Used'), row(rez, '$30.00'), row('Condition: Brand New'), row('Order total', '$54.00')];
      expect(order([rez, okami, ico], ...rows).items.map((it) => [it.title, it.priceCents, it.condition])).toEqual([
        [rez, 3000, 'new'],
        [okami, 2000, 'used'],
        [ico, null, undefined],
      ]);
    });

    it('reads a game reduced to nothing as free', () => {
      const read = order([rez, okami], row(okami, '$20.00'), row(rez, '$30.00 $0.00'), row('Order total', '$21.60'));
      expect(read.items.map((it) => [it.title, it.priceCents])).toEqual([[rez, 0], [okami, 2000]]);
    });

    it("points an offer at the pictures' games, and says nothing when one has no row", () => {
      const fir = 'Fir Valley PlayStation 2';
      const marked = (title: string, price: string) => [row(title), row('3 for 2 (-$8.00)'), row(price)];
      const rows = [...marked(okami, '$30.00'), ...marked(rez, '$30.00'), ...marked(ico, '$24.00'), row(fir), row('$20.00'), row('Shipping', '$5.00'), row('Tax', '$2.00'), row('Total', '$87.00')];
      expect(order([okami, rez, ico, fir], ...rows).offer).toEqual({ items: [0, 1, 2], paidCents: 6000 });
      const moved = order([fir, ico, okami, rez], ...rows);
      expect(moved.items.map((it) => it.title)).toEqual([fir, ico, okami, rez]);
      expect(moved.offer).toEqual({ items: [1, 2, 3], paidCents: 6000 });
      expect(order([fir, ico, okami, rez, 'Green Garden Hose 50 ft'], ...rows).offer).toBeUndefined();
    });
  });
});
