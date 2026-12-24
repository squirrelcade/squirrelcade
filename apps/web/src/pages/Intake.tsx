import { ActionIcon, Anchor, Badge, Button, Card, Checkbox, Group, Loader, Menu, SimpleGrid, Stack, Table, Text, TextInput, UnstyledButton } from '@mantine/core';
import { priceChartingProductUrl, RIP_RESULTS, type TestResult } from '@squirrelcade/core';
import { IconCamera, IconCheck, IconDisc, IconDots, IconMinus, IconPackage, IconSend } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { Cover, PageHeader } from '../components';
import { addedCopyRef, CopyDetailsModal, TOUCHED, type CopyRef } from '../CopyDetails';
import { count as number, date } from '../format';
import { GameTitle } from '../GameDrawer';
import { notifyError, useSetting } from '../hooks';
import { PhotoSession, type SessionCopy } from '../PhotoSession';
import { StackPhoto } from '../StackPhoto';
import { FixId, PriceChartingId } from './SendExtras';

type Stage = 'bought' | 'here' | 'photos' | 'pricecharting' | 'ripped' | 'recorded';
type StageState = 'done' | 'todo' | 'waiting' | 'skipped' | 'off';
/** A stage with work to run as one pile. */
type Pile = 'here' | 'photos' | 'pricecharting' | 'ripped' | 'recorded';

interface IntakeItem {
  ref: string;
  comingId: number | null;
  copy: { id: number; key: string; completeness: string; condition: string; slots: string[]; missingPhotos: string[]; pcId: string | null } | null;
  title: string;
  named: boolean;
  platformKey: string | null;
  platform: string | null;
  cover: string | null;
  store: string | null;
  expectedOn: string | null;
  since: string;
  stages: Record<Stage, StageState>;
  next: Stage | null;
  ripFailed: boolean;
  ripId: number | null;
  rippedOn: string | null;
  ripNote: string | null;
  wantsReplacement: boolean;
}

interface IntakeView {
  on: boolean;
  stages: Stage[];
  counts: Record<Stage, number>;
  items: IntakeItem[];
  replaceFailed: boolean;
}

const STAGE_NAMES: Record<Stage, string> = { bought: 'Bought', here: 'Here', photos: 'Photos', pricecharting: 'On PriceCharting', ripped: 'Ripped', recorded: 'Rip recorded' };
const STATE_WORDS: Record<StageState, string> = { done: 'done', todo: 'to do', waiting: 'sent, not seen in an export yet', skipped: 'skipped', off: "doesn't apply" };
const PILE_NAMES: Record<Pile, string> = { here: 'On the way', photos: 'To photograph', pricecharting: 'To send', ripped: 'To rip', recorded: 'Rips to record' };
const PILES: Pile[] = ['here', 'photos', 'pricecharting', 'ripped', 'recorded'];
const SKIPS: Array<Exclude<Pile, 'here'>> = ['photos', 'pricecharting', 'ripped', 'recorded'];
const SKIP_NAMES: Record<Exclude<Pile, 'here'>, string> = { photos: 'the photos', pricecharting: 'PriceCharting', ripped: 'the rip', recorded: 'recording the rip' };

/** "1 game", "3 photos". */
const count = (n: number, noun: string) => `${number(n)} ${noun}${n === 1 ? '' : 's'}`;

/** Is this game in the pile? A game that isn't here yet is only ever in On the way. */
const inPile = (item: IntakeItem, pile: Pile) => (pile === 'here' ? item.copy === null : item.copy !== null && item.stages[pile] === 'todo');

