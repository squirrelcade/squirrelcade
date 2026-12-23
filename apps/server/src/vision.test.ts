import { expect, it } from 'vitest';
import type { HelperQueue } from './helper.js';
import type { FetchLike } from './igdb.js';
import { testApp } from './test-helpers.js';
import { VisionClient } from './vision.js';

it('reads one photo of a stack from top to bottom, keeping copies and unreadable spines in place', async () => {
  const g = await testApp({});
  g.settings.update({ 'features.vision': true, 'sources.visionApi': 'openai', 'sources.visionUrl': 'http://model.test/v1', 'sources.visionModel': 'stand-in' });
  let answer = '';
  const asked: string[] = [];
  const fetcher: FetchLike = async (_url, init) => {
    asked.push(String(init?.body));
    return new Response(JSON.stringify({ choices: [{ message: { content: answer } }] }), { status: 200 });
  };
  const vision = new VisionClient(g.settings, {} as HelperQueue, fetcher);
  const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
  const read = () => vision.wait(vision.startStack(photo), 5_000);

  answer = 'Here is the stack:\n1. **Okami** | PS3\n2. ? | Switch\n3. 1942\n4. Okami | PS3';
  const job = await read();
  expect(job.state).toBe('done');
  expect(job.spines).toEqual([
    { title: 'Okami', console: 'PS3' },
    { title: null, console: 'Switch' },
    { title: '1942', console: null },
    { title: 'Okami', console: 'PS3' },
  ]);
  expect(job.titles).toEqual(['Okami', '1942', 'Okami']);
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain('from the top of the stack to the bottom');
  expect(asked[0]).toContain(photo);

  // A helper may drop the numbers; the order still stands.
  answer = 'Darksiders II | PS3\nOkami';
  expect((await read()).spines).toEqual([
    { title: 'Darksiders II', console: 'PS3' },
    { title: 'Okami', console: null },
  ]);

  // A shelf is still asked and read as before.
  answer = '1. Okami\n2. Darksiders';
  const shelf = await vision.wait(vision.start([photo], 'Wii'), 5_000);
  expect(shelf.spines).toBeNull();
  expect(shelf.titles).toEqual(['Okami', 'Darksiders']);
  expect(asked[2]).toContain('mostly Wii games');
});
