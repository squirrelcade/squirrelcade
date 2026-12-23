import { Button, Card, FileButton, Group, Image, Stack, Text } from '@mantine/core';
import { IconCamera, IconPhoto, IconStack2 } from '@tabler/icons-react';
import { useEffect, useState } from 'react';

/**
 * "Ready to intake games": one photo of a stack of games that arrived, spines
 * to the camera. This is the step that takes or picks the photo.
 */
export function StackPhoto() {
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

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
    if (file) setPhoto(file);
  };
  const close = () => {
    setOpen(false);
    setPhoto(null);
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
        <Group gap="xs" grow>
          <FileButton onChange={pick} accept="image/*" capture="environment">
            {(props) => (
              <Button {...props} size="md" variant={photo ? 'default' : 'filled'} leftSection={<IconCamera size={18} />}>
                {photo ? 'Take another' : 'Take a photo'}
              </Button>
            )}
          </FileButton>
          <FileButton onChange={pick} accept="image/*">
            {(props) => (
              <Button {...props} size="md" variant="default" leftSection={<IconPhoto size={18} />}>
                Choose a photo
              </Button>
            )}
          </FileButton>
        </Group>
      </Stack>
    </Card>
  );
}
