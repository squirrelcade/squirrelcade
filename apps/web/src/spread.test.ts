import { describe, expect, it } from 'vitest';
import { clampPage, pageBefore, spreadAt } from './spread';

describe('the reader’s pages', () => {
  it('shows one page at a time on a narrow screen', () => {
    expect(spreadAt(3, 10, false)).toEqual({ left: 3, shown: [3] });
    expect(pageBefore(3, false)).toBe(2);
  });
  it('shows the cover alone, then two side by side', () => {
    expect(spreadAt(1, 10, true)).toEqual({ left: 1, shown: [1] });
    expect(spreadAt(2, 10, true)).toEqual({ left: 2, shown: [2, 3] });
    expect(spreadAt(5, 10, true)).toEqual({ left: 4, shown: [4, 5] });
  });
  it('shows a last page without a partner alone', () => {
    expect(spreadAt(10, 10, true)).toEqual({ left: 10, shown: [10] });
  });
  it('turns back a spread, or to the cover', () => {
    expect(pageBefore(4, true)).toBe(2);
    expect(pageBefore(2, true)).toBe(1);
  });
  it('keeps a typed page inside the scan', () => {
    expect(clampPage(0, 10)).toBe(1);
    expect(clampPage(99, 10)).toBe(10);
    expect(clampPage(3, 0)).toBe(1);
  });
});
