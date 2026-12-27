import { Alert, Button, Card, FileButton, Group, Image, Loader, Stack, Text, TextInput } from '@mantine/core';
import type { StackOption, StackResult } from '@squirrelcade/core';
import { IconCamera, IconPhoto, IconRefresh, IconStack2 } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from './api';
import { addedCopyRef, CopyDetailsModal, ownedCopyRef, type CopyRef } from './CopyDetails';
import { count } from './format';
import { notifyError, useSetting } from './hooks';
import type { IntakeView } from './pages/Intake';
import type { ComingItem } from './pages/OnTheWay';
import { photoReader } from './shelfCheck';
import { fixStack, searchComing, searchIntake, usedBy, type StackFix, type StackFixes } from './stackFix';
import { readStackPhoto, stackFailure } from './stackJob';
import { dropStack, keepStack, keptStack, stackTurn, type KeptStack } from './stackKeep';
import { optionName, stackList, type StackLine } from './stackList';
import { StackWalk } from './StackWalkSteps';
import { NO_WALK, walkGames, type AddedCopy, type Walk } from './stackWalk';

/**
 * "Ready to intake games": one photo of a stack of games that arrived, spines
 * to the camera, sent to the server to read.
 */
export function StackPhoto() {
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [stack, setStack] = useState<KeptStack | null>(null);
  const results = stack?.results;
  // Only a vision model reads the spines for now. Without one there's nothing to try again.
  const model = useQuery({
    queryKey: ['shelf', 'model'],
    queryFn: () => api<{ available: boolean }>('/shelf/model'),
    enabled: open,
    retry: false,
  });
  const noModel = model.data?.available === false;
  /** Which reading counts: a new photo, or leaving, makes an older one stop. */
  const run = useRef(0);
  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => {
      setPreview(null);
      URL.revokeObjectURL(url);
    };
  }, [photo]);

  // Closing the phone's camera without a photo hands back null: keep the one there is.
  const pick = (file: File | null) => {
    if (!file) return;
    setPhoto(file);
    void read(file);
  };
  const read = async (file: File) => {
    const mine = ++run.current;
    const alive = () => mine === run.current;
    setBusy(true);
    setFailure(null);
    setStack(null);
    dropStack();
    try {
      const reader = await photoReader();
      const canvas = await reader.decodePhoto(file).catch(() => {
        throw new Error("That photo couldn't be opened. Try another one.");
      });
      const whole = reader.photoPieces(canvas, 1)[0];
      if (!whole) throw new Error("That photo couldn't be opened. Try another one.");
      if (!alive()) return;
      const found = await readStackPhoto(whole, alive);
      if (!found || !alive()) return;
      const fresh: KeptStack = { results: found, fixes: new Map(), done: new Map() };
      if (found.length > 0) keepStack(fresh, stackTurn());
      setStack(fresh);
    } catch (err) {
      if (!alive()) return;
      setFailure(stackFailure(err));
      void model.refetch();
    } finally {
      if (alive()) setBusy(false);
    }
  };
  const close = () => {
    run.current += 1;
    setOpen(false);
    setPhoto(null);
    setBusy(false);
    setFailure(null);
    setStack(null);
  };

  if (!open) {
    const kept = keptStack();
    const start = () => {
      setStack(kept);
      setOpen(true);
    };
    return (
      <Group>
        <Button size="md" leftSection={<IconStack2 size={18} />} onClick={start}>
          {kept ? 'Carry on with your stack' : 'Ready to intake games'}
        </Button>
      </Group>
    );
  }
  return (
    <Card withBorder>
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap">
          <Text fw={600}>Ready to intake games</Text>
          <Button size="compact-sm" variant="subtle" onClick={close}>
            Close
          </Button>
        </Group>
        {noModel && (
          <Alert color="yellow" title="Reading a stack photo needs an AI model">
            None is set up yet. Turn on "A vision model for Check a shelf" in Settings &gt; Features, then set it up in
            Settings &gt; Sources. Until then, use each game's own button in the list on this page.
          </Alert>
        )}
        {!noModel && (
          <Text size="sm" c="dimmed">
            Stack the games with their spines facing you, titles the right way up, and get the whole stack in one photo.
          </Text>
        )}
        {preview && <Image src={preview} alt="Your photo of the stack" mah={360} fit="contain" radius="sm" />}
        {busy && (
          <Group gap="xs" wrap="nowrap" role="status">
            <Loader size="sm" />
            <Text size="sm">Reading the spines… This can take a minute or more.</Text>
          </Group>
        )}
        {failure && !noModel && (
          <Alert color="red" title="The photo wasn't read">
            <Stack gap="xs" align="flex-start">
              <Text size="sm">{failure}</Text>
              {photo && (
                <Button size="xs" variant="default" leftSection={<IconRefresh size={16} />} onClick={() => void read(photo)}>
                  Try again
                </Button>
              )}
            </Stack>
          </Alert>
        )}
        {results && results.length === 0 && (
          <Alert color="yellow" title="No spines found">
            Get closer, with the light on the spines and the titles the right way up, then take another.
          </Alert>
        )}
        {results && results.length > 0 && (
          <Text fw={600} role="status">
            {results.length === 1 ? '1 spine found' : `${count(results.length)} spines found`}
          </Text>
        )}
        {stack && stack.results.length > 0 && <StackLines stack={stack} />}
        {!noModel && (
          <Group gap="xs" grow preventGrowOverflow={false}>
            <FileButton onChange={pick} accept="image/*" capture="environment">
              {(props) => (
                <Button {...props} size="md" px="xs" disabled={busy} variant={photo || results ? 'default' : 'filled'} leftSection={<IconCamera size={18} />}>
                  {photo || results ? 'Take another' : 'Take a photo'}
                </Button>
              )}
            </FileButton>
            <FileButton onChange={pick} accept="image/*">
              {(props) => (
                <Button {...props} size="md" px="xs" disabled={busy} variant="default" leftSection={<IconPhoto size={18} />}>
                  Choose a photo
                </Button>
              )}
            </FileButton>
          </Group>
        )}
      </Stack>
    </Card>
  );
}

