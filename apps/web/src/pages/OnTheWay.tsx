import { Alert, Anchor, Autocomplete, Badge, Button, Card, CloseButton, FileButton, Group, Loader, Modal, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core';
import { useDebouncedValue, useMediaQuery } from '@mantine/hooks';
import { KNOWN_PLATFORMS } from '@squirrelcade/core';
import { IconClipboardText, IconExternalLink, IconFileImport, IconMailSearch, IconPackage, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useHashScroll } from '../useHashScroll';
import { Link } from 'react-router';
import { hereTitle } from '../hereTitle';
import { api } from '../api';
import { itemPriceSaid } from '../comingPrice';
import { findComing } from '../comingFind';
import { ComingSearch } from '../ComingSearch';
import { PageHeader } from '../components';
import { addedCopyRef, CopyDetailsModal, TOUCHED, type CopyRef } from '../CopyDetails';
import { date, money, timeAgo } from '../format';
import { GameTitle } from '../GameDrawer';
import { notifyError, notifySuccess, useSetting } from '../hooks';
import { COUNTS_SAID } from '../OrderEmails';
import { OrderPageModal } from '../OrderPage';
import { PriceInput, usePriceCheck } from '../PriceInput';

/** A game on the way (GET /api/v1/coming). */
export interface ComingItem {
  id: number;
  store: string;
  orderDate: string | null;
  orderNumber: string | null;
  link: string | null;
  listingTitle: string;
  expectedOn: string | null;
  quantity: number;
  currency: string | null;
  itemCents: number | null;
  /** The order's whole total, in the email's currency, when the email priced no item. */
  orderCents: number | null;
  taxCents: number | null;
  shippingCents: number | null;
  discountCents: number | null;
  /** In your currency (another currency's at the order day's rate, D173), or null while that's unknown. */
  paidCents: number | null;
  /** In the email's own currency, when it's another. */
  paidInCurrencyCents: number | null;
  /** Several games for one price: a lot, a pack, a bundle (D173). */
  several: boolean;
  /** An Amazon order's game its email didn't name (D176). */
  unknown: boolean;
  lotOf: number | null;
  readBy: string;
  platformKey: string | null;
  platform: string | null;
  title: string | null;
  entryId: number | null;
  maybe: { platformKey: string; platform: string; title: string }[];
  status: 'waiting' | 'arrived' | 'dismissed' | 'split';
  createdAt: string;
  /** Another one waiting that looks like the same purchase (D257), or null. */
  sameAs?: number | null;
}

interface OrdersStatus {
  find: boolean;
  watch: boolean;
  accounts: { name: string; address: string }[];
  problem: string | null;
  reader: 'ai' | 'plain';
  lastWatch: { at: string; ok: boolean; message: string } | null;
  waiting: number;
}

/** Says which game a listing is: a search of the games Squirrelcade knows, or one of the games it may be. */
function WhichGame({ item, start = '', onType, onPick }: { item: ComingItem; start?: string; onType?: (text: string) => void; onPick: (game: { platformKey: string; title: string }) => void }) {
  const [typed, setTyped] = useState(start);
  const [q] = useDebouncedValue(typed, 250);
  const search = useQuery({
    queryKey: ['lookup', 'coming', q],
    queryFn: () => api<{ platformKey: string; platform: string; title: string }[]>(`/lookup?q=${encodeURIComponent(q)}&limit=12`),
    enabled: q.trim().length >= 2,
  });
  const options = (search.data ?? []).map((r) => ({ value: `${r.platformKey}|${r.title}`, label: `${r.title} · ${r.platform}` }));
  return (
    <Stack gap={4}>
      {item.maybe.length > 0 && (
        <Group gap={4}>
          <Text size="xs" c="dimmed">
            Is it
          </Text>
          {item.maybe.map((m) => (
            <Button key={`${m.platformKey}|${m.title}`} size="compact-xs" variant="light" onClick={() => onPick(m)}>
              {m.title} · {m.platform}
            </Button>
          ))}
        </Group>
      )}
      <Autocomplete
        size="xs"
        placeholder="Which game is it? Search by title"
        value={typed}
        onChange={(text) => {
          setTyped(text);
          // Picking a result also puts its label ("Title · Console") here, which isn't a name anyone typed.
          if (!options.some((o) => o.label === text)) onType?.(text);
        }}
        data={options}
        filter={({ options: o }) => o}
        onOptionSubmit={(v) => {
          const [platformKey, ...rest] = v.split('|');
          setTyped('');
          onPick({ platformKey: platformKey!, title: rest.join('|') });
        }}
        maw={360}
        aria-label="Which game is it?"
      />
    </Stack>
  );
}

/**
 * It's here, for a listing that isn't matched to a game yet (D253): pick it from the games Squirrelcade knows, or
 * type its name and console, so a game the catalog doesn't find can still be added. What's typed in a search, here or
 * on the list, is kept as its title.
 */
function HereWhich({ item, typed, busy, onClose, onHere }: { item: ComingItem | null; typed: string; busy: boolean; onClose: () => void; onHere: (game: { platformKey: string; title: string }) => void }) {
  const [title, setTitle] = useState('');
  const [platformKey, setPlatformKey] = useState<string | null>(null);
  useEffect(() => {
    setTitle(hereTitle(item, typed));
    setPlatformKey(item?.platformKey || null);
  }, [item, typed]);
  const consoles = [...KNOWN_PLATFORMS].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.key, label: p.name }));
  return (
    <Modal opened={item !== null} onClose={onClose} title="Which game is it?">
      {item && (
        <Stack gap="sm">
          <Text size="sm" c="dimmed">
            Listed as “{item.listingTitle}”.
          </Text>
          <WhichGame item={item} start={typed} onType={(text) => setTitle(hereTitle(item, text))} onPick={onHere} />
          <Text size="xs" c="dimmed">
            Or type it:
          </Text>
          <TextInput label="Title" value={title} onChange={(e) => setTitle(e.currentTarget.value)} maxLength={200} />
          <Select label="Console" data={consoles} value={platformKey} onChange={setPlatformKey} searchable placeholder="Pick its console" />
          <Group justify="flex-end">
            <Button onClick={() => platformKey && onHere({ platformKey, title: title.trim() })} disabled={!platformKey || !title.trim()} loading={busy}>
              It's here
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

/** One game of a lot, in its split: its title, its console, and its own price (empty: a share of the rest). */
interface LotGame {
  title: string;
  platformKey: string | null;
  price: number | string;
}

/** Shares a price to the cent, as the server does (the first ones get the cents left over). */
const evenly = (cents: number, n: number) => Array.from({ length: n }, (_, i) => Math.floor(cents / n) + (i < cents - Math.floor(cents / n) * n ? 1 : 0));

/**
 * Several games, one price (D173): a lot, a pack or a bundle made a game of its own for each, the games its listing
 * names to start with. A price left empty is a share of what's left of the lot's (evenly, the owner's way: "divide it
 * by four"); each one can be typed instead.
 */
function SplitLot({ item, onClose, onDone }: { item: ComingItem | null; onClose: () => void; onDone: () => void }) {
  const currency = useSetting('general.currency', 'USD');
  const guesses = useQuery({
    queryKey: ['coming', 'games', item?.id],
    queryFn: () => api<{ games: { name: string; platformKey: string | null; title: string | null }[]; paidCents: number | null; paidByCount: (number | null)[] | null }>(`/coming/${item!.id}/games`),
    enabled: item !== null,
  });
  const [games, setGames] = useState<LotGame[]>([]);
  useEffect(() => {
    if (!guesses.data) return;
    const found = guesses.data.games.map((g) => ({ title: g.title ?? g.name, platformKey: g.platformKey, price: '' as number | string }));
    setGames(found.length >= 2 ? found : [...found, ...Array.from({ length: 2 - found.length }, () => ({ title: '', platformKey: null, price: '' as number | string }))]);
  }, [guesses.data]);
  // Only the games named are split; a shop whose orders are priced evenly shares by how many there are.
  const named = games.filter((g) => g.title.trim());
  const lotCents = (guesses.data?.paidByCount ? guesses.data.paidByCount[Math.max(2, named.length) - 2] : guesses.data?.paidCents) ?? null;
  // Its price is kept in the currency it was bought in, so one typed in yours can't be taken.
  const foreign = item !== null && item.currency !== null && item.currency !== currency;
  const typed = named.reduce((sum, g) => sum + (g.price === '' ? 0 : Math.round(Number(g.price) * 100)), 0);
  const open = named.filter((g) => g.price === '').length;
  const shares = lotCents === null ? [] : evenly(Math.max(0, lotCents - typed), open);
  const consoles = [...KNOWN_PLATFORMS].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.key, label: p.name }));
  const set = (k: number, change: Partial<LotGame>) => setGames((all) => all.map((g, i) => (i === k ? { ...g, ...change } : g)));
  const split = useMutation({
    mutationFn: () =>
      api(`/coming/${item!.id}/split`, {
        method: 'POST',
        // The server shares the price in the email's own currency: a typed price is in yours, so it's sent only then.
        json: { games: named.map((g) => ({ platformKey: g.platformKey, title: g.title.trim(), cents: g.price === '' || foreign ? null : Math.round(Number(g.price) * 100) })) },
      }),
    onSuccess: () => {
      notifySuccess(`${games.filter((g) => g.title.trim()).length} games on the way, each with its share.`, 'Split');
      onDone();
    },
    onError: (err) => notifyError(err),
  });
  // A price typed far above a game's value in the condition a game just bought gets (or the ceiling) asks first
  // (Settings › Collection › Checking prices paid).
  const usual = useSetting('collection.boughtCondition', 'complete');
  const check = usePriceCheck();
  const splitChecked = async () => {
    for (const g of games.filter((x) => x.title.trim() && x.price !== '')) {
      if (!(await check.confirm(Math.round(Number(g.price) * 100), { platformKey: g.platformKey, title: g.title.trim(), completeness: usual }))) return;
    }
    split.mutate();
  };
  // On a phone each game's name takes its own line, with its console and price under it.
  const narrow = useMediaQuery('(max-width: 36em)', false, { getInitialValueInEffect: false });
  let shared = 0;
  return (
    <Modal opened={item !== null} onClose={onClose} title={item ? `Several games, one price · ${item.listingTitle}` : ''} size="lg">
      {!guesses.data ? (
        <Loader />
      ) : (
        <Stack gap="xs">
          <Text size="sm" c="dimmed">
            Each game gets its own line on the way, and arrives on its own.{' '}
            {lotCents !== null
              ? `The ${money(lotCents, currency)} is shared evenly${foreign ? '.' : "; type a game's price to give it its own, and the rest share what's left."}`
              : foreign && item?.paidInCurrencyCents != null
                ? `There's no exchange rate for its price in ${item.currency}.`
                : "Its price isn't known."}
          </Text>
          {games.map((g, k) => {
            const share = g.price === '' && g.title.trim() && lotCents !== null ? shares[shared++] : undefined;
            return (
              <Group key={k} gap="xs" align="flex-end" wrap={narrow ? 'wrap' : 'nowrap'} mb={narrow ? 'xs' : undefined}>
                <TextInput label={narrow ? `Game ${k + 1}` : k === 0 ? 'Game' : undefined} aria-label={`Game ${k + 1}`} value={g.title} onChange={(e) => set(k, { title: e.currentTarget.value })} style={{ flex: narrow ? '1 1 100%' : 2 }} maxLength={200} />
                <Select label={k === 0 ? 'Console' : undefined} aria-label={`Console of game ${k + 1}`} data={consoles} value={g.platformKey} onChange={(v) => set(k, { platformKey: v })} searchable style={{ flex: 1.3, minWidth: 0 }} placeholder="Which?" />
                <PriceInput
                  label={k === 0 ? `Price (${currency})` : undefined}
                  aria-label={`Price of game ${k + 1}`}
                  value={g.price}
                  onChange={(v) => set(k, { price: v })}
                  placeholder={share !== undefined ? (share / 100).toFixed(2) : ''}
                  disabled={foreign}
                  w={110}
                />
                <CloseButton aria-label={`Remove game ${k + 1}`} onClick={() => setGames((all) => all.filter((_, i) => i !== k))} disabled={games.length <= 2} mb={6} />
              </Group>
            );
          })}
          {foreign && (
            <Text size="xs" c="dimmed">
              {item.paidInCurrencyCents === null
                ? `Bought in ${item.currency}, with no price known: type each game's price when it arrives.`
                : lotCents === null
                  ? `Bought in ${item.currency}: shared evenly in it. Type each game's price in ${currency} when it arrives.`
                  : `Bought in ${item.currency}: shared evenly in it, then each game's share is turned into ${currency} at the order day's rate.`}
            </Text>
          )}
          <Group justify="space-between">
            <Button variant="subtle" leftSection={<IconPlus size={14} />} onClick={() => setGames((all) => [...all, { title: '', platformKey: all.at(-1)?.platformKey ?? null, price: '' }])} disabled={games.length >= 40}>
              Another game
            </Button>
            <Button onClick={() => void splitChecked()} loading={split.isPending} disabled={games.filter((g) => g.title.trim()).length < 2}>
              Split it
            </Button>
          </Group>
        </Stack>
      )}
      {check.modal}
    </Modal>
  );
}

