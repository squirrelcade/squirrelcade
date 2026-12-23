import { useRef, useState } from 'react';
import { Alert, Button, Stack, Text } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { addedCopyRef, CopyDetailsModal, TOUCHED, type CopyRef } from './CopyDetails';
import { count } from './format';
import { useSetting } from './hooks';
import { startWalk, stopWalk, walkDone, walkView, type Walk, type WalkGame } from './stackWalk';

/** Takes the stack's settled games in, one after another, in the "It's here" steps. */
export function StackWalk({ games, walk, onWalk }: { games: WalkGame[]; walk: Walk; onWalk: (walk: Walk) => void }) {
  const queryClient = useQueryClient();
  const boughtCondition = useSetting('collection.boughtCondition', 'complete');
  // The game in the window: being added until its copy is there.
  const [at, setAt] = useState<{ title: string; position: string; copy: CopyRef | null } | null>(null);
  const [failed, setFailed] = useState<{ title: string; taken: boolean; message: string } | null>(null);
  // A second tap before the page redraws mustn't take a game in twice.
  const busy = useRef(false);

  const take = async (from: Walk) => {
    const { now, position } = walkView(games, from);
    if (!now || !position) {
      setAt(null);
      onWalk(stopWalk(from));
      return;
    }
    if (busy.current) return;
    busy.current = true;
    setFailed(null);
    setAt({ title: now.title, position, copy: null });
    onWalk(from);
    let after = from;
    try {
      // A game without data goes in by the name on its entry.
      const json = now.hasData ? {} : { title: now.title, ...(now.platformKey ? { platformKey: now.platformKey } : {}) };
      const added = await api<{ id: number; key: string; platformKey: string; platform: string; title: string; completeness: string }>(`/coming/${now.entryId}/arrived`, { method: 'POST', json });
      // It's in the collection from here on, whatever happens to its steps.
      after = walkDone(from, now.place);
      onWalk(after);
      setAt({ title: now.title, position, copy: await addedCopyRef(added, added, boughtCondition) });
      void Promise.all([...TOUCHED, 'coming'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
    } catch (err) {
      setAt(null);
      setFailed({ title: now.title, taken: after !== from, message: err instanceof Error ? err.message : String(err) });
      onWalk(stopWalk(after));
    } finally {
      busy.current = false;
    }
  };

  const { left } = walkView(games, walk);
  return (
    <>
      {failed && (
        <Alert color="red" title={failed.taken ? `${failed.title} is in your collection, but its steps couldn’t open` : `${failed.title} couldn’t be taken in`}>
          <Stack gap={4}>
            <Text size="sm">{failed.message}</Text>
            {!failed.taken && <Text size="sm">To go on without it, choose Change beside it, then Leave out.</Text>}
          </Stack>
        </Alert>
      )}
      {left > 0 && (
        <Button size="lg" fullWidth loading={at !== null && at.copy === null} onClick={() => void take(startWalk(walk))}>
          {`${left < games.length ? 'Carry on' : 'Start'} (${count(left)} ${left === 1 ? 'game' : 'games'})`}
        </Button>
      )}
      {left === 0 && games.length > 0 && (
        <Text size="sm" role="status">
          Every matched game is taken in.
        </Text>
      )}
      <CopyDetailsModal
        copy={at?.copy ?? null}
        added
        opening={at && !at.copy ? `${at.title} · ${at.position}` : null}
        position={at?.position}
        onSaved={() => void take(walk)}
        onClose={() => {
          setAt(null);
          onWalk(stopWalk(walk));
        }}
      />
    </>
  );
}
