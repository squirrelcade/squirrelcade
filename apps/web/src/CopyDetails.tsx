import { Anchor, Autocomplete, Badge, Button, CloseButton, Divider, FileButton, Group, Image, Loader, Modal, SegmentedControl, Select, SimpleGrid, Stack, TagsInput, Text, TextInput, Tooltip } from '@mantine/core';
import { COMPLETENESS_LABELS, GRADERS, MEDIA_NAMES, mediaOf, RIP_RESULTS, TEST_RESULTS, walkThroughPhotos, type Completeness, type Region, type TestKind, type TestResult } from '@squirrelcade/core';
import { RenameCopy } from './RenameCopy';
import { SellHelper } from './SellHelper';
import { IconCamera, IconCheck, IconDeviceMobile, IconDeviceMobileRotated, IconMapPin, IconUserShare, IconVideoFilled } from '@tabler/icons-react';
import { useMediaQuery } from '@mantine/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from './api';
import { date, money } from './format';
import { overGoalNote } from './Goal';
import { PLACE_EXAMPLE, usePlaceNotes, type Vocabulary } from './places';
import { cameraOnce } from './cameraOnce';
import { useCopyPhotos } from './copyPhotos';
import { notifyError, notifySuccess, useSetting } from './hooks';
import { PhotoCamera } from './PhotoCamera';
import { PhotoSaving } from './PhotoSaving';
import { isWideSlot } from './photoCrop';
import { cameraProblem } from './scanner';
import { FindInEmail, useOrdersOn, type FoundPrice } from './OrderEmails';
import { PriceInput, usePriceCheck } from './PriceInput';
import { StoreInput } from './StoreInput';

/** The owner's details on a copy (GET /api/v1/copy). */
export interface CopyDetail {
  location: string | null;
  tags: string[];
  sale: 'sale' | 'trade' | null;
  askingCents: number | null;
  saleNote: string | null;
  /** A digital license that came with the disc (Xbox disc-to-digital, a code in the box), 0.55.0. */
  digitalClaim?: 'claimed' | 'unclaimed' | 'not-eligible' | null;
  digitalClaimedAt?: string | null;
  digitalStore?: string | null;
}

/** What the digital license choice says. */
const DIGITAL_CLAIMS = [
  { value: '', label: 'Not said' },
  { value: 'claimed', label: 'Claimed' },
  { value: 'unclaimed', label: 'Not claimed yet' },
  { value: 'not-eligible', label: 'Not offered for this one' },
];

export interface Loan {
  id: number;
  copyKey: string;
  title: string;
  platformKey: string | null;
  platform: string | null;
  lentTo: string;
  lentAt: string;
  dueAt: string | null;
  returnedAt: string | null;
  note: string | null;
  overdue: boolean;
}

export interface PhotoInfo {
  id: number;
  caption: string | null;
  /** The standard photo it is ("Box front"), or null for another photo. */
  slot: string | null;
  mime: string;
  bytes: number;
  createdAt: string;
}

/** The copy itself, which the owner can change (0.20.0): its id, condition, price paid, day bought and notes. */
export interface CopyFields {
  id: number;
  completeness: string;
  costCents: number | null;
  datePurchased: string | null;
  notes: string;
  /** Its standard photos (Settings > Collection), by what it has and its console. */
  slots?: string[];
  /** The owner's estimate of what it cost when they don't know (never a price paid, never sent anywhere). */
  estimatedCents?: number | null;
  /** Its console, for what can be done with it here (a rip, on the consoles whose games are ripped). */
  platformKey?: string;
  /** Who graded a graded copy, and its certificate (D151). */
  gradingCompany?: string;
  gradingCertId?: string;
}

/** Squirrelcade's suggestion for a copy's estimated price (GET /api/v1/collection/copies/<id>/suggestion). */
export interface CostGuess {
  cents: number;
  basis: 'new' | 'used';
  newCents: number;
  date: string | null;
}

/** A test of a copy. */
export interface CopyTest {
  id: number;
  /** test (played) or rip (its disc read in full). */
  kind: TestKind;
  result: TestResult;
  note: string | null;
  testedAt: string;
  /** A failed rip whose copy wants replacing (D267). */
  wantsReplacement?: boolean;
  /** The day its rip was first seen in RomM. */
  rommSince?: string | null;
}

const RESULT_COLORS: Record<TestResult, string> = { works: 'green', issues: 'yellow', broken: 'red' };

/** A test's (or a rip's) result in a word or two, colored. */
export function TestBadge({ kind = 'test', result, testedAt, dateFormat }: { kind?: TestKind; result: TestResult; testedAt: string; dateFormat: 'us' | 'iso' | 'eu' }) {
  return (
    <Badge size="sm" variant="light" color={RESULT_COLORS[result]} style={{ textTransform: 'none' }}>
      {kind === 'rip' ? 'Ripped' : 'Tested'} {date(testedAt, dateFormat)}: {(kind === 'rip' ? RIP_RESULTS : TEST_RESULTS)[result].toLowerCase()}
    </Badge>
  );
}

/** A copy to show or change: its key, and what to call it (with its own fields when they can be changed here). */
export interface CopyRef {
  copyKey: string;
  title: string;
  platform: string;
  condition: string;
  copy?: CopyFields;
}

/** Everything a copy's details show on, refreshed after a change. */
export const TOUCHED = ['copy', 'game', 'collection', 'tags', 'loans', 'sale', 'catalogs', 'wishlist', 'lookup', 'purchases', 'send', 'improve', 'intake'];

/** The conditions a copy can be given, for a picker. */
export const CONDITIONS = (Object.keys(COMPLETENESS_LABELS) as Completeness[]).filter((c) => c !== 'unknown').map((value) => ({ value, label: COMPLETENESS_LABELS[value] }));

/** Adds a copy of a game to the collection (0.20.0): its condition, and what was paid and when if you like. */
/** Whether the collection comes from PriceCharting's exports (one was ever applied): copies added here go there too then. */
export function useFromPriceCharting(): boolean {
  const summary = useQuery({ queryKey: ['collection', 'summary'], queryFn: () => api<{ currentImport: unknown | null }>('/collection/summary') });
  return Boolean(summary.data?.currentImport);
}

/** A copy's fields as a game's page lists them (GET /api/v1/game), for its window. */
interface ListedCopy {
  id: number;
  copyKey: string;
  completeness: string;
  costCents: number | null;
  datePurchased: string | null;
  notes: string;
  slots: string[];
  estimatedCents: number | null;
  gradingCompany: string;
  gradingCertId: string;
}

/**
 * A copy just added (Add it, Add a game, Add a copy), ready for its window: what the game's page has for it (its standard
 * photos above all), or what adding it gave when the page can't be read.
 */
export async function addedCopyRef(game: { platformKey: string; platform: string; title: string }, added: { id: number; key: string; completeness?: string }, usual: string): Promise<CopyRef> {
  // Its window opens even when the page can't be read, with what adding it gave it (only its standard photos are missing).
  const found = await listedCopy(game, added.id).catch(() => undefined);
  return copyRefOf(game, added, usual, found);
}

/** A copy that was here before, ready for its window. It has to be found: an empty window over it could write over its notes. */
export async function ownedCopyRef(copy: { id: number; key: string; platformKey: string; platform: string; title: string; completeness: string }): Promise<CopyRef> {
  const found = await listedCopy(copy, copy.id);
  if (!found) throw new Error("It isn't in your collection by that name any more. Take a new photo of the stack, or open the game from the list on this page.");
  return copyRefOf(copy, copy, copy.completeness, found);
}

