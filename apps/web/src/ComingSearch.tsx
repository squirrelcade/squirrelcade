import { CloseButton, Group, Text, TextInput } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { startTransition, useState } from 'react';

/** The search over the On the way list, held under the page's header while the list scrolls. */
export function ComingSearch({ shown, total, onFind }: { shown: number; total: number; onFind: (asked: string) => void }) {
  const [text, setText] = useState('');
  const change = (value: string) => {
    setText(value);
    // The box keeps up with the typing; a long list follows when it can.
    startTransition(() => onFind(value));
  };
  return (
    <Group
      gap="xs"
      wrap="nowrap"
      py={6}
      style={{ position: 'sticky', top: 'var(--app-shell-header-offset, 0px)', zIndex: 5, background: 'var(--mantine-color-body)' }}
    >
      <TextInput
        style={{ flex: 1 }}
        aria-label="Search On the way"
        placeholder="Search by game or listing"
        value={text}
        onChange={(e) => change(e.currentTarget.value)}
        onKeyDown={(e) => e.key === 'Escape' && change('')}
        leftSection={<IconSearch size={16} />}
        rightSection={text ? <CloseButton size="sm" aria-label="Clear the search" onClick={() => change('')} /> : null}
        autoComplete="off"
        enterKeyHint="search"
      />
      <Text size="sm" c="dimmed" role="status" style={{ whiteSpace: 'nowrap' }}>
        {text.trim() ? `${shown} of ${total}` : `${total} on the way`}
      </Text>
    </Group>
  );
}
