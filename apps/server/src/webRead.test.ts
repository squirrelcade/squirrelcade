import { describe, expect, it } from 'vitest';
import { fetchLink } from './friendLive.js';
import { isHomeAddress, readCapped } from './webRead.js';

describe('reading what a web address gives', () => {
  it('stops reading past the limit', async () => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(c) {
        sent++;
        c.enqueue(new Uint8Array(1000));
      },
    });
    expect(await readCapped(new Response(endless), 5000)).toBeNull();
    expect(sent).toBeLessThan(20);
    expect((await readCapped(new Response('hello'), 5))?.toString()).toBe('hello');
    expect((await readCapped(new Response(null), 5))?.length).toBe(0);
  });

  it('knows a home network address from one on the internet', () => {
    for (const h of ['localhost', '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.0.1', '169.254.1.1', '0.0.0.0', '[::1]', '[fd00::1]', '[fe80::1]', '[::ffff:192.168.0.1]', 'router', 'box.local', 'nas.lan']) {
      expect(isHomeAddress(new URL(`http://${h}/`).hostname), h).toBe(true);
    }
    for (const h of ['example.com', '8.8.8.8', '172.32.0.1', '[2606:4700::1111]', 'fd.example.com']) {
      expect(isHomeAddress(new URL(`http://${h}/`).hostname), h).toBe(false);
    }
  });
});

describe("a friend's link that's sent on", () => {
  const sentOn = (to: string) => {
    const asked: string[] = [];
    const fetchFn = async (url: string) => {
      asked.push(url);
      return asked.length === 1 ? new Response(null, { status: 302, headers: { location: to } }) : new Response('{"ok":1}');
    };
    return { asked, fetchFn };
  };

  it('is followed on the internet', async () => {
    const { asked, fetchFn } = sentOn('/there.json');
    expect(await fetchLink('https://files.example.com/a.json', fetchFn)).toBe('{"ok":1}');
    expect(asked).toEqual(['https://files.example.com/a.json', 'https://files.example.com/there.json']);
  });

  it('is never followed into the home network', async () => {
    for (const to of ['http://192.168.0.1/', 'http://localhost:8080/api', 'http://[::1]/', 'file:///etc/passwd']) {
      const { asked, fetchFn } = sentOn(to);
      await expect(fetchLink('https://files.example.com/a.json', fetchFn)).rejects.toThrow(/leads to/);
      expect(asked).toHaveLength(1);
    }
  });

  it('gives up on a link that goes round in circles', async () => {
    const round = async () => new Response(null, { status: 302, headers: { location: 'https://files.example.com/a.json' } });
    await expect(fetchLink('https://files.example.com/a.json', round)).rejects.toThrow(/too many times/);
  });
});
