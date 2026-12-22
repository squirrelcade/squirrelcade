import { Button, Group, Select } from '@mantine/core';
import { MEDIA_NAMES, mediaOf, walkThroughPhotos } from '@squirrelcade/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { CONDITIONS, shrinkPhoto } from './CopyDetails';
import { notifyError, useSetting } from './hooks';
import { PhotoCamera } from './PhotoCamera';
import { isWideSlot } from './photoCrop';

/** A copy as the photo session needs it: what it is, and which photos it wants and lacks. */
export interface SessionCopy {
  id: number;
  key: string;
  title: string;
  platform: string | null;
  platformKey: string | null;
  completeness: string;
  slots: string[];
  missingPhotos: string[];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A photo session (D260): the camera stays open and goes through every listed copy that lacks photos, one after
 * the other. Each copy's list comes from its condition (a complete game, a sealed one, a loose one), and the
 * condition can be put right here, which changes the list on the spot. A copy can be skipped.
 */
export function PhotoSession({ opened, onClose, copies }: { opened: boolean; onClose: () => void; copies: readonly SessionCopy[] }) {
  const queryClient = useQueryClient();
  const maxSide = useSetting('collection.photoMaxSide', 1600);
  const wideSlots = useSetting('collection.photoSideways', ['Inside']);
  const photoSettings = {
    sealed: useSetting('collection.addWizardPhotosSealed', ['Box front', 'Box back']),
    loose: useSetting('collection.addWizardPhotosLoose', ['{game} front', '{game} back']),
    box: useSetting('collection.photoSlotsBox', ['Box front', 'Box back']),
    inside: useSetting('collection.photoSlotsInside', ['Inside']),
    game: useSetting('collection.photoSlotsGame', ['{game} front', '{game} back']),
    manual: useSetting('collection.photoSlotsManual', [] as string[]),
  };

  // The copies to go through are fixed when the session opens: the list behind it changes as photos arrive.
  const [queue, setQueue] = useState<SessionCopy[]>([]);
  const [index, setIndex] = useState(0);
  const [changed, setChanged] = useState<Record<string, { completeness: string; slots: string[] }>>({});
  const shot = useRef(new Set<string>());
  const [, setShots] = useState(0);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!opened) return;
    setQueue(copies.filter((c) => c.missingPhotos.length > 0));
    setIndex(0);
    setChanged({});
    shot.current = new Set();
    // Only when the session opens: see above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  const close = () => {
    void queryClient.invalidateQueries({ queryKey: ['improve'] });
    void queryClient.invalidateQueries({ queryKey: ['intake'] });
    onClose();
  };
  const item = queue[index];
  if (!item) return null;

  const mediaName = item.platformKey ? MEDIA_NAMES[mediaOf(item.platformKey)] : 'Disc';
  const now = changed[item.key];
  const slots = now?.slots ?? item.slots;
  const had = (slot: string) => item.slots.some((s) => same(s, slot)) && !item.missingPhotos.some((s) => same(s, slot));
  const taken = (slot: string) => had(slot) || shot.current.has(`${item.key}|${slot.trim().toLowerCase()}`);
  const next = () => (index + 1 < queue.length ? setIndex(index + 1) : close());

  const onShot = async (slot: string, file: File) => {
    try {
      const form = new FormData();
      form.append('key', item.key);
      form.append('slot', slot);
      form.append('file', await shrinkPhoto(file, maxSide, { width: 0, height: 0 }), 'photo.jpg');
      await api('/photos', { method: 'POST', body: form });
      shot.current.add(`${item.key}|${slot.trim().toLowerCase()}`);
      setShots((n) => n + 1);
      return true;
    } catch (err) {
      notifyError(err, "The photo couldn't be kept");
      return false;
    }
  };

  const setCondition = async (completeness: string) => {
    setSaving(true);
    try {
      await api(`/collection/copies/${item.id}`, { method: 'PUT', json: { completeness } });
      const list = walkThroughPhotos(completeness, mediaOf(item.platformKey ?? ''), photoSettings);
      setChanged((c) => ({ ...c, [item.key]: { completeness, slots: list } }));
    } catch (err) {
      notifyError(err, "The condition couldn't be changed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <PhotoCamera
      opened={opened}
      onClose={close}
      title={`${item.title}${item.platform ? ` (${item.platform})` : ''} · ${index + 1} of ${queue.length}`}
      subject={item.key}
      slots={slots}
      taken={taken}
      wide={(slot) => isWideSlot(slot, wideSlots, mediaName)}
      onShot={onShot}
      onDone={next}
      footer={
        <Group gap="xs" wrap="nowrap" align="flex-end">
          <Select
            label="Condition"
            size="xs"
            style={{ flex: 1 }}
            data={CONDITIONS}
            value={now?.completeness ?? item.completeness}
            onChange={(value) => value && void setCondition(value)}
            disabled={saving}
            allowDeselect={false}
            comboboxProps={{ withinPortal: true }}
          />
          <Button size="xs" variant="default" onClick={next}>
            {index + 1 < queue.length ? 'Skip this copy' : 'Skip and finish'}
          </Button>
        </Group>
      }
    />
  );
}
