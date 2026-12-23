import type { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ api: vi.fn(), keepPhoto: vi.fn(), keptPhotos: vi.fn(), removeKeptPhoto: vi.fn(), removeCopyPhotos: vi.fn(), clearKeptPhotos: vi.fn(), notifyError: vi.fn() }));
vi.mock('./api', () => ({ api: mocks.api, ApiError: class extends Error {} }));
vi.mock('./hooks', () => ({ notifyError: mocks.notifyError, notifySuccess: vi.fn() }));
vi.mock('./CopyDetails', () => ({ TOUCHED: ['game'], shrinkPhoto: (file: File) => Promise.resolve(file) }));
vi.mock('./keptPhotos', () => ({ keepPhoto: mocks.keepPhoto, keptPhotos: mocks.keptPhotos, removeKeptPhoto: mocks.removeKeptPhoto, removeCopyPhotos: mocks.removeCopyPhotos, clearKeptPhotos: mocks.clearKeptPhotos }));

import { addPhoto, createQueue, dropCopyPhotos, sendKeptPhotos, signingOut } from './copyPhotos';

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
  const left = (slot: string, takenAt: number) => {
    const { file, ...rest } = shot(`old ${slot}`);
    return { ...rest, slot, takenAt, photo: new Blob([file], { type: 'image/jpeg' }) };
  };
  /** The server: what it says about the copy, and any photo is saved. */
  const serve = (copy: () => unknown) =>
    mocks.api.mockImplementation((path: string) => new Promise((resolve) => resolve(path.startsWith('/copy?') ? copy() : undefined)));
  const uploads = () => mocks.api.mock.calls.filter(([path]) => path === '/photos').map((call) => (call[1] as { body: FormData }).body);
  const settled = (queue: ReturnType<typeof newQueue>) => vi.waitFor(() => expect(queue.status().pending).toBe(0));

  it('sends the photos left from an earlier visit, except where a newer one was taken since', async () => {
    mocks.keptPhotos.mockResolvedValue([left('Front', 1000), left('Back', 2000)]);
    serve(() => ({ owned: true, photos: [] }));
    const queue = newQueue();
    addPhoto(queue, shot('new'));
    await sendKeptPhotos(queue);
    await vi.waitFor(() => expect(mocks.removeKeptPhoto).toHaveBeenCalledTimes(2));

    expect(uploads().map((form) => form.get('slot'))).toEqual(['Front', 'Back']);
    expect(await Promise.all(uploads().map((form) => (form.get('file') as File).text()))).toEqual(['new', 'old Back']);
    // Not kept a second time, and taken off under the time it was kept with.
    expect(mocks.keepPhoto).toHaveBeenCalledTimes(1);
    expect(mocks.removeKeptPhoto.mock.calls[1]![0]).toMatchObject({ key: 'copy-1', slot: 'Back', takenAt: 2000 });
  });

  it('asks about the copy only for photos left over, by its whole key', async () => {
    mocks.keptPhotos.mockResolvedValue([{ ...left('Back', 1000), key: 'a&b #1' }]);
    serve(() => ({ owned: true, photos: [] }));
    const queue = newQueue();
    addPhoto(queue, shot('new'));
    await sendKeptPhotos(queue);
    await settled(queue);
    expect(mocks.api.mock.calls.map(([path]) => path as string)).toEqual(['/photos', '/copy?key=a%26b%20%231', '/photos']);
  });

  it("doesn't send one whose slot has a photo by now, and leaves it kept", async () => {
    mocks.keptPhotos.mockResolvedValue([left('Front', 1000), left('Back', 2000)]);
    serve(() => ({ owned: true, photos: [{ slot: 'Front' }] }));
    const queue = newQueue();
    await sendKeptPhotos(queue);
    await settled(queue);
    expect(uploads().map((form) => form.get('slot'))).toEqual(['Back']);
    expect(mocks.removeKeptPhoto.mock.calls.map(([photo]) => (photo as { slot: string }).slot)).toEqual(['Back']);
    expect(queue.status().failed).toBe(0);
  });

  it('drops one whose copy is gone', async () => {
    mocks.keptPhotos.mockResolvedValue([left('Front', 1000)]);
    serve(() => ({ owned: false, photos: [] }));
    const queue = newQueue();
    await sendKeptPhotos(queue);
    await settled(queue);
    expect(uploads()).toEqual([]);
    expect(mocks.removeKeptPhoto).toHaveBeenCalledTimes(1);
    expect(mocks.notifyError).not.toHaveBeenCalled();
  });

  it("doesn't take a server that doesn't say for a copy that's gone", async () => {
    mocks.keptPhotos.mockResolvedValue([left('Front', 1000)]);
    serve(() => ({ photos: [] }));
    const queue = newQueue();
    await sendKeptPhotos(queue);
    await settled(queue);
    expect(uploads()).toHaveLength(1);
  });

  it('shows one as failed when the check fails, drops nothing, and sends it on a retry', async () => {
    vi.useFakeTimers();
    try {
      let online = false;
      mocks.keptPhotos.mockResolvedValue([left('Front', 1000)]);
      serve(() => {
        if (!online) throw new Error('offline');
        return { owned: true, photos: [] };
      });
      const queue = newQueue();
      await sendKeptPhotos(queue);
      await vi.runAllTimersAsync();
      expect(queue.status().failed).toBe(1);
      expect(mocks.notifyError).toHaveBeenCalledTimes(1);
      expect(uploads()).toEqual([]);
      expect(mocks.removeKeptPhoto).not.toHaveBeenCalled();

      online = true;
      queue.retry();
      await vi.runAllTimersAsync();
      expect(queue.status().failed).toBe(0);
      expect(uploads()).toHaveLength(1);
      expect(mocks.removeKeptPhoto).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('signingOut', () => {
  const confirm = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('window', { confirm });
    return () => vi.unstubAllGlobals();
  });

  it("doesn't ask when every photo is saved", async () => {
    mocks.api.mockResolvedValue({});
    const queue = newQueue();
    expect(signingOut(queue).mayLeave()).toBe(true);
    addPhoto(queue, shot('a'));
    await vi.waitFor(() => expect(queue.status().pending).toBe(0));
    expect(signingOut(queue).mayLeave()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('asks while photos wait, and lets go of them only when told to', async () => {
    mocks.api.mockReturnValue(new Promise(() => {}));
    const queue = newQueue();
    addPhoto(queue, shot('a'));
    addPhoto(queue, { ...shot('b'), slot: 'Back' });
    confirm.mockReturnValueOnce(false).mockReturnValueOnce(true);
    expect(signingOut(queue).mayLeave()).toBe(false);
    expect(signingOut(queue).mayLeave()).toBe(true);
    expect(confirm).toHaveBeenLastCalledWith("2 photos aren't saved yet. Sign out and lose them?");
    expect(queue.status().pending).toBe(2);

    await signingOut(queue).drop();
    expect(queue.status()).toMatchObject({ pending: 0, failed: 0 });
    expect(mocks.clearKeptPhotos).toHaveBeenCalledTimes(1);
  });
});

describe('dropCopyPhotos', () => {
  it("lets go of the removed copy's photos only", async () => {
    mocks.api.mockReturnValue(new Promise(() => {}));
    const queue = newQueue();
    addPhoto(queue, shot('a'));
    addPhoto(queue, { ...shot('b'), slot: 'Back' });
    addPhoto(queue, { ...shot('c'), key: 'copy-2' });
    expect(queue.status().pending).toBe(3);
    await dropCopyPhotos(queue, 'copy-1');
    expect(queue.status()).toMatchObject({ pending: 1, failed: 0 });
    expect(mocks.removeCopyPhotos).toHaveBeenCalledWith('copy-1');
  });
});
