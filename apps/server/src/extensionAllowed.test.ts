import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEAL_CHECK_CALLS } from './access.js';

type Self = { DEAL_CHECK_CALLS: [string, RegExp][]; allowedCall: (server: string, url: unknown, method?: string) => URL | null };
const ext = {} as Self;
new Function('self', readFileSync(new URL('../../../extension/allowed.js', import.meta.url), 'utf8'))(ext);

describe("the extension's allowed calls", () => {
  it('are the same list the server holds the Deal check key to', () => {
    const plain = (calls: [string, RegExp][]) => calls.map(([methods, path]) => `${methods} ${path.source}`);
    expect(plain(ext.DEAL_CHECK_CALLS)).toEqual(plain(DEAL_CHECK_CALLS));
  });

  it('go to the server, under its own path', () => {
    expect(ext.allowedCall('http://home.test:7575', '/api/v1/game?title=Ico')?.href).toBe('http://home.test:7575/api/v1/game?title=Ico');
    expect(ext.allowedCall('https://home.test/games', '/api/v1/deal-check', 'POST')?.href).toBe('https://home.test/games/api/v1/deal-check');
  });

  it('refuse everything else, however it is written', () => {
    for (const url of ['/api/v1/auth/apikey', '/api/v1/game/../auth/apikey', '/api/v1/photos/%2e%2e/users', '/api/v1/../../x', '//elsewhere.test/api/v1/game', 'https://elsewhere.test/api/v1/game', null]) {
      expect(ext.allowedCall('http://home.test', url)).toBeNull();
    }
    expect(ext.allowedCall('http://home.test', '/api/v1/settings', 'PUT')).toBeNull();
  });
});
