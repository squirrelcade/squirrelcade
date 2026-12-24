import { Alert, Anchor, Button, Card, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { IconRefresh } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../api';
import { useSetting } from '../hooks';
import { readerLeft, readerState, type JapaneseReader } from '../japaneseReader';

/** Settings > Magazines > The Japanese reader: whether it answers, and what waits for it. Nothing shows without one. */
export function JapaneseReaderCard() {
  const on = useSetting('features.magazines', false);
  const reading = useSetting('magazines.ocr', false);
  const address = useSetting('magazines.japaneseReader', '');
  const shown = on && reading && address !== '';
  const reader = useQuery({
    queryKey: ['magazines', 'reader', address],
    queryFn: () => api<{ reader: JapaneseReader | null }>('/magazines/reader'),
    enabled: shown,
    staleTime: 0,
  });
  const list = useQuery({
    queryKey: ['magazines'],
    queryFn: () => api<{ magazines: { id: number; name: string; askLanguage: boolean }[] }>('/magazines'),
    enabled: shown,
  });
  if (!shown || reader.data?.reader === null) return null;
  const r = reader.data?.reader;
  const state = r && readerState(r);
  const ask = list.data?.magazines.filter((m) => m.askLanguage) ?? [];
  return (
    <Card withBorder mt="md" id="japanese-reader">
      <Group justify="space-between" mb="xs" wrap="nowrap">
        <Title order={4}>The Japanese reader</Title>
        <Button size="xs" variant="default" leftSection={<IconRefresh size={14} />} loading={reader.isFetching} onClick={() => void reader.refetch()}>
          Check again
        </Button>
      </Group>
      <Stack gap="xs">
        {reader.isError && <Text size="sm">Squirrelcade couldn&apos;t check the reader just now.</Text>}
        {!r && !reader.isError && <Loader size="sm" />}
        {state && (
          <Alert variant="light" color={r.answers ? 'green' : 'yellow'} title={state.title} role="status">
            {state.body && <Text size="sm">{state.body}</Text>}
          </Alert>
        )}
        {r &&
          readerLeft(r).map((line) => (
            <Text key={line} size="sm">
              {line}
            </Text>
          ))}
        {ask.length > 0 && (
          <Text size="sm">
            Squirrelcade couldn&apos;t tell the language of{' '}
            {ask.map((m, i) => (
              <span key={m.id}>
                {i > 0 && ', '}
                <Anchor component={Link} to={`/leaves/${m.id}`}>
                  {m.name}
                </Anchor>
              </span>
            ))}
            . Choose it on the magazine&apos;s page.
          </Text>
        )}
      </Stack>
    </Card>
  );
}
