import { Alert, Badge, Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { normalizeBarcode } from '@squirrelcade/core';
import { IconBarcode, IconCamera, IconCheck } from '@tabler/icons-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { isDiscSlot, setCameraView } from './cameraView';
import { useSetting } from './hooks';
import { cropBox, WIDE_SHAPE } from './photoCrop';
import { cameraProblem, createDetector, openCamera, releaseCamera } from './scanner';

/** The picture in `video`, as a JPEG file: the whole frame, or for a wide photo taken upright the wide box across it. */
function takePicture(video: HTMLVideoElement, wide: boolean): Promise<File | null> {
  const box = cropBox(video.videoWidth, video.videoHeight, wide);
  if (box.width <= 0 || box.height <= 0) return Promise.resolve(null);
  const canvas = document.createElement('canvas');
  canvas.width = box.width;
  canvas.height = box.height;
  const context = canvas.getContext('2d');
  if (!context) return Promise.resolve(null);
  context.drawImage(video, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : null), 'image/jpeg', 0.92));
}

/**
 * Squirrelcade's own camera for a copy's photos (D259): it stays open for all of them, names the one it wants, and
 * one tap takes it and moves to the next. A wide photo (the inside of an open case) is taken with the phone still
 * upright: a wide box is drawn across the picture and the photo is cut to it. The phone's own camera, one photo at a
 * time, stays the default (Settings > Collection > Your copies).
 */
