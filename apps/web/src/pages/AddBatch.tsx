// Add a game › Several at once (D255): scan or type a pile, then look it over and add it all in one go.
import { normalizeTitle } from '@squirrelcade/core';
import { ActionIcon, Alert, Autocomplete, Badge, Button, Card, Group, Loader, Modal, Select, Stack, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconCamera, IconPencil, IconPlus, IconX } from '@tabler/icons-react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { StashMark } from '../Acorn';
import { answered, type BarcodeAnswer, choose, isReady, learnsBarcode, type Queued, queued, readQueue, repeats } from '../addQueue';
import { api, errorMessage } from '../api';
import { CONDITIONS, TOUCHED } from '../CopyDetails';
import { GameCover } from '../GameDrawer';
import { overGoalNote } from '../Goal';
import { isBarcode } from '../lines';
import { PriceInput, usePriceCheck } from '../PriceInput';
import { ScannerModal } from '../ScannerModal';

const KEY = 'squirrelcade:add-queue';

interface Outcome {
  added: string[];
  failed: string[];
}

// The pile lives outside the page, so adding it carries on (and nothing is added twice) if the page is left halfway.
let store: { items: Queued[]; adding: boolean; outcome: Outcome | null } | null = null;
const listeners = new Set<() => void>();

function read() {
  if (!store) {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      // Storage can be off (private windows): the pile lasts as long as the tab.
    }
    store = { items: readQueue(saved), adding: false, outcome: null };
  }
  return store;
}

function write(change: Partial<NonNullable<typeof store>>) {
  store = { ...read(), ...change };
  if (change.items) {
    try {
      localStorage.setItem(KEY, JSON.stringify(change.items));
    } catch {
      // As above.
    }
  }
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const edit = (fn: (items: Queued[]) => Queued[]) => write({ items: fn(read().items) });
const change = (id: string, values: Partial<Queued>) => edit((items) => items.map((i) => (i.id === id ? { ...i, ...values } : i)));
// Not crypto.randomUUID: a server opened over plain http on the home network doesn't have it.
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

interface Suggestion {
  title: string;
  owned: number;
}

type Consoles = { group: string; items: { value: string; label: string }[] }[];

/** A title on a console, with the titles Squirrelcade knows there as you type. */
function TitleField({ platformKey, value, onChange, onOwned, onEnter }: { platformKey: string; value: string; onChange: (v: string) => void; onOwned: (owned: boolean | null) => void; onEnter?: () => void }) {
  const [typed] = useDebouncedValue(value, 200);
  const suggest = useQuery({
    queryKey: ['add-suggest', platformKey, typed.trim()],
    queryFn: () => api<{ suggestions: Suggestion[] }>(`/collection/add/suggest?platform=${encodeURIComponent(platformKey)}&q=${encodeURIComponent(typed.trim())}`),
    enabled: platformKey !== '' && typed.trim().length >= 2,
  });
  const suggestions = suggest.data?.suggestions ?? [];
  const exact = suggestions.find((s) => normalizeTitle(s.title) === normalizeTitle(value));
  const owned = exact ? exact.owned > 0 : null;
  useEffect(() => onOwned(owned), [owned]);
  return (
    <Autocomplete
      label="Title"
      placeholder="Type a title"
      value={value}
      onChange={onChange}
      data={[...new Set(suggestions.map((s) => s.title))]}
      filter={({ options }) => options}
      comboboxProps={{ zIndex: 400 }}
      style={{ flex: 1, minWidth: 200 }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && onEnter) onEnter();
      }}
    />
  );
}

