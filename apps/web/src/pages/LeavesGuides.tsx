import { Anchor, Button, Group, Loader, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconArrowLeft, IconSearch } from '@tabler/icons-react';
import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { PageHeader } from '../components';
import { type GameGuide, guideFilters, type GuideGame, guideListParams, guideQuestions, guideShow, type GuideShow, noGuides } from '../gameGuides';
import { notifyError, useCanEdit } from '../hooks';
import { GuideRow } from './LeavesGames';

/** A guide in the list, with its games (GET /api/v1/magazines/guides). A viewer is sent only the linked ones. */
interface ListedGuide extends GameGuide {
  general: boolean;
  games: GuideGame[];
}

const PER_PAGE = 60;

/** Strategy guides: every guide in your scans, found by its name. The search and the filter are in the address, so the reader's back arrow returns to it. */
export function GuidesPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const canEdit = useCanEdit();
  const show = guideShow(params.get('show'), canEdit);
  const [text, setText] = useState(q);
  const [typed] = useDebouncedValue(text.trim(), 300);
  useEffect(() => {
    setParams(guideListParams(typed, show), { replace: true });
    // Only what's typed changes the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);
  const list = useInfiniteQuery({
    queryKey: ['magazines', 'guides', q, show],
    queryFn: ({ pageParam }) => api<{ guides: ListedGuide[]; total: number; counts: Record<GuideShow, number> }>(`/magazines/guides?q=${encodeURIComponent(q)}&show=${show}&offset=${pageParam}&limit=${PER_PAGE}`),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const shown = pages.reduce((n, p) => n + p.guides.length, 0);
      return last.guides.length > 0 && shown < last.total ? shown : undefined;
    },
    placeholderData: keepPreviousData,
    retry: false,
  });
  const queryClient = useQueryClient();
  // Waits for the list to be read again, so the same question can't be answered twice.
  const answer = useMutation({
    mutationFn: (v: { id: number; title: string; answer: 'linked' | 'refused' }) => api(`/magazines/guides/${v.id}/games`, { method: 'PUT', json: { title: v.title, answer: v.answer } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['magazines'] }),
    onError: (err) => notifyError(err),
  });
  const guides = list.data?.pages.flatMap((p) => p.guides) ?? [];
  const filters = guideFilters(list.data?.pages[0]?.counts, canEdit);
  return (
    <>
      <Anchor component={Link} to="/leaves" size="sm" mb={4} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <IconArrowLeft size={14} /> All magazines
      </Anchor>
      <PageHeader help="magazines" title="Strategy guides" description="The guides in your scans, and the games they're for." />
      <Stack gap="sm">
        <TextInput placeholder="Find a guide" aria-label="Find a guide" leftSection={<IconSearch size={16} />} value={text} onChange={(e) => setText(e.currentTarget.value)} />
        {filters.length > 0 && (
          <SegmentedControl size="xs" aria-label="Which guides to show" value={show} onChange={(v) => setParams(guideListParams(q, v as GuideShow), { replace: true })} data={filters} style={{ alignSelf: 'flex-start', maxWidth: '100%' }} />
        )}
        {list.isPending && <Loader size="sm" />}
        {list.isError && <Text c="dimmed">{list.error.message}</Text>}
        {list.data && !list.isPlaceholderData && guides.length === 0 && <Text c="dimmed">{noGuides(q, show)}</Text>}
        {guides.map((g) => {
          const games = g.games.filter((x) => x.state === 'linked').map((x) => x.title);
          return (
            <Stack key={g.id} gap={4}>
              <GuideRow guide={g}>
                {games.length > 0 && (
                  <Text size="xs" lineClamp={2}>
                    For {games.join(', ')}
                  </Text>
                )}
              </GuideRow>
              {guideQuestions(g, canEdit).map((x) => (
                <Group key={x.title} gap="xs">
                  <Text size="sm">{x.ask}</Text>
                  <Button size="compact-sm" variant="light" aria-label={x.yes} disabled={answer.isPending} onClick={() => answer.mutate({ id: g.id, title: x.title, answer: 'linked' })}>
                    Yes
                  </Button>
                  <Button size="compact-sm" variant="default" aria-label={x.no} disabled={answer.isPending} onClick={() => answer.mutate({ id: g.id, title: x.title, answer: 'refused' })}>
                    No
                  </Button>
                </Group>
              ))}
            </Stack>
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
