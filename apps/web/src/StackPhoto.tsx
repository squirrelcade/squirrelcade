import { Alert, Button, Card, FileButton, Group, Image, Loader, Stack, Text } from '@mantine/core';
import type { StackResult } from '@squirrelcade/core';
import { IconCamera, IconPhoto, IconRefresh, IconStack2 } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { count } from './format';
import { photoReader } from './shelfCheck';
import { readStackPhoto, stackFailure } from './stackJob';
import { stackList, type StackLine } from './stackList';

/**
 * "Ready to intake games": one photo of a stack of games that arrived, spines
 * to the camera, sent to the server to read.
 */
export function StackPhoto() {
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [results, setResults] = useState<StackResult[] | null>(null);
  /** Which reading counts: a new photo, or leaving, makes an older one stop. */
  const run = useRef(0);
  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => {
      setPreview(null);
      URL.revokeObjectURL(url);
    };
  }, [photo]);

  // Closing the phone's camera without a photo hands back null: keep the one there is.
  const pick = (file: File | null) => {
    if (!file) return;
    setPhoto(file);
    void read(file);
  };
  const read = async (file: File) => {
    const mine = ++run.current;
    const alive = () => mine === run.current;
    setBusy(true);
    setFailure(null);
    setResults(null);
    try {
      const reader = await photoReader();
      const canvas = await reader.decodePhoto(file).catch(() => {
        throw new Error("That photo couldn't be opened. Try another one.");
      });
      const whole = reader.photoPieces(canvas, 1)[0];
      if (!whole) throw new Error("That photo couldn't be opened. Try another one.");
      if (!alive()) return;
      const found = await readStackPhoto(whole, alive);
      if (found && alive()) setResults(found);
    } catch (err) {
      if (alive()) setFailure(stackFailure(err));
    } finally {
      if (alive()) setBusy(false);
    }
  };
  const close = () => {
    run.current += 1;
    setOpen(false);
    setPhoto(null);
    setBusy(false);
    setFailure(null);
    setResults(null);
  };

  if (!open) {
    return (
      <Group>
        <Button size="md" leftSection={<IconStack2 size={18} />} onClick={() => setOpen(true)}>
          Ready to intake games
        </Button>
      </Group>
    );
  }
  return (
    <Card withBorder>
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap">
          <Text fw={600}>Ready to intake games</Text>
          <Button size="compact-sm" variant="subtle" onClick={close}>
            Close
          </Button>
        </Group>
        <Text size="sm" c="dimmed">
          Stack the games with their spines facing you, titles the right way up, and get the whole stack in one photo.
        </Text>
        {preview && <Image src={preview} alt="Your photo of the stack" mah={360} fit="contain" radius="sm" />}
        {busy && (
          <Group gap="xs" wrap="nowrap" role="status">
            <Loader size="sm" />
            <Text size="sm">Reading the spines… This can take a minute or more.</Text>
          </Group>
        )}
        {failure && (
          <Alert color="red" title="The photo wasn't read">
            <Stack gap="xs" align="flex-start">
              <Text size="sm">{failure}</Text>
              {photo && (
                <Button size="xs" variant="default" leftSection={<IconRefresh size={16} />} onClick={() => void read(photo)}>
                  Try again
                </Button>
              )}
            </Stack>
          </Alert>
        )}
        {results && results.length === 0 && (
          <Alert color="yellow" title="No spines found">
            Get closer, with the light on the spines and the titles the right way up, then take another.
          </Alert>
        )}
        {results && results.length > 0 && (
          <Text fw={600} role="status">
            {results.length === 1 ? '1 spine found' : `${count(results.length)} spines found`}
          </Text>
        )}
        {results && results.length > 0 && <StackLines results={results} />}
        <Group gap="xs" grow>
          <FileButton onChange={pick} accept="image/*" capture="environment">
            {(props) => (
              <Button {...props} size="md" disabled={busy} variant={photo ? 'default' : 'filled'} leftSection={<IconCamera size={18} />}>
                {photo ? 'Take another' : 'Take a photo'}
              </Button>
            )}
          </FileButton>
          <FileButton onChange={pick} accept="image/*">
            {(props) => (
              <Button {...props} size="md" disabled={busy} variant="default" leftSection={<IconPhoto size={18} />}>
                Choose a photo
              </Button>
            )}
          </FileButton>
        </Group>
      </Stack>
    </Card>
  );
}

/** Every spine found: the ones that need a look first, then the settled games. */
function StackLines({ results }: { results: StackResult[] }) {
  const { look, matched } = stackList(results);
  return (
    <Stack gap="md">
      {look.length > 0 && (
        <Alert color="yellow" title={`Needs a look (${count(look.length)})`}>
          <Lines lines={look} />
        </Alert>
      )}
      {matched.length > 0 && (
        <Stack gap="xs">
          <Text size="sm" fw={600}>
            {`Matched (${count(matched.length)})`}
          </Text>
          <Lines lines={matched} />
        </Stack>
      )}
      <Text size="xs" c="dimmed">
        The numbers count from the top of the stack.
      </Text>
    </Stack>
  );
}

function Lines({ lines }: { lines: StackLine[] }) {
  return (
    <Stack gap="xs">
      {lines.map((l) => (
        <Group key={l.place} gap="sm" wrap="nowrap" align="flex-start">
          <Text size="sm" c="dimmed" ta="right" w={24} style={{ flex: 'none' }}>
            {l.place + 1}
          </Text>
          <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            <Text size="sm" fw={500}>
              {l.title}
            </Text>
            <Text size="xs" c="dimmed">
              {l.console ? `${l.console} · ${l.state}` : l.state}
            </Text>
            {l.maybe.map((m, i) => (
              <Text key={i} size="xs">
                {m}
              </Text>
            ))}
          </div>
        </Group>
      ))}
    </Stack>
  );
}
