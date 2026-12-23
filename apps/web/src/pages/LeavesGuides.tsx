import { Anchor, Autocomplete, Button, Group, Loader, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconArrowLeft, IconSearch } from '@tabler/icons-react';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { PageHeader } from '../components';
import { type GameGuide, guideEdits, guideFilters, type GuideGame, guideListParams, guidePicks, guideQuestions, guideShow, type GuideShow, noGuides } from '../gameGuides';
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
  const general = useMutation({
    mutationFn: (v: { id: number; general: boolean }) => api(`/magazines/guides/${v.id}`, { method: 'PUT', json: { general: v.general } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['magazines'] }),
    onError: (err) => notifyError(err),
  });
  const busy = answer.isPending || general.isPending;
  const [editing, setEditing] = useState<number | null>(null);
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
                  <Button size="compact-sm" variant="light" aria-label={x.yes} disabled={busy} onClick={() => answer.mutate({ id: g.id, title: x.title, answer: 'linked' })}>
                    Yes
                  </Button>
                  <Button size="compact-sm" variant="default" aria-label={x.no} disabled={busy} onClick={() => answer.mutate({ id: g.id, title: x.title, answer: 'refused' })}>
                    No
                  </Button>
                </Group>
              ))}
              {canEdit && (
                <Button size="compact-xs" mih={{ base: 40, sm: 22 }} variant="subtle" style={{ alignSelf: 'flex-start' }} aria-expanded={editing === g.id} aria-label={editing === g.id ? `Done with the games of ${g.title}` : `Change the games of ${g.title}`} onClick={() => setEditing(editing === g.id ? null : g.id)}>
                  {editing === g.id ? 'Done' : 'Change games'}
                </Button>
              )}
              {canEdit && editing === g.id && (
                <GuideEditor
                  guide={g}
                  busy={busy}
                  onLink={(title, done) => answer.mutate({ id: g.id, title, answer: 'linked' }, { onSuccess: done })}
                  onRemove={(title) => answer.mutate({ id: g.id, title, answer: 'refused' })}
                  onGeneral={(to) => general.mutate({ id: g.id, general: to })}
                />
              )}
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

/** Under a guide, for its owner: take a game away, find another and link it, or say it's a general book. */
function GuideEditor({ guide, busy, onLink, onRemove, onGeneral }: { guide: ListedGuide; busy: boolean; onLink: (title: string, done: () => void) => void; onRemove: (title: string) => void; onGeneral: (to: boolean) => void }) {
  const [text, setText] = useState('');
  const [typed] = useDebouncedValue(text.trim(), 250);
  const found = useQuery({
    queryKey: ['lookup', 'guide', typed],
    queryFn: () => api<{ title: string }[]>(`/lookup?q=${encodeURIComponent(typed)}&limit=15`),
    enabled: typed.length >= 2,
    placeholderData: keepPreviousData,
  });
  const edits = guideEdits(guide);
  return (
    <Stack gap="xs" pl="sm" pb="sm">
      {edits.remove.map((x) => (
        <Group key={x.title} gap="xs">
          <Text size="sm">{x.title}</Text>
          <Button size="compact-sm" variant="default" aria-label={x.label} disabled={busy} onClick={() => onRemove(x.title)}>
            Remove
          </Button>
        </Group>
      ))}
      <Autocomplete
        size="sm"
        placeholder="Find a game to link"
        aria-label={`Find a game to link to ${guide.title}`}
        value={text}
        onChange={setText}
        data={typed.length >= 2 ? guidePicks(found.data ?? [], guide.games) : []}
        filter={({ options }) => options}
        disabled={busy}
        onOptionSubmit={(title) => onLink(title, () => setText(''))}
        error={found.isError ? found.error.message : undefined}
        maw={420}
      />
      <Group gap="xs">
        <Button size="compact-sm" variant="default" aria-label={edits.general.label} disabled={busy} onClick={() => onGeneral(edits.general.to)}>
          {edits.general.text}
        </Button>
        <Text size="xs" c="dimmed">
          {edits.general.note}
        </Text>
      </Group>
    </Stack>
  );
}
