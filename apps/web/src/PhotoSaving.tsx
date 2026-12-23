import { Button, Group, Paper, Stack, Text } from '@mantine/core';
import { useEffect } from 'react';
import { useCopyPhotosStatus } from './copyPhotos';
import { failedLines, savingText } from './photoSavingText';

/**
 * How the photos taken so far are doing, whichever game they're of: "Saving 2 photos…", and the ones that failed with
 * Try again. Nothing when there's nothing to say. It's drawn in the camera, in the copy's window and (`floating`) on
 * the page itself, so it stays in sight when the window closes or moves on to the next game.
 */
export function PhotoSaving({ floating }: { floating?: boolean }) {
  const { pending, failed, retry } = useCopyPhotosStatus();
  const unsaved = pending > 0 || failed.length > 0;
  // The browser asks before the page closes or reloads while photos aren't saved. The floating one is on every page, so
  // it alone listens. Safari on an iPhone doesn't have this question.
  const guard = Boolean(floating) && unsaved;
  useEffect(() => {
    if (!guard) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [guard]);
  if (!unsaved) return null;
  const lines = (
    <Stack gap={4} align="center" role="status" data-testid="copy-photo-saving">
      {pending > 0 && (
        <Text size="xs" c="dimmed">
          {savingText(pending)}
        </Text>
      )}
      {failed.length > 0 && (
        <Group gap="xs" justify="center">
          <div>
            {failedLines(failed).map((line, i) => (
              <Text key={i} size="xs" c="red">
                {line}
              </Text>
            ))}
          </div>
          <Button size="compact-xs" variant="light" onClick={retry}>
            Try again
          </Button>
        </Group>
      )}
    </Stack>
  );
  if (!floating) return lines;
  return (
    // Above the game drawer (200) and under the copy's window (350), which has its own line; clear of the phone's tab bar (64).
    <div style={{ position: 'fixed', left: 0, right: 0, bottom: 76, zIndex: 340, display: 'flex', justifyContent: 'center', padding: '0 12px', pointerEvents: 'none' }}>
      <Paper withBorder shadow="md" radius="md" px="sm" py={6} style={{ pointerEvents: failed.length > 0 ? 'auto' : 'none' }}>
        {lines}
      </Paper>
    </div>
  );
}
