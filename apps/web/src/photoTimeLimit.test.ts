import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api';
import { uploadLimitMs, withTimeLimit, worthAnotherTry } from './photoTimeLimit';

afterEach(() => vi.useRealTimers());

/** An upload that never answers, and ends only when it's stopped, as fetch does. */
const hangs = (signal: AbortSignal) =>
  new Promise<never>((_resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))));

describe('uploadLimitMs', () => {
  it('gives a bigger photo more time', () => {
    expect(uploadLimitMs(0)).toBe(20_000);
    expect(uploadLimitMs(500_000)).toBe(40_000);
    expect(uploadLimitMs(1_000_000)).toBe(60_000);
  });
});

describe('withTimeLimit', () => {
  it('stops an upload that hangs, at the limit and not before', async () => {
    vi.useFakeTimers();
    const ended = vi.fn();
    const upload = withTimeLimit(1000, hangs).catch(ended);
    await vi.advanceTimersByTimeAsync(999);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await upload;
    expect(ended).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('too long') }));
  });

  it('passes on the answer or the error of one that ends in time, and leaves no timer', async () => {
    vi.useFakeTimers();
    await expect(withTimeLimit(1000, async () => 'ok')).resolves.toBe('ok');
    await expect(withTimeLimit(1000, () => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('worthAnotherTry', () => {
  it('is for a lost connection or trouble on the server, not for a photo it turned down', () => {
    expect(worthAnotherTry(new TypeError('Failed to fetch'))).toBe(true);
    expect(worthAnotherTry(new ApiError(502, 'x', 'x'))).toBe(true);
    expect(worthAnotherTry(new ApiError(400, 'x', 'x'))).toBe(false);
    expect(worthAnotherTry(new ApiError(413, 'x', 'x'))).toBe(false);
  });
});