/** A failed rip's note, and whether the copy wants a replacement (D267). The note saves when the box is left. */
function FailedRip({ item, canReplace, onSave }: { item: IntakeItem; canReplace: boolean; onSave: (id: number, json: { note?: string | null; wantsReplacement?: boolean }) => void }) {
  const [note, setNote] = useState(item.ripNote ?? '');
  const dateFormat = useSetting('general.dateFormat', 'us');
  useEffect(() => setNote(item.ripNote ?? ''), [item.ripNote]);
  if (item.ripId === null) return null;
  const id = item.ripId;
  return (
    <Stack gap={4}>
      <TextInput
        size="xs"
        value={note}
        placeholder="What went wrong?"
        aria-label={`${item.title}: note on the failed rip`}
        description={item.rippedOn ? `The rip failed on ${date(item.rippedOn, dateFormat)}` : undefined}
        onChange={(e) => setNote(e.currentTarget.value)}
        onBlur={() => {
          const next = note.trim() || null;
          if (next !== (item.ripNote ?? null)) onSave(id, { note: next });
        }}
      />
      {canReplace && (
        <Checkbox
          size="xs"
          label="Wants a replacement"
          checked={item.wantsReplacement}
          aria-label={`${item.title}: wants a replacement`}
          onChange={(e) => onSave(id, { wantsReplacement: e.currentTarget.checked })}
        />
      )}
    </Stack>
  );
}

/** What to do next with a game, in words. */
function nextStep(item: IntakeItem): string {
  if (item.copy === null) return item.named ? 'Waiting for it to arrive' : 'Waiting for it to arrive, and to be named';
  if (item.ripFailed && item.next === 'ripped') return "Rip it again: the last one couldn't be read";
  if (item.next === 'photos') {
    const missing = item.copy.missingPhotos.length;
    return missing === item.copy.slots.length ? `Take its ${count(missing, 'photo')}` : `Take ${missing} more of its ${item.copy.slots.length} photos`;
  }
  if (item.next === 'pricecharting') return 'Send it to PriceCharting';
  if (item.next === 'ripped') return 'Rip it';
  if (item.next === 'recorded') return 'Say how the rip went';
  return 'Sent: waiting for the next PriceCharting export';
}

/** The six marks: a tick, a dash for skipped, a ring for what's left. */
function StageMarks({ item, stages }: { item: IntakeItem; stages: Stage[] }) {
  return (
    <Group gap={6} wrap="wrap" role="list" aria-label={`${item.title}: how far it is`}>
      {stages
        .filter((stage) => item.stages[stage] !== 'off')
        .map((stage) => {
          const state = item.stages[stage];
          const next = stage === item.next;
          return (
            <Badge
              key={stage}
              role="listitem"
              size="sm"
              tt="none"
              variant={state === 'done' ? 'light' : next ? 'filled' : 'outline'}
              color={state === 'done' || next ? 'forest' : 'gray'}
              leftSection={state === 'done' ? <IconCheck size={10} /> : state === 'skipped' ? <IconMinus size={10} /> : undefined}
              title={`${STAGE_NAMES[stage]}: ${STATE_WORDS[state]}`}
              aria-label={`${STAGE_NAMES[stage]}: ${STATE_WORDS[state]}`}
            >
              {STAGE_NAMES[stage]}
            </Badge>
          );
        })}
    </Group>
  );
}

