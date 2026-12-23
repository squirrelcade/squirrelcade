import { Autocomplete } from '@mantine/core';
import type { Vocabulary } from './places';

/** The store a copy was bought from: any text, with the stores already on other copies suggested. */
export function StoreInput({ value, onChange, stores, disabled }: { value: string; onChange: (value: string) => void; stores: Vocabulary['stores'] | undefined; disabled?: boolean }) {
  return (
    <Autocomplete
      label="Bought from"
      placeholder="A store, a website, a garage sale..."
      value={value}
      onChange={onChange}
      data={(stores ?? []).map((s) => s.name)}
      disabled={disabled}
      maxLength={200}
      comboboxProps={{ zIndex: 400 }}
    />
  );
}
