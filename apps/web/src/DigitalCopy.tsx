import { Button, Card, Checkbox, Group, Menu, Stack, Text, Title } from '@mantine/core';
import { IconCloudCheck, IconCloudDownload } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { notifyError, useCanEdit } from './hooks';

/** Everything a digital mark changes, refreshed after one. */
const TOUCHED = ['wishlist', 'game', 'catalogs', 'lookup', 'sets', 'series', 'gotd', 'today'];

interface Mark {
  platformKey: string;
  title: string;
  have: boolean;
  noDisc: boolean;
}

function useDigitalMark() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (mark: Mark) => api('/wishlist/digital', { method: 'PUT', json: mark }),
    onSuccess: () => Promise.all(TOUCHED.map((k) => queryClient.invalidateQueries({ queryKey: [k] }))),
    onError: (err) => notifyError(err),
  });
}

/** On a game's page (D291): you have it digitally on this console, and whether a disc or cartridge of it exists. */
export function DigitalCopyButton({ platformKey, title, value, disabled }: { platformKey: string; title: string; value: { noDisc: boolean } | null; disabled?: boolean }) {
  const canEdit = useCanEdit();
  const mark = useDigitalMark();
  if (!canEdit) return null;
  const set = (have: boolean, noDisc: boolean) => mark.mutate({ platformKey, title, have, noDisc });
  if (!value) {
    return (
      <Button size="compact-sm" variant="subtle" color="gray" leftSection={<IconCloudDownload size={14} />} disabled={disabled} loading={mark.isPending} onClick={() => set(true, false)}>
        I have it digitally
      </Button>
    );
  }
  return (
    <Menu position="bottom-start" withinPortal>
      <Menu.Target>
        <Button size="compact-sm" variant="light" leftSection={<IconCloudCheck size={14} />} disabled={disabled} loading={mark.isPending}>
          {value.noDisc ? 'Digital, no disc made' : 'You have it digitally'}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item onClick={() => set(true, !value.noDisc)}>{value.noDisc ? 'It does come on a disc or cartridge' : "There's no disc or cartridge of it"}</Menu.Item>
        <Menu.Item onClick={() => set(false, false)}>I don't have it digitally</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

interface DigitalList {
  games: { platformKey: string; platform: string; title: string; noDisc: boolean }[];
  suggestions: { platformKey: string; platform: string; title: string }[];
}

/** On Acorns ranking (D291): the games marked as digital, and PlayStation games with trophies that may be. */
export function DigitalCopies() {
  const canEdit = useCanEdit();
  const mark = useDigitalMark();
  const query = useQuery({ queryKey: ['wishlist', 'digital'], queryFn: () => api<DigitalList>('/wishlist/digital'), enabled: canEdit });
  const d = query.data;
  if (!canEdit || !d) return null;
  return (
    <Card withBorder mt="md" maw={900}>
      <Title order={4} mb="xs">
        Games you have digitally
      </Title>
      <Stack gap="xs">
        <Text size="sm">
          Mark one on its page with <b>I have it digitally</b>. It gets the acorns set for a digital copy, on every console; one with no disc or cartridge leaves the wishlist. Your collection's counts don't change.
        </Text>
        {d.games.map((g) => (
          <Group key={`${g.platformKey}|${g.title}`} gap="sm">
            <Text size="sm" style={{ flex: '1 1 200px' }}>
              {g.title}{' '}
              <Text span size="sm" c="dimmed">
                {g.platform}
              </Text>
            </Text>
            <Checkbox
              size="xs"
              label="No disc or cartridge"
              checked={g.noDisc}
              disabled={mark.isPending}
              onChange={(e) => mark.mutate({ platformKey: g.platformKey, title: g.title, have: true, noDisc: e.currentTarget.checked })}
            />
            <Button size="compact-xs" variant="subtle" color="gray" disabled={mark.isPending} aria-label={`Take the digital mark off ${g.title}`} onClick={() => mark.mutate({ ...g, have: false })}>
              Remove
            </Button>
          </Group>
        ))}
        {d.suggestions.length > 0 && (
          <>
            <Text size="sm" fw={600}>
              You have trophies for these, but no copy. Do you have them digitally?
            </Text>
            <Stack gap={4} mah={320} style={{ overflowY: 'auto' }}>
              {d.suggestions.map((g) => (
                <Group key={`${g.platformKey}|${g.title}`} gap="sm">
                  <Text size="sm" style={{ flex: '1 1 200px' }}>
                    {g.title}{' '}
                    <Text span size="sm" c="dimmed">
                      {g.platform}
                    </Text>
                  </Text>
                  <Button size="compact-xs" variant="light" disabled={mark.isPending} aria-label={`I have ${g.title} digitally`} onClick={() => mark.mutate({ platformKey: g.platformKey, title: g.title, have: true, noDisc: false })}>
                    I have it digitally
                  </Button>
                </Group>
              ))}
            </Stack>
          </>
        )}
      </Stack>
    </Card>
  );
}
