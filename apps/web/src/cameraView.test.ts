import { describe, expect, it } from 'vitest';
import { isDiscSlot, setCameraView, wideZoom, type ViewTrack } from './cameraView';

function fakeTrack(zoom: number | undefined, min: number | undefined, refuse = false) {
  const asked: unknown[] = [];
  const track = {
    getSettings: () => ({ zoom }),
    getCapabilities: () => (min === undefined ? {} : { zoom: { min, max: 10 } }),
    applyConstraints: (c: { advanced: { zoom: number }[] }) => {
      asked.push(c.advanced[0]!.zoom);
      return refuse ? Promise.reject(new Error('no')) : Promise.resolve();
    },
  } as unknown as ViewTrack;
  return { track, asked };
}

describe('isDiscSlot', () => {
  it("knows the disc's photos by their names", () => {
    for (const slot of ['Disc', 'Disc front', 'Disc back', ' disc 2 ', 'Both discs']) expect(isDiscSlot(slot)).toBe(true);
    for (const slot of ['Front', 'Back', 'Inside', 'Cartridge front', 'Disk front', 'Discount sticker', '']) expect(isDiscSlot(slot)).toBe(false);
  });
});

describe('wideZoom', () => {
  it('is half the normal zoom, or the widest there is', () => {
    expect(wideZoom(1, 0.5)).toBe(0.5);
    expect(wideZoom(1, 0.6)).toBe(0.6);
    expect(wideZoom(2, 0.5)).toBe(1);
  });
  it('is nothing without a wider view', () => {
    expect(wideZoom(1, 1)).toBeNull();
    expect(wideZoom(undefined, 0.5)).toBeNull();
    expect(wideZoom(1, undefined)).toBeNull();
    expect(wideZoom(1, 0)).toBeNull();
  });
});

describe('setCameraView', () => {
  it('goes wide and back, asking only when the view changes', () => {
    const { track, asked } = fakeTrack(1, 0.5);
    for (const wide of [false, true, true, false, false, true]) setCameraView(track, wide);
    expect(asked).toEqual([0.5, 1, 0.5]);
  });
  it('leaves a camera without a wider zoom alone', () => {
    for (const [zoom, min] of [[1, 1], [undefined, undefined]] as const) {
      const { track, asked } = fakeTrack(zoom, min);
      setCameraView(track, true);
      setCameraView(track, false);
      expect(asked).toEqual([]);
    }
  });
  it('carries on when the browser has none of it, or refuses', async () => {
    expect(() => setCameraView({} as ViewTrack, true)).not.toThrow();
    const { track, asked } = fakeTrack(1, 0.5, true);
    setCameraView(track, true);
    await Promise.resolve();
    expect(asked).toEqual([0.5]);
  });
});
