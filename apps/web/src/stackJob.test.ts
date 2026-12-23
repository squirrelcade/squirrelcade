import type { StackResult } from '@squirrelcade/core';
import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { readStackPhoto, stackFailure, type StackJob, type StackJobTools } from './stackJob';

const spine: StackResult = { place: 0, read: 'Halo 3', status: 'no-match', entryId: null, options: [], owned: 0 } as unknown as StackResult;
const job = (state: StackJob['state'], extra: Partial<StackJob> = {}): StackJob => ({ id: 'a', state, error: null, results: null, ...extra });
const lost = () => new TypeError('Failed to fetch');

/** A server that gives these answers in turn (the last one again and again), on a clock that only waiting moves. */
function server(answers: (StackJob | Error)[]) {
  let clock = 0;
  let looks = 0;
  const t: StackJobTools = {
    send: async () => job('waiting'),
    look: async () => {
      const answer = answers[Math.min(looks++, answers.length - 1)]!;
      if (answer instanceof Error) throw answer;
      return answer;
    },
    wait: async (ms) => void (clock += ms),
    now: () => clock,
  };
  return { t, looks: () => looks, skip: (ms: number) => (clock += ms) };
}
const always = () => true;

describe('reading a stack photo', () => {
  it('waits until it is read and gives the matches', async () => {
    const s = server([job('reading'), job('done', { results: [spine] })]);
    expect(await readStackPhoto('data:', always, s.t)).toEqual([spine]);
    expect(s.looks()).toBe(2);
  });

  it('says why the server could not read it', async () => {
    await expect(readStackPhoto('data:', always, server([job('failed', { error: 'No luck.' })]).t)).rejects.toThrow('No luck.');
  });

  it('gets over a few lost connections, not over many', async () => {
    expect(await readStackPhoto('data:', always, server([lost(), lost(), job('done', { results: [] })]).t)).toEqual([]);
    const gone = server([lost()]);
    await expect(readStackPhoto('data:', always, gone.t)).rejects.toThrow('Failed to fetch');
    expect(gone.looks()).toBe(5);
  });

  it('stops at once when the server no longer has the photo', async () => {
    const s = server([new ApiError(404, 'not-found', 'That photo is no longer being read.')]);
    await expect(readStackPhoto('data:', always, s.t)).rejects.toThrow('no longer');
    expect(s.looks()).toBe(1);
  });

  it('gives up after a long while', async () => {
    await expect(readStackPhoto('data:', always, server([job('reading')]).t)).rejects.toThrow('too long');
  });

  it('still takes a photo that was read while the phone slept', async () => {
    const s = server([job('done', { results: [spine] })]);
    const wait = s.t.wait;
    s.t.wait = async (ms) => {
      await wait(ms);
      s.skip(60 * 60_000);
    };
    expect(await readStackPhoto('data:', always, s.t)).toEqual([spine]);
  });

  it('stops asking when nobody is waiting', async () => {
    const s = server([job('reading')]);
    expect(await readStackPhoto('data:', () => s.looks() < 2, s.t)).toBeNull();
    expect(s.looks()).toBe(2);
  });
});

describe('why it was not read', () => {
  it("keeps the server's words when there is no model, and says when it can't be reached", () => {
    expect(stackFailure(new ApiError(502, 'vision', 'No model is set up.'))).toBe('No model is set up.');
    expect(stackFailure(new ApiError(502, 'bad-gateway', 'Bad gateway'))).toContain("can't be reached");
    expect(stackFailure(lost())).toContain("can't be reached");
  });
});