/** Stash > Intake: every game on its way in, from bought to ripped, and a button for each pile (D265). */
export function IntakePage() {
  const queryClient = useQueryClient();
  const on = useSetting('intake.page', true) === true;
  const ordersOn = useSetting('orders.page', true) === true;
  const boughtCondition = useSetting('collection.boughtCondition', 'complete');
  // Where a page can't use the camera, the session still opens and takes each photo with the phone's own camera.
  const appCamera = useSetting('collection.photoCamera', false) === true;
  const currency = useSetting('general.currency', 'USD');
  const [pile, setPile] = useState<Pile | null>(null);
  const [editing, setEditing] = useState<CopyRef | null>(null);
  // The open copy came in just now (It's here): its window goes step by step, as On the way's does.
  const [cameIn, setCameIn] = useState(false);
  const [session, setSession] = useState<SessionCopy[] | null>(null);
  const view = useQuery({ queryKey: ['intake'], queryFn: () => api<IntakeView>('/intake'), enabled: on });
  const refresh = () => Promise.all([...TOUCHED, 'coming'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));

  const arrived = useMutation({
    mutationFn: async ({ id }: { id: number; title: string }) => {
      const added = await api<{ id: number; key: string; platformKey: string; platform: string; title: string; completeness: string }>(`/coming/${id}/arrived`, { method: 'POST', json: {} });
      return addedCopyRef(added, added, boughtCondition);
    },
    onSuccess: (ref) => {
      // The steps first; the lists catch up behind them.
      setEditing(ref);
      void refresh();
    },
    onError: (err) => notifyError(err),
  });
  const rip = useMutation({
    mutationFn: ({ key, result }: { key: string; result: TestResult }) => api('/copy/tests', { method: 'POST', json: { key, kind: 'rip', result } }),
    onSuccess: () => refresh(),
    onError: (err) => notifyError(err),
  });
  const ripEdit = useMutation({
    mutationFn: ({ id, json }: { id: number; json: { note?: string | null; wantsReplacement?: boolean } }) => api(`/copy/tests/${id}`, { method: 'PATCH', json }),
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['intake'] }), queryClient.invalidateQueries({ queryKey: ['replacements'] })]),
    onError: (err) => notifyError(err),
  });
  const skip = useMutation({
    mutationFn: (json: { key: string; stage: Stage; skip: boolean }) => api('/intake/skip', { method: 'POST', json }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['intake'] }),
    onError: (err) => notifyError(err),
  });
  const busy = arrived.isPending || rip.isPending || skip.isPending;

  const items = useMemo(() => view.data?.items ?? [], [view.data]);
  const stages = view.data?.stages ?? [];
  const counts = view.data?.counts;
  const piles = PILES.filter((p) => stages.includes(p));
  // A pile that emptied while it was picked shows everything again.
  const picked = pile !== null && piles.includes(pile) && (counts?.[pile] ?? 0) > 0 ? pile : null;
  const shown = picked === null ? items : items.filter((i) => inPile(i, picked));

  const asSession = (list: IntakeItem[]): SessionCopy[] =>
    list.flatMap((i) => (i.copy && i.stages.photos === 'todo' ? [{ id: i.copy.id, key: i.copy.key, title: i.title, platform: i.platform, platformKey: i.platformKey, completeness: i.copy.completeness, slots: i.copy.slots, missingPhotos: i.copy.missingPhotos, cover: i.cover }] : []));

  const runs: Record<Pile, ReactNode> = {
    here: (
      <Button component={Link} to="/coming" size="compact-sm" variant="light" leftSection={<IconPackage size={14} />}>
        Receive them
      </Button>
    ),
    photos: appCamera ? (
      <Button size="compact-sm" variant="light" leftSection={<IconCamera size={14} />} onClick={() => setSession(asSession(items))}>
        Photo session
      </Button>
    ) : (
      <Button component={Link} to="/collection/improve" size="compact-sm" variant="light" leftSection={<IconCamera size={14} />}>
        Add photos
      </Button>
    ),
    pricecharting: (
      <Button component={Link} to="/updates#send" size="compact-sm" variant="light" leftSection={<IconSend size={14} />}>
        Send them
      </Button>
    ),
    ripped: (
      <Button size="compact-sm" variant="light" leftSection={<IconDisc size={14} />} onClick={() => setPile('ripped')}>
        Rip pile
      </Button>
    ),
    recorded: (
      <Button size="compact-sm" variant="light" leftSection={<IconCheck size={14} />} onClick={() => setPile('recorded')}>
        Record them
      </Button>
    ),
  };

  const hereNow = (item: IntakeItem) => {
    setCameIn(true);
    arrived.mutate({ id: item.comingId!, title: item.title });
  };

  /** The one button that does a game's next step here, where there is one. */
  const action = (item: IntakeItem): ReactNode => {
    const copy = item.copy;
    if (copy === null) {
      return item.named ? (
        <Button size="compact-sm" color="forest" disabled={busy} loading={arrived.isPending && arrived.variables.id === item.comingId} onClick={() => hereNow(item)} aria-label={`${item.title}: it's here`}>
          It's here
        </Button>
      ) : (
        <Button component={Link} to={item.comingId ? `/coming#coming-${item.comingId}` : '/coming'} size="compact-sm" variant="light" aria-label={`${item.title}: name it`}>
          Name it
        </Button>
      );
    }
    const step = picked !== null && picked !== 'here' ? picked : item.next;
    if (step === 'photos') {
      return appCamera ? (
        <Button size="compact-sm" variant="light" onClick={() => setSession(asSession([item]))} aria-label={`${item.title}: take photos`}>
          Take photos
        </Button>
      ) : (
        <Button size="compact-sm" variant="light" onClick={() => void open(item)} aria-label={`${item.title}: add photos`}>
          Add photos
        </Button>
      );
    }
    if (step === 'ripped' || step === 'recorded') {
      return (
        <Stack gap={6}>
        <Group gap={6} wrap="wrap">
          <Button size="compact-sm" color="forest" disabled={busy} onClick={() => rip.mutate({ key: copy.key, result: 'works' })} aria-label={`${item.title}: ${RIP_RESULTS.works}`}>
            {RIP_RESULTS.works}
          </Button>
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <Button size="compact-sm" variant="light" color="gray" disabled={busy} aria-label={`${item.title}: it had trouble`}>
                It had trouble
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {(['issues', 'broken'] as const).map((r) => (
                <Menu.Item key={r} onClick={() => rip.mutate({ key: copy.key, result: r })}>
                  {RIP_RESULTS[r]}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        </Group>
        </Stack>
      );
    }
    if (item.stages.pricecharting === 'todo') {
      // The Send page's own pieces: check the ID it'll go out under, or give it one.
      const c = { id: copy.id, title: item.title, platform: item.platform ?? '', barcode: null };
      const idSaved = () => queryClient.invalidateQueries({ queryKey: ['intake'] });
      return copy.pcId ? (
        <Group gap={6} wrap="nowrap">
          <Anchor href={priceChartingProductUrl(copy.pcId)} target="_blank" rel="noreferrer" size="sm" aria-label={`${item.title}: PriceCharting ID ${copy.pcId}, open it on PriceCharting`}>
            ID {copy.pcId}
          </Anchor>
          <FixId c={c} currency={currency} onDone={idSaved} saved={`${item.title} has its PriceCharting ID.`} />
        </Group>
      ) : (
        <PriceChartingId c={c} currency={currency} nextAt={0} compact onSaved={idSaved} saved={`${item.title} has its PriceCharting ID.`} />
      );
    }
    return null;
  };

  const open = async (item: IntakeItem) => {
    if (!item.copy) return;
    try {
      setCameIn(false);
      setEditing(await addedCopyRef({ platformKey: item.platformKey ?? '', platform: item.platform ?? '', title: item.title }, { id: item.copy.id, key: item.copy.key, completeness: item.copy.completeness }, item.copy.completeness));
    } catch (err) {
      notifyError(err);
    }
  };

  return (
    <Stack gap="md">
      <PageHeader help="orders" title="Intake" description="Games coming in, from bought to ripped. Each one leaves when its last step is done." />
      {on && ordersOn && <StackPhoto />}
      {!on ? (
        <Text c="dimmed">
          Intake is off.{' '}
          <Anchor component={Link} to="/settings/features#setting-intake.page">
            Turn it on in Settings › Features
          </Anchor>{' '}
          to follow new games from bought to ripped.
        </Text>
      ) : view.isError ? (
        <Text c="red">{view.error.message}</Text>
      ) : !view.data ? (
        <Loader size="sm" />
      ) : items.length === 0 ? (
        <Text c="dimmed">Nothing is coming in. Games you buy or add show here until they're photographed, on PriceCharting and ripped.</Text>
      ) : (
        <>
          <SimpleGrid cols={{ base: 2, sm: 3, lg: piles.length }} spacing="sm">
            {piles.map((p) => {
              const n = counts?.[p] ?? 0;
              return (
                <Card key={p} withBorder padding="sm" style={picked === p ? { borderColor: 'var(--mantine-color-forest-6)' } : undefined}>
                  <UnstyledButton onClick={() => setPile(picked === p ? null : p)} disabled={n === 0} aria-pressed={picked === p} title="Show only these">
                    <Text size="xl" fw={700} lh={1.1} c={n === 0 ? 'dimmed' : undefined}>
                      {n}
                    </Text>
                    <Text size="sm" c="dimmed">
                      {PILE_NAMES[p]}
                    </Text>
                  </UnstyledButton>
                  {n > 0 && <Group mt="xs">{runs[p]}</Group>}
                </Card>
              );
            })}
          </SimpleGrid>
          <Group justify="space-between">
            <Text size="sm" c="dimmed" role="status">
              {picked === null ? `${count(items.length, 'game')} coming in` : `${PILE_NAMES[picked]}: ${count(shown.length, 'game')}`}
            </Text>
            {picked !== null && (
              <Button size="compact-sm" variant="subtle" onClick={() => setPile(null)}>
                Show all
              </Button>
            )}
          </Group>
          <Table.ScrollContainer minWidth={320}>
            <Table verticalSpacing={8} striped highlightOnHover>
              <Table.Tbody>
                {shown.map((item) => {
                  const copy = item.copy;
                  const skips = copy === null ? [] : SKIPS.filter((s) => item.stages[s] === 'todo' || item.stages[s] === 'waiting' || item.stages[s] === 'skipped');
                  return (
                    <Table.Tr key={item.ref}>
                      <Table.Td w={46} style={{ verticalAlign: 'top' }}>
                        <Cover id={item.cover} width={36} placeholder />
                      </Table.Td>
                      <Table.Td>
                        <Group justify="space-between" align="flex-start" gap="xs">
                          <Stack gap={4} style={{ flex: '1 1 240px', minWidth: 0 }}>
                            {item.named && item.platformKey ? <GameTitle platformKey={item.platformKey} title={item.title} fw={600} /> : <Text fw={600}>{item.title}</Text>}
                            <Text size="xs" c="dimmed">
                              {[item.platform ?? 'Console not known yet', copy?.condition, item.store].filter(Boolean).join(' · ')}
                            </Text>
                            <StageMarks item={item} stages={stages} />
                            <Text size="sm">{nextStep(item)}</Text>
                            {item.ripFailed && item.next !== 'ripped' && (
                              <Text size="sm" c="orange" data-testid="rip-failed">
                                The last rip couldn't be read
                              </Text>
                            )}
                            {item.ripFailed && <FailedRip item={item} canReplace={view.data?.replaceFailed ?? false} onSave={(id, json) => ripEdit.mutate({ id, json })} />}
                          </Stack>
                          <Group gap={6} wrap="nowrap">
                            {action(item)}
                            {copy !== null && (
                              <Menu position="bottom-end" withinPortal>
                                <Menu.Target>
                                  <ActionIcon variant="subtle" color="gray" aria-label={`${item.title}: more`}>
                                    <IconDots size={18} />
                                  </ActionIcon>
                                </Menu.Target>
                                <Menu.Dropdown>
                                  <Menu.Item onClick={() => void open(item)}>Edit this copy</Menu.Item>
                                  {skips
                                    // Skipping the rip skips recording it, so that one is taken back with the rip.
                                    .filter((s) => !(s === 'recorded' && item.stages.ripped === 'skipped'))
                                    .map((s) => {
                                      const skipped = item.stages[s] === 'skipped';
                                      return (
                                        <Menu.Item key={s} disabled={busy} onClick={() => skip.mutate({ key: copy.key, stage: s, skip: !skipped })}>
                                          {skipped ? `Don't skip ${SKIP_NAMES[s]}` : `Skip ${SKIP_NAMES[s]}`}
                                        </Menu.Item>
                                      );
                                    })}
                                </Menu.Dropdown>
                              </Menu>
                            )}
                          </Group>
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </>
      )}
      {session !== null && <PhotoSession opened onClose={() => setSession(null)} copies={session} />}
      <CopyDetailsModal copy={editing} added={cameIn} opening={arrived.isPending ? arrived.variables.title : null} onClose={() => setEditing(null)} />
    </Stack>
  );
}