export function AddBatch({ consoles, nameOf, platformKey, onPlatform, usual, currency }: { consoles: Consoles; nameOf: (key: string) => string; platformKey: string; onPlatform: (key: string) => void; usual: string; currency: string }) {
  const queryClient = useQueryClient();
  const { items, adding, outcome } = useSyncExternalStore(subscribe, read);
  const [typedCode, setTypedCode] = useState('');
  const [title, setTitle] = useState('');
  const [titleOwned, setTitleOwned] = useState<boolean | null>(null);
  const [scanning, setScanning] = useState(false);
  const [bought, setBought] = useState('');
  const [fixing, setFixing] = useState<Queued | null>(null);
  const prices = usePriceCheck();

  // Every barcode still unanswered is looked up at once; each is asked again when the barcode service has it waiting.
  const codes = [...new Set(items.filter((i) => i.state === 'looking').map((i) => i.code!))];
  const lookups = useQueries({
    queries: codes.map((code) => ({
      queryKey: ['add-barcode', code],
      queryFn: () => api<BarcodeAnswer>(`/lookup/barcode/${code}`),
      refetchInterval: (q: { state: { data?: BarcodeAnswer } }) => (q.state.data?.retryInSeconds ? q.state.data.retryInSeconds * 1000 : (false as const)),
    })),
  });
  const answers = lookups.map((l, n) => `${codes[n]}:${l.dataUpdatedAt}:${l.errorUpdatedAt}`).join();
  useEffect(() => {
    lookups.forEach((l, n) => {
      if (l.data) edit((list) => list.map((i) => answered(i, l.data!)));
      else if (l.error) edit((list) => list.map((i) => (i.state === 'looking' && i.code === codes[n] ? { ...i, state: 'missing', note: errorMessage(l.error) } : i)));
    });
  }, [answers]);

  const push = (values: Partial<Queued>) => {
    write({ outcome: null });
    edit((list) => [queued(newId(), values), ...list]);
  };
  const take = (value: string) => {
    const code = value.replace(/\D/g, '');
    if (!isBarcode(code)) return;
    setTypedCode('');
    push({ state: 'looking', code });
  };
  const addTitle = () => {
    if (!platformKey || !title.trim()) return;
    push({ platformKey, title: title.trim(), owned: titleOwned });
    setTitle('');
  };

  const ready = items.filter(isReady);
  const unready = items.length - ready.length;
  const twice = repeats(items);

  const addAll = async () => {
    write({ adding: true, outcome: null });
    const done: Outcome = { added: [], failed: [] };
    let over = '';
    // Oldest first, as they were picked up.
    for (const item of [...ready].reverse()) {
      const name = item.title.trim();
      const completeness = item.completeness ?? usual;
      const costCents = item.paid === '' ? null : Math.round(Number(item.paid) * 100);
      try {
        if (!(await prices.confirm(costCents, { platformKey: item.platformKey, title: name, completeness }))) continue;
        const answer = await api('/collection/copies', { method: 'POST', json: { platformKey: item.platformKey, title: name, completeness, costCents, datePurchased: bought || null, notes: '' } });
        // Out of the pile before anything else can go wrong, so it's never added twice.
        edit((list) => list.filter((i) => i.id !== item.id));
        done.added.push(`${name} (${nameOf(item.platformKey)})`);
        over = overGoalNote(answer) || over;
        if (learnsBarcode(item)) {
          try {
            await api('/barcodes', { method: 'POST', json: { code: item.code, platformKey: item.platformKey, title: name } });
          } catch {
            // The game is in; its barcode just isn't remembered.
          }
        }
      } catch (err) {
        change(item.id, { note: errorMessage(err) });
        done.failed.push(`${name}: ${errorMessage(err)}`);
      }
    }
    if (over) done.added.push(over.trim());
    write({ adding: false, outcome: done.added.length || done.failed.length ? done : null });
    queryClient.removeQueries({ queryKey: ['add-barcode'] });
    await Promise.all([...TOUCHED, 'platforms'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
  };

  return (
    <Stack maw={720}>
      <Card withBorder>
        <Stack>
          <Group align="flex-end">
            <TextInput
              label="Barcode"
              description="Scan or type one after another; Enter queues it"
              placeholder="UPC or EAN"
              inputMode="numeric"
              value={typedCode}
              onChange={(e) => setTypedCode(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') take(typedCode);
              }}
              style={{ flex: 1, minWidth: 200 }}
              data-autofocus
            />
            <Button variant="default" leftSection={<IconCamera size={16} />} onClick={() => setScanning(true)}>
              Scan
            </Button>
          </Group>
          <Group align="flex-end">
            <Select label="Console" placeholder="Pick a console" data={consoles} value={platformKey || null} onChange={(v) => onPlatform(v ?? '')} searchable w={220} />
            <TitleField platformKey={platformKey} value={title} onChange={setTitle} onOwned={setTitleOwned} onEnter={addTitle} />
            <Button variant="default" leftSection={<IconPlus size={16} />} onClick={addTitle} disabled={!platformKey || !title.trim()}>
              Queue it
            </Button>
          </Group>
        </Stack>
      </Card>

      {outcome && (
        <Alert color={outcome.failed.length ? 'yellow' : 'green'} title={outcome.failed.length ? 'Some couldn’t be added' : 'Added to your collection'} withCloseButton onClose={() => write({ outcome: null })}>
          {[...outcome.added, ...outcome.failed].map((line, n) => (
            <Text size="sm" key={n}>
              {line}
            </Text>
          ))}
        </Alert>
      )}

      {items.map((item) => (
        <Card withBorder key={item.id} padding="sm">
          <Group align="flex-start" wrap="nowrap">
            {isReady(item) && <GameCover platformKey={item.platformKey} title={item.title} width={48} />}
            <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
              <Group gap="xs" justify="space-between" wrap="nowrap" align="flex-start">
                <div style={{ minWidth: 0 }}>
                  <Text fw={600}>{item.title || item.note || item.code}</Text>
                  <Group gap={6}>
                    {item.platformKey && (
                      <Text size="sm" c="dimmed">
                        {nameOf(item.platformKey)}
                      </Text>
                    )}
                    {item.state === 'looking' && (
                      <>
                        <Loader size="xs" />
                        <Text size="sm" c="dimmed">
                          Looking up {item.code}
                        </Text>
                      </>
                    )}
                    {item.state === 'choose' && <Badge color="yellow">Pick which one</Badge>}
                    {item.state === 'missing' && <Badge color="red">Not found</Badge>}
                    {item.owned && <StashMark label="Stash (owned)" />}
                    {twice.has(item.id) && <Badge variant="light">In this pile {twice.get(item.id)} times</Badge>}
                  </Group>
                  {item.title && item.note && (
                    <Text size="sm" c="red">
                      {item.note}
                    </Text>
                  )}
                </div>
                <Group gap={4} wrap="nowrap">
                  <ActionIcon variant="subtle" aria-label="Change the game" onClick={() => setFixing(item)} disabled={adding}>
                    <IconPencil size={16} />
                  </ActionIcon>
                  <ActionIcon variant="subtle" color="gray" aria-label="Drop from the pile" onClick={() => edit((list) => list.filter((i) => i.id !== item.id))} disabled={adding}>
                    <IconX size={16} />
                  </ActionIcon>
                </Group>
              </Group>
              {item.state === 'choose' && (
                <Select
                  aria-label="Which game is it?"
                  placeholder="Which game is it?"
                  data={item.choices.map((r, n) => ({ value: String(n), label: `${r.title} (${r.platform})` }))}
                  value={null}
                  onChange={(v) => v !== null && change(item.id, choose(item, item.choices[Number(v)]!))}
                />
              )}
              <Group gap="xs">
                <Select aria-label="Condition" data={CONDITIONS} value={item.completeness ?? usual} onChange={(v) => v && change(item.id, { completeness: v })} allowDeselect={false} disabled={adding} size="xs" w={170} />
                <PriceInput aria-label={`Price paid (${currency})`} placeholder={`Paid (${currency})`} value={item.paid} onChange={(paid) => change(item.id, { paid })} size="xs" w={120} />
              </Group>
            </Stack>
          </Group>
        </Card>
      ))}

      {items.length > 0 && (
        <Group align="flex-end">
          <TextInput label="Bought on (all of them)" type="date" value={bought} onChange={(e) => setBought(e.currentTarget.value)} />
          <Button onClick={() => void addAll()} loading={adding} disabled={ready.length === 0}>
            Add {ready.length === 1 ? 'the game' : `all ${ready.length} games`}
          </Button>
          {unready > 0 && (
            <Text size="sm" c="dimmed">
              {unready} more {unready === 1 ? 'needs' : 'need'} a look first
            </Text>
          )}
        </Group>
      )}

      <ScannerModal opened={scanning} onClose={() => setScanning(false)} onCode={take} keepOpen title="Scan a pile">
        <Text size="sm">{items.length === 0 ? 'Show each barcode in turn.' : `${items.length} in the pile. Latest: ${items[0]!.title || items[0]!.code}`}</Text>
      </ScannerModal>
      <FixModal item={fixing} consoles={consoles} fallback={platformKey} onClose={() => setFixing(null)} />
      {prices.modal}
    </Stack>
  );
}

/** Puts a queued game right: its console and title. */
function FixModal({ item, consoles, fallback, onClose }: { item: Queued | null; consoles: Consoles; fallback: string; onClose: () => void }) {
  return (
    <Modal opened={item !== null} onClose={onClose} title="Change the game">
      {item && <FixForm key={item.id} item={item} consoles={consoles} fallback={fallback} onClose={onClose} />}
    </Modal>
  );
}

function FixForm({ item, consoles, fallback, onClose }: { item: Queued; consoles: Consoles; fallback: string; onClose: () => void }) {
  const [platformKey, setPlatformKey] = useState(item.platformKey || fallback);
  const [title, setTitle] = useState(item.title);
  const [owned, setOwned] = useState<boolean | null>(null);
  const save = () => {
    if (!platformKey || !title.trim()) return;
    const same = platformKey === item.platformKey && title.trim() === item.title;
    change(item.id, { state: 'ready', platformKey, title: title.trim(), owned: same ? item.owned : owned, note: null });
    onClose();
  };
  return (
    <Stack>
      <Select label="Console" data={consoles} value={platformKey || null} onChange={(v) => setPlatformKey(v ?? '')} searchable comboboxProps={{ zIndex: 400 }} />
      <TitleField platformKey={platformKey} value={title} onChange={setTitle} onOwned={setOwned} onEnter={save} />
      <Button onClick={save} disabled={!platformKey || !title.trim()}>
        Save
      </Button>
    </Stack>
  );
}
