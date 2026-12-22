import { Badge, Button, Checkbox, Group, Modal, ScrollArea, SegmentedControl, Select, Stack, Text, TextInput } from '@mantine/core';
import { copyForBarcode, extraPhotoName, MEDIA_NAMES, mediaOf, nextUpload, queueUpload, retryUploads, sessionShots, shotBefore, shotPlace, uploadCounts, uploadDone, uploadFailed, uploadSending, walkThroughPhotos, type Upload, type PhotoSessionOrder, type SessionShot } from '@squirrelcade/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { BarcodeAnswer } from './addQueue';
import { api } from './api';
import { Cover } from './components';
import { CONDITIONS, shrinkPhoto } from './CopyDetails';
import { notifyError, notifySuccess, useSetting } from './hooks';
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
  cover?: string | null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A photo session (D260, D266). It opens on a setup screen: which of the copies that lack photos to do, each with
 * its shot list, and the order (game by game, or side by side: every front, then every back). Then the camera
 * stays open and goes through the shots. Each copy's list comes from its condition (a complete game, a sealed
 * one, a loose one), and the condition can be put right here, which changes the list on the spot. A copy can be
 * skipped.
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
  const [stage, setStage] = useState<'setup' | 'shoot' | 'review'>('setup');
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const setOrder = useSetting('collection.photoSessionOrder', 'game') === 'side' ? 'side' : 'game';
  const [order, setOrderNow] = useState<PhotoSessionOrder>(setOrder);
  const [cur, setCur] = useState<SessionShot | null>(null);
  const [changed, setChanged] = useState<Record<string, { completeness: string; slots: string[] }>>({});
  const shot = useRef(new Set<string>());
  const [, setShots] = useState(0);
  // This session's photos, small, for the sheet at the end: "copy|slot" to a picture's address.
  const thumbs = useRef(new Map<string, string>());
  const [retake, setRetake] = useState(false);
  // The name being typed for a photo outside the copy's list; null while that box is closed.
  const [extra, setExtra] = useState<string | null>(null);
  const forget = () => {
    for (const url of thumbs.current.values()) URL.revokeObjectURL(url);
    thumbs.current = new Map();
  };
  const [saving, setSaving] = useState(false);
  // The last change of condition, to take back: the copy, what it was, and the shot list it had here.
  const [undo, setUndo] = useState<{ key: string; completeness: string; entry?: { completeness: string; slots: string[] } } | null>(null);
  // The photos still to be saved. Taking the next one never waits on these: they go one at a time,
  // in order, and one that fails stays here until it's tried again.
  const uploads = useRef<Upload<FormData>[]>([]);
  const pump = async () => {
    for (;;) {
      const next = nextUpload(uploads.current);
      if (!next) break;
      uploads.current = uploadSending(uploads.current, next.n);
      setShots((n) => n + 1);
      try {
        await api('/photos', { method: 'POST', body: next.data });
        uploads.current = uploadDone(uploads.current, next.n);
      } catch (err) {
        uploads.current = uploadFailed(uploads.current, next.n);
        notifyError(err, "A photo couldn't be saved");
      }
      setShots((n) => n + 1);
    }
    if (uploads.current.length === 0) {
      void queryClient.invalidateQueries({ queryKey: ['improve'] });
      void queryClient.invalidateQueries({ queryKey: ['intake'] });
    }
  };
  const unsaved = uploadCounts(uploads.current);
  const outstanding = unsaved.pending + unsaved.failed > 0;
  // Leaving the page with photos not saved yet asks first.
  useEffect(() => {
    if (!outstanding) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [outstanding]);
  const photos = (n: number) => (n === 1 ? '1 photo' : `${n} photos`);
  const saveLine = outstanding ? (
    <Group gap="xs" justify="center" data-testid="photo-saving">
      {unsaved.pending > 0 && (
        <Text size="xs" c="dimmed">
          Saving {photos(unsaved.pending)}…
        </Text>
      )}
      {unsaved.failed > 0 && (
        <>
          <Text size="xs" c="red">
            {photos(unsaved.failed)} couldn't be saved.
          </Text>
          <Button
            size="compact-xs"
            variant="light"
            onClick={() => {
              uploads.current = retryUploads(uploads.current);
              setShots((n) => n + 1);
              void pump();
            }}
          >
            Try again
          </Button>
        </>
      )}
    </Group>
  ) : null;

  useEffect(() => {
    if (!opened) return;
    const list = copies.filter((c) => c.missingPhotos.length > 0);
    setQueue(list);
    setChosen(new Set(list.map((c) => c.key)));
    setStage('setup');
    setOrderNow(setOrder);
    setCur(null);
    setChanged({});
    shot.current = new Set();
    forget();
    setRetake(false);
    // Only when the session opens: see above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  const close = () => {
    // Photos not saved yet: ask before closing. The ones still being saved carry on while this
    // page stays open; the ones that failed would be lost.
    if (unsaved.failed > 0) {
      const lose = `${photos(unsaved.failed)} couldn't be saved. Close anyway and lose ${unsaved.failed === 1 ? 'it' : 'them'}?`;
      if (!window.confirm(lose)) return;
      uploads.current = uploads.current.filter((u) => u.state !== 'failed');
    } else if (unsaved.pending > 0) {
      const wait = `${photos(unsaved.pending)} ${unsaved.pending === 1 ? 'is' : 'are'} still being saved. Close anyway? Keep this page open until ${unsaved.pending === 1 ? "it's" : "they're"} saved.`;
      if (!window.confirm(wait)) return;
    }
    void queryClient.invalidateQueries({ queryKey: ['improve'] });
    void queryClient.invalidateQueries({ queryKey: ['intake'] });
    forget();
    onClose();
  };
  // The end of the shots: the sheet of what was taken, when anything was.
  const finish = () => {
    if (thumbs.current.size === 0) return close();
    setRetake(false);
    setStage('review');
  };

  const doing = queue.filter((c) => chosen.has(c.key));
  const shots = sessionShots(
    doing.map((c) => ({ key: c.key, slots: changed[c.key]?.slots ?? c.slots })),
    order,
  );
  const copyOf = (key: string) => queue.find((c) => c.key === key);
  const takenOf = (s: SessionShot) => {
    const c = copyOf(s.copy);
    const had = !!c && c.slots.some((x) => same(x, s.slot)) && !c.missingPhotos.some((x) => same(x, s.slot));
    return had || shot.current.has(`${s.copy}|${s.slot.trim().toLowerCase()}`);
  };
  // Where the session stands: the shot that's up, or (its list changed under it) the next one of the same copy.
  let at = cur ? shots.findIndex((s) => s.copy === cur.copy && same(s.slot, cur.slot)) : -1;
  if (at < 0 && cur) at = shots.findIndex((s) => s.copy === cur.copy && !takenOf(s));
  if (at < 0) at = shots.findIndex((s) => !takenOf(s));
  const nothingLeft = stage === 'shoot' && at < 0;
  useEffect(() => {
    if (opened && nothingLeft) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, nothingLeft]);

  if (!opened || queue.length === 0) return null;

  if (stage === 'setup') {
    const toggle = (key: string) =>
      setChosen((old) => {
        const set = new Set(old);
        if (!set.delete(key)) set.add(key);
        return set;
      });
    return (
      <Modal opened onClose={close} title="Photo session" size="lg">
        <Stack gap="sm">
          <Group justify="space-between" align="flex-end">
            <div>
              <Text size="sm" fw={500}>
                Order
              </Text>
              <SegmentedControl
                size="xs"
                value={order}
                onChange={(v) => setOrderNow(v === 'side' ? 'side' : 'game')}
                data={[
                  { value: 'game', label: 'Game by game' },
                  { value: 'side', label: 'Side by side' },
                ]}
              />
            </div>
            <Button size="xs" variant="subtle" onClick={() => setChosen(chosen.size === queue.length ? new Set() : new Set(queue.map((c) => c.key)))}>
              {chosen.size === queue.length ? 'Choose none' : 'Choose all'}
            </Button>
          </Group>
          <Text size="xs" c="dimmed">
            {order === 'side'
              ? 'Side by side: the first photo of every game, then the second of every game, and so on.'
              : 'Game by game: every photo of one game, then the next game.'}
          </Text>
          <ScrollArea.Autosize mah="50vh">
            <Stack gap="xs">
              {queue.map((c) => (
                <Group key={c.key} gap="sm" wrap="nowrap" align="center">
                  <Checkbox checked={chosen.has(c.key)} onChange={() => toggle(c.key)} aria-label={c.title} />
                  <Cover id={c.cover ?? null} width={36} placeholder />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <Text size="sm" truncate>
                      {c.title}
                      {c.platform ? ` (${c.platform})` : ''}
                    </Text>
                    <Group gap={4}>
                      {c.slots.map((slot) => {
                        const need = c.missingPhotos.some((m) => same(m, slot));
                        return (
                          <Badge key={slot} size="xs" variant={need ? 'light' : 'outline'} color={need ? 'blue' : 'gray'}>
                            {need ? slot : `${slot} ✓`}
                          </Badge>
                        );
                      })}
                    </Group>
                  </div>
                </Group>
              ))}
            </Stack>
          </ScrollArea.Autosize>
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button disabled={doing.length === 0} onClick={() => setStage('shoot')}>
              {`Start (${doing.length} ${doing.length === 1 ? 'game' : 'games'})`}
            </Button>
          </Group>
        </Stack>
      </Modal>
    );
  }

  if (stage === 'review') {
    return (
      <Modal opened onClose={close} title="Check the photos" size="lg">
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            Tap a photo to take it again.
          </Text>
          {doing.map((c) => (
            <Stack key={c.key} gap={4}>
              <Text size="sm" fw={600}>
                {c.title}
                {c.platform ? ` (${c.platform})` : ''}
              </Text>
              <Group gap="xs" align="flex-start">
                {(changed[c.key]?.slots ?? c.slots).map((slot) => {
                  const url = thumbs.current.get(`${c.key}|${slot.trim().toLowerCase()}`);
                  const to = shots.find((x) => x.copy === c.key && x.slot === slot);
                  return (
                    <button
                      key={slot}
                      type="button"
                      disabled={!to}
                      onClick={() => {
                        if (!to) return;
                        setCur(to);
                        setRetake(true);
                        setStage('shoot');
                      }}
                      style={{ width: 96, padding: 4, border: '1px solid var(--mantine-color-default-border)', borderRadius: 6, background: 'none', color: 'inherit', cursor: 'pointer' }}
                    >
                      {url ? (
                        <img src={url} alt="" style={{ width: '100%', height: 72, objectFit: 'contain', display: 'block' }} />
                      ) : (
                        <span style={{ display: 'block', height: 72, lineHeight: '72px', fontSize: 12, opacity: 0.7 }}>Not taken</span>
                      )}
                      <span style={{ display: 'block', fontSize: 12 }}>{slot}</span>
                    </button>
                  );
                })}
              </Group>
            </Stack>
          ))}
          {saveLine}
          <Button onClick={close}>Done</Button>
        </Stack>
      </Modal>
    );
  }
  const here = at >= 0 ? shots[at] : undefined;
  const item = here ? copyOf(here.copy) : undefined;
  if (!here || !item) return null;

  const mediaName = item.platformKey ? MEDIA_NAMES[mediaOf(item.platformKey)] : 'Disc';
  const now = changed[item.key];
  const slots = now?.slots ?? item.slots;
  const taken = (slot: string) => takenOf({ copy: item.key, slot });
  /** The next shot still to take after this one, going round to the start; with `skip`, not one of that copy. */
  const after = (skip?: string) => {
    for (let n = 1; n <= shots.length; n++) {
      const s = shots[(at + n) % shots.length];
      if (s && !takenOf(s) && s.copy !== skip) return s;
    }
    return null;
  };
  const go = (to: SessionShot | null) => (to ? setCur(to) : finish());
  const place = shotPlace(shots, at);
  const before = shotBefore(shots, at);

  const onShot = async (slot: string, file: File) => {
    try {
      const form = new FormData();
      form.append('key', item.key);
      form.append('slot', slot);
      const small = await shrinkPhoto(file, maxSide, { width: 0, height: 0 });
      form.append('file', small, 'photo.jpg');
      const id = `${item.key}|${slot.trim().toLowerCase()}`;
      shot.current.add(id);
      const old = thumbs.current.get(id);
      if (old) URL.revokeObjectURL(old);
      thumbs.current.set(id, URL.createObjectURL(small));
      uploads.current = queueUpload(uploads.current, id, form);
      setShots((n) => n + 1);
      void pump();
      return true;
    } catch (err) {
      notifyError(err, "The photo couldn't be kept");
      return false;
    }
  };

  // A photo outside the list (a spine, a sticker, damage): it joins this copy's photos, and is taken next.
  const addExtra = () => {
    const name = extraPhotoName(slots, extra ?? '');
    setChanged((c) => ({ ...c, [item.key]: { completeness: now?.completeness ?? item.completeness, slots: [...slots, name] } }));
    setCur({ copy: item.key, slot: name });
    setExtra(null);
  };

  const setCondition = async (completeness: string) => {
    const was = now?.completeness ?? item.completeness;
    if (completeness === was) return;
    setSaving(true);
    try {
      await api(`/collection/copies/${item.id}`, { method: 'PUT', json: { completeness } });
      const list = walkThroughPhotos(completeness, mediaOf(item.platformKey ?? ''), photoSettings);
      setChanged((c) => ({ ...c, [item.key]: { completeness, slots: list } }));
      setUndo({ key: item.key, completeness: was, entry: now });
    } catch (err) {
      notifyError(err, "The condition couldn't be changed");
    } finally {
      setSaving(false);
    }
  };
  // Takes the last change back: the copy's condition as it was, and the photos it asked for.
  const undoCondition = async () => {
    if (!undo || undo.key !== item.key) return;
    setSaving(true);
    try {
      await api(`/collection/copies/${item.id}`, { method: 'PUT', json: { completeness: undo.completeness } });
      setChanged((c) => {
        const next = { ...c };
        if (undo.entry) next[item.key] = undo.entry;
        else delete next[item.key];
        return next;
      });
      setUndo(null);
    } catch (err) {
      notifyError(err, "The condition couldn't be changed");
    } finally {
      setSaving(false);
    }
  };

  // A scanned barcode jumps to its game: that copy's first shot still to take.
  const onCode = async (code: string | null) => {
    if (code === null) return notifyError(new Error('Hold the barcode flat and in the light, then try again.'), 'No barcode was read');
    try {
      const answer = await api<BarcodeAnswer>(`/lookup/barcode/${code}`);
      const key = copyForBarcode(doing, answer.results);
      const theirs = key === null ? [] : shots.filter((x) => x.copy === key);
      const to = theirs.find((x) => !takenOf(x)) ?? theirs[0];
      if (!to) return notifyError(new Error(answer.productName || code), "That game isn't in this session");
      setRetake(false);
      setCur(to);
      notifySuccess(copyOf(to.copy)?.title ?? '', 'Jumped to');
    } catch (err) {
      notifyError(err, "The barcode couldn't be looked up");
    }
  };
  return (
    <PhotoCamera
      opened={opened}
      onClose={finish}
      onCode={(code) => void onCode(code)}
      title={`${item.title}${item.platform ? ` (${item.platform})` : ''}${place ? ` · Game ${place.game} of ${place.games}, photo ${place.photo} of ${place.photos}` : ''}`}
      subject={item.key}
      slots={slots}
      taken={taken}
      wide={(slot) => isWideSlot(slot, wideSlots, mediaName)}
      onShot={onShot}
      current={here.slot}
      onAfterShot={() => {
        if (!retake) return go(after());
        setRetake(false);
        setStage('review');
      }}
      footer={
        <Stack gap={4}>
        {saveLine}
        {undo && undo.key === item.key && (
          <Group gap="xs" justify="center">
            <Text size="xs" c="dimmed">
              Condition changed from {CONDITIONS.find((c) => c.value === undo.completeness)?.label ?? undo.completeness}.
            </Text>
            <Button size="compact-xs" variant="subtle" disabled={saving} onClick={() => void undoCondition()}>
              Undo
            </Button>
          </Group>
        )}
        {extra === null ? (
          <Group justify="center">
            <Button size="compact-xs" variant="subtle" onClick={() => setExtra('')}>
              Add a photo that isn't on the list
            </Button>
          </Group>
        ) : (
          <Group gap="xs" wrap="nowrap" align="flex-end">
            <TextInput
              label="What the photo shows"
              placeholder="Extra"
              size="xs"
              style={{ flex: 1 }}
              maxLength={40}
              value={extra}
              onChange={(e) => setExtra(e.currentTarget.value)}
              onKeyDown={(e) => e.key === 'Enter' && addExtra()}
              autoFocus
            />
            <Button size="xs" onClick={addExtra}>
              Add
            </Button>
            <Button size="xs" variant="default" onClick={() => setExtra(null)}>
              Cancel
            </Button>
          </Group>
        )}
        <Group gap="xs" wrap="nowrap" align="flex-end">
          <Cover id={item.cover ?? null} width={30} placeholder />
          <Button size="xs" variant="default" px={8} disabled={!before} onClick={() => before && setCur(before)}>
            Back
          </Button>
          <Select
            label="Condition"
            size="xs"
            style={{ flex: 1 }}
            data={CONDITIONS}
            value={now?.completeness ?? item.completeness}
            onChange={(value) => value && void setCondition(value)}
            disabled={saving}
            allowDeselect={false}
            comboboxProps={{ withinPortal: true, zIndex: 1000 }}
          />
          <Button size="xs" variant="default" onClick={() => go(after(item.key))}>
            {after(item.key) ? 'Skip this copy' : 'Skip and finish'}
          </Button>
        </Group>
        </Stack>
      }
    />
  );
}
