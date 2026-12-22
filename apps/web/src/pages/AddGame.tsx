import { KNOWN_PLATFORMS, normalizeTitle } from '@squirrelcade/core';
import { ActionIcon, Alert, Anchor, Autocomplete, Badge, Button, Card, Group, Loader, SegmentedControl, Select, Stack, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconArrowLeft, IconBarcode, IconCamera, IconCheck, IconMinus, IconPlus, IconX } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { StashMark } from '../Acorn';
import { owns, type BarcodeAnswer, type BarcodeResult } from '../addQueue';
import { AddBatch } from './AddBatch';
import { api, errorMessage } from '../api';
import { PageHeader } from '../components';
import { GameCover } from '../GameDrawer';
import { isBarcode } from '../lines';
import { ScannerModal } from '../ScannerModal';
import { addedCopyRef, CONDITIONS, CopyDetailsModal, TOUCHED, useFromPriceCharting, type CopyRef } from '../CopyDetails';
import { overGoalNote } from '../Goal';
import { notifyError, notifySuccess, useSetting } from '../hooks';
import { PriceInput, usePriceCheck } from '../PriceInput';

/** A title for what's typed (GET /api/v1/collection/add/suggest): where it's known from, and copies you have of it. */
interface Suggestion {
  title: string;
  sources: ('collection' | 'catalog' | 'igdb')[];
  owned: number;
  released: string | null;
}

/** The barcode the game being added came from: saved with it after the add, so the next scan of it knows the game. */
interface Scanned {
  code: string;
  /** The barcode was already known (saved before): saved again only when the game was changed. */
  known: boolean;
  platformKey: string;
  title: string;
}

/** What the last add did, shown on its card until Next (Settings › Collection › Adding copies › Show what each add did). */
interface AddResult {
  platformKey: string;
  platform: string;
  title: string;
  copyKey: string | null;
  /** Where its title matched: the console's catalog, IGDB, your own games, or nowhere (added as typed). */
  matched: 'catalog' | 'igdb' | 'collection' | null;
  barcode: 'saved' | 'known' | 'failed' | null;
  undone: boolean;
}

/** The console last added to, so a run of games for one console doesn't ask each time. */
const LAST_CONSOLE = 'squirrelcade:add-console';
const remembered = () => {
  try {
    return localStorage.getItem(LAST_CONSOLE) ?? '';
  } catch {
    return '';
  }
};

/** One at a time or several at once, as last used on this device. */
const MODE = 'squirrelcade:add-mode';
const rememberedMode = () => {
  try {
    return localStorage.getItem(MODE) === 'several' ? 'several' : 'one';
  } catch {
    return 'one';
  }
};

/**
 * Add a game (0.60.0): a copy typed in by hand, for anyone without an export to bring in, or for a game just bought. The
 * console, then the title (matched to the console's catalog, IGDB's data when it's set up, and what you have), then the
 * copy: its condition, what you paid, when, and notes. Its value stays empty until an export or PriceCharting gives one.
 */
