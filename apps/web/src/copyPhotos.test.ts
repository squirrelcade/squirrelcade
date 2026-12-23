import type { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ api: vi.fn(), keepPhoto: vi.fn(), keptPhotos: vi.fn(), removeKeptPhoto: vi.fn(), notifyError: vi.fn() }));
vi.mock('./api', () => ({ api: mocks.api, ApiError: class extends Error {} }));
vi.mock('./hooks', () => ({ notifyError: mocks.notifyError, notifySuccess: vi.fn() }));
vi.mock('./CopyDetails', () => ({ TOUCHED: ['game'], shrinkPhoto: (file: File) => Promise.resolve(file) }));
vi.mock('./keptPhotos', () => ({ keepPhoto: mocks.keepPhoto, keptPhotos: mocks.keptPhotos, removeKeptPhoto: mocks.removeKeptPhoto }));

import { addPhoto, createQueue, sendKeptPhotos } from './copyPhotos';

const shot = (name: string) => ({
  key: 'copy-1',
  slot: 'Front',
  file: new File([name], `${name}.jpg`, { type: 'image/jpeg' }),
  game: 'Made-up Quest (SNES)',
  maxSide: 1600,
  sideways: false,
});
const newQueue = () => createQueue({ invalidateQueries: () => Promise.resolve() } as unknown as QueryClient);
const keptAt = (i: number) => (mocks.keepPhoto.mock.calls[i]![0] as { takenAt: number }).takenAt;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.keepPhoto.mockResolvedValue(true);
  mocks.removeKeptPhoto.mockResolvedValue(undefined);
});

describe('addPhoto', () => {
  it('keeps the photo with all that sending it needs, and removes it only once it is saved', async () => {
    let saved = () => {};
    mocks.api.mockReturnValue(new Promise<void>((resolve) => (saved = resolve)));
    const { file, ...rest } = shot('a');
    addPhoto(newQueue(), { ...rest, file });
    expect(mocks.keepPhoto).toHaveBeenCalledExactlyOnceWith({ ...rest, photo: file, takenAt: expect.any(Number) });
    await vi.waitFor(() => expect(mocks.api).toHaveBeenCalled());
    expect(mocks.removeKeptPhoto).not.toHaveBeenCalled();
    saved();
    await vi.waitFor(() => expect(mocks.removeKeptPhoto).toHaveBeenCalledTimes(1));
    expect(mocks.removeKeptPhoto.mock.calls[0]![0]).toMatchObject({ key: 'copy-1', slot: 'Front', takenAt: keptAt(0) });
  });

  it("leaves a photo that couldn't be saved where it is kept", async () => {
    vi.useFakeTimers();
    try {
      mocks.api.mockRejectedValue(new Error('offline'));
      const queue = newQueue();
      addPhoto(queue, shot('a'));
      await vi.runAllTimersAsync();
      expect(queue.status().failed).toBe(1);
      expect(mocks.notifyError).toHaveBeenCalledTimes(1);
      expect(mocks.removeKeptPhoto).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("still saves a photo that couldn't be kept", async () => {
    mocks.keepPhoto.mockResolvedValue(false);
    mocks.api.mockResolvedValue(undefined);
    const queue = newQueue();
    addPhoto(queue, shot('a'));
    await vi.waitFor(() => expect(queue.status().pending).toBe(0));
    expect(mocks.api).toHaveBeenCalledTimes(1);
    expect(queue.status().failed).toBe(0);
  });

  it('gives a retake a later time, even within the same millisecond or after the clock went back', () => {
    mocks.api.mockResolvedValue(undefined);
    const now = vi.spyOn(Date, 'now').mockReturnValue(5_000_000_000_000);
    try {
      const queue = newQueue();
      addPhoto(queue, shot('a'));
      addPhoto(queue, shot('b'));
      now.mockReturnValue(4_000_000_000_000);
      addPhoto(queue, shot('c'));
      expect(keptAt(1)).toBeGreaterThan(keptAt(0));
      expect(keptAt(2)).toBeGreaterThan(keptAt(1));
    } finally {
      now.mockRestore();
    }
  });
});

describe('sendKeptPhotos', () => {
  it('sends the photos left from an earlier visit, except where a newer one was taken since', async () => {
    const left = (slot: string, takenAt: number) => {
      const { file, ...rest } = shot(`old ${slot}`);
      return { ...rest, slot, takenAt, photo: new Blob([file], { type: 'image/jpeg' }) };
    };
    mocks.keptPhotos.mockResolvedValue([left('Front', 1000), left('Back', 2000)]);
    mocks.api.mockResolvedValue(undefined);
    const queue = newQueue();
    addPhoto(queue, shot('new'));
    await sendKeptPhotos(queue);
    await vi.waitFor(() => expect(mocks.removeKeptPhoto).toHaveBeenCalledTimes(2));

    const sent = mocks.api.mock.calls.map((call) => (call[1] as { body: FormData }).body);
    expect(sent.map((form) => form.get('slot'))).toEqual(['Front', 'Back']);
    expect(await Promise.all(sent.map((form) => (form.get('file') as File).text()))).toEqual(['new', 'old Back']);
    // Not kept a second time, and taken off under the time it was kept with.
    expect(mocks.keepPhoto).toHaveBeenCalledTimes(1);
    expect(mocks.removeKeptPhoto.mock.calls[1]![0]).toMatchObject({ key: 'copy-1', slot: 'Back', takenAt: 2000 });
  });
});