const listedCopy = async (game: { platformKey: string; title: string }, id: number): Promise<ListedCopy | undefined> =>
  (await api<{ copies: ListedCopy[] }>(`/game?platform=${encodeURIComponent(game.platformKey)}&title=${encodeURIComponent(game.title)}`)).copies.find((c) => c.id === id);

function copyRefOf(game: { platform: string; platformKey: string; title: string }, added: { id: number; key: string; completeness?: string }, usual: string, found: ListedCopy | undefined): CopyRef {
  const completeness = found?.completeness ?? added.completeness ?? usual;
  return {
    copyKey: found?.copyKey ?? added.key,
    title: game.title,
    platform: game.platform,
    condition: COMPLETENESS_LABELS[completeness as Completeness] ?? completeness,
    copy: {
      id: added.id,
      completeness,
      costCents: found?.costCents ?? null,
      datePurchased: found?.datePurchased ?? null,
      notes: found?.notes ?? '',
      slots: found?.slots ?? [],
      estimatedCents: found?.estimatedCents ?? null,
      platformKey: game.platformKey,
      gradingCompany: found?.gradingCompany ?? '',
      gradingCertId: found?.gradingCertId ?? '',
    },
  };
}

export function AddCopyModal({ game, onClose }: { game: { platformKey: string; platform: string; title: string } | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const fromPriceCharting = useFromPriceCharting();
  const currency = useSetting('general.currency', 'USD');
  const usual = useSetting('collection.boughtCondition', 'complete');
  const [completeness, setCompleteness] = useState<string>(usual);
  const [paid, setPaid] = useState<number | string>('');
  const [bought, setBought] = useState('');
  const [notes, setNotes] = useState('');
  // With the walk-through on (D172), Add it adds the copy and its window asks the rest, a step at a time.
  const walkThrough = useSetting('collection.addWizard', true);
  const [added, setAdded] = useState<CopyRef | null>(null);
  // A price far above the game's value (or the ceiling) asks first (Settings › Collection › Checking prices paid).
  const prices = usePriceCheck(game && !walkThrough ? { platformKey: game.platformKey, title: game.title, completeness } : null);
  const addChecked = async () => {
    if (walkThrough || (await prices.confirm(paid === '' ? null : Math.round(Number(paid) * 100)))) add.mutate();
  };
  useEffect(() => {
    if (!game) return;
    setCompleteness(usual);
    setPaid('');
    setBought('');
    setNotes('');
  }, [game, usual]);
  const add = useMutation({
    mutationFn: () =>
      api('/collection/copies', {
        method: 'POST',
        json: { platformKey: game!.platformKey, title: game!.title, completeness, costCents: paid === '' ? null : Math.round(Number(paid) * 100), datePurchased: bought || null, notes: notes.trim() },
      }),
    onSuccess: async (answer) => {
      notifySuccess(`${game!.title} is in your collection.${fromPriceCharting ? ' Stash updates › Send to PriceCharting has it for PriceCharting.' : ''}${overGoalNote(answer)}`);
      const copy = (answer as { copy?: { id: number; key: string; completeness: string } } | undefined)?.copy;
      // The copy's form opens at once (the owner, 2026-10-25), instead of a message and a search for it.
      if (copy) setAdded(await addedCopyRef(game!, copy, usual));
      onClose();
      await Promise.all(TOUCHED.map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
    },
    onError: (err) => notifyError(err),
  });
  return (
    <>
    <Modal opened={Boolean(game)} onClose={onClose} title={game ? `Add a copy · ${game.title} · ${game.platform}` : ''} zIndex={350}>
      <Stack gap="xs">
        {walkThrough ? (
          <Text size="sm">Its condition, what you paid, the day and its photos come next, a step at a time.</Text>
        ) : (
          <>
            <Select label="Condition" data={CONDITIONS} value={completeness} onChange={(v) => v && setCompleteness(v)} allowDeselect={false} comboboxProps={{ zIndex: 400 }} />
            <Group grow align="flex-start">
              <PriceInput label={`Price paid (${currency})`} value={paid} onChange={setPaid} placeholder="Optional" warning={prices.warn(paid)} data-autofocus />
              <TextInput label="Bought on" type="date" value={bought} onChange={(e) => setBought(e.currentTarget.value)} />
            </Group>
            <TextInput label="Notes" value={notes} onChange={(e) => setNotes(e.currentTarget.value)} maxLength={500} placeholder="Optional" />
          </>
        )}
        <Group>
          <Button onClick={() => void addChecked()} loading={add.isPending} data-autofocus={walkThrough || undefined}>
            Add it
          </Button>
        </Group>
      </Stack>
    </Modal>
    {prices.modal}
    <CopyDetailsModal copy={added} added onClose={() => setAdded(null)} />
    </>
  );
}

export const photoUrl = (id: number) => `/api/v1/photos/${id}`;

/** Makes a photo smaller in the browser (at most `maxSide` pixels on its longest side), as a JPEG. */
export async function shrinkPhoto(file: Blob, maxSide: number, size?: { width: number; height: number }): Promise<Blob> {
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Older browsers: through an image element.
    source = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new window.Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("This photo can't be read here; save it as a JPEG or PNG first."));
      img.src = URL.createObjectURL(file);
    });
  }
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
  // Its size as it's kept (upright or sideways), for whoever asked.
  if (size) Object.assign(size, { width: canvas.width, height: canvas.height });
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("This photo can't be read here."))), 'image/jpeg', 0.85));
}

/** A copy's details in a line under it: where it is, tags, for sale, who has it, and its photos (each opens full size). */
export function CopyDetailLine({
  details,
  loans,
  photos,
  currency,
  dateFormat,
  without = [],
}: {
  details: CopyDetail | null;
  loans: Loan[];
  photos: PhotoInfo[];
  currency: string;
  dateFormat: 'us' | 'iso' | 'eu';
  /** Parts shown elsewhere (the game page's copy card has the place and the photos as its own). */
  without?: ('place' | 'photos')[];
}) {
  // Where the place itself is (D157), beside it.
  const placeNote = usePlaceNotes(Boolean(details?.location))(details?.location);
  if (without.includes('photos')) photos = [];
  if (!details && loans.length === 0 && photos.length === 0) return null;
  return (
    <Stack gap={4} mt={4}>
      <Group gap={6} wrap="wrap">
        {details?.location && !without.includes('place') && (
          <Badge size="sm" variant="outline" color="gray" leftSection={<IconMapPin size={11} />} style={{ textTransform: 'none' }}>
            {details.location}
            {placeNote ? ` · ${placeNote}` : ''}
          </Badge>
        )}
        {details?.tags.map((t) => (
          <Badge key={t} size="sm" variant="light" color="gray" style={{ textTransform: 'none' }}>
            {t}
          </Badge>
        ))}
        {details?.digitalClaim === 'claimed' && (
          <Badge size="sm" variant="light" color="teal" style={{ textTransform: 'none' }}>
            Digital copy claimed{details.digitalStore ? ` (${details.digitalStore})` : ''}
          </Badge>
        )}
        {details?.sale && (
          <Badge size="sm" variant="light" color="orange" style={{ textTransform: 'none' }}>
            {details.sale === 'sale' ? 'For sale' : 'For trade'}
            {details.askingCents !== null ? ` · ${money(details.askingCents, currency)}` : ''}
          </Badge>
        )}
        {loans.map((l) => (
          <Badge key={l.id} size="sm" variant="light" color={l.overdue ? 'red' : 'blue'} leftSection={<IconUserShare size={11} />} style={{ textTransform: 'none' }}>
            Lent to {l.lentTo}
            {l.dueAt ? ` · ${l.overdue ? 'was due' : 'due'} ${date(l.dueAt, dateFormat)}` : ''}
          </Badge>
        ))}
      </Group>
      {photos.length > 0 && (
        <Group gap={6}>
          {photos.map((p) => (
            <Anchor key={p.id} href={photoUrl(p.id)} target="_blank" rel="noreferrer" aria-label={p.caption ? `Photo: ${p.caption}` : 'Photo'}>
              <Image src={photoUrl(p.id)} w={44} h={44} radius={3} fit="cover" alt={p.caption ?? ''} loading="lazy" />
            </Anchor>
          ))}
        </Group>
      )}
    </Stack>
  );
}

