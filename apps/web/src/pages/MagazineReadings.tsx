import { Alert, Button, Card, FileButton, Group, Stack, Text, Title } from '@mantine/core';
import { IconUpload } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { dateTime } from '../format';
import { notifyError, useSetting } from '../hooks';

/** Whose answers about the pages are kept, and what they gave (GET /api/v1/magazines/readings, D315). */
interface Reader {
  reader: string;
  issues: number;
  pages: number;
  names: number;
  at: string;
  linked: number;
  asked: number;
}
interface Imported {
  issues: number;
  pages: number;
  names: number;
  same: number;
  undated: number;
  notFound: string[];
  otherPages: string[];
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** The first few files of a list, and how many more. */
function Files({ intro, files }: { intro: string; files: string[] }) {
  if (files.length === 0) return null;
  return (
    <Text size="xs" mt={4}>
      {intro}: {files.slice(0, 5).join('; ')}
      {files.length > 5 ? `; and ${(files.length - 5).toLocaleString()} more` : ''}.
    </Text>
  );
}

/**
 * Settings > Magazines > Answers from a page reader (D315): which games each page names, as an AI or another reader
 * read them from the pages' pictures, brought in as a file and taken out again.
 */
export function MagazineReadings() {
  const dateFormat = useSetting('general.dateFormat', 'us');
  const on = useSetting('features.magazines', false);
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<string | null>(null);
  const readings = useQuery({ queryKey: ['magazines', 'readings'], queryFn: () => api<{ readers: Reader[] }>('/magazines/readings'), enabled: on });
  const importIt = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return api<{ imported: Imported; readers: Reader[] }>('/magazines/readings', { method: 'POST', body: form });
    },
    onSuccess: (d) => queryClient.setQueryData(['magazines', 'readings'], { readers: d.readers }),
    onError: (err) => notifyError(err),
  });
  const remove = useMutation({
    mutationFn: (reader: string) => api<{ removed: number; readers: Reader[] }>(`/magazines/readings?reader=${encodeURIComponent(reader)}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setRemoving(null);
      importIt.reset();
      await queryClient.invalidateQueries({ queryKey: ['magazines'] });
    },
    onError: (err) => notifyError(err),
  });
  if (!on) return null;
  const done = importIt.data?.imported;
  return (
    <Card withBorder mt="md" id="page-reader">
      <Title order={4} mb={4}>
        Answers from a page reader
      </Title>
      <Text size="sm" c="dimmed" mb="sm">
        An AI that looks at a page&apos;s picture can name games the page&apos;s text misses: logos, screenshots, small type. Bring its answers in as a file, and
        the games it names are linked, or asked about on Review &gt; Magazines when they aren&apos;t sure. Your own answers always win. Help says how the file is
        made. This is optional.
      </Text>
      <Stack gap="sm">
        <Group>
          <FileButton accept=".json,application/json" onChange={(f) => f && importIt.mutate(f)}>
            {(props) => (
              <Button {...props} size="xs" variant="default" leftSection={<IconUpload size={14} />} loading={importIt.isPending}>
                Import answers
              </Button>
            )}
          </FileButton>
        </Group>
        {done && (
          <Alert color={done.issues + done.same > 0 ? 'green' : 'yellow'} py="xs">
            <Text size="sm">
              {done.issues > 0
                ? `${count(done.names, 'name', 'names')} on ${count(done.pages, 'page', 'pages')} of ${count(done.issues, 'issue', 'issues')} brought in. Their games are being found.`
                : 'Nothing new was brought in.'}
              {done.same > 0 ? ` ${count(done.same, 'issue', 'issues')} had these answers already.` : ''}
              {done.undated > 0 ? ` ${count(done.undated, 'issue has', 'issues have')} no date yet: name them in Leaves, and their games are found.` : ''}
            </Text>
            <Files intro="Not found here" files={done.notFound} />
            <Files intro="Left out, because the file here has other pages" files={done.otherPages} />
          </Alert>
        )}
        {(readings.data?.readers ?? []).map((r) => (
          <Group key={r.reader} gap="sm" justify="space-between" wrap="wrap">
            <div>
              <Text size="sm" fw={600}>
                {r.reader}
              </Text>
              <Text size="xs" c="dimmed">
                {count(r.names, 'name', 'names')} in {count(r.issues, 'issue', 'issues')}: {count(r.linked, 'game', 'games')} added, {r.asked.toLocaleString()} to answer. Last
                brought in {dateTime(r.at, dateFormat)}.
              </Text>
            </div>
            {removing === r.reader ? (
              <Group gap="xs">
                <Button size="compact-xs" color="red" loading={remove.isPending} onClick={() => remove.mutate(r.reader)}>
                  Remove them
                </Button>
                <Button size="compact-xs" variant="default" onClick={() => setRemoving(null)}>
                  Keep them
                </Button>
              </Group>
            ) : (
              <Button size="compact-xs" variant="subtle" color="gray" onClick={() => setRemoving(r.reader)} aria-label={`Remove the answers from ${r.reader}`}>
                Remove
              </Button>
            )}
          </Group>
        ))}
        {removing !== null && (
          <Text size="xs" c="dimmed">
            This takes out the answers from {removing} and the games they added. Games you confirmed yourself stay.
          </Text>
        )}
      </Stack>
    </Card>
  );
}
