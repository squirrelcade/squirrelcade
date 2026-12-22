import { describe, expect, it } from 'vitest';
import {
  nextUpload,
  queueUpload,
  retryUploads,
  uploadCounts,
  uploadDone,
  uploadFailed,
  uploadSending,
  type Upload,
} from './uploadQueue.js';

const three = (): Upload<string>[] => {
  let q: Upload<string>[] = [];
  q = queueUpload(q, 'a|front', 'A');
  q = queueUpload(q, 'a|back', 'B');
  q = queueUpload(q, 'b|front', 'C');
  return q;
};

describe('the uploads waiting while photos are taken', () => {
  it('sends them one at a time, in the order they were taken', () => {
    let q = three();
    expect(nextUpload(q)?.data).toBe('A');
    q = uploadSending(q, 1);
    expect(nextUpload(q)).toBeNull();
    q = uploadDone(q, 1);
    expect(nextUpload(q)?.data).toBe('B');
    expect(uploadCounts(q)).toEqual({ pending: 2, failed: 0 });
  });

  it('keeps a failed one, carries on past it, and sends it again when asked', () => {
    let q = uploadSending(three(), 1);
    q = uploadFailed(q, 1);
    expect(uploadCounts(q)).toEqual({ pending: 2, failed: 1 });
    expect(nextUpload(q)?.data).toBe('B');
    q = uploadDone(uploadSending(q, 2), 2);
    q = uploadDone(uploadSending(q, 3), 3);
    expect(nextUpload(q)).toBeNull();
    expect(uploadCounts(q)).toEqual({ pending: 0, failed: 1 });
    q = retryUploads(q);
    expect(uploadCounts(q)).toEqual({ pending: 1, failed: 0 });
    expect(nextUpload(q)?.data).toBe('A');
  });

  it('replaces a waiting or failed photo that was taken again', () => {
    let q = uploadFailed(three(), 2);
    q = queueUpload(q, 'a|back', 'B2');
    q = queueUpload(q, 'b|front', 'C2');
    expect(q.map((u) => u.data)).toEqual(['A', 'B2', 'C2']);
    expect(uploadCounts(q)).toEqual({ pending: 3, failed: 0 });
  });

  it('sends a photo taken again after the one already being sent, so the later one is kept', () => {
    let q = uploadSending(three(), 1);
    q = queueUpload(q, 'a|front', 'A2');
    expect(q.map((u) => u.data)).toEqual(['A', 'B', 'C', 'A2']);
    q = uploadDone(q, 1);
    expect(q.map((u) => u.data)).toEqual(['B', 'C', 'A2']);
  });

  it('never gives two uploads the same number', () => {
    let q = uploadDone(three(), 3);
    q = queueUpload(q, 'c|front', 'D');
    expect(new Set(q.map((u) => u.n)).size).toBe(q.length);
  });
});
