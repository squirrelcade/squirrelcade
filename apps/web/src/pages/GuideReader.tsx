import { Loader, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useParams } from 'react-router';
import { api, errorMessage } from '../api';
import { guideBack, guideLine, guidePage, type GameGuide } from '../gameGuides';
import { PageReader } from './PageReader';

/** A strategy guide in the reader: its pages, with none of a magazine's words and marked games. */
export function GuideReaderPage() {
  const id = Number(useParams().id);
  const { state } = useLocation();
  const guide = useQuery({ queryKey: ['magazines', 'guide', id], queryFn: () => api<GameGuide>(`/magazines/guides/${id}`), retry: false });
  if (!guide.data) return guide.isError ? <Text c="red">{errorMessage(guide.error)}</Text> : <Loader />;
  const g = guide.data;
  if (g.problem || g.pages < 1)
    return (
      <Stack gap={4}>
        <Text fw={600}>{g.title}</Text>
        <Text c="red">{g.problem ?? "This guide couldn't be shown."}</Text>
      </Stack>
    );
  return (
    <PageReader
      back={guideBack(state)}
      title={g.title}
      pages={g.pages}
      src={(n, width) => guidePage(g.id, n, g.version, Math.ceil(width * (window.devicePixelRatio || 1)))}
      placeKey={`squirrelcade:guide:${id}`}
    >
      <Text size="sm" c="dimmed">
        {guideLine(g)}
      </Text>
    </PageReader>
  );
}