export function PhotoCamera({
  opened,
  onClose,
  title,
  slots,
  start,
  taken,
  wide,
  onShot,
  subject,
  onDone,
  footer,
  current,
  onAfterShot,
  onCode,
}: {
  opened: boolean;
  onClose: () => void;
  title?: string;
  /** The photos to take, in order. */
  slots: readonly string[];
  /** The one to begin with; without it, the first not taken yet. */
  start?: string;
  taken: (slot: string) => boolean;
  /** Whether this photo is a wide one. */
  wide: (slot: string) => boolean;
  /** Keeps the photo; false when it couldn't be kept, and the camera stays on that photo. */
  onShot: (slot: string, file: File) => Promise<boolean>;
  /** What the photos are of, when the camera goes from one copy to the next: a change starts its list over. */
  subject?: string;
  /** Every photo is taken; without it, the camera closes. */
  onDone?: () => void;
  /** Shown above Done (a session's own buttons). */
  footer?: ReactNode;
  /** When given, the caller decides which shot is up (a session across copies). */
  current?: string;
  /** When given, it's called after a kept shot, in place of moving to the next one here. */
  onAfterShot?: (slot: string) => void;
  /** When given, a button reads a barcode from the same camera: the code, or null when none was read. */
  onCode?: (code: string | null) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(null);
  const [track, setTrack] = useState<MediaStreamTrack | null>(null);
  const [slot, setSlot] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const keepSeconds = useSetting('interface.cameraKeepSeconds', 90);
  const phone = useMediaQuery('(max-width: 36em)') ?? false;
  const latest = useRef({ slots, taken, start });
  latest.current = { slots, taken, start };

  // Opened: the photo asked for, or the first one still missing.
  useEffect(() => {
    if (!opened) return;
    const now = latest.current;
    setSlot(now.start && now.slots.includes(now.start) ? now.start : (now.slots.find((s) => !now.taken(s)) ?? now.slots[0]));
    setBusy(false);
  }, [opened, subject]);
  // A caller that runs the order itself says which shot is up.
  useEffect(() => {
    if (opened && current !== undefined) setSlot(current);
  }, [opened, current, subject]);
  // The shot list changed under the camera (the copy's condition was changed): stay on a photo that's still wanted.
  useEffect(() => {
    if (opened && slot !== undefined && !slots.includes(slot)) setSlot(slots.find((s) => !taken(s)) ?? slots[0]);
  }, [opened, slots, slot, taken]);

  useEffect(() => {
    if (!opened) return;
    const problem = cameraProblem();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setFrame(null);
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const keepMs = Math.max(0, keepSeconds) * 1000;
    const measure = () => {
      const v = video.current;
      if (v && v.videoWidth > 0) setFrame({ width: v.videoWidth, height: v.videoHeight });
    };
    const begin = () => {
      if (stopped) return;
      const v = video.current;
      if (!v) {
        timer = setTimeout(begin, 50);
        return;
      }
      v.addEventListener('resize', measure);
      openCamera(v).then(
        (s) => {
          if (stopped) return releaseCamera(v, s, keepMs);
          stream = s;
          setTrack(s.getVideoTracks()[0] ?? null);
          measure();
        },
        (err: unknown) => setError(err instanceof Error ? err.message : String(err)),
      );
    };
    begin();
    return () => {
      stopped = true;
      clearTimeout(timer);
      video.current?.removeEventListener('resize', measure);
      setTrack(null);
      if (!stream) return;
      // Back to the normal view first: the camera may be kept ready for a barcode or the next cover.
      for (const t of stream.getVideoTracks()) setCameraView(t, false);
      releaseCamera(video.current, stream, keepMs);
    };
  }, [opened, keepSeconds]);

  const isWide = slot !== undefined && wide(slot);
  // The wide box shows only where the photo will be cut: a frame taller than the box.
  const boxed = isWide && frame !== null && frame.height > Math.round(frame.width / WIDE_SHAPE);
  // The wide box and the disc get the camera's wider view where there is one, so both are taken from closer; a barcode doesn't.
  const wideView = (boxed || (slot !== undefined && isDiscSlot(slot))) && !reading;
  useEffect(() => {
    if (track) setCameraView(track, wideView);
  }, [track, wideView]);
  const picker = useRef<HTMLInputElement>(null);
  // Reads a barcode from the camera that's already open, for a few seconds.
  const readCode = async () => {
    const v = video.current;
    if (!v || !onCode || reading) return;
    setReading(true);
    let code: string | null = null;
    try {
      const detector = await createDetector();
      const until = Date.now() + 8000;
      while (code === null && Date.now() < until && video.current === v && v.srcObject) {
        const found = await detector.detect(v).catch(() => []);
        for (const f of found) code = code ?? normalizeBarcode(f.rawValue);
        if (code === null) await new Promise((r) => setTimeout(r, 150));
      }
    } catch {
      code = null;
    }
    setReading(false);
    onCode(code);
  };
  const shoot = async (picked?: File) => {
    const v = video.current;
    if ((!v && !picked) || slot === undefined || busy) return;
    setBusy(true);
    try {
      // A picture from the phone's own camera is kept as it is; this camera's is cut from the video.
      const file = picked ?? (v ? await takePicture(v, isWide) : null);
      if (!file) return;
      const kept = await onShot(slot, file);
      if (!kept) return;
    if (onAfterShot) {
      onAfterShot(slot);
      return;
    }
      const now = latest.current;
      const at = now.slots.indexOf(slot);
      // The next photo still missing, looking on from this one and then from the top; none, and it's done.
      const rest = [...now.slots.slice(at + 1), ...now.slots.slice(0, Math.max(at, 0))];
      const next = rest.find((s) => !now.taken(s));
      if (next === undefined) (onDone ?? onClose)();
      else setSlot(next);
    } finally {
      setBusy(false);
    }
  };
  const ratio = frame ? frame.width / frame.height : 3 / 4;

  return (
    <Modal opened={opened} onClose={onClose} title={title ?? 'Photos'} size="lg" centered fullScreen={phone} zIndex={400}>
      <Stack gap="xs">
        {error ? (
          <>
            <Alert color="yellow">{error.replace(/ You can still type the barcode\.$/, '').replace(/([^.!?])$/, '$1.')} The phone's own camera takes the photos instead.</Alert>
            <input
              ref={picker}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void shoot(file);
              }}
            />
          </>
        ) : (
          <div
            style={{
              position: 'relative',
              overflow: 'hidden',
              margin: '0 auto',
              borderRadius: 8,
              background: '#000',
              aspectRatio: String(ratio),
              // As wide as the window allows, and never so tall that the button below leaves the screen.
              // For the wide box the picture fills the width instead, its top and bottom (not in the photo) cut off.
              width: `min(100%, calc((100dvh - 15rem) * ${boxed ? WIDE_SHAPE : ratio}))`,
              maxHeight: boxed ? 'calc(100dvh - 15rem)' : undefined,
            }}
          >
            <video ref={video} muted playsInline style={{ width: '100%', height: '100%', display: 'block', objectFit: boxed ? 'cover' : undefined }} />
            {boxed && (
              <div
                aria-hidden
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  aspectRatio: String(WIDE_SHAPE),
                  border: '2px solid #fff',
                  boxShadow: '0 0 0 100vmax rgba(0, 0, 0, 0.55)',
                  pointerEvents: 'none',
                }}
              />
            )}
          </div>
        )}
          {slot !== undefined && (
            <Button
              size="lg"
              fullWidth
              leftSection={<IconCamera size={20} />}
              loading={busy}
              disabled={!error && frame === null}
              onClick={() => (error ? picker.current?.click() : void shoot())}
            >
              {taken(slot) ? `Retake: ${slot}` : `Take: ${slot}`}
            </Button>
          )}
          {onCode && !error && (
            <Button
              variant="default"
              fullWidth
              leftSection={<IconBarcode size={18} />}
              loading={reading}
              disabled={frame === null || busy}
              onClick={() => void readCode()}
            >
              Scan a barcode to jump to its game
            </Button>
          )}
          <Text size="xs" c="dimmed" ta="center">
            {error
              ? isWide
                ? 'Turn the phone sideways for this one. After each photo, the next one is up.'
                : 'After each photo, the next one is up.'
              : boxed
                ? 'Keep the phone upright and fit the open case in the box.'
                : 'One tap takes the photo and moves to the next.'}
          </Text>
          <Group gap={6} justify="center">
            {slots.map((s) => (
              <Badge
                key={s}
                component="button"
                type="button"
                variant={s === slot ? 'filled' : 'light'}
                color={taken(s) ? 'green' : 'gray'}
                leftSection={taken(s) ? <IconCheck size={12} aria-hidden /> : undefined}
                style={{ cursor: 'pointer', textTransform: 'none' }}
                aria-pressed={s === slot}
                onClick={() => setSlot(s)}
              >
                {s}
              </Badge>
            ))}
          </Group>
          {footer}
          <Button variant="default" onClick={onClose}>
            Done
          </Button>
      </Stack>
    </Modal>
  );
}