/**
 * A copy's details, for the owner: where it's kept, tags, for sale or trade (and the asking price), lending it and
 * getting it back, and its photos (made smaller in the browser before they're sent). The whole screen on a phone.
 * Opened for a copy just added (Store Mode's Add it, D153), it asks only what a new copy needs (what was paid, the
 * day, notes, where it's kept, photos) and saves it all with one Done, or takes the copy back.
 */
export function CopyDetailsModal({
  copy,
  onClose,
  onNext,
  position,
  added = false,
  already = false,
  opening = null,
  onScanNext,
  found,
  onUndone,
  onSaved,
}: {
  copy: CopyRef | null;
  onClose: () => void;
  /** Collection > Improve's walk through its list: the next copy (what was typed is saved first), and where this one is in it. */
  onNext?: () => void;
  position?: string;
  /** The copy was just added (Store Mode's Add it): one Done saves everything, and Undo takes it back. */
  added?: boolean;
  /** With `added`: the copy was here before (a stack's photo found it on Intake), so it opens at its first photo to take, and has no Undo. */
  already?: boolean;
  /** The game being added right now: the window opens at once and says so, until its copy is there. */
  opening?: string | null;
  /** For a copy just added in Store Mode: save what was typed and open the camera for the next game. */
  onScanNext?: () => void;
  /** A price Look up prices in my email found for it (Collection › Improve, D155): filled in to check. */
  found?: FoundPrice | null;
  /** The copy just added was taken back (Undo: I didn't buy it), told before the window closes. */
  onUndone?: () => void;
  /** After "Save and close" on a game added just now, in place of onClose: a stack of games goes on to its next one. */
  onSaved?: () => void;
}) {
  const queryClient = useQueryClient();
  const ordersOn = useOrdersOn();
  const phone = useMediaQuery('(max-width: 36em)') ?? false;
  const currency = useSetting('general.currency', 'USD');
  const dateFormat = useSetting('general.dateFormat', 'us');
  const loanDays = useSetting('collection.loanDays', 30);
  const maxSide = useSetting('collection.photoMaxSide', 1600);
  // Which standard photos are taken with the phone sideways (D162; "{game}" by the console's media), the rest upright.
  const sidewaysSlots = useSetting('collection.photoSideways', ['Inside']);
  const isSideways = (slot: string) => {
    const media = platformKey ? MEDIA_NAMES[mediaOf(platformKey)] : 'Disc';
    return isWideSlot(slot, sidewaysSlots, media);
  };
  const key = copy?.copyKey ?? '';
  const current = useQuery({
    queryKey: ['copy', key],
    queryFn: () => api<{ copyKey: string; details: CopyDetail; loans: Loan[]; photos: PhotoInfo[]; tests: CopyTest[]; title?: string | null; region?: Region | null; store?: string | null; platformKey?: string | null; platform?: string | null; pcPicture?: string | null }>(`/copy?key=${encodeURIComponent(key)}`),
    enabled: Boolean(copy),
  });
  // The console as the server has it now: a rename here can change it, and the page behind still holds the old one.
  const platformKey = current.data?.platformKey ?? copy?.copy?.platformKey;
  const platform = current.data?.platform ?? copy?.platform ?? '';
  const vocabulary = useQuery({ queryKey: ['tags'], queryFn: () => api<Vocabulary>('/tags'), enabled: Boolean(copy) });
  const [location, setLocation] = useState('');
  // Where the place typed is (D157), under the field.
  const placeNote = (vocabulary.data?.locations ?? []).find((l) => l.name.toLowerCase() === location.trim().replace(/\s+/g, ' ').toLowerCase())?.note ?? null;
  const [tags, setTags] = useState<string[]>([]);
  const [sale, setSale] = useState<'none' | 'sale' | 'trade'>('none');
  const [asking, setAsking] = useState<number | string>('');
  const [saleNote, setSaleNote] = useState('');
  const [digitalClaim, setDigitalClaim] = useState('');
  const [digitalClaimedAt, setDigitalClaimedAt] = useState('');
  const [digitalStore, setDigitalStore] = useState('');
  const [lentTo, setLentTo] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [uploading, setUploading] = useState(0);
  const copyPhotos = useCopyPhotos(key);
  const [testNote, setTestNote] = useState('');
  const [selling, setSelling] = useState<'list' | 'sold' | null>(null);
  const ripConsoles = useSetting('collection.ripConsoles', []);
  const own = copy?.copy;
  const canRip = Boolean(platformKey && ripConsoles.includes(platformKey));
  const [completeness, setCompleteness] = useState('');
  const [paid, setPaid] = useState<number | string>('');
  const [bought, setBought] = useState('');
  const [notes, setNotes] = useState('');
  // The store it was bought from, and the one the form started from: it's sent only when changed from that.
  const [store, setStore] = useState('');
  const [storeWas, setStoreWas] = useState('');
  const [estimated, setEstimated] = useState<number | string>('');
  const [grader, setGrader] = useState('');
  const [cert, setCert] = useState('');
  // What Suggest proposed, said beside the field (why that amount).
  const [suggested, setSuggested] = useState<CostGuess | null>(null);
  const suggestionsOn = useSetting('collection.estimates', true);
  // A price paid far above the game's value in the condition chosen (or the ceiling) asks first (Settings › Collection ›
  // Checking prices paid), and says so under the box as it's typed.
  const prices = usePriceCheck(own ? { copyId: own.id, completeness: completeness || own.completeness } : null);
  // Filled again only when the copy's own values change: a rename refreshes the page behind, and what's typed here stays.
  const filled = own ? JSON.stringify([key, own.id, own.completeness, own.costCents, own.datePurchased, own.notes, own.estimatedCents, own.gradingCompany, own.gradingCertId]) : '';
  useLayoutEffect(() => {
    if (!own) return;
    setCompleteness(own.completeness);
    // PriceCharting writes 0 for a price it wasn't given: it shows as not known.
    setPaid(own.costCents ? own.costCents / 100 : '');
    setBought(own.datePurchased ?? '');
    setNotes(own.notes);
    setEstimated(own.estimatedCents != null ? own.estimatedCents / 100 : '');
    setGrader(own.gradingCompany ?? '');
    setCert(own.gradingCertId ?? '');
    setSuggested(null);
  }, [filled]);
  const suggest = useMutation({
    mutationFn: () => api<{ suggestion: CostGuess | null }>(`/collection/copies/${own!.id}/suggestion`),
    onSuccess: ({ suggestion }) => {
      if (!suggestion) {
        notifyError(new Error("Squirrelcade has no usual price for this console (Settings › Collection › Suggested estimates)."));
        return;
      }
      setSuggested(suggestion);
      setEstimated(suggestion.cents / 100);
    },
    onError: (err) => notifyError(err),
  });
  const d = current.data?.details;
  const savedStore = current.data?.store ?? '';
  // The form starts from what's saved, once each time a copy is opened: its fields wait until the saved values are in
  // them (typed into sooner, a value would be overwritten when they came), and a later answer for the same copy never
  // replaces what was typed since.
  const [filledFor, setFilledFor] = useState<string | null>(null);
  const waiting = !d || filledFor !== key;
  useLayoutEffect(() => {
    if (!copy) {
      setFilledFor(null);
      return;
    }
    if (!d || filledFor === key) return;
    setLocation(d.location ?? '');
    setTags(d.tags);
    setSale(d.sale ?? 'none');
    setAsking(d.askingCents !== null ? d.askingCents / 100 : '');
    setSaleNote(d.saleNote ?? '');
    setDigitalClaim(d.digitalClaim ?? '');
    setDigitalClaimedAt(d.digitalClaimedAt ?? '');
    setDigitalStore(d.digitalStore ?? '');
    setStore(savedStore);
    setStoreWas(savedStore);
    setFilledFor(key);
  }, [copy, d, key, filledFor, savedStore]);
  useEffect(() => {
    setLentTo('');
    setDueAt(loanDays > 0 ? new Date(Date.now() + loanDays * 86_400_000).toISOString().slice(0, 10) : '');
  }, [key, loanDays]);
  // As the server has it now: the page behind may still hold the name from before a rename.
  const title = current.data?.title ?? copy?.title ?? '';
  const refresh = () => Promise.all(TOUCHED.map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
  const change = useMutation({
    mutationFn: (c: { path: string; method: 'PUT' | 'POST' | 'DELETE'; json?: unknown; done?: string; dropPhotos?: () => Promise<void> }) => api(c.path, { method: c.method, json: c.json }),
    onSuccess: (_r, c) => {
      void c.dropPhotos?.();
      if (c.done) notifySuccess(c.done);
      // The page catches up behind; the window's buttons don't wait for every answer on it to come back (a game's Roots
      // read can take half a minute while Wikidata is slow).
      void refresh();
    },
    onError: (err) => notifyError(err),
  });

  const detailsJson = () => ({
    key,
    location: location.trim() || null,
    tags,
    sale: sale === 'none' ? null : sale,
    askingCents: sale !== 'none' && asking !== '' ? Math.round(Number(asking) * 100) : null,
    saleNote: sale !== 'none' ? saleNote.trim() || null : null,
    digitalClaim: digitalClaim || null,
    digitalClaimedAt: digitalClaim === 'claimed' && digitalClaimedAt ? digitalClaimedAt : null,
    digitalStore: digitalClaim ? digitalStore.trim() || null : null,
  });

  /**
   * A standard photo (its slot), taking the place of the one it had. It's saved in the background (copyPhotos.ts), so
   * the camera and the walk-through move on right away; one that fails says so and counts as not taken.
   */
  async function addSlotPhoto(slot: string, file: File): Promise<boolean> {
    copyPhotos.add(slot, file, { game: copy ? `${title} · ${platform}` : 'A copy', maxSide, sideways: isSideways(slot) });
    return true;
  }

  const addTest = (result: TestResult, kind: TestKind = 'test') => {
    const said = (kind === 'rip' ? RIP_RESULTS : TEST_RESULTS)[result].toLowerCase();
    change.mutate({ path: '/copy/tests', method: 'POST', json: { key, kind, result, note: testNote.trim() || null }, done: `${kind === 'rip' ? 'Ripped' : 'Tested'}: ${said}.` });
    setTestNote('');
  };

  async function addPhotos(files: File[]) {
    setUploading(files.length);
    try {
      for (const file of files) {
        const small = await shrinkPhoto(file, maxSide);
        const form = new FormData();
        form.append('key', key);
        form.append('caption', file.name.replace(/\.[^.]+$/, '').slice(0, 100));
        form.append('file', small, 'photo.jpg');
        await api('/photos', { method: 'POST', body: form });
        setUploading((n) => n - 1);
      }
      notifySuccess(files.length === 1 ? 'Photo kept.' : `${files.length} photos kept.`);
    } catch (err) {
      notifyError(err, "A photo couldn't be kept");
    } finally {
      setUploading(0);
      await refresh();
    }
  }

  const copyJson = () => ({
    ...(completeness !== 'unknown' ? { completeness } : {}),
    costCents: paid === '' ? null : Math.round(Number(paid) * 100),
    estimatedCents: estimated === '' ? null : Math.round(Number(estimated) * 100),
    datePurchased: bought || null,
    ...(waiting ? {} : { store: store.trim() || null }),
    notes: notes.trim(),
    // A graded copy's grader and certificate (they go to PriceCharting's CSV with it).
    ...(completeness === 'graded' ? { gradingCompany: grader, gradingCertId: cert.trim() } : {}),
  });

  /**
   * The copy's own fields that changed since it was opened. Only those are sent: a field sent is kept as the owner's
   * whatever an export says later, so one left alone (a price paid typed on PriceCharting instead) still comes from it.
   */
  const changedCopy = (): Record<string, unknown> => {
    if (!own) return {};
    const was: Record<string, unknown> = {
      completeness: own.completeness,
      costCents: own.costCents || null,
      estimatedCents: own.estimatedCents ?? null,
      datePurchased: own.datePurchased || null,
      store: storeWas || null,
      notes: own.notes.trim(),
      gradingCompany: own.gradingCompany ?? '',
      gradingCertId: (own.gradingCertId ?? '').trim(),
    };
    return Object.fromEntries(Object.entries(copyJson()).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(was[k])));
  };
  const detailsChanged = () =>
    !waiting &&
    d !== undefined &&
    JSON.stringify(detailsJson()) !==
      JSON.stringify({
        key,
        location: d.location || null,
        tags: d.tags,
        sale: d.sale ?? null,
        askingCents: d.sale ? d.askingCents : null,
        saleNote: d.sale ? d.saleNote || null : null,
        digitalClaim: d.digitalClaim || null,
        digitalClaimedAt: d.digitalClaim === 'claimed' && d.digitalClaimedAt ? d.digitalClaimedAt : null,
        digitalStore: d.digitalClaim ? d.digitalStore || null : null,
      });
  // Save and close, Done, Later and Scan the next one (a copy just added), and Next copy (a walk through copies), save
  // what was typed first, the copy and its details together, so nothing is lost on the way out or to the next one.
  const saveThen = onSaved ? 'saved' : 'close';
  const finish = useMutation({
    mutationFn: async (_then: 'close' | 'scan' | 'next' | 'saved'): Promise<boolean | 'fix'> => {
      const fields = changedCopy();
      // A new price paid (or a new condition beside one) that's out of line: asked first, and "Fix it" keeps the window open.
      if (own && ('costCents' in fields || 'completeness' in fields) && !(await prices.confirm((fields.costCents as number | null | undefined) ?? (paid === '' ? null : Math.round(Number(paid) * 100))))) return 'fix';
      const copyChanged = own !== undefined && Object.keys(fields).length > 0;
      if (copyChanged) await api(`/collection/copies/${own!.id}`, { method: 'PUT', json: fields });
      const detailChanged = detailsChanged();
      if (detailChanged) await api('/copy', { method: 'PUT', json: detailsJson() });
      return copyChanged || detailChanged;
    },
    onSuccess: (saved, then) => {
      // The price is to be fixed: back to where it's typed (the walk-through's first step).
      if (saved === 'fix') {
        setStep(0);
        return;
      }
      if (saved) notifySuccess(`${copy?.title ?? 'The copy'}: saved.`);
      // The window goes at once, the page catching up behind it: waiting for every answer on the page to come back
      // first kept it open on a slow server (the same as its opening, D172).
      if (then === 'next') onNext?.();
      else if (then === 'scan') onScanNext?.();
      else if (then === 'saved') onSaved?.();
      else onClose();
      if (saved) void refresh();
    },
    onError: (err) => notifyError(err),
  });
  const undo = useMutation({
    mutationFn: () => api(`/purchases/${own!.id}`, { method: 'DELETE' }),
    onMutate: () => copyPhotos.drop, // This copy's, even if the window shows another by the time it's done.
    onSuccess: async (_r, _v, dropPhotos) => {
      void dropPhotos();
      notifySuccess(`${copy?.title ?? 'The copy'} is out of your collection again.`, 'Taken back');
      await refresh();
      onUndone?.();
      onClose();
    },
    onError: (err) => notifyError(err),
  });
  const takeOut = (reason: 'sold' | 'removed') => {
    if (!own || !window.confirm(`${reason === 'sold' ? 'Sold' : 'Remove'} this copy of ${copy?.title}? It leaves your collection (its details stay in the history).`)) return;
    change.mutate({ path: `/collection/copies/${own.id}/remove`, method: 'POST', json: { reason }, done: `${copy?.title}: ${reason === 'sold' ? 'sold' : 'removed'}.`, dropPhotos: copyPhotos.drop });
    onClose();
  };

  const slots = own?.slots ?? [];
  const inSlot = new Map((current.data?.photos ?? []).filter((p) => p.slot).map((p) => [p.slot!, p]));
  const isTaken = (slot: string) => inSlot.has(slot) || copyPhotos.taken(slot);
  const others = (current.data?.photos ?? []).filter((p) => !p.slot || !slots.includes(p.slot));
  const open = (current.data?.loans ?? []).filter((l) => l.returnedAt === null);
  const history = (current.data?.loans ?? []).filter((l) => l.returnedAt !== null);
  const busy = change.isPending || finish.isPending || undo.isPending;
  // A copy just added (D172): a short walk-through, the chosen questions first, then its standard photos one at a time,
  // each skippable, and Save and close at the end (Settings › Collection › Adding copies). Its whole window is a tap away.
  const walkThrough = useSetting('collection.addWizard', true);
  const askFirst = useSetting('collection.addWizardFields', ['Condition', 'Price paid', 'Bought on', 'Notes']);
  const photoStepsOn = useSetting('collection.addWizardPhotos', true);
  // The photo steps follow the condition chosen on the first page (D189): sealed, the box; loose, the game itself.
  const photoSettings = {
    sealed: useSetting('collection.addWizardPhotosSealed', ['Box front', 'Box back']),
    loose: useSetting('collection.addWizardPhotosLoose', ['{game} front', '{game} back']),
    box: useSetting('collection.photoSlotsBox', ['Box front', 'Box back']),
    inside: useSetting('collection.photoSlotsInside', ['Inside']),
    game: useSetting('collection.photoSlotsGame', ['{game} front', '{game} back']),
    manual: useSetting('collection.photoSlotsManual', [] as string[]),
  };
  const [step, setStep] = useState(0);
  const [wholeForm, setWholeForm] = useState(false);
  useEffect(() => {
    setStep(0);
    setWholeForm(false);
  }, [key]);
  const chosen = completeness && completeness !== 'unknown' ? completeness : null;
  const walking = added && (walkThrough || already) && !wholeForm && own !== undefined;
  // A copy that was here before is asked for the photos Intake counts, as long as its condition stays.
  const photoSteps = already && own && completeness === own.completeness ? slots : !photoStepsOn && !already ? [] : chosen && platformKey ? walkThroughPhotos(chosen, mediaOf(platformKey), photoSettings) : slots;
  const steps = 1 + photoSteps.length;
  // One that was here before starts at its first photo to take (its last one when it has them all), once its photos are known.
  const photosFrom = useRef('');
  useEffect(() => {
    if (!key) photosFrom.current = '';
    if (!already || !walking || !current.data || photosFrom.current === key || completeness !== own?.completeness) return;
    photosFrom.current = key;
    const first = photoSteps.findIndex((slot) => !isTaken(slot));
    setStep(first < 0 ? photoSteps.length : first + 1);
  });
  // Squirrelcade's own camera for the photos (D259), where it's turned on and the browser lets a page use the camera;
  // otherwise each photo opens the phone's own. `camera` is the photo it starts on while it's open.
  const appCamera = useSetting('collection.photoCamera', false) && cameraProblem() === null;
  const [camera, setCamera] = useState<string | null>(null);
  const cameraSlots = walking && photoSteps.length > 0 ? photoSteps : slots;
  const stepSlot = step > 0 ? photoSteps[step - 1] : undefined;
  // For a copy just added, that camera opens by itself at the first photo.
  const [cameraFor] = useState(cameraOnce);
  const stepTaken = stepSlot !== undefined && isTaken(stepSlot);
  useEffect(() => {
    const slot = cameraFor({ key, ready: walking && appCamera, slot: stepSlot, taken: stepTaken });
    if (slot !== null) setCamera(slot);
  }, [cameraFor, key, walking, appCamera, stepSlot, stepTaken]);
  // On a phone the photo steps' buttons sit at the bottom of the screen, under the thumb, where the camera's own
  // button is too (the owner, 2026-11-12): the window's body fills the screen and the step is pushed down in it.
  const thumb = phone && walking && stepSlot !== undefined;

  return (
    // Above the game drawer it opens from (a drawer is 200), with its lists above it in turn.
    <Modal
      opened={Boolean(copy) || opening !== null}
      onClose={!copy && opening !== null ? () => undefined : added ? () => !busy && finish.mutate('close') : onClose}
      withCloseButton={Boolean(copy) || opening === null}
      title={!copy && opening !== null ? `${already ? 'Pictures' : 'Adding'}: ${opening}` : copy ? (added ? `${already ? 'Pictures' : 'Added'}: ${title} · ${platform}${position ? ` · ${position}` : ''}` : `${title} · ${platform} · ${copy.condition}`) : ''}
      size="lg"
      zIndex={350}
      fullScreen={phone}
      styles={thumb ? { content: { display: 'flex', flexDirection: 'column' }, body: { flex: '1 0 auto', display: 'flex', flexDirection: 'column' } } : undefined}
    >
      <PhotoSaving />
      {!current.data ? (
        <Group gap="sm" role="status">
          <Loader size="sm" />
          <Text size="sm">{!copy && opening !== null && !already ? 'Adding it to your collection…' : 'Opening the copy…'}</Text>
        </Group>
      ) : walking ? (
        <Stack gap="md" style={thumb ? { flex: 1 } : undefined}>
          <Text size="sm" c="dimmed">
            Step {step + 1} of {steps}: {stepSlot ?? 'about this copy'}
          </Text>
          {stepSlot === undefined ? (
            <Stack gap="xs">
              {askFirst.includes('Condition') && (
                <Select label="Condition" data={CONDITIONS} value={completeness === 'unknown' ? null : completeness} onChange={(v) => v && setCompleteness(v)} allowDeselect={false} placeholder="Unknown" comboboxProps={{ zIndex: 400 }} />
              )}
              {askFirst.includes('Price paid') && (
                <PriceInput label={`Price paid (${currency})`} value={paid} onChange={setPaid} placeholder="Not known" warning={prices.warn(paid)} data-autofocus />
              )}
              {askFirst.includes('Price paid') && ordersOn && copy && (
                <FindInEmail
                  key={own!.id}
                  copyId={own!.id}
                  title={title}
                  initial={found ?? null}
                  onUse={(f, asked) => {
                    if (f.paidCents !== null) setPaid(f.paidCents / 100);
                    if (f.date && (asked || !bought)) setBought(f.date);
                  }}
                />
              )}
              {askFirst.includes('Bought on') && <TextInput label="Bought on" type="date" value={bought} onChange={(e) => setBought(e.currentTarget.value)} />}
              {askFirst.includes('Bought from') && <StoreInput value={store} onChange={setStore} stores={vocabulary.data?.stores} disabled={waiting} />}
              {askFirst.includes('Notes') && <TextInput label="Notes" value={notes} onChange={(e) => setNotes(e.currentTarget.value)} maxLength={500} />}
              {!['Condition', 'Price paid', 'Bought on', 'Bought from', 'Notes'].some((f) => askFirst.includes(f)) && (
                <Text size="sm">It's in your collection. No questions are asked first (Settings › Collection › Adding copies).</Text>
              )}
            </Stack>
          ) : (
            <Stack gap="xs" align="stretch" justify="flex-end" style={thumb ? { flex: 1 } : undefined}>
              {inSlot.get(stepSlot) && <Image src={photoUrl(inSlot.get(stepSlot)!.id)} radius="sm" h={220} fit="contain" alt={stepSlot} />}
              {appCamera ? (
                <Button size="lg" fullWidth leftSection={<IconCamera size={20} />} onClick={() => setCamera(stepSlot)}>
                  {isTaken(stepSlot) ? `Retake: ${stepSlot}` : `Take: ${stepSlot}`}
                </Button>
              ) : (
                <FileButton onChange={(file) => file && void addSlotPhoto(stepSlot, file).then((kept) => kept && setStep((s) => Math.min(s + 1, steps - 1)))} accept="image/*" capture="environment">
                  {(props) => (
                    <Button {...props} size="lg" fullWidth leftSection={<IconCamera size={20} />}>
                      {isTaken(stepSlot) ? `Retake: ${stepSlot}` : `Take: ${stepSlot}`}
                    </Button>
                  )}
                </FileButton>
              )}
              <Text size="xs" c="dimmed" ta="center" display={appCamera ? 'none' : undefined}>
                {isSideways(stepSlot) ? <IconDeviceMobileRotated size={12} aria-hidden /> : <IconDeviceMobile size={12} aria-hidden />} Hold the phone {isSideways(stepSlot) ? 'sideways' : 'upright'}.
              </Text>
            </Stack>
          )}
          <Group justify="space-between">
            <Button variant="default" onClick={() => setStep((s) => s - 1)} disabled={step === 0 || busy}>
              Back
            </Button>
            {step < steps - 1 ? (
              <Button variant={stepSlot && !isTaken(stepSlot) ? 'default' : 'filled'} onClick={() => setStep((s) => s + 1)} disabled={busy}>
                {stepSlot && !isTaken(stepSlot) ? 'Skip' : 'Next'}
              </Button>
            ) : (
              <Button onClick={() => finish.mutate(saveThen)} loading={finish.isPending && finish.variables === saveThen} disabled={busy && !finish.isPending}>
                Save and close
              </Button>
            )}
          </Group>
          <Group gap="xs" justify="center">
            {onScanNext && (
              <Button variant="light" leftSection={<IconVideoFilled size={16} />} onClick={() => finish.mutate('scan')} disabled={busy}>
                Save and scan the next one
              </Button>
            )}
            <Button variant="subtle" onClick={() => setWholeForm(true)} disabled={busy}>
              Open the whole form
            </Button>
            {!already && (
              <Button variant="subtle" color="gray" onClick={() => undo.mutate()} loading={undo.isPending} disabled={busy && !undo.isPending}>
                Undo: I didn't buy it
              </Button>
            )}
          </Group>
        </Stack>
      ) : (
        <Stack gap="md">
          {/* Many games are added in one sitting: the way out (and on to the next) is at the top, details can wait for
              Collection › Improve, which walks the copies added here one after another. */}
          {added && (
            <Stack gap={6}>
              <Text size="sm" c="dimmed">
                {already ? 'Change anything here, then save it.' : "It's in your collection. Put in what you paid, the day, notes and photos now, or later: Stash › Improve goes through the copies added here."}
              </Text>
              <Group gap="xs">
                {onScanNext && (
                  <Button variant="light" leftSection={<IconVideoFilled size={16} />} onClick={() => finish.mutate('scan')} disabled={busy}>
                    Scan the next one
                  </Button>
                )}
                <Button variant="default" onClick={() => finish.mutate('close')} disabled={busy}>
                  Later
                </Button>
              </Group>
            </Stack>
          )}
          {own && (
            <>
              <Stack gap="xs">
                {current.data?.title && <RenameCopy copyId={own.id} title={current.data.title} platformKey={platformKey ?? own.platformKey} region={current.data.region ?? null} onSaved={refresh} />}
                {/* One under another on a phone: side by side, the day bought didn't fit. */}
                <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                  <Select label="Condition" data={CONDITIONS} value={completeness === 'unknown' ? null : completeness} onChange={(v) => v && setCompleteness(v)} allowDeselect={false} placeholder="Unknown" comboboxProps={{ zIndex: 400 }} />
                  <PriceInput label={`Price paid (${currency})`} value={paid} onChange={setPaid} placeholder="Not known" warning={prices.warn(paid)} />
                  <TextInput label="Bought on" type="date" value={bought} onChange={(e) => setBought(e.currentTarget.value)} />
                </SimpleGrid>
                <StoreInput value={store} onChange={setStore} stores={vocabulary.data?.stores} disabled={waiting} />
                {/* What was paid, from the order email (D155): filled in to check, saved with the copy. */}
                {ordersOn && copy && (
                  <FindInEmail
                    key={own.id}
                    copyId={own.id}
                    title={title}
                    initial={found ?? null}
                    onUse={(f, asked) => {
                      if (f.paidCents !== null) setPaid(f.paidCents / 100);
                      // Filled in without a tap (a price found before): the day only where there's none yet.
                      if (f.date && (asked || !bought)) setBought(f.date);
                    }}
                  />
                )}
                {/* An estimate is for a copy whose price was forgotten, not one just bought. */}
                {paid === '' && !added && (
                  <Stack gap={2}>
                    <Group align="flex-end" gap="xs" wrap="nowrap">
                      <PriceInput label={`Estimated price (${currency})`} description="If you don't know what you paid" value={estimated} onChange={setEstimated} placeholder="Empty" maw={220} />
                      {suggestionsOn && (
                        <Button variant="default" size="sm" loading={suggest.isPending} onClick={() => suggest.mutate()}>
                          Suggest
                        </Button>
                      )}
                    </Group>
                    <Text size="xs" c="dimmed">
                      {suggested
                        ? `Suggested: ${suggested.basis === 'new' ? 'a new game on this console' : `used, ${Math.round((suggested.cents / suggested.newCents) * 100)}% of a new game`}${suggested.date ? `, which came out ${date(suggested.date, dateFormat)}` : ''}. Change it if you know better, then save. `
                        : ''}
                      Yours alone, for what you've spent: never a price paid, never sent to PriceCharting or put in a download.
                    </Text>
                  </Stack>
                )}
                {completeness === 'graded' && (
                  <Group grow align="flex-start">
                    <Select
                      label="Graded by"
                      data={[...new Set([...GRADERS, ...(grader ? [grader] : [])])]}
                      value={grader || null}
                      onChange={(v) => setGrader(v ?? '')}
                      placeholder="Who graded it"
                      clearable
                      comboboxProps={{ zIndex: 400 }}
                    />
                    <TextInput label="Certificate number" value={cert} onChange={(e) => setCert(e.currentTarget.value)} maxLength={40} placeholder="On the case's label" />
                  </Group>
                )}
                <TextInput label="Notes" value={notes} onChange={(e) => setNotes(e.currentTarget.value)} maxLength={500} />
                {!added && (
                <Group justify="flex-end">
                  <Group gap="xs">
                    <Button variant="light" color="green" size="compact-sm" onClick={() => setSelling('list')} disabled={busy}>
                      Ready to sell
                    </Button>
                    <Button variant="default" size="compact-sm" onClick={() => setSelling('sold')} disabled={busy}>
                      Sold
                    </Button>
                    <Button variant="subtle" color="gray" size="compact-sm" onClick={() => takeOut('removed')} disabled={busy}>
                      Remove
                    </Button>
                  </Group>
                </Group>
                )}
              </Stack>
              {/* A copy just bought hasn't been tested or lent yet: those wait for its window from the drawer. */}
              {!added && (
              <>
              <Divider label="Tested" labelPosition="left" />
              <Stack gap={6}>
                <Group gap="xs" align="flex-end" wrap="wrap">
                  <TextInput label="A note (optional)" placeholder="Saves fine, the battery's dead..." value={testNote} onChange={(e) => setTestNote(e.currentTarget.value)} maxLength={200} w={260} />
                  <Button size="compact-sm" color="green" variant="light" leftSection={<IconCheck size={14} />} loading={busy} onClick={() => addTest('works')}>
                    It works
                  </Button>
                  <Button size="compact-sm" color="yellow" variant="light" loading={busy} onClick={() => addTest('issues')}>
                    Works, with problems
                  </Button>
                  <Button size="compact-sm" color="red" variant="light" loading={busy} onClick={() => addTest('broken')}>
                    Doesn't work
                  </Button>
                </Group>
                {canRip && (
                  <Group gap="xs" align="center" wrap="wrap">
                    <Text size="sm">Ripped:</Text>
                    <Button size="compact-sm" color="green" variant="light" loading={busy} onClick={() => addTest('works', 'rip')}>
                      Read fully
                    </Button>
                    <Button size="compact-sm" color="yellow" variant="light" loading={busy} onClick={() => addTest('issues', 'rip')}>
                      Read with errors
                    </Button>
                    <Button size="compact-sm" color="red" variant="light" loading={busy} onClick={() => addTest('broken', 'rip')}>
                      Couldn't be read
                    </Button>
                  </Group>
                )}
                {(current.data.tests ?? []).map((t) => (
                  <Group key={t.id} gap={6} wrap="nowrap">
                    <TestBadge kind={t.kind} result={t.result} testedAt={t.testedAt} dateFormat={dateFormat} />
                    {t.note && (
                      <Text size="xs" c="dimmed">
                        {t.note}
                      </Text>
                    )}
                    {t.rommSince && (
                      <Text size="xs" c="dimmed">
                        In RomM since {date(t.rommSince, dateFormat)}
                      </Text>
                    )}
                    {t.wantsReplacement && (
                      <Badge size="sm" variant="light" color="orange" style={{ textTransform: 'none' }}>
                        Wants a replacement
                      </Badge>
                    )}
                    <CloseButton size="sm" aria-label={`Remove the test of ${date(t.testedAt, dateFormat)}`} onClick={() => change.mutate({ path: `/copy/tests/${t.id}`, method: 'DELETE' })} />
                  </Group>
                ))}
              </Stack>
              </>
              )}
              <Divider label="Storage location, tags, selling and its digital copy" labelPosition="left" />
            </>
          )}
          <Stack gap="xs">
            <Autocomplete
              label="Storage location"
              placeholder={PLACE_EXAMPLE}
              description={placeNote ? `${location.trim()} · ${placeNote}` : undefined}
              disabled={waiting}
              value={location}
              onChange={setLocation}
              data={(vocabulary.data?.locations ?? []).map((l) => l.name)}
              renderOption={({ option }) => {
                const note = vocabulary.data?.locations.find((l) => l.name === option.value)?.note;
                return (
                  <Text size="sm">
                    {option.value}
                    {note && (
                      <Text span size="xs" c="dimmed">
                        {' · '}
                        {note}
                      </Text>
                    )}
                  </Text>
                );
              }}
              maxLength={80}
              comboboxProps={{ zIndex: 400 }}
            />
            <TagsInput label="Your tags" placeholder="Favorite, signed, to sell..." disabled={waiting} value={tags} onChange={setTags} data={(vocabulary.data?.tags ?? []).map((t) => t.name)} maxTags={20} clearable comboboxProps={{ zIndex: 400 }} />
            <SegmentedControl
              aria-label="For sale or trade"
              disabled={waiting}
              value={sale}
              onChange={(v) => setSale(v as typeof sale)}
              data={[
                { value: 'none', label: 'Keeping it' },
                { value: 'sale', label: 'For sale' },
                { value: 'trade', label: 'For trade' },
              ]}
            />
            {sale !== 'none' && (
              <Group grow align="flex-start">
                <PriceInput label={`Asking (${currency})`} value={asking} onChange={setAsking} placeholder="Optional" />
                <TextInput label="A note for buyers" value={saleNote} onChange={(e) => setSaleNote(e.currentTarget.value)} maxLength={200} placeholder="Optional" />
              </Group>
            )}
            <Group grow align="flex-start">
              <Select
                label="Its digital copy"
                description="A license that came with the disc (Xbox disc-to-digital, a code in the box)"
                data={DIGITAL_CLAIMS}
                value={digitalClaim}
                onChange={(v) => setDigitalClaim(v ?? '')}
                allowDeselect={false}
                disabled={waiting}
                comboboxProps={{ zIndex: 400 }}
              />
              {digitalClaim === 'claimed' && <TextInput label="Claimed on" type="date" value={digitalClaimedAt} onChange={(e) => setDigitalClaimedAt(e.currentTarget.value)} disabled={waiting} />}
              {digitalClaim !== '' && digitalClaim !== 'not-eligible' && (
                <Autocomplete label="Store" placeholder="Xbox" value={digitalStore} onChange={setDigitalStore} data={['Xbox', 'PlayStation', 'Nintendo', 'Steam']} maxLength={40} disabled={waiting} comboboxProps={{ zIndex: 400 }} />
              )}
            </Group>
          </Stack>

          {!added && (
          <>
          <Divider label="Lending" labelPosition="left" />
          {open.map((l) => (
            <Group key={l.id} justify="space-between" wrap="wrap" gap="xs">
              <Text size="sm" c={l.overdue ? 'red' : undefined}>
                Lent to {l.lentTo} on {date(l.lentAt, dateFormat)}
                {l.dueAt ? `, ${l.overdue ? 'was due' : 'due'} back ${date(l.dueAt, dateFormat)}` : ''}
                {l.note ? ` (${l.note})` : ''}
              </Text>
              <Button size="compact-sm" variant="light" loading={busy} onClick={() => change.mutate({ path: `/loans/${l.id}/return`, method: 'POST', json: {}, done: `${copy?.title} is back.` })}>
                It's back
              </Button>
            </Group>
          ))}
          <Group align="flex-end" wrap="wrap" gap="xs">
            <TextInput label="Lend it to" placeholder="A name" value={lentTo} onChange={(e) => setLentTo(e.currentTarget.value)} maxLength={60} w={200} />
            <TextInput label="Due back" type="date" value={dueAt} onChange={(e) => setDueAt(e.currentTarget.value)} w={170} />
            <Button
              variant="default"
              disabled={!lentTo.trim()}
              loading={busy}
              onClick={() => {
                change.mutate({ path: '/loans', method: 'POST', json: { key, lentTo: lentTo.trim(), dueAt: dueAt || null }, done: `Lent to ${lentTo.trim()}.` });
                setLentTo('');
              }}
            >
              Lend
            </Button>
          </Group>
          {history.length > 0 && (
            <Text size="xs" c="dimmed">
              Lent before: {history.map((l) => `${l.lentTo} (${date(l.lentAt, dateFormat)} to ${date(l.returnedAt, dateFormat)})`).join('; ')}
            </Text>
          )}
          </>
          )}

          <Divider label="Photos" labelPosition="left" />
          {current.data?.pcPicture && (current.data.photos ?? []).length > 0 && (
            <EditionPictures mine={photoUrl((inSlot.get(slots[0] ?? '') ?? current.data.photos[0]!).id)} pcId={current.data.pcPicture} />
          )}
          {slots.length > 0 && (
            <SimpleGrid cols={{ base: 3, xs: 5 }} spacing="xs">
              {slots.map((slot) => {
                const p = inSlot.get(slot);
                return (
                  <Stack key={slot} gap={2}>
                    {p ? (
                      <Anchor href={photoUrl(p.id)} target="_blank" rel="noreferrer">
                        <Image src={photoUrl(p.id)} radius="sm" h={90} fit="cover" alt={slot} />
                      </Anchor>
                    ) : (
                      <FileButton disabled={appCamera} onChange={(file) => file && void addSlotPhoto(slot, file)} accept="image/*" capture="environment">
                        {(props) => (
                          <Button {...(appCamera ? { onClick: () => setCamera(slot) } : props)} variant="default" h={90} leftSection={<IconCamera size={16} />} loading={copyPhotos.saving(slot)} aria-label={`Take ${slot} ${isSideways(slot) ? 'sideways' : 'upright'}`} styles={{ label: { whiteSpace: 'normal' } }}>
                            {/* How to hold the phone for it (D162): the case opened flat sideways, the rest upright. */}
                            <Stack gap={2} align="center">
                              <span>{slot}</span>
                              <Text span size="xs" c="dimmed">
                                {isSideways(slot) ? <IconDeviceMobileRotated size={12} aria-hidden /> : <IconDeviceMobile size={12} aria-hidden />} {isSideways(slot) ? 'sideways' : 'upright'}
                              </Text>
                            </Stack>
                          </Button>
                        )}
                      </FileButton>
                    )}
                    {p && (
                      <Group gap={2} wrap="nowrap" justify="space-between">
                        <Text size="xs" truncate="end">
                          {slot}
                        </Text>
                        <FileButton disabled={appCamera} onChange={(file) => file && void addSlotPhoto(slot, file)} accept="image/*" capture="environment">
                          {(props) => (
                            <Anchor {...(appCamera ? { onClick: () => setCamera(slot) } : props)} component="button" type="button" size="xs" aria-label={`Retake ${slot}`}>
                              retake
                            </Anchor>
                          )}
                        </FileButton>
                      </Group>
                    )}
                  </Stack>
                );
              })}
            </SimpleGrid>
          )}
          {others.length > 0 && (
            <SimpleGrid cols={{ base: 3, xs: 4 }} spacing="xs">
              {others.map((p) => (
                <Stack key={p.id} gap={2}>
                  <Anchor href={photoUrl(p.id)} target="_blank" rel="noreferrer">
                    <Image src={photoUrl(p.id)} radius="sm" h={110} fit="cover" alt={p.caption ?? ''} />
                  </Anchor>
                  <Group gap={2} wrap="nowrap" justify="space-between">
                    <Tooltip label={p.caption ?? 'No caption'}>
                      <Text size="xs" c="dimmed" truncate="end">
                        {p.caption ?? ''}
                      </Text>
                    </Tooltip>
                    <CloseButton size="sm" aria-label={`Remove photo ${p.caption ?? ''}`} onClick={() => change.mutate({ path: `/photos/${p.id}`, method: 'DELETE', done: 'Photo removed.' })} />
                  </Group>
                </Stack>
              ))}
            </SimpleGrid>
          )}
          <Group>
            <FileButton onChange={(files) => files.length > 0 && void addPhotos(files)} accept="image/jpeg,image/png,image/webp,image/heic,image/*" multiple>
              {(props) => (
                <Button {...props} variant="default" leftSection={<IconCamera size={16} />} loading={uploading > 0}>
                  Add photos
                </Button>
              )}
            </FileButton>
            <Text size="xs" c="dimmed">
              Made smaller in your browser first (Settings › Collection › Photo size); kept in Squirrelcade's database and its backups.
            </Text>
          </Group>
          {own && (
            <SellHelper
              copy={selling ? { id: own.id, title: copy?.title ?? '' } : null}
              justSold={selling === 'sold'}
              onClose={() => setSelling(null)}
              onSold={onClose}
              onTakeOut={() => {
                setSelling(null);
                takeOut('sold');
              }}
            />
          )}
          {/* Everything typed in the window, saved together, then the window closes (the owner, 2026-10-16), at the
              bottom where the last field is (the owner, 2026-10-25). */}
          {!added && (
            <Group justify="flex-end">
              <Button onClick={() => finish.mutate('close')} loading={finish.isPending && finish.variables === 'close'} disabled={busy && !finish.isPending}>
                Save and close
              </Button>
            </Group>
          )}
          {onNext && (
            <Group justify="flex-end" gap="sm">
              {position && (
                <Text size="sm" c="dimmed">
                  {position}
                </Text>
              )}
              <Button onClick={() => finish.mutate('next')} loading={finish.isPending && finish.variables === 'next'} disabled={busy && !finish.isPending}>
                Next copy
              </Button>
            </Group>
          )}
          {added && own && (
            <Stack gap="xs" mt="xs">
              <Button size="lg" fullWidth onClick={() => finish.mutate(saveThen)} loading={finish.isPending && finish.variables === saveThen} disabled={busy && !finish.isPending}>
                Save and close
              </Button>
              {!already && (
                <Button variant="subtle" color="gray" onClick={() => undo.mutate()} loading={undo.isPending} disabled={busy && !undo.isPending}>
                  Undo: I didn't buy it
                </Button>
              )}
            </Stack>
          )}
        </Stack>
      )}
      {prices.modal}
      <PhotoCamera
        opened={camera !== null}
        onClose={() => {
          setCamera(null);
          // Back in the walk-through, at the first photo still to take (or its last step when they're all taken).
          if (walking) {
            const next = photoSteps.findIndex((slot) => !isTaken(slot));
            setStep(next < 0 ? steps - 1 : next + 1);
          }
        }}
        title={copy ? `${title} · ${platform}` : undefined}
        slots={cameraSlots}
        start={camera ?? undefined}
        taken={isTaken}
        wide={isSideways}
        onShot={addSlotPhoto}
        footer={<PhotoSaving />}
      />
    </Modal>
  );
}

/** The owner's cover photo beside PriceCharting's picture of the product, to check the edition by eye (D261). */
function EditionPictures({ mine, pcId }: { mine: string; pcId: string }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <SimpleGrid cols={2} spacing="xs" maw={420}>
      <Stack gap={2}>
        <Image src={mine} radius="sm" h={220} fit="contain" alt="Your cover" />
        <Text size="xs" c="dimmed" ta="center">Your cover</Text>
      </Stack>
      <Stack gap={2}>
        <Image src={`/api/v1/send/pricecharting/pictures/${pcId}`} radius="sm" h={220} fit="contain" alt="PriceCharting's picture" onError={() => setGone(true)} />
        <Text size="xs" c="dimmed" ta="center">PriceCharting's picture</Text>
      </Stack>
    </SimpleGrid>
  );
}
