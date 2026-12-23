import { describe, expect, it } from 'vitest';
import { cameraOnce } from './cameraOnce';

const at = (key: string, slot?: string, more: { ready?: boolean; taken?: boolean } = {}) => ({ key, slot, ready: true, taken: false, ...more });

describe('cameraOnce', () => {
  it('opens at the first photo step, and only once for a copy', () => {
    const next = cameraOnce();
    expect(next(at('a'))).toBeNull();
    expect(next(at('a', 'Box front'))).toBe('Box front');
    expect(next(at('a', 'Box front'))).toBeNull();
    expect(next(at('a'))).toBeNull();
    expect(next(at('a', 'Box back'))).toBeNull();
  });

  it('opens again for the next copy, but not on the step the last one left behind', () => {
    const next = cameraOnce();
    next(at('a'));
    next(at('a', 'Box front'));
    expect(next(at('b', 'Inside'))).toBeNull();
    expect(next(at('b'))).toBeNull();
    expect(next(at('b', 'Box front'))).toBe('Box front');
  });

  it('stays shut where the camera is off or there is no copy, and passes over a photo already taken', () => {
    const next = cameraOnce();
    expect(next(at('', 'Box front'))).toBeNull();
    next(at('a'));
    expect(next(at('a', 'Box front', { ready: false }))).toBeNull();
    expect(next(at('a', 'Box front', { taken: true }))).toBeNull();
    expect(next(at('a', 'Box back'))).toBe('Box back');
  });
});
