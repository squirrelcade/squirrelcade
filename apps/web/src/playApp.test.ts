import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAppleTouch, PLAY_APP_WAIT, playAppLink, showsPlayApp, watchForApp } from './playApp';

describe('the link to Squirrelcade Plays', () => {
  it('names the console and the title', () => {
    expect(playAppLink({ platformKey: 'super-nintendo', title: 'Chrono Trigger' })).toBe('squirrelcade-play://game/super-nintendo/Chrono%20Trigger');
    expect(playAppLink({ platformKey: 'playstation-2', title: '.hack//Infection' })).toBe('squirrelcade-play://game/playstation-2/.hack%2F%2FInfection');
  });

  it('gives back any title as it was, in two parts', () => {
    for (const title of ['Fate/Extra', 'Where in the World Is Carmen Sandiego?', 'Pokémon Émeraude', '#killallzombies', 'Ratchet & Clank: Up Your Arsenal', '100% Orange Juice', 'A%2FB', 'ゼルダの伝説', 'What? #1 + "2" = 3/4 & 5%']) {
      const url = new URL(playAppLink({ platformKey: 'nintendo-switch', title }));
      expect([url.host, url.search, url.hash]).toEqual(['game', '', '']);
      expect(url.pathname.split('/').map(decodeURIComponent)).toEqual(['', 'nintendo-switch', title]);
    }
  });
});

describe('who gets the button', () => {
  it('is the owner, on a game with a ROM, once it is turned on', () => {
    expect(showsPlayApp(true, { inRomm: true }, true)).toBe(true);
    expect(showsPlayApp(true, { inRomm: false }, true)).toBe(false);
    expect(showsPlayApp(false, { inRomm: true }, true)).toBe(false);
    expect(showsPlayApp(true, { inRomm: true }, false)).toBe(false);
  });
});

describe('an iPhone or iPad', () => {
  it('is told from a computer, an iPad that says it is a Mac too', () => {
    expect(isAppleTouch({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' })).toBe(true);
    expect(isAppleTouch({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 })).toBe(true);
    expect(isAppleTouch({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 })).toBe(false);
    expect(isAppleTouch({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 10 })).toBe(false);
  });
});

describe('waiting for the app', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const page = () => {
    const document = new EventTarget();
    return Object.assign(new EventTarget(), { document, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (t: ReturnType<typeof setTimeout>) => clearTimeout(t) }) as unknown as Window;
  };

  it('says so once when nothing comes up', () => {
    const missing = vi.fn();
    watchForApp(missing, page());
    vi.advanceTimersByTime(PLAY_APP_WAIT - 1);
    expect(missing).not.toHaveBeenCalled();
    vi.advanceTimersByTime(PLAY_APP_WAIT * 3);
    expect(missing).toHaveBeenCalledTimes(1);
  });

  it('says nothing when the page loses the focus or is hidden', () => {
    for (const leave of [(w: Window) => w.dispatchEvent(new Event('blur')), (w: Window) => w.document.dispatchEvent(new Event('visibilitychange'))]) {
      const missing = vi.fn();
      const w = page();
      watchForApp(missing, w);
      leave(w);
      vi.advanceTimersByTime(PLAY_APP_WAIT * 2);
      expect(missing).not.toHaveBeenCalled();
    }
  });
});