/**
 * On the way (D156): games bought that haven't arrived, from the purchase emails Squirrelcade watches for (eBay and
 * Mercari, and the senders Settings > Collection lists). They're not in the collection, not counted, and never sent to
 * PriceCharting. It's here makes one a copy, with its price and day filled in, and opens its window; Didn't buy this
 * takes it off the list.
 */
export function OnTheWayPage() {
  const queryClient = useQueryClient();
  const currency = useSetting('general.currency', 'USD');
  const dateFormat = useSetting('general.dateFormat', 'us');
  const counts = useSetting('orders.paidCounts', 'item');
  const boughtCondition = useSetting('collection.boughtCondition', 'complete');
  // The page's own switch (D195); the email switch only says whether purchase emails are read.
  const on = useSetting('orders.page', true) === true;
  const watching = useSetting('orders.watch', false) === true;
  const list = useQuery({ queryKey: ['coming'], queryFn: () => api<{ on: boolean; items: ComingItem[] }>('/coming'), refetchInterval: 30_000 });
  useHashScroll(list.isSuccess);
  const status = useQuery({ queryKey: ['orders', 'status'], queryFn: () => api<OrdersStatus>('/orders'), refetchInterval: 30_000 });
  const [editing, setEditing] = useState<CopyRef | null>(null);
  const [splitting, setSplitting] = useState<ComingItem | null>(null);
  const [naming, setNaming] = useState<ComingItem | null>(null);
  const [typedNames, setTypedNames] = useState<Record<string, string>>({});
  const typeName = (id: ComingItem['id'], text: string) => setTypedNames((names) => ({ ...names, [id]: text }));
  // Said twice (D257): the one being joined to another by hand, and the Removed list, read only once it's opened.
  const [joining, setJoining] = useState<{ item: ComingItem; other: string | null } | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const removed = useQuery({ queryKey: ['coming', 'all'], queryFn: () => api<{ on: boolean; items: ComingItem[] }>('/coming?all=1'), enabled: showRemoved });
  const staleDays = Number(useSetting('orders.staleDays', 60)) || 60;
  // Clear old ones: the age it starts at (Settings), changed in its window.
  const [clearing, setClearing] = useState<number | null>(null);
  // An order page in (D176): its games added, or an Amazon order's unnamed game named.
  const [paging, setPaging] = useState<{ into: { id: number; label: string } | null } | null>(null);
  const history = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return api<{ items: number; games: number; added: number; have: number; unsure: number }>('/coming/amazon-history', { method: 'POST', body: form });
    },
    onSuccess: (r) => {
      notifySuccess(
        `${r.games} of its ${r.items} items are games: ${r.added} on the way to check and add${r.have > 0 ? `, ${r.have} you have already (left out)` : ''}${r.unsure > 0 ? `, ${r.unsure} to say which game` : ''}.`,
        "Amazon's order history",
      );
      void refresh();
    },
    onError: (err) => notifyError(err),
  });
  const refresh = () => Promise.all(['coming', 'orders', ...TOUCHED].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
  const check = useMutation({
    mutationFn: () => api('/coming/check', { method: 'POST' }),
    onSuccess: () => {
      notifySuccess('Squirrelcade is looking in your email for purchases; they show here in a moment.', 'Checking');
      setTimeout(() => void refresh(), 8000);
    },
    onError: (err) => notifyError(err),
  });
  const pick = useMutation({
    mutationFn: (v: { id: number; platformKey: string; title: string }) => api(`/coming/${v.id}`, { method: 'PUT', json: { platformKey: v.platformKey, title: v.title } }),
    onSuccess: () => refresh(),
    onError: (err) => notifyError(err),
  });
  const dismiss = useMutation({
    mutationFn: (id: number) => api(`/coming/${id}/dismiss`, { method: 'POST' }),
    onSuccess: () => refresh(),
    onError: (err) => notifyError(err),
  });
  const merge = useMutation({
    mutationFn: ({ keep, gone }: { keep: number; gone: number }) => api(`/coming/${keep}/merge`, { method: 'POST', json: { with: gone } }),
    onSuccess: () => {
      setJoining(null);
      notifySuccess('Joined into one.');
      return refresh();
    },
    onError: (err) => notifyError(err),
  });
  const notSame = useMutation({
    mutationFn: ({ a, b }: { a: number; b: number }) => api(`/coming/${a}/not-same`, { method: 'POST', json: { with: b } }),
    onSuccess: () => refresh(),
    onError: (err) => notifyError(err),
  });
  const restore = useMutation({
    mutationFn: (id: number) => api(`/coming/${id}/restore`, { method: 'POST' }),
    onSuccess: () => refresh(),
    onError: (err) => notifyError(err),
  });
  const arrived = useMutation({
    mutationFn: async ({ item, game }: { item: ComingItem; game?: { platformKey: string; title: string } }) => {
      const added = await api<{ id: number; key: string; platformKey: string; platform: string; title: string; completeness: string }>(`/coming/${item.id}/arrived`, { method: 'POST', json: game ?? {} });
      return addedCopyRef(added, added, boughtCondition);
    },
    // The steps' window takes over from "Which game is it?" at once.
    onMutate: () => setNaming(null),
    onSuccess: (ref) => {
      // The steps first; the lists catch up behind them.
      setEditing(ref);
      void refresh();
    },
    onError: (err, { item, game }) => {
      // "Which game is it?" again, with the game that was picked.
      if (game) setNaming({ ...item, ...game });
      notifyError(err);
    },
  });
  const coming = arrived.isPending ? arrived.variables : null;
  const opening = coming ? coming.game?.title || coming.item.title || coming.item.listingTitle : null;
  const items = list.data?.items ?? [];
  const [find, setFind] = useState('');
  const shown = findComing(items, find);
  const gone = (removed.data?.items ?? []).filter((i) => i.status === 'dismissed');
  const s = status.data;
  const old = clearing === null ? [] : items.filter((i) => (i.orderDate ?? i.createdAt) < new Date(Date.now() - clearing * 86_400_000).toISOString());
  const clear = useMutation({
    mutationFn: (ids: number[]) => api<{ dismissed: number }>('/coming/dismiss', { method: 'POST', json: { ids } }),
    onSuccess: (r) => {
      notifySuccess(`${r.dismissed} cleared: they're under what was dismissed for 30 days.`, 'On the way');
      setClearing(null);
      void refresh();
    },
    onError: (err) => notifyError(err),
  });

  return (
    <>
      <PageHeader
        help="orders"
        title="On the way"
        description="Games you bought that haven't arrived: from an order page, Amazon's order history, a purchases CSV, Claude or your purchase emails. They aren't in your collection yet: not counted, not on your lists, never sent to PriceCharting. When one comes, It's here adds it with what you paid and the day, and opens its window for the rest."
        actions={
          <Group gap="xs">
            <Button variant="default" leftSection={<IconClipboardText size={16} />} onClick={() => setPaging({ into: null })}>
              Add from an order page
            </Button>
            <FileButton onChange={(file) => file && history.mutate(file)} accept=".zip,.csv,application/zip,text/csv">
              {(props) => (
                <Button {...props} variant="default" leftSection={<IconFileImport size={16} />} loading={history.isPending}>
                  Amazon's order history
                </Button>
              )}
            </FileButton>
            {on && watching && (
              <Button variant="default" leftSection={<IconMailSearch size={16} />} loading={check.isPending} onClick={() => check.mutate()} disabled={!s || s.accounts.length === 0}>
                Check my email now
              </Button>
            )}
          </Group>
        }
      />
      {!on ? (
        <Text c="dimmed">
          On the way is off.{' '}
          <Anchor component={Link} to="/settings/features#setting-orders.page">
            Turn it on in Settings › Features
          </Anchor>{' '}
          to keep the games you bought here until they arrive.
        </Text>
      ) : (
        <Stack gap="sm">
          {!watching && (
            <Text size="xs" c="dimmed">
              Your purchase emails aren't read for it.{' '}
              <Anchor component={Link} to="/settings/collection#setting-orders.watch" size="xs">
                Settings › Collection › On the way
              </Anchor>{' '}
              has Squirrelcade look for your eBay and Mercari purchases (and the stores you name) every day or as often as you like.
            </Text>
          )}
          {watching && s?.problem && (
            <Alert color="yellow" p="xs">
              {s.problem}{' '}
              <Anchor component={Link} to="/settings/email" size="sm" c="inherit" fw={600} underline="always">
                Set it up
              </Anchor>
            </Alert>
          )}
          {s?.lastWatch && (
            <Text size="xs" c={s.lastWatch.ok ? 'dimmed' : 'red'}>
              Last looked {timeAgo(s.lastWatch.at)}: {s.lastWatch.message}
            </Text>
          )}
          {!list.data ? (
            <Loader />
          ) : items.length === 0 ? (
            <Text c="dimmed" ta="center" mt="md">
              Nothing on the way.
            </Text>
          ) : (
            <>
              <Group justify="flex-end">
                <Button size="xs" variant="subtle" color="gray" leftSection={<IconTrash size={14} />} onClick={() => setClearing(staleDays)}>
                  Clear old ones
                </Button>
              </Group>
              <ComingSearch shown={shown.length} total={items.length} onFind={setFind} />
              {shown.length === 0 && (
                <Text c="dimmed" ta="center" mt="md">
                  Nothing on the way matches that.
                </Text>
              )}
              {shown.map((item) => {
              const cur = item.currency ?? currency;
              const known = Boolean(item.platformKey && item.title);
              const twin = item.sameAs ? items.find((i) => i.id === item.sameAs) ?? null : null;
              return (
                <Card key={item.id} id={`coming-${item.id}`} style={{ scrollMarginTop: 120 }} withBorder padding="sm">
                  <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs">
                    <Stack gap={2} style={{ minWidth: 0, flex: '1 1 260px' }}>
                      {known ? (
                        <Group gap={6} wrap="nowrap">
                          <IconPackage size={16} />
                          <GameTitle platformKey={item.platformKey!} title={item.title!} fw={600} />
                          <Text size="sm" c="dimmed">
                            {item.platform}
                          </Text>
                        </Group>
                      ) : (
                        <Text fw={600}>{item.listingTitle}</Text>
                      )}
                      <Text size="sm">
                        {item.store}
                        {item.orderDate ? `, ${date(item.orderDate, dateFormat)}` : ''}
                        {item.expectedOn ? ` · expected ${date(item.expectedOn, dateFormat)}` : ''}
                        {item.paidCents !== null ? ` · ${money(item.paidCents, currency)}` : ''}
                        {item.paidInCurrencyCents !== null ? ` (${money(item.paidInCurrencyCents, cur)}${item.paidCents === null ? ', not turned into yours yet' : ''})` : ''}
                        {item.quantity > 1 ? ` · ${item.quantity} of them` : ''}
                        {item.link && (
                          <>
                            {' · '}
                            <Anchor href={item.link} target="_blank" rel="noreferrer" size="sm">
                              {item.store === 'eBay' || item.store === 'Mercari' ? 'the listing' : 'the order'} <IconExternalLink size={12} />
                            </Anchor>
                          </>
                        )}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {[
                          itemPriceSaid(item, cur),
                          item.taxCents ? `tax ${money(item.taxCents, cur)}` : null,
                          item.shippingCents ? `shipping ${money(item.shippingCents, cur)}` : null,
                          item.discountCents ? `off ${money(item.discountCents, cur)}` : null,
                          item.itemCents !== null ? `price paid: ${COUNTS_SAID[counts] ?? counts}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        {known ? ` · listed as “${item.listingTitle}”` : ''}
                        {item.orderNumber ? ` · order ${item.orderNumber}` : ''}
                      </Text>
                      {item.several && (
                        <Group gap={6}>
                          <Text size="xs">Several games for one price?</Text>
                          <Button size="compact-xs" variant="light" onClick={() => setSplitting(item)}>
                            Split it into its games
                          </Button>
                        </Group>
                      )}
                      {/* Amazon's email names no game (D176): its order page names it. */}
                      {item.unknown && (
                        <Group gap={6}>
                          <Button size="compact-xs" variant="light" leftSection={<IconClipboardText size={12} />} onClick={() => setPaging({ into: { id: item.id, label: item.orderNumber ? `Amazon order ${item.orderNumber}` : 'Amazon order' } })}>
                            Name it from its order page
                          </Button>
                          {item.link && (
                            <Anchor href={item.link} target="_blank" rel="noreferrer" size="xs">
                              Open the order on Amazon <IconExternalLink size={11} />
                            </Anchor>
                          )}
                        </Group>
                      )}
                      {!known && !item.unknown && (
                        <WhichGame
                          item={item}
                          onType={(text) => typeName(item.id, text)}
                          onPick={(g) => {
                            typeName(item.id, '');
                            pick.mutate({ id: item.id, ...g });
                          }}
                        />
                      )}
                      {!known && !item.several && !item.unknown && item.lotOf === null && (
                        <Anchor size="xs" c="dimmed" onClick={() => setSplitting(item)}>
                          It's several games
                        </Anchor>
                      )}
                      {known && (
                        <Anchor size="xs" c="dimmed" onClick={() => pick.mutate({ id: item.id, platformKey: '', title: '' })}>
                          Not this game?
                        </Anchor>
                      )}
                      {twin ? (
                        <Group gap="xs" wrap="wrap">
                          <Text size="xs" c="orange">
                            Same purchase as {twin.title ?? twin.listingTitle}
                            {twin.store ? ` (${twin.store})` : ''}?
                          </Text>
                          <Button size="compact-xs" variant="light" loading={merge.isPending && merge.variables?.gone === item.id} onClick={() => merge.mutate({ keep: twin.id, gone: item.id })}>
                            Same purchase
                          </Button>
                          <Button size="compact-xs" variant="subtle" color="gray" disabled={notSame.isPending} onClick={() => notSame.mutate({ a: item.id, b: twin.id })}>
                            No, two copies
                          </Button>
                        </Group>
                      ) : (
                        items.length > 1 && (
                          <Anchor size="xs" c="dimmed" onClick={() => setJoining({ item, other: null })}>
                            Same as another one?
                          </Anchor>
                        )
                      )}
                    </Stack>
                    <Group gap="xs">
                      <Button onClick={() => (known ? arrived.mutate({ item }) : setNaming(item))} disabled={arrived.isPending} loading={arrived.isPending && arrived.variables?.item.id === item.id}>
                        It's here
                      </Button>
                      <Button variant="subtle" color="gray" title="Takes it off the list for good. It stays under Removed for 30 days." onClick={() => dismiss.mutate(item.id)} disabled={dismiss.isPending}>
                        Didn't buy this
                      </Button>
                    </Group>
                  </Group>
                </Card>
              );
            })}
            </>
          )}
          {items.some((i) => i.readBy === 'ai') && (
            <Badge variant="light" color="gray" style={{ textTransform: 'none' }}>
              Some were read by the AI model
            </Badge>
          )}
          <Anchor size="sm" c="dimmed" onClick={() => setShowRemoved((v) => !v)}>
            {showRemoved ? 'Hide Removed' : 'Removed'}
          </Anchor>
          {showRemoved &&
            (removed.isPending ? (
              <Loader size="sm" />
            ) : gone.length === 0 ? (
              <Text size="sm" c="dimmed">
                Nothing was removed in the last 30 days.
              </Text>
            ) : (
              <Stack gap="xs">
                <Text size="xs" c="dimmed">
                  Taken off the list in the last 30 days. An email about one of these doesn't put it back; Put back does.
                </Text>
                {gone.map((g) => (
                  <Group key={g.id} justify="space-between" wrap="nowrap">
                    <Text size="sm" lineClamp={1}>
                      {g.title ?? g.listingTitle}
                      <Text span size="xs" c="dimmed">
                        {[g.platform, g.store, g.orderDate ? date(g.orderDate, dateFormat) : null].filter(Boolean).length > 0 ? ` · ${[g.platform, g.store, g.orderDate ? date(g.orderDate, dateFormat) : null].filter(Boolean).join(' · ')}` : ''}
                      </Text>
                    </Text>
                    <Button size="compact-sm" variant="default" disabled={restore.isPending} onClick={() => restore.mutate(g.id)}>
                      Put back
                    </Button>
                  </Group>
                ))}
              </Stack>
            ))}
        </Stack>
      )}
      <CopyDetailsModal copy={editing} added opening={opening} onClose={() => setEditing(null)} />
      <HereWhich item={naming} typed={naming ? (typedNames[naming.id] ?? '') : ''} busy={arrived.isPending} onClose={() => setNaming(null)} onHere={(game) => naming && arrived.mutate({ item: naming, game })} />
      <Modal opened={joining !== null} onClose={() => setJoining(null)} title="Same as another one">
        {joining && (
          <Stack gap="sm">
            <Text size="sm">
              When one purchase is on the list twice, join the two. {joining.item.title ?? joining.item.listingTitle} keeps its place and takes whatever the other one knows that it doesn't (the store, the price, the order day).
            </Text>
            <Select
              label="The other one"
              searchable
              data={items.filter((i) => i.id !== joining.item.id).map((i) => ({ value: String(i.id), label: [i.title ?? i.listingTitle, i.platform, i.store].filter(Boolean).join(' · ') }))}
              value={joining.other}
              onChange={(other) => setJoining({ item: joining.item, other })}
            />
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setJoining(null)}>
                Cancel
              </Button>
              <Button disabled={!joining.other} loading={merge.isPending} onClick={() => joining.other && merge.mutate({ keep: joining.item.id, gone: Number(joining.other) })}>
                Join them
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
      <Modal opened={clearing !== null} onClose={() => setClearing(null)} title="Clear old ones">
        <Stack gap="sm">
          <NumberInput label="Ordered more than this many days ago" suffix=" days" min={1} max={3650} value={clearing ?? staleDays} onChange={(v) => setClearing(Math.max(1, Number(v) || 1))} />
          <Text size="sm">
            {old.length === 0
              ? 'None of them is that old.'
              : `${old.length} of the ${items.length} waiting: ${old
                  .slice(0, 5)
                  .map((i) => i.title ?? i.listingTitle)
                  .join(', ')}${old.length > 5 ? ` and ${old.length - 5} more` : ''}.`}
          </Text>
          <Text size="xs" c="dimmed">
            They're taken off like Didn't buy this: off this list and never put back by an email, and still under Removed for 30 days. One with no order day counts from when it came onto the list.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setClearing(null)}>
              Keep them
            </Button>
            <Button color="red" disabled={old.length === 0} loading={clear.isPending} onClick={() => clear.mutate(old.map((i) => i.id))}>
              Clear {old.length}
            </Button>
          </Group>
        </Stack>
      </Modal>
      <OrderPageModal
        opened={paging !== null}
        into={paging?.into}
        onClose={() => setPaging(null)}
        onDone={() => {
          setPaging(null);
          void refresh();
        }}
      />
      <SplitLot
        item={splitting}
        onClose={() => setSplitting(null)}
        onDone={() => {
          setSplitting(null);
          void refresh();
        }}
      />
    </>
  );
}