export function AddGamePage() {
  const queryClient = useQueryClient();
  const currency = useSetting('general.currency', 'USD');
  const usual = useSetting('collection.boughtCondition', 'complete');
  const minUnique = useSetting('platforms.minUniqueGames', 6);
  const fromPriceCharting = useFromPriceCharting();
  // Opened from the welcome guide ("Add games one at a time"): a way back to its next step once the games are in.
  const fromWelcome = useSearchParams()[0].get('from') === 'welcome';
  const yours = useQuery({ queryKey: ['platforms'], queryFn: () => api<{ key: string; name: string; copies: number; eligible: boolean }[]>('/platforms') });
  const [platformKey, setPlatformKey] = useState<string>(remembered);
  const [mode, setMode] = useState<string>(rememberedMode);
  const changeMode = (next: string) => {
    setMode(next);
    try {
      localStorage.setItem(MODE, next);
    } catch {
      // Without storage, the page starts one at a time.
    }
  };
  const chooseConsole = (key: string) => {
    setPlatformKey(key);
    try {
      localStorage.setItem(LAST_CONSOLE, key);
    } catch {
      // Without storage, the console is asked again next time.
    }
  };
  const [title, setTitle] = useState('');
  const [completeness, setCompleteness] = useState<string | null>(null);
  const [paid, setPaid] = useState<number | string>('');
  const [bought, setBought] = useState('');
  const [notes, setNotes] = useState('');
  const [added, setAdded] = useState<{ platformKey: string; platform: string; title: string }[]>([]);
  const [typed] = useDebouncedValue(title, 200);
  // With the walk-through on (D172), adding opens the copy's own steps (what you paid, the day, its photos) at once.
  const walkThrough = useSetting('collection.addWizard', true);
  const [editing, setEditing] = useState<CopyRef | null>(null);
  const showResult = useSetting('collection.addResult', true);
  const [result, setResult] = useState<AddResult | null>(null);
  // A barcode (D: the scan fills in the console and the title, and you confirm with Add it).
  const [typedCode, setTypedCode] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scan, setScan] = useState<Scanned | null>(null);
  // A price far above the game's value in that condition (or the ceiling) asks first (Settings › Collection › Checking prices paid).
  const prices = usePriceCheck(!walkThrough && platformKey && title.trim() ? { platformKey, title: title.trim(), completeness: completeness ?? usual } : null);

  const mine = (yours.data ?? []).filter((p) => p.copies > 0).sort((a, b) => b.copies - a.copies);
  const mineKeys = new Set(mine.map((p) => p.key));
  const consoles = [
    ...(mine.length > 0 ? [{ group: 'Your consoles', items: mine.map((p) => ({ value: p.key, label: p.name })) }] : []),
    { group: mine.length > 0 ? 'Every other console' : 'Consoles', items: [...KNOWN_PLATFORMS].filter((p) => !mineKeys.has(p.key)).sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.key, label: p.name })) },
  ];
  const platformName = KNOWN_PLATFORMS.find((p) => p.key === platformKey)?.name ?? mine.find((p) => p.key === platformKey)?.name ?? platformKey;
  // A console with too few games for a catalog (Settings > Consoles) suggests only the games added to it: say why.
  const noCatalog = platformKey !== '' && yours.isSuccess && !yours.data.find((p) => p.key === platformKey)?.eligible;

  const suggest = useQuery({
    queryKey: ['add-suggest', platformKey, typed.trim()],
    queryFn: () => api<{ suggestions: Suggestion[] }>(`/collection/add/suggest?platform=${encodeURIComponent(platformKey)}&q=${encodeURIComponent(typed.trim())}`),
    enabled: platformKey !== '' && typed.trim().length >= 2,
  });
  const suggestions = suggest.data?.suggestions ?? [];
  const exact = suggestions.find((s) => normalizeTitle(s.title) === normalizeTitle(title));

  const lookup = useQuery({
    queryKey: ['add-barcode', code],
    queryFn: () => api<BarcodeAnswer>(`/lookup/barcode/${code}`),
    enabled: code !== null,
    // Waiting its turn with the barcode service: asked again when the server says.
    refetchInterval: (q) => (q.state.data?.retryInSeconds ? q.state.data.retryInSeconds * 1000 : false),
  });
  const b = code !== null ? lookup.data : undefined;
  // The barcode's own console when it names one, else every game it may be.
  const candidates = useMemo(() => {
    if (!b) return [];
    const on = b.platformKey ? b.results.filter((r) => r.platformKey === b.platformKey) : [];
    return on.length > 0 ? on : b.results;
  }, [b]);
  const pick = (r: BarcodeResult, answer: BarcodeAnswer) => {
    setPlatformKey(r.platformKey);
    setTitle(r.title);
    setScan({ code: answer.code, known: answer.known, platformKey: r.platformKey, title: r.title });
    setCode(null);
  };
  // One game it can be: filled in at once. None: the barcode is kept, and saved with whatever you type.
  useEffect(() => {
    if (!b || b.retryInSeconds) return;
    if (candidates.length === 1) pick(candidates[0]!, b);
    else if (candidates.length === 0) setScan({ code: b.code, known: false, platformKey: '', title: '' });
    // Once per barcode's answer.
  }, [b?.code, b?.retryInSeconds, candidates.length]);
  const take = (value: string) => {
    const c = value.replace(/\D/g, '');
    if (!isBarcode(c)) return;
    setTypedCode('');
    setResult(null);
    setScan(null);
    setCode(c);
  };

  // The card's photo count, read once the copy's own window has closed (its photos are taken there).
  const resultCopy = useQuery({
    queryKey: ['add-result-copy', result?.copyKey],
    queryFn: () => api<{ photos: unknown[] }>(`/copy?key=${encodeURIComponent(result!.copyKey!)}`),
    enabled: !!result?.copyKey && !result.undone && editing === null,
  });

  const add = useMutation({
    mutationFn: (_: { scan: Scanned | null; matched: AddResult['matched'] }) =>
      api('/collection/copies', {
        method: 'POST',
        json: { platformKey, title: title.trim(), completeness: completeness ?? usual, costCents: paid === '' ? null : Math.round(Number(paid) * 100), datePurchased: bought || null, notes: notes.trim() },
      }),
    onSuccess: async (answer, { scan: scanned, matched }) => {
      const name = title.trim();
      // The barcode is saved with the game, so its next scan knows it: unless it was known already and the game is the same.
      let barcode: AddResult['barcode'] = null;
      if (scanned) {
        const same = scanned.known && scanned.platformKey === platformKey && normalizeTitle(scanned.title) === normalizeTitle(name);
        if (same) barcode = 'known';
        else {
          try {
            await api('/barcodes', { method: 'POST', json: { code: scanned.code, platformKey, title: name } });
            barcode = 'saved';
          } catch {
            barcode = 'failed';
          }
        }
      }
      setScan(null);
      notifySuccess(`${name} is in your collection.${fromPriceCharting ? ' Stash updates › Send to PriceCharting has it for PriceCharting.' : ''}${overGoalNote(answer)}`, 'Added');
      setAdded((a) => [{ platformKey, platform: platformName, title: name }, ...a].slice(0, 10));
      try {
        localStorage.setItem(LAST_CONSOLE, platformKey);
      } catch {
        // Storage can be off (private windows): the console is just asked again.
      }
      // Ready for the next game on the same console.
      setTitle('');
      setPaid('');
      setBought('');
      setNotes('');
      // Its form opens at once (the owner, 2026-10-25): no going to find it and pressing Edit.
      const copy = (answer as { copy?: { id: number; key: string; completeness: string } } | undefined)?.copy;
      if (showResult) setResult({ platformKey, platform: platformName, title: name, copyKey: copy?.key ?? null, matched, barcode, undone: false });
      if (copy) setEditing(await addedCopyRef({ platformKey, platform: platformName, title: name }, copy, usual));
      await Promise.all(TOUCHED.map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
      await queryClient.invalidateQueries({ queryKey: ['platforms'] });
    },
    onError: (err) => notifyError(err),
  });

  return (
    <>
      <PageHeader
        help="collection"
        title="Add a game"
        description="A game you have, typed in by hand: pick its console, type its title, then say what you paid. Its value stays empty until an export from PriceCharting gives one."
        actions={
          fromWelcome && (
            <Button component={Link} to="/welcome" variant="light" leftSection={<IconArrowLeft size={16} />}>
              Back to the welcome guide
            </Button>
          )
        }
      />
      <SegmentedControl
        mb="md"
        value={mode}
        onChange={changeMode}
        data={[
          { value: 'one', label: 'One at a time' },
          { value: 'several', label: 'Several at once' },
        ]}
      />
      {mode === 'several' ? (
        <AddBatch
          consoles={consoles}
          nameOf={(key) => KNOWN_PLATFORMS.find((p) => p.key === key)?.name ?? mine.find((p) => p.key === key)?.name ?? key}
          platformKey={platformKey}
          onPlatform={chooseConsole}
          usual={usual}
          currency={currency}
        />
      ) : result && editing === null ? (
        <ResultCard
          result={result}
          photos={resultCopy.data?.photos.length ?? null}
          onNext={() => setResult(null)}
          onScan={() => {
            setResult(null);
            setScanning(true);
          }}
        />
      ) : (
      <Card withBorder maw={640}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!platformKey || !title.trim()) return;
            const cents = walkThrough || paid === '' ? null : Math.round(Number(paid) * 100);
            // Where the title matched, kept before the form clears.
            const matched: AddResult['matched'] = exact ? (exact.sources.includes('catalog') ? 'catalog' : exact.sources.includes('igdb') ? 'igdb' : 'collection') : null;
            const scanned = scan;
            void prices.confirm(cents).then((ok) => ok && add.mutate({ scan: scanned, matched }));
          }}
        >
          <Stack gap="sm">
            <Group gap="xs" align="flex-end" wrap="nowrap">
              <TextInput
                label="Barcode"
                description="Optional: scan or type it, and the console and title fill in."
                placeholder="Scan or type it"
                inputMode="numeric"
                leftSection={<IconBarcode size={16} />}
                value={typedCode}
                onChange={(e) => setTypedCode(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  // A handheld scanner ends with Enter: a lookup, not the form's Add it.
                  e.preventDefault();
                  take(typedCode);
                }}
                style={{ flex: 1 }}
              />
              <Button variant="default" onClick={() => take(typedCode)} disabled={!isBarcode(typedCode.replace(/\D/g, ''))}>
                Look up
              </Button>
              <ActionIcon size={36} variant="light" onClick={() => setScanning(true)} aria-label="Scan with the camera" title="Scan with the camera">
                <IconCamera size={18} />
              </ActionIcon>
            </Group>
            {code !== null && lookup.isFetching && !b && <Loader size="sm" />}
            {code !== null && lookup.error && <Alert color="red">{errorMessage(lookup.error)}</Alert>}
            {b && b.retryInSeconds ? <Text size="sm">Waiting its turn with the barcode service: asking again in {b.retryInSeconds} s…</Text> : null}
            {b && !b.retryInSeconds && candidates.length > 1 && (
              <Stack gap={4}>
                <Text size="sm">Barcode {b.code}{b.productName ? ` (${b.productName})` : ''} could be one of these. Pick it:</Text>
                {candidates.map((r) => (
                  <Group key={`${r.platformKey}|${r.title}`} gap="xs" wrap="nowrap">
                    <Button size="compact-sm" variant="light" onClick={() => pick(r, b)}>
                      {r.title} · {r.platform}
                    </Button>
                    {owns(r) && (
                      <Badge size="xs" variant="light" color="green" style={{ textTransform: 'none' }} leftSection={<StashMark size={10} />}>
                        You have it
                      </Badge>
                    )}
                  </Group>
                ))}
              </Stack>
            )}
            {scan && (
              <Group gap={6} wrap="nowrap">
                <Text size="xs" c="dimmed">
                  {scan.title
                    ? `From barcode ${scan.code}: check the console and title, then Add it. The barcode is saved with the game.`
                    : `Barcode ${scan.code} wasn't found: pick the console and type the title, and the barcode is saved with it for next time.`}
                </Text>
                <ActionIcon size="xs" variant="subtle" color="gray" onClick={() => setScan(null)} aria-label="Don't use this barcode" title="Don't use this barcode">
                  <IconX size={12} />
                </ActionIcon>
              </Group>
            )}
            <Select label="Console" placeholder="Pick the console" data={consoles} value={platformKey || null} onChange={(v) => setPlatformKey(v ?? '')} searchable limit={400} nothingFoundMessage="No console by that name" required />
            <Autocomplete
              label="Title"
              description={
                noCatalog
                  ? `${platformName} has no catalog yet, so only the games you add to it are suggested: type the title as the box has it. It gets one when you have ${minUnique} different games on it (Settings › Consoles).`
                  : undefined
              }
              placeholder={platformKey ? 'Start typing: the catalog and your games suggest titles' : 'Pick the console first'}
              value={title}
              onChange={setTitle}
              data={[...new Set(suggestions.map((s) => s.title))]}
              filter={({ options }) => options}
              disabled={!platformKey}
              maxLength={200}
              required
              renderOption={({ option }) => {
                const s = suggestions.find((x) => x.title === option.value);
                return (
                  <Group gap={6} wrap="nowrap">
                    <Text size="sm">{option.value}</Text>
                    {s && s.owned > 0 && (
                      <Badge size="xs" variant="light" color="green" style={{ textTransform: 'none' }} leftSection={<StashMark size={10} />}>
                        You have {s.owned}
                      </Badge>
                    )}
                    {s?.sources.includes('catalog') && (
                      <Badge size="xs" variant="light" color="gray" style={{ textTransform: 'none' }}>
                        In the catalog
                      </Badge>
                    )}
                    {s?.sources.includes('igdb') && (
                      <Badge size="xs" variant="light" color="gray" style={{ textTransform: 'none' }}>
                        IGDB{s.released ? ` · ${s.released.slice(0, 4)}` : ''}
                      </Badge>
                    )}
                  </Group>
                );
              }}
            />
            {title.trim().length >= 2 && platformKey && !suggest.isFetching && (
              <Text size="xs" c="dimmed">
                {exact
                  ? exact.owned > 0
                    ? `You have ${exact.owned === 1 ? 'a copy' : `${exact.owned} copies`} already: this adds another.`
                    : `Matches ${exact.sources.includes('catalog') ? "the console's catalog" : 'IGDB'}.`
                  : suggestions.length > 0
                    ? 'Pick a suggestion to match the game the catalog knows, or keep typing your own title.'
                    : "Not in this console's catalog yet: it's added as you typed it, and matched once the catalog has it."}
              </Text>
            )}
            {!walkThrough && (
              <>
                <Select label="Condition" data={CONDITIONS} value={completeness ?? usual} onChange={(v) => v && setCompleteness(v)} allowDeselect={false} />
                <Group grow align="flex-start">
                  <PriceInput label={`Price paid (${currency})`} value={paid} onChange={setPaid} placeholder="Optional" warning={prices.warn(paid)} />
                  <TextInput label="Bought on" type="date" value={bought} onChange={(e) => setBought(e.currentTarget.value)} />
                </Group>
                <TextInput label="Notes" value={notes} onChange={(e) => setNotes(e.currentTarget.value)} maxLength={500} placeholder="Optional: where it came from, what's special about it" />
              </>
            )}
            <Group>
              <Button type="submit" leftSection={<IconPlus size={16} />} loading={add.isPending} disabled={!platformKey || !title.trim()}>
                Add it
              </Button>
            </Group>
            {walkThrough && (
              <Text size="xs" c="dimmed">
                Its condition, what you paid, the day and its photos come next, a step at a time.
              </Text>
            )}
          </Stack>
        </form>
      </Card>
      )}
      <CopyDetailsModal
        copy={editing}
        added
        onClose={() => setEditing(null)}
        onUndone={() => setResult((r) => (r ? { ...r, undone: true } : r))}
        onScanNext={() => {
          setEditing(null);
          setResult(null);
          setScanning(true);
        }}
      />
      <ScannerModal
        opened={scanning}
        onClose={() => setScanning(false)}
        onCode={(c) => {
          setScanning(false);
          take(c);
        }}
      />
      {prices.modal}
      {added.length > 0 && (
        <Alert color="green" variant="light" icon={<IconCheck size={18} />} title="Added just now" mt="md" maw={640}>
          <Stack gap={2}>
            {added.map((a, i) => (
              <Anchor key={`${a.platformKey}|${a.title}|${i}`} component={Link} to={`/consoles/${a.platformKey}?game=${encodeURIComponent(`${a.platformKey}|${a.title}`)}`} size="sm">
                {a.title} · {a.platform}
              </Anchor>
            ))}
          </Stack>
          <Text size="xs" mt={6}>
            Click one to open it: where it's kept, photos, tests and more are in its details.
          </Text>
        </Alert>
      )}
    </>
  );
}

