import { Anchor, Button, Group, Loader, Stack, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconArrowLeft, IconSearch } from '@tabler/icons-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { PageHeader } from '../components';
import { type GameGuide } from '../gameGuides';
import { GuideRow } from './LeavesGames';

/** A guide in the list, with its games (GET /api/v1/magazines/guides). A viewer is sent only the linked ones. */
interface ListedGuide extends GameGuide {
  games: { title: string; source: 'name' | 'owner'; state: 'linked' | 'suggested' }[];
}

const PER_PAGE = 60;

/** Strategy guides: every guide in your scans, found by its name. The search is in the address, so the reader's back arrow returns to it. */
export function GuidesPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const [text, setText] = useState(q);
  const [typed] = useDebouncedValue(text.trim(), 300);
  useEffect(() => {
    setParams(typed ? { q: typed } : {}, { replace: true });
    // Only what's typed changes the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);
  const list = useInfiniteQuery({
    queryKey: ['magazines', 'guides', q],
    queryFn: ({ pageParam }) => api<{ guides: ListedGuide[]; total: number }>(`/magazines/guides?q=${encodeURIComponent(q)}&offset=${pageParam}&limit=${PER_PAGE}`),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const shown = pages.reduce((n, p) => n + p.guides.length, 0);
      return last.guides.length > 0 && shown < last.total ? shown : undefined;
    },
    retry: false,
  });
  const guides = list.data?.pages.flatMap((p) => p.guides) ?? [];
  return (
    <>
      <Anchor component={Link} to="/leaves" size="sm" mb={4} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <IconArrowLeft size={14} /> All magazines
      </Anchor>
      <PageHeader help="magazines" title="Strategy guides" description="The guides in your scans, and the games they're for." />
      <Stack gap="sm">
        <TextInput placeholder="Find a guide" aria-label="Find a guide" leftSection={<IconSearch size={16} />} value={text} onChange={(e) => setText(e.currentTarget.value)} />
        {list.isPending && <Loader size="sm" />}
        {list.isError && <Text c="dimmed">{list.error.message}</Text>}
        {list.data && guides.length === 0 && <Text c="dimmed">{q ? 'No guide matches that.' : 'No guides yet: they show here once their folder has been read.'}</Text>}
        {guides.map((g) => {
          const games = g.games.filter((x) => x.state === 'linked').map((x) => x.title);
          return (
            <GuideRow key={g.id} guide={g}>
              {games.length > 0 && (
                <Text size="xs" lineClamp={2}>
                  For {games.join(', ')}
                </Text>
              )}
            </GuideRow>
          );
        })}
        {list.hasNextPage && (
          <Group>
            <Button variant="default" size="xs" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
              Show more
            </Button>
          </Group>
        )}
      </Stack>
    </>
  );
}
