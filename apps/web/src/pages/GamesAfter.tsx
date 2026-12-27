import { Alert, Anchor, Button, Card, Group, Loader, NumberInput, Select, Stack, Table, TagsInput, Text, TextInput } from '@mantine/core';
import { KNOWN_PLATFORMS } from '@squirrelcade/core';
import { IconPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { GameTitle } from '../GameDrawer';
import { notifyError, useCanEdit } from '../hooks';

interface GameAfter {
  platformKey: string;
  platform: string;
  title: string;
  place: { from: number; to: number } | null;
  contains: string[];
  owned: string | null;
}

type PlaceKind = 'acorns' | 'place' | 'range';

const CONSOLES = [...KNOWN_PLATFORMS].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.key, label: p.name }));

/** "#3", "11 to 20", or null for a game ranked by its acorns. */
export const placeText = (place: { from: number; to: number } | null | undefined) => (!place ? null : place.from === place.to ? `#${place.from}` : `${place.from} to ${place.to}`);

/** The games the owner is after (D302): added by hand on any console, ranked by their acorns or given a place. */
export function GamesAfter() {
  const canEdit = useCanEdit();
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['wishlist', 'after'], queryFn: () => api<{ games: GameAfter[] }>('/wishlist/after') });
  const [platformKey, setPlatformKey] = useState('');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<PlaceKind>('acorns');
  const [from, setFrom] = useState<number | string>(1);
  const [to, setTo] = useState<number | string>(10);
  const [contains, setContains] = useState<string[]>([]);
  const refresh = () => {
    for (const key of ['wishlist', 'game', 'acorns', 'platform', 'today']) void queryClient.invalidateQueries({ queryKey: [key] });
  };
  const clear = () => {
    setTitle('');
    setKind('acorns');
    setContains([]);
  };
  const save = useMutation({
    mutationFn: () =>
      api('/wishlist/after', {
        method: 'POST',
        json: { platformKey, title: title.trim(), place: kind === 'acorns' ? null : { from: Number(from), to: Number(kind === 'place' ? from : to) }, contains },
      }),
    onSuccess: () => {
      clear();
      refresh();
    },
    onError: (err) => notifyError(err),
  });
  const remove = useMutation({
    mutationFn: (g: GameAfter) => api(`/wishlist/after?platform=${encodeURIComponent(g.platformKey)}&title=${encodeURIComponent(g.title)}`, { method: 'DELETE' }),
    onSuccess: refresh,
    onError: (err) => notifyError(err),
  });
  const change = (g: GameAfter) => {
    setPlatformKey(g.platformKey);
    setTitle(g.title);
    setKind(!g.place ? 'acorns' : g.place.from === g.place.to ? 'place' : 'range');
    if (g.place) {
      setFrom(g.place.from);
      setTo(g.place.to);
    }
    setContains(g.contains);
  };
  const badRange = kind === 'range' && Number(to) < Number(from);
  const ready = platformKey !== '' && title.trim() !== '' && (kind === 'acorns' || (Number(from) >= 1 && !badRange));
  const games = list.data?.games ?? [];
  return (
    <Stack>
      <Text size="sm" c="dimmed">
        Games you want on the wishlist whatever your catalogs say, on any console. Each ranks by its acorns or takes the place you give it, and leaves the wishlist once you have it.
      </Text>
      {canEdit && (
        <Card withBorder>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (ready) save.mutate();
            }}
          >
            <Stack gap="sm">
              <Group grow align="flex-start" preventGrowOverflow={false} wrap="wrap">
                <Select label="Console" placeholder="Pick the console" data={CONSOLES} value={platformKey || null} onChange={(v) => setPlatformKey(v ?? '')} searchable limit={400} nothingFoundMessage="No console by that name" miw={220} required />
                <TextInput label="Title" value={title} onChange={(e) => setTitle(e.currentTarget.value)} maxLength={300} miw={220} required />
              </Group>
              <Group align="flex-start">
                <Select
                  label="Where it goes"
                  data={[
                    { value: 'acorns', label: 'By its acorns' },
                    { value: 'place', label: 'One place' },
                    { value: 'range', label: 'A range of places' },
                  ]}
                  value={kind}
                  onChange={(v) => v && setKind(v as PlaceKind)}
                  allowDeselect={false}
                  w={200}
                />
                {kind !== 'acorns' && <NumberInput label={kind === 'place' ? 'Place' : 'From'} value={from} onChange={setFrom} min={1} max={1000} allowDecimal={false} w={100} />}
                {kind === 'range' && <NumberInput label="To" value={to} onChange={setTo} min={1} max={1000} allowDecimal={false} w={100} error={badRange ? 'Lower than From' : undefined} />}
              </Group>
              <TagsInput
                label="Games on it"
                description="For a disc of several games: type each title and press Enter. Those games then leave the wishlist as entries of their own."
                value={contains}
                onChange={setContains}
                splitChars={['\n']}
                maxTags={200}
                clearable
              />
              <Group>
                <Button type="submit" leftSection={<IconPlus size={16} />} loading={save.isPending} disabled={!ready}>
                  Save it
                </Button>
              </Group>
            </Stack>
          </form>
        </Card>
      )}
      {list.isPending ? (
        <Loader />
      ) : list.isError ? (
        <Alert color="red">The games you're after couldn't be read.</Alert>
      ) : games.length === 0 ? (
        <Text c="dimmed" ta="center">
          No games here yet.
        </Text>
      ) : (
        <Table.ScrollContainer minWidth={0}>
          <Table verticalSpacing={6}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Game</Table.Th>
                <Table.Th>Where it goes</Table.Th>
                <Table.Th w={1} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {games.map((g) => (
                <Table.Tr key={`${g.platformKey}|${g.title}`}>
                  <Table.Td>
                    <GameTitle platformKey={g.platformKey} title={g.title} fw={500} />
                    <Text size="xs" c="dimmed">
                      {g.platform}
                      {g.contains.length > 0 ? ` · ${g.contains.join(', ')}` : ''}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{g.owned ? 'You have it, so it left the wishlist' : (placeText(g.place) ?? 'By its acorns')}</Text>
                  </Table.Td>
                  <Table.Td>
                    {canEdit && (
                      <Group gap="xs" wrap="nowrap">
                        <Anchor component="button" type="button" size="xs" onClick={() => change(g)}>
                          change
                        </Anchor>
                        <Anchor component="button" type="button" size="xs" miw="max-content" onClick={() => remove.mutate(g)}>
                          take off
                        </Anchor>
                      </Group>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </Stack>
  );
}