/** Every spine found: the ones that need a look first, then the settled games, each open to correction. */
function StackLines({ stack }: { stack: KeptStack }) {
  const { results } = stack;
  const [fixes, setFixes] = useState<StackFixes>(stack.fixes);
  const [walk, setWalk] = useState<Walk>({ ...NO_WALK, done: stack.done });
  // Kept as each change is made, and from here: a game can be taken in after the page has moved on.
  const latest = useRef(stack);
  const [mine] = useState(stackTurn);
  const keep = (change: Partial<KeptStack>) => {
    latest.current = { ...latest.current, ...change };
    keepStack(latest.current, mine);
  };
  const onWalk = (to: Walk) => {
    setWalk(to);
    keep({ done: to.done });
  };
  const [open, setOpen] = useState<number | null>(null);
  const boughtCondition = useSetting('collection.boughtCondition', 'complete');
  // A game already taken in, open again. Only the last one asked for shows.
  const [again, setAgain] = useState<{ title: string; copy: CopyRef | null; already: boolean } | null>(null);
  const asked = useRef(0);
  const reopen = async (copy: AddedCopy) => {
    const turn = ++asked.current;
    const already = copy.already === true;
    setAgain({ title: copy.title, copy: null, already });
    try {
      const ref = already ? await ownedCopyRef(copy) : await addedCopyRef(copy, copy, boughtCondition);
      if (asked.current === turn) setAgain({ title: copy.title, copy: ref, already });
    } catch (err) {
      if (asked.current !== turn) return;
      setAgain(null);
      notifyError(err);
    }
  };
  const fixed = fixStack(results, fixes);
  const { look, matched } = stackList(fixed.results);
  const fix = (place: number, to: StackFix | null) => {
    const next = new Map(fixes);
    if (to) next.set(place, to);
    else next.delete(place);
    setFixes(next);
    keep({ fixes: next });
    setOpen(null);
  };
  const lines = (list: StackLine[], label: string) => (
    <Lines
      lines={list}
      label={label}
      open={open}
      onOpen={(place) => setOpen(open === place ? null : place)}
      taken={walk.done}
      onReopen={(copy) => void reopen(copy)}
      panel={(place) => {
        const spine = fixed.results.find((r) => r.place === place);
        return spine && <FixPanel spine={spine} results={fixed.results} changed={fixes.has(place)} onFix={(to) => fix(place, to)} />;
      }}
    />
  );
  return (
    <Stack gap="md">
      <StackWalk games={walkGames(fixed.results)} walk={walk} onWalk={onWalk} />
      <CopyDetailsModal
        copy={again?.copy ?? null}
        added
        already={again?.already}
        opening={again && !again.copy ? again.title : null}
        onClose={() => {
          asked.current++;
          setAgain(null);
        }}
      />
      {look.length > 0 && (
        <Alert color="yellow" title={`Needs a look (${count(look.length)})`}>
          {lines(look, 'Choose')}
        </Alert>
      )}
      {matched.length > 0 && (
        <Stack gap="xs">
          <Text size="sm" fw={600}>
            {`Matched (${count(matched.length)})`}
          </Text>
          {lines(matched, 'Change')}
        </Stack>
      )}
      {fixed.out.length > 0 && (
        <Stack gap="xs">
          <Text size="sm" fw={600}>
            {`Left out (${count(fixed.out.length)})`}
          </Text>
          {fixed.out.map((r) => (
            <Group key={r.place} gap="sm" wrap="nowrap">
              <Text size="sm" c="dimmed" ta="right" w={24} style={{ flex: 'none' }}>
                {r.place + 1}
              </Text>
              <Text size="sm" c="dimmed" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                {r.read}
              </Text>
              <Button size="sm" variant="default" style={{ flex: 'none' }} aria-label={`Put back number ${r.place + 1}`} onClick={() => fix(r.place, null)}>
                Put back
              </Button>
            </Group>
          ))}
        </Stack>
      )}
      <Text size="xs" c="dimmed">
        The numbers count from the top of the stack.
      </Text>
    </Stack>
  );
}

