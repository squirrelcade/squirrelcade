import { describe, expect, it, vi } from 'vitest';
import { createPhotoUploads } from './photoUploads';

/** Uploads that finish only when the test says so. */
function setup(again?: (error: unknown) => boolean) {
  const sent: { data: string; id: string; ok: () => void; fail: () => void }[] = [];
  const onFailed = vi.fn();
  const onDone = vi.fn();
  const onSettled = vi.fn();
  const uploads = createPhotoUploads<string>({
    send: (data, id) =>
      new Promise<void>((resolve, reject) => {
        sent.push({ data, id, ok: resolve, fail: () => reject(new Error('offline')) });
      }),
    again,
    onFailed,
    onDone,
    onSettled,
  });
  const finish = async (i: number, how: 'ok' | 'fail' = 'ok') => {
    sent[i]![how]();
    await new Promise((r) => setTimeout(r, 0));
  };
  const states = () => Object.fromEntries(uploads.status().states);
  return { uploads, sent, finish, states, onFailed, onDone, onSettled };
}

describe('createPhotoUploads', () => {
  it('takes five photos at once, saves them in order one at a time, and reports once', async () => {
    const { uploads, sent, finish, states, onSettled } = setup();
    const ids = ['front', 'back', 'spine', 'inside', 'disc'];
    for (const id of ids) uploads.add(id, `${id}.jpg`);
    expect(states()).toEqual({
      front: 'sending',
      back: 'waiting',
      spine: 'waiting',
      inside: 'waiting',
      disc: 'waiting',
    });
    for (let i = 0; i < 5; i++) {
      expect(sent).toHaveLength(i + 1);
      expect(onSettled).not.toHaveBeenCalled();
      await finish(i);
    }
    expect(sent.map((s) => s.data)).toEqual(ids.map((id) => `${id}.jpg`));
    expect(Object.values(states())).toEqual(Array(5).fill('saved'));
    expect(uploads.status()).toMatchObject({ pending: 0, failed: 0 });
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('keeps a failed photo, saves the rest, and saves it on a retry', async () => {
    const { uploads, sent, finish, states, onFailed, onSettled } = setup();
    uploads.add('front', 'a');
    uploads.add('back', 'b');
    await finish(0, 'fail');
    expect(onFailed).toHaveBeenCalledWith(expect.any(Error), 'a');
    await finish(1);
    expect(states()).toEqual({ front: 'failed', back: 'saved' });
    expect(uploads.status()).toMatchObject({ pending: 0, failed: 1 });
    expect(onSettled).toHaveBeenCalledTimes(1);

    uploads.retry();
    expect(sent[2]).toMatchObject({ id: 'front', data: 'a' });
    await finish(2);
    expect(states()).toEqual({ front: 'saved', back: 'saved' });
    expect(onSettled).toHaveBeenCalledTimes(2);
  });

  it('sends a failed photo once more by itself, still as sending, before it counts as failed', async () => {
    const { uploads, sent, finish, states, onFailed } = setup(() => true);
    uploads.add('front', 'a');
    uploads.add('back', 'b');
    await finish(0, 'fail');
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ id: 'front', data: 'a' });
    expect(states()).toEqual({ front: 'sending', back: 'waiting' });
    expect(onFailed).not.toHaveBeenCalled();
    await finish(1);
    expect(states()).toEqual({ front: 'saved', back: 'sending' });

    await finish(2, 'fail');
    await vi.waitFor(() => expect(sent).toHaveLength(4));
    await finish(3, 'fail');
    expect(states()).toEqual({ front: 'saved', back: 'failed' });
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(4);
  });

  it('has no second try when it would not help, or when the photo was taken again', async () => {
    const refused = setup(() => false);
    refused.uploads.add('front', 'a');
    await refused.finish(0, 'fail');
    expect(refused.states()).toEqual({ front: 'failed' });

    const { uploads, sent, finish, states, onFailed } = setup(() => true);
    uploads.add('front', 'old');
    uploads.add('front', 'new');
    await finish(0, 'fail');
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ data: 'new' });
    await finish(1);
    expect(states()).toEqual({ front: 'saved' });
    expect(onFailed).not.toHaveBeenCalled();
  });

  it('has nothing to reload when every photo failed', async () => {
    const { uploads, finish, onSettled } = setup();
    uploads.add('front', 'a');
    await finish(0, 'fail');
    expect(onSettled).not.toHaveBeenCalled();
  });

  it('sends only the later photo when one still waiting is taken again', async () => {
    const { uploads, sent, finish } = setup();
    uploads.add('front', 'a');
    uploads.add('back', 'old');
    uploads.add('back', 'new');
    await finish(0);
    await finish(1);
    expect(sent.map((s) => s.data)).toEqual(['a', 'new']);
  });

  it('never lets a failed earlier photo replace the later one', async () => {
    const { uploads, sent, finish, states, onFailed } = setup();
    uploads.add('front', 'old');
    uploads.add('front', 'new');
    await finish(0, 'fail');
    expect(onFailed).not.toHaveBeenCalled();
    await finish(1);
    uploads.retry();
    expect(sent.map((s) => s.data)).toEqual(['old', 'new']);
    expect(states()).toEqual({ front: 'saved' });
  });

  it('shows a saved photo as waiting again when it is retaken', async () => {
    const { uploads, finish, states } = setup();
    uploads.add('front', 'a');
    await finish(0);
    uploads.add('back', 'b');
    uploads.add('front', 'c');
    expect(states()).toEqual({ front: 'waiting', back: 'sending' });
  });

  it('gives up only the failed photos', async () => {
    const { uploads, finish, states } = setup();
    uploads.add('front', 'a');
    uploads.add('back', 'b');
    await finish(0, 'fail');
    uploads.dropFailed();
    expect(states()).toEqual({ back: 'sending' });
    expect(uploads.status()).toMatchObject({ pending: 1, failed: 0 });
  });

  it('tells its listeners of each change, and keeps the same status in between', async () => {
    const { uploads, finish } = setup();
    const listener = vi.fn();
    const stop = uploads.subscribe(listener);
    uploads.add('front', 'a');
    expect(listener).toHaveBeenCalled();
    expect(uploads.status()).toBe(uploads.status());
    stop();
    listener.mockClear();
    await finish(0);
    expect(listener).not.toHaveBeenCalled();
  });

  it('forgets the saved photos once the page shows them, and keeps the rest', async () => {
    const { uploads, finish, states } = setup();
    uploads.add('front', 'a');
    uploads.add('back', 'b');
    await finish(0);
    uploads.forgetSaved();
    expect(states()).toEqual({ back: 'sending' });
    await finish(1, 'fail');
    uploads.forgetSaved();
    expect(states()).toEqual({ back: 'failed' });
  });

  it('hands over the photos that failed, in the order taken, until they are tried again', async () => {
    const { uploads, finish, onFailed } = setup();
    for (const id of ['front', 'back', 'disc']) uploads.add(id, `${id}.jpg`);
    await finish(0, 'fail');
    await finish(1);
    await finish(2, 'fail');
    expect(uploads.status().failures).toEqual(['front.jpg', 'disc.jpg']);
    expect(onFailed.mock.calls.map((c) => c[1])).toEqual(['front.jpg', 'disc.jpg']);
    uploads.retry();
    expect(uploads.status().failures).toEqual([]);
  });

  it("says which photos aren't needed any more: saved, or given up, but not one that just failed", async () => {
    const { uploads, finish, onDone } = setup();
    uploads.add('front', 'a');
    uploads.add('back', 'b');
    uploads.add('spine', 'c');
    await finish(0);
    expect(onDone.mock.calls).toEqual([['a']]);
    await finish(1, 'fail');
    expect(onDone).toHaveBeenCalledTimes(1);
    uploads.dropFailed();
    expect(onDone.mock.calls).toEqual([['a'], ['b']]);
    await finish(2);
    expect(onDone.mock.calls).toEqual([['a'], ['b'], ['c']]);
  });

  it("doesn't need a failed photo any more once it was taken again", async () => {
    const { uploads, finish, onDone, onFailed } = setup();
    uploads.add('front', 'a');
    uploads.add('front', 'b');
    await finish(0, 'fail');
    expect(onDone.mock.calls).toEqual([['a']]);
    expect(onFailed).not.toHaveBeenCalled();
    await finish(1);
    expect(onDone.mock.calls).toEqual([['a'], ['b']]);
  });

  it('gives up the photos picked, also the one being sent, whatever comes of it', async () => {
    for (const how of ['ok', 'fail'] as const) {
      const { uploads, sent, finish, onDone, onFailed } = setup();
      for (const id of ['front', 'back', 'disc']) uploads.add(id, id);
      uploads.drop((data) => data !== 'disc');
      expect(onDone.mock.calls).toEqual([['front'], ['back']]);
      expect(uploads.status()).toMatchObject({ pending: 1, failed: 0 });
      await finish(0, how);
      expect(onDone).toHaveBeenCalledTimes(2);
      expect(onFailed).not.toHaveBeenCalled();
      expect(uploads.status().states.has('front')).toBe(false);
      expect(sent).toHaveLength(2);
    }
  });

  it("doesn't mistake a photo taken after giving all up for the one that was being sent", async () => {
    const { uploads, finish, onDone, onFailed } = setup();
    uploads.add('front', 'a');
    uploads.drop(() => true);
    uploads.add('front', 'b');
    await finish(0, 'fail');
    expect(onFailed).not.toHaveBeenCalled();
    expect(uploads.status().pending).toBe(1);
    await finish(1);
    expect(onDone.mock.calls).toEqual([['a'], ['b']]);
  });
});