/** One line of the result card: a tick for a step done, a dash for one skipped, a cross for one that failed. */
function Step({ state, children }: { state: 'done' | 'skipped' | 'failed'; children: ReactNode }) {
  const icon = state === 'done' ? <IconCheck size={16} color="var(--mantine-color-green-6)" /> : state === 'failed' ? <IconX size={16} color="var(--mantine-color-red-6)" /> : <IconMinus size={16} color="var(--mantine-color-gray-5)" />;
  return (
    <Group gap={6} wrap="nowrap" align="flex-start">
      <span style={{ display: 'inline-flex', marginTop: 2 }}>{icon}</span>
      <Text size="sm" c={state === 'skipped' ? 'dimmed' : undefined}>
        {children}
      </Text>
    </Group>
  );
}

/** What the last add did: its cover, title and console, and a line for each step, until Next. */
function ResultCard({ result, photos, onNext, onScan }: { result: AddResult; photos: number | null; onNext: () => void; onScan: () => void }) {
  const matchedText = { catalog: "Matched to the console's catalog", igdb: 'Matched to IGDB', collection: 'Matched to a game you have' } as const;
  return (
    <Card withBorder maw={640}>
      <Group align="flex-start" wrap="nowrap" gap="md">
        <GameCover platformKey={result.platformKey} title={result.title} width={96} />
        <Stack gap={6} style={{ minWidth: 0, flex: 1 }}>
          <div>
            <Text fw={700}>{result.title}</Text>
            <Text size="sm" c="dimmed">
              {result.platform}
            </Text>
          </div>
          {result.undone ? (
            <Step state="failed">Taken back: it isn't in your collection.</Step>
          ) : (
            <>
              <Step state={result.matched ? 'done' : 'skipped'}>{result.matched ? matchedText[result.matched] : "Added as typed: it's matched once the catalog has it"}</Step>
              <Step state="done">Added to your collection</Step>
              {result.barcode && (
                <Step state={result.barcode === 'failed' ? 'failed' : 'done'}>
                  {result.barcode === 'saved' ? 'Barcode saved for next time' : result.barcode === 'known' ? 'Barcode already known' : "Barcode couldn't be saved"}
                </Step>
              )}
              {result.copyKey && (
                <Step state={photos ? 'done' : 'skipped'}>{photos === null ? 'Photos: checking…' : photos > 0 ? `${photos} photo${photos === 1 ? '' : 's'}` : 'No photos yet'}</Step>
              )}
            </>
          )}
          <Group gap="xs" mt={4}>
            <Button onClick={onNext} leftSection={<IconPlus size={16} />} data-autofocus>
              Next
            </Button>
            <Button variant="light" onClick={onScan} leftSection={<IconCamera size={16} />}>
              Scan the next one
            </Button>
            {!result.undone && (
              <Anchor component={Link} to={`/consoles/${result.platformKey}?game=${encodeURIComponent(`${result.platformKey}|${result.title}`)}`} size="sm">
                Open it
              </Anchor>
            )}
          </Group>
        </Stack>
      </Group>
    </Card>
  );
}
