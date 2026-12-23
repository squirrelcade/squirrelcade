import { Button, Group, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { REGION_LABELS, type Region } from '@squirrelcade/core';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from './api';
import { notifyError, notifySuccess } from './hooks';

const REGIONS = Object.entries(REGION_LABELS).map(([value, label]) => ({ value, label }));

/** A copy's name and region, with a button to correct them: this copy only, and its photos, price and day bought stay. */
export function RenameCopy({ copyId, title, region, onSaved }: { copyId: number; title: string; region: Region | null; onSaved: () => unknown }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(title);
  const [where, setWhere] = useState<string | null>(region);
  // Another copy in the window starts closed.
  useEffect(() => setOpen(false), [copyId]);

  const newName = name.trim();
  const change = {
    ...(newName !== title ? { title: newName } : {}),
    ...(where && where !== region ? { region: where } : {}),
  };
  const changed = Object.keys(change).length > 0;
  const save = useMutation({
    mutationFn: () => api(`/collection/copies/${copyId}`, { method: 'PUT', json: change }),
    onSuccess: () => {
      notifySuccess('Name and region saved.');
      setOpen(false);
      void onSaved();
    },
    onError: notifyError,
  });

  if (!open) {
    return (
      <Group gap="xs" justify="space-between" wrap="nowrap">
        <Text size="sm" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          {title}
          {region ? <Text span c="dimmed">{` · ${REGION_LABELS[region]}`}</Text> : null}
        </Text>
        <Button
          variant="default"
          size="xs"
          style={{ flexShrink: 0 }}
          onClick={() => {
            setName(title);
            setWhere(region);
            setOpen(true);
          }}
        >
          Rename
        </Button>
      </Group>
    );
  }
  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextInput label="Name" value={name} maxLength={200} data-autofocus onChange={(e) => setName(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && changed && newName && !save.isPending && save.mutate()} />
        <Select label="Region" data={REGIONS} value={where} onChange={setWhere} allowDeselect={false} comboboxProps={{ zIndex: 400 }} />
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        Changes this copy only. If that makes it a different release, its value is looked up again.
      </Text>
      <Group gap="xs" justify="flex-end">
        <Button variant="default" size="xs" disabled={save.isPending} onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button size="xs" loading={save.isPending} disabled={!changed || !newName} onClick={() => save.mutate()}>
          Save name
        </Button>
      </Group>
    </Stack>
  );
}
