import { Button, Group, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { consoleRegion, REGION_LABELS, regionalConsole, type Region } from '@squirrelcade/core';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from './api';
import { notifyError, notifySuccess, useSetting } from './hooks';

const REGIONS = Object.entries(REGION_LABELS).map(([value, label]) => ({ value, label }));

/** Consoles sold under another name or in another region, offered even when no game is filed under them yet. */
const REGIONAL_KEYS = ['famicom', 'super-famicom', 'pc-engine', 'mega-drive-japan', 'mega-drive-pal'];

interface ConsoleRow {
  key: string;
  name: string;
  copies: number;
}

/** The consoles to pick from: the ones you have games for first, then every other. */
function consoleGroups(rows: ConsoleRow[]) {
  const known = new Set(rows.map((r) => r.key));
  const missing = REGIONAL_KEYS.filter((key) => !known.has(key)).map((key) => ({
    key,
    name: regionalConsole(key)?.name ?? key,
    copies: 0,
  }));
  const item = (r: ConsoleRow) => ({ value: r.key, label: r.name });
  const yours = rows.filter((r) => r.copies > 0).sort((a, b) => b.copies - a.copies);
  const others = [...rows.filter((r) => r.copies === 0), ...missing].sort((a, b) => a.name.localeCompare(b.name));
  return [
    { group: 'Your consoles', items: yours.map(item) },
    { group: 'Every other console', items: others.map(item) },
  ].filter((g) => g.items.length > 0);
}

/** A copy's name, console and region, with a button to correct them: this copy only, and its photos, price and day bought stay. */
export function RenameCopy({ copyId, title, platformKey, region, onSaved }: { copyId: number; title: string; platformKey?: string | null; region: Region | null; onSaved: () => unknown }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(title);
  const [where, setWhere] = useState<string | null>(region);
  // Another copy in the window starts closed.
  useEffect(() => setOpen(false), [copyId]);

  const [on, setOn] = useState<string | null>(platformKey ?? null);
  const home = useSetting('general.homeRegion', 'north-america') as Region;
  const consoles = useQuery({
    queryKey: ['platforms'],
    queryFn: () => api<ConsoleRow[]>('/platforms'),
    enabled: open,
  });
  const moved = Boolean(on) && on !== (platformKey ?? null);
  /** Another console brings its own region along; it can still be changed. */
  const pickConsole = (key: string | null) => {
    setOn(key);
    if (key) setWhere(key === platformKey ? region : consoleRegion(key, home));
  };
  const newName = name.trim();
  const change = {
    ...(newName !== title ? { title: newName } : {}),
    ...(moved ? { platformKey: on } : {}),
    ...(where && (moved || where !== region) ? { region: where } : {}),
  };
  const changed = Object.keys(change).length > 0;
  const save = useMutation({
    mutationFn: () => api(`/collection/copies/${copyId}`, { method: 'PUT', json: change }),
    onSuccess: () => {
      notifySuccess('Saved.');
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
            setOn(platformKey ?? null);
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
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
        <TextInput label="Name" value={name} maxLength={200} data-autofocus onChange={(e) => setName(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && changed && newName && !save.isPending && save.mutate()} />
        <Select
          label="Console"
          data={consoleGroups(consoles.data ?? [])}
          value={on}
          onChange={pickConsole}
          searchable
          allowDeselect={false}
          disabled={!consoles.data}
          comboboxProps={{ zIndex: 400 }}
        />
        <Select label="Region" data={REGIONS} value={where} onChange={setWhere} allowDeselect={false} comboboxProps={{ zIndex: 400 }} />
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        Changes this copy only. Another console sets its usual region, which you can change. If that makes it a different release, its value is looked up again.
      </Text>
      <Group gap="xs" justify="flex-end">
        <Button variant="default" size="xs" disabled={save.isPending} onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button size="xs" loading={save.isPending} disabled={!changed || !newName} onClick={() => save.mutate()}>
          Save
        </Button>
      </Group>
    </Stack>
  );
}