function Lines({
  lines,
  label,
  open,
  onOpen,
  taken,
  onReopen,
  panel,
}: {
  lines: StackLine[];
  label: string;
  open: number | null;
  onOpen: (place: number) => void;
  /** Places taken in: their match can't be changed any more, but their steps open again. */
  taken: ReadonlyMap<number, AddedCopy>;
  onReopen: (copy: AddedCopy) => void;
  panel: (place: number) => ReactNode;
}) {
  return (
    <Stack gap="xs">
      {lines.map((l) => {
        const copy = taken.get(l.place);
        return (
          <Stack key={l.place} gap="xs">
            <Group gap="sm" wrap="nowrap" align="flex-start">
              <Text size="sm" c="dimmed" ta="right" w={24} style={{ flex: 'none' }}>
                {l.place + 1}
              </Text>
              <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                <Text size="sm" fw={500}>
                  {l.title}
                </Text>
                <Text size="xs" c="dimmed">
                  {[l.console, copy ? null : l.state].filter(Boolean).join(' · ')}
                </Text>
                {open !== l.place &&
                  l.maybe.map((m, i) => (
                    <Text key={i} size="xs">
                      {m}
                    </Text>
                  ))}
              </div>
              {copy ? (
                <Button
                  size="sm"
                  variant="subtle"
                  style={{ flex: 'none' }}
                  aria-label={`${copy.already ? 'Done' : 'Taken in'}, number ${l.place + 1}: ${l.title}. Open its steps`}
                  onClick={() => onReopen(copy)}
                >
                  {copy.already ? 'Done' : 'Taken in'}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="default"
                  style={{ flex: 'none' }}
                  aria-expanded={open === l.place}
                  aria-label={`${open === l.place ? 'Cancel' : label}, number ${l.place + 1}: ${l.title}`}
                  onClick={() => onOpen(l.place)}
                >
                  {open === l.place ? 'Cancel' : label}
                </Button>
              )}
            </Group>
            {open === l.place && !taken.has(l.place) && panel(l.place)}
          </Stack>
        );
      })}
    </Stack>
  );
}

/** Says which game On the way or on Intake a spine is: one it may be, another one searched for, or none. */
function FixPanel({ spine, results, changed, onFix }: { spine: StackResult; results: StackResult[]; changed: boolean; onFix: (to: StackFix | null) => void }) {
  const [asked, setAsked] = useState('');
  const coming = useQuery({ queryKey: ['coming'], queryFn: () => api<{ on: boolean; items: ComingItem[] }>('/coming') });
  // The page's own list of Intake, which it has already.
  const intake = useQuery({ queryKey: ['intake'], queryFn: () => api<IntakeView>('/intake') });
  // A settled spine's first option is the entry it has now.
  const offered = spine.entryId === null ? spine.options : spine.options.slice(1);
  const found = [...searchComing(coming.data?.on ? coming.data.items : [], asked), ...searchIntake(intake.data?.items ?? [], asked)];
  const option = (o: StackOption, i: number) => {
    const used = usedBy(results, o.entryId, spine.place).map((p) => p + 1);
    return (
      <Button
        key={i}
        variant="default"
        fullWidth
        justify="flex-start"
        mih={44}
        h="auto"
        py={6}
        styles={{ label: { whiteSpace: 'normal', textAlign: 'left', overflowWrap: 'anywhere' } }}
        onClick={() => onFix({ pick: o })}
      >
        <span>
          {optionName(o)}
          {used.length > 0 && (
            <Text span display="block" size="xs" c="dimmed">
              {`Already used for number ${used.join(', ')}`}
            </Text>
          )}
        </span>
      </Button>
    );
  };
  return (
    <Card withBorder padding="sm">
      <Stack gap="xs">
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {`Read off the spine: ${spine.read}`}
        </Text>
        {offered.map(option)}
        <TextInput
          label={offered.length > 0 ? 'Or search On the way and Intake' : 'Search On the way and Intake'}
          placeholder="Part of the title"
          size="md"
          value={asked}
          onChange={(e) => setAsked(e.currentTarget.value)}
        />
        {asked.trim() !== '' && found.map(option)}
        {asked.trim() !== '' && found.length === 0 && (
          <Text size="sm" c="dimmed" role="status">
            {coming.isError || intake.isError ? 'The games coming in couldn’t all be loaded.' : coming.data && intake.data ? 'No game On the way or on Intake has those words.' : 'Loading…'}
          </Text>
        )}
        <Group gap="xs">
          <Button size="sm" variant="default" onClick={() => onFix('out')}>
            Leave out
          </Button>
          {changed && (
            <Button size="sm" variant="subtle" onClick={() => onFix(null)}>
              Undo my change
            </Button>
          )}
        </Group>
      </Stack>
    </Card>
  );
}
