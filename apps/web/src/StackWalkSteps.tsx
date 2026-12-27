import { useRef, useState } from 'react';
import { Alert, Button, Group, Stack, Text } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { addedCopyRef, CopyDetailsModal, ownedCopyRef, TOUCHED, type CopyRef } from './CopyDetails';
import { count } from './format';
import { useSetting } from './hooks';
import { startWalk, stopWalk, walkDone, walkSkip, walkView, type AddedCopy, type Walk, type WalkGame } from './stackWalk';

/** Goes through the stack's settled games, one after another: the "It's here" steps, or only the pictures of one that's on Intake already. */
export function StackWalk({ games, walk, onWalk }: { games: WalkGame[]; walk: Walk; onWalk: (walk: Walk) => void }) {
  const queryClient = useQueryClient();
  const boughtCondition = useSetting('collection.boughtCondition', 'complete');
  // The game in the window: being added (or opened) until its copy is there.
  const [at, setAt] = useState<{ game: WalkGame; title: string; position: string; copy: CopyRef | null } | null>(null);
  const [failed, setFailed] = useState<{ place: number; title: string; taken: boolean; already: boolean; message: string } | null>(null);
  // A second tap before the page redraws mustn't take a game in twice.
  const busy = useRef(false);

  const take = async (from: Walk) => {
    if (busy.current) return;
    setFailed(null);
    const { now, position } = walkView(games, from);
    if (!now || !position) {
      setAt(null);
      onWalk(stopWalk(from));
      return;
    }
    busy.current = true;
    setAt({ game: now, title: now.title, position, copy: null });
    onWalk(from);
    let after = from;
    try {
      if (now.copy) {
        // Here already: nothing is added, and it counts as done once its steps are saved.
        setAt({ game: now, title: now.title, position, copy: await ownedCopyRef(now.copy) });
        return;
      }
      // A game without data goes in by the name on its entry.
      const json = now.hasData ? {} : { title: now.title, ...(now.platformKey ? { platformKey: now.platformKey } : {}) };
      const added = await api<AddedCopy>(`/coming/${now.entryId}/arrived`, { method: 'POST', json });
      // It's in the collection from here on, whatever happens to its steps.
      after = walkDone(from, now.place, added);
      onWalk(after);
      setAt({ game: now, title: now.title, position, copy: await addedCopyRef(added, added, boughtCondition) });
      void Promise.all([...TOUCHED, 'coming'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
    } catch (err) {
      setAt(null);
      setFailed({ place: now.place, title: now.title, taken: after !== from, already: now.copy !== undefined, message: err instanceof Error ? err.message : String(err) });
      onWalk(stopWalk(after));
    } finally {
      busy.current = false;
    }
  };

  const skip = (place: number) => {
    setFailed(null);
    onWalk(walkSkip(walk, place));
  };

  const { left } = walkView(games, walk);
  // What the button would go through, and the game it would open first.
  const start = startWalk(games, walk);
  const { now: first, ahead } = walkView(games, start);
  const adding = at !== null && at.copy === null;
  return (
    <>
      {failed && (
        <Alert color="red" title={failed.taken ? `${failed.title} is in your collection, but its steps couldn’t open` : `${failed.title} couldn’t be ${failed.already ? 'opened' : 'taken in'}`}>
          <Stack gap={4}>
            <Text size="sm">{failed.message}</Text>
            {!failed.taken && ahead > 1 && (
              <Button size="sm" variant="default" style={{ alignSelf: 'flex-start' }} onClick={() => void take(walkSkip(start, failed.place))}>
                Go on without it
              </Button>
            )}
          </Stack>
        </Alert>
      )}
      {left > 0 && (
        <Button size="lg" fullWidth loading={adding} onClick={() => void take(start)}>
          {`${left < games.length ? 'Carry on' : 'Start'} (${count(ahead)} ${ahead === 1 ? 'game' : 'games'})`}
        </Button>
      )}
      {first && ahead > 1 && (
        <Group justify="space-between" wrap="nowrap">
          <Text size="sm" style={{ minWidth: 0 }}>
            Next: {first.title}
          </Text>
          <Button size="sm" variant="default" style={{ flex: 'none' }} disabled={at !== null} aria-label={`Skip ${first.title}`} onClick={() => skip(first.place)}>
            Skip
          </Button>
        </Group>
      )}
      {left > ahead && (
        <Text size="sm" c="dimmed" role="status">
          {`${count(left - ahead)} skipped. Skipped games stay where they are, and come up again after the others.`}
        </Text>
      )}
      {left === 0 && games.length > 0 && (
        <Text size="sm" role="status">
          Every matched game is done.
        </Text>
      )}
      <CopyDetailsModal
        copy={at?.copy ?? null}
        added
        already={at?.game.copy !== undefined}
        opening={at && !at.copy ? `${at.title} · ${at.position}` : null}
        position={at?.position}
        onSaved={() => void take(at?.game.copy ? walkDone(walk, at.game.place, at.game.copy) : walk)}
        onClose={() => {
          setAt(null);
          onWalk(stopWalk(walk));
        }}
      />
    </>
  );
}
