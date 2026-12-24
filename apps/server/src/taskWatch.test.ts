import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pino from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from './db/index.js';
import { readEnv } from './env.js';
import { TaskRunner } from './tasks.js';

let dir = '';
let runner: TaskRunner | null = null;
let close: (() => void) | null = null;
afterEach(async () => {
  await runner?.stop(1_000);
  runner = null;
  close?.();
  close = null;
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function setUpRunner(watch: ConstructorParameters<typeof TaskRunner>[2]) {
  dir = mkdtempSync(join(tmpdir(), 'squirrelcade-watch-'));
  const { db } = openDatabase(dir, readEnv({ configDir: dir }).migrationsDir);
  close = () => db.$client.close();
  const lines: { msg: string; [k: string]: unknown }[] = [];
  const log = pino({ level: 'info' }, { write: (s: string) => void lines.push(JSON.parse(s)) });
  runner = new TaskRunner(db, log, watch);
  return { runner, lines };
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe('the task runner watches itself (2026-11-07: the server stopped answering and the log said nothing)', () => {
  it('logs each run starting and finishing, and a long one still running', async () => {
    const { runner, lines } = setUpRunner({ heartbeatMs: 40 });
    runner.register({
      name: 'slow',
      title: 'Slow work',
      description: 'Takes a while.',
      interval: () => null,
      run: async (_log, progress) => {
        progress('page 3 of 9');
        await wait(130);
        return 'all done';
      },
    });
    await runner.runNow('slow');
    const msgs = lines.map((l) => l.msg);
    expect(msgs[0]).toBe('Slow work: started (manual)');
    expect(msgs.some((m) => /^Slow work: still running after \d+ min \(page 3 of 9\)$/.test(m))).toBe(true);
    expect(msgs.at(-1)).toMatch(/^Slow work: done in \d+ ms \(all done\)$/);
    expect(lines.every((l) => l.context === 'task:slow')).toBe(true);
  });

  it('names the task that kept the server from answering anything', async () => {
    const { runner, lines } = setUpRunner({ checkMs: 20, busyMs: 100, reportMs: 0, heartbeatMs: 60_000 });
    runner.register({
      name: 'hog',
      title: 'Hogging work',
      description: 'Never gives way.',
      interval: () => null,
      run: async () => {
        const until = Date.now() + 300;
        while (Date.now() < until) {
          // The one thread busy: no request (health check included) can be answered meanwhile.
        }
        await wait(80);
        return null;
      },
    });
    runner.watchBusy();
    await runner.runNow('hog');
    await wait(60);
    const busy = lines.find((l) => l.context === 'tasks');
    expect(busy?.msg).toMatch(/^The server couldn't answer anything for \d+\.\d s: running at the time: Hogging work \(hog\)$/);
    expect(busy?.busyMs as number).toBeGreaterThanOrEqual(100);
    expect(busy?.tasks).toEqual(['hog']);
  });

  /** Holds the one thread, as a page that calculates in one go does. */
  const hold = (ms: number) => {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      // Nothing else gets a turn.
    }
  };

  it('names the slow request first, and a task only as running at the time', async () => {
    const { runner, lines } = setUpRunner({ checkMs: 20, busyMs: 100, reportMs: 0, heartbeatMs: 60_000 });
    runner.register({ name: 'polite', title: 'Polite work', description: 'Gives way.', interval: () => null, run: async () => void (await wait(400)) });
    runner.watchBusy();
    const run = runner.runNow('polite');
    await wait(50);
    hold(300);
    runner.requestTook('GET /api/v1/today', 300);
    await run;
    const busy = lines.find((l) => l.context === 'tasks');
    expect(busy?.msg).toMatch(/^The server couldn't answer anything for \d+\.\d s: slow request: GET \/api\/v1\/today \(0\.3 s\); running at the time: Polite work \(polite\)$/);
    expect(busy?.requests).toEqual(['GET /api/v1/today (0.3 s)']);
  });

  it('names a slow request when no task was running', async () => {
    const { runner, lines } = setUpRunner({ checkMs: 20, busyMs: 100, reportMs: 0 });
    runner.watchBusy();
    await wait(50);
    hold(300);
    runner.requestTook('GET /api/v1/stats', 300);
    await wait(60);
    expect(lines.find((l) => l.context === 'tasks')?.msg).toMatch(/ s: slow request: GET \/api\/v1\/stats \(0\.3 s\); no background task running$/);
  });

  it("doesn't blame a slow request that was over before the stretch", async () => {
    const { runner, lines } = setUpRunner({ checkMs: 20, busyMs: 100, reportMs: 0 });
    runner.watchBusy();
    await wait(50);
    // It waited on something outside for 5 s, with the server free, and ended just as the stretch began.
    runner.requestTook('POST /api/v1/intake', 5_000);
    hold(300);
    await wait(60);
    const busy = lines.find((l) => l.context === 'tasks');
    expect(busy?.msg).toMatch(/: no background task running \(start-up, or several short requests in a row\)$/);
    expect(busy?.requests).toEqual([]);
  });

  it('says nothing while the server keeps answering', async () => {
    const { runner, lines } = setUpRunner({ checkMs: 20, busyMs: 200, reportMs: 0 });
    runner.register({ name: 'polite', title: 'Polite work', description: 'Gives way.', interval: () => null, run: async () => void (await wait(150)) });
    runner.watchBusy();
    await runner.runNow('polite');
    await wait(60);
    expect(lines.filter((l) => l.context === 'tasks')).toEqual([]);
  });
});
