import { randomUUID } from 'node:crypto';
import { dayIn } from '@squirrelcade/core';
import { HelperError, type HelperQueue } from './helper.js';
import type { FetchLike } from './igdb.js';
import type { SettingsService } from './settings.js';

/**
 * Check a shelf's optional vision model (D147): pieces of a shelf photo read by a model the owner chose, which returns
 * the titles it reads. Any service that takes OpenAI's chat format with images (OpenAI, Google Gemini, OpenRouter,
 * Ollama and LM Studio at home, and most others) or Anthropic's Messages API (Claude); or a helper of the owner's own,
 * a program that asks Squirrelcade for work and answers (GET /api/v1/helper/next, POST /api/v1/helper/answer): on the
 * owner's server, Claude Code signed in with their own plan, say. The model only reads: the titles go through the same
 * matcher as the phone's own reading, so it never decides what you own.
 *
 * Each photo is a job: started at once, read in the background, asked about until it's done (a phone's request
 * through a proxy can't wait minutes: Cloudflare gives up after 100 seconds).
 */

/** The service refused or failed, with a message to show. */
export class VisionError extends Error {}

/** A piece of a photo: a JPEG or PNG as a data URL. */
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
/** At most this many pieces in one request to Squirrelcade, and this large each (base64 characters: a piece 1,568
 * pixels long as a JPEG is well under a megabyte). */
export const MAX_PIECES = 9;
export const MAX_PIECE_CHARS = 2_000_000;
/** Two pieces at a time: a home model works one at a time anyway, and a service's rate limit stays clear. */
const AT_ONCE = 2;
/** A finished job is kept this long for its asker to collect; one not finished by then has failed. */
const KEEP_MS = 15 * 60_000;
const LONGEST_MS = 12 * 60_000;

/** What the model is asked, for each piece (and what a helper is given to ask). */
export function visionPrompt(consoleName: string | null): string {
  return [
    `This is part of a photo of video game shelves${consoleName ? ` (mostly ${consoleName} games)` : ''}.`,
    'List the title of every video game you can read on a spine, case or cover, one per line, exactly as printed, numbers and subtitles included.',
    "Leave out any you can't read with confidence, and anything that isn't a game title (prices, store labels, ratings). Write nothing else.",
  ].join(' ');
}

/** The titles in a model's answer: one per line, without list marks, quotes or notes. */
export function titlesOf(answer: string): string[] {
  const out: string[] = [];
  for (const raw of answer.split('\n')) {
    const line = raw
      .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '')
      .replace(/^["“'`]+|["”'`]+$/g, '')
      .replace(/\*\*/g, '')
      .trim();
    if (line.length < 2 || line.length > 150 || /^(?:here (?:are|is)|i can see|titles?:|the following)/i.test(line)) continue;
    out.push(line);
  }
  return out;
}

/** What the model is asked for one photo of a stack of games lying flat (Intake's stack). */
export function stackPrompt(): string {
  return [
    'This is one photo of a stack of video games lying flat, one on top of another, seen from their spines.',
    'List every spine from the top of the stack to the bottom, one entry per spine, numbered from 1, in this form: 1. Title | Console.',
    'Give the title exactly as printed, numbers and subtitles included, and the console only if the spine shows it (otherwise leave out the | and the console).',
    'A title printed only in Japanese or another alphabet is the one exception: give it as it is usually written in English letters.',
    "For a spine you can't read with confidence, write ? as its title, so that it keeps its place.",
    'Two copies of the same game are two entries. Never sort the entries or merge them, and keep the number and the console in each one. This matters more than any other instruction about listing titles once.',
    'Write nothing else.',
  ].join(' ');
}

/** One spine of a stack as the model read it: `title` is null when it couldn't be read. */
export interface ReadSpine {
  title: string | null;
  console: string | null;
}

/** The spines in a model's answer about a stack, top to bottom, with an unreadable one kept in its place. */
export function spinesOf(answer: string): ReadSpine[] {
  const lines = answer.split('\n').map((l) => l.replace(/\*\*/g, '').trim()).filter(Boolean);
  const mark = /^(?:[-*•]\s*)?\d+[.)]\s+/;
  // When the entries kept their numbers, a line without one is a remark, not a spine.
  const numbered = lines.filter((l) => mark.test(l));
  const entries = numbered.length * 2 >= lines.length ? numbered : lines;
  const clean = (t: string) => t.trim().replace(/^["“'`]+|["”'`]+$/g, '').trim();
  const out: ReadSpine[] = [];
  for (const entry of entries) {
    const [first = '', ...rest] = entry.replace(mark, '').replace(/^[-*•]\s+/, '').split('|');
    const title = clean(first);
    if (/^(?:here (?:are|is)|i can see|titles?:|the following)/i.test(title)) continue;
    const consoleName = clean(rest.join('|'));
    const unread = title.length > 150 || /^(?:\?*|\(?(?:unreadable|illegible|unknown)\)?)$/i.test(title);
    out.push({ title: unread ? null : title, console: consoleName && !/^\?+$/.test(consoleName) ? consoleName : null });
  }
  return out;
}

/** A photo's pieces being read. */
export interface VisionJob {
  id: string;
  pieces: string[];
  consoleName: string | null;
  state: 'waiting' | 'reading' | 'done' | 'failed';
  titles: string[];
  /** For a photo of a stack: its spines, top to bottom. Null for a shelf. */
  spines: ReadSpine[] | null;
  error: string | null;
  sent: number;
  createdAt: number;
  finishedAt: number | null;
}

const promptFor = (job: VisionJob): string => (job.spines ? stackPrompt() : visionPrompt(job.consoleName));

/** The titles in an answer about this job's photo; a stack's spines are kept on the job too. */
function titlesFor(job: VisionJob, answer: string): string[] {
  if (!job.spines) return titlesOf(answer);
  job.spines = spinesOf(answer);
  return job.spines.flatMap((s) => (s.title ? [s.title] : []));
}

export class VisionClient {
  /** Pieces sent today (the server's day), for the daily limit; starts again after a restart. */
  private day = '';
  private used = 0;
  /** Of them, the pieces of visitors not signed in (their own limit, Settings > Security). */
  private visitorsUsed = 0;
  private readonly jobs = new Map<string, VisionJob>();
  /** Each job's way to take back its work from the helper's queue, when it ends before a helper took it. */
  private readonly takeBack = new Map<string, AbortController>();

  constructor(
    private readonly settings: SettingsService,
    private readonly helpers: HelperQueue,
    private readonly fetcher: FetchLike = (url, init) => fetch(url, init),
  ) {}

  private helperMode(): boolean {
    return this.settings.get('sources.visionApi') === 'helper';
  }

  /** Whether the model is on and set up (an address and a model, or a helper; a key only if the service needs one). */
  ready(): boolean {
    if (this.settings.get('features.vision') !== true) return false;
    return this.helperMode() || (this.settings.get('sources.visionUrl') !== '' && this.settings.get('sources.visionModel') !== '');
  }

  /** Whether a helper asked for work lately (helper mode). */
  helperThere(): boolean {
    return this.helpers.there();
  }

  /** Pieces left today (null: no limit); for a visitor, also within the visitors' own limit. */
  left(visitor = false): number | null {
    this.rollDay();
    const limit = this.settings.get('sources.visionDailyLimit');
    const all = limit === 0 ? null : Math.max(0, limit - this.used);
    if (!visitor) return all;
    const theirs = this.settings.get('security.publicShelfPieces');
    const visitors = theirs === 0 ? null : Math.max(0, theirs - this.visitorsUsed);
    return all === null ? visitors : visitors === null ? all : Math.min(all, visitors);
  }

  private rollDay() {
    const today = dayIn(this.settings.get('general.timeZone'));
    if (today !== this.day) {
      this.day = today;
      this.used = 0;
      this.visitorsUsed = 0;
    }
  }

  private sweep() {
    const now = Date.now();
    for (const [id, job] of this.jobs) {
      if (job.finishedAt !== null && now - job.finishedAt > KEEP_MS) this.jobs.delete(id);
      else if (job.finishedAt === null && now - job.createdAt > LONGEST_MS) this.finish(job, null, 'It took too long.');
    }
  }

  private finish(job: VisionJob, titles: string[] | null, error: string | null) {
    if (job.state === 'done' || job.state === 'failed') return;
    job.state = titles ? 'done' : 'failed';
    this.takeBack.get(job.id)?.abort();
    this.takeBack.delete(job.id);
    job.titles = titles ?? [];
    job.error = error;
    job.finishedAt = Date.now();
    // A helper is given the pieces once; they needn't be kept after.
    job.pieces = [];
  }

  /** Starts reading a photo's pieces (the ones past today's limit aren't sent); the job says when it's done. */
  start(pieces: string[], consoleName: string | null, visitor = false, stack = false): VisionJob {
    this.sweep();
    if (!this.ready()) throw new VisionError('The vision model is off or not set up (Settings > Features).');
    if (this.helperMode() && !this.helperThere()) throw new VisionError("The helper isn't asking for work: is it running? (Settings > Sources > Vision model)");
    const left = this.left(visitor);
    const sending = left === null ? pieces : pieces.slice(0, left);
    if (sending.length === 0) throw new VisionError("Today's pieces for the vision model are used up (Settings > Sources > Vision model).");
    for (const p of sending) if (!DATA_URL.test(p)) throw new VisionError('A piece of the photo isn’t an image.');
    this.used += sending.length;
    if (visitor) this.visitorsUsed += sending.length;
    const job: VisionJob = { id: randomUUID(), pieces: sending, consoleName, state: 'waiting', titles: [], spines: stack ? [] : null, error: null, sent: sending.length, createdAt: Date.now(), finishedAt: null };
    this.jobs.set(job.id, job);
    job.state = 'reading';
    void (this.helperMode() ? this.readWithHelper(job) : this.readWithService(job));
    return job;
  }

  /** Starts reading one photo of a stack: sent whole, so no spine is cut in two or read twice. */
  startStack(photo: string): VisionJob {
    return this.start([photo], null, false, true);
  }

  /** A job, while it's kept. */
  job(id: string): VisionJob | undefined {
    this.sweep();
    return this.jobs.get(id);
  }

  /** A job's end: its titles, or its error. */
  async wait(job: VisionJob, timeoutMs = LONGEST_MS): Promise<VisionJob> {
    const until = Date.now() + timeoutMs;
    while (job.state === 'waiting' || job.state === 'reading') {
      if (Date.now() > until) break;
      await new Promise((r) => setTimeout(r, 100));
      this.sweep();
    }
    return job;
  }

  /** start and wait together: the titles, or a VisionError. */
  async read(pieces: string[], consoleName: string | null): Promise<{ titles: string[]; sent: number }> {
    const job = await this.wait(this.start(pieces, consoleName));
    if (job.state !== 'done') throw new VisionError(job.error ?? "The vision model didn't answer.");
    return { titles: job.titles, sent: job.sent };
  }

  /** Has the owner's helper read a job's pieces. */
  private async readWithHelper(job: VisionJob): Promise<void> {
    try {
      const takeBack = new AbortController();
      this.takeBack.set(job.id, takeBack);
      const a = await this.helpers.ask('shelf', { prompt: promptFor(job), console: job.consoleName, pieces: job.pieces }, takeBack.signal);
      if (Array.isArray(a.titles)) this.finish(job, titlesFor(job, a.titles.filter((t): t is string => typeof t === 'string').join('\n')), null);
      else if (typeof a.text === 'string') this.finish(job, titlesFor(job, a.text), null);
      else this.finish(job, null, "The helper's answer had no titles.");
    } catch (err) {
      this.finish(job, null, err instanceof HelperError ? `${err.message} (Settings > Sources > Vision model)` : String((err as Error)?.message ?? err));
    }
  }

  /** Reads a job's pieces with the service, two at a time. */
  private async readWithService(job: VisionJob): Promise<void> {
    const titles: string[] = [];
    let failure: unknown = null;
    const pieces = job.pieces;
    for (let i = 0; i < pieces.length; i += AT_ONCE) {
      const answers = await Promise.allSettled(pieces.slice(i, i + AT_ONCE).map((p) => this.ask(p, promptFor(job))));
      for (const a of answers) {
        if (a.status === 'fulfilled') titles.push(...titlesFor(job, a.value));
        else failure ??= a.reason;
      }
    }
    // Some pieces read is an answer; none read is the service's error.
    if (titles.length === 0 && failure) this.finish(job, null, failure instanceof VisionError ? failure.message : `The vision model didn't answer: ${String((failure as Error)?.message ?? failure)}`);
    else this.finish(job, titles, null);
  }

  /** A text-only question to the same service (Talk, D148), with another model if given; returns its answer's text. */
  async chat(prompt: string, model: string | null): Promise<string> {
    const base = this.settings.get('sources.visionUrl').replace(/\/+$/, '');
    const key = this.settings.get('sources.visionKey');
    const anthropic = this.settings.get('sources.visionApi') === 'anthropic';
    const name = model || this.settings.get('sources.visionModel');
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (anthropic) {
      headers['anthropic-version'] = '2023-06-01';
      if (key) headers['x-api-key'] = key;
    } else if (key) headers.authorization = `Bearer ${key}`;
    const body = anthropic
      ? { model: name, max_tokens: 2000, messages: [{ role: 'user', content: prompt }] }
      : { model: name, max_tokens: 2000, temperature: 0.2, messages: [{ role: 'user', content: prompt }] };
    let res: Response;
    try {
      res = await this.fetcher(`${base}${anthropic ? '/messages' : '/chat/completions'}`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(90_000) });
    } catch (err) {
      throw new VisionError(`Couldn't reach the AI model at ${base}: ${String((err as Error)?.message ?? err)}`);
    }
    const data = (await res.json().catch(() => null)) as { error?: { message?: string } | string; content?: { type: string; text?: string }[]; choices?: { message?: { content?: string } }[] } | null;
    if (!res.ok) {
      const said = typeof data?.error === 'string' ? data.error : data?.error?.message;
      throw new VisionError(`The AI model refused (${res.status})${said ? `: ${said.slice(0, 300)}` : ''}`);
    }
    return anthropic ? (data?.content ?? []).map((c) => (c.type === 'text' ? (c.text ?? '') : '')).join('\n') : (data?.choices?.[0]?.message?.content ?? '');
  }

  /** Asks the model about one piece; returns its answer's text. */
  private async ask(piece: string, text: string): Promise<string> {
    const m = DATA_URL.exec(piece);
    if (!m) throw new VisionError('A piece of the photo isn’t an image.');
    const base = this.settings.get('sources.visionUrl').replace(/\/+$/, '');
    const model = this.settings.get('sources.visionModel');
    const key = this.settings.get('sources.visionKey');
    const anthropic = this.settings.get('sources.visionApi') === 'anthropic';
    const url = anthropic ? `${base}/messages` : `${base}/chat/completions`;
    const body = anthropic
      ? { model, max_tokens: 1500, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }, { type: 'text', text }] }] }
      : { model, max_tokens: 1500, temperature: 0, messages: [{ role: 'user', content: [{ type: 'text', text }, { type: 'image_url', image_url: { url: piece } }] }] };
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (anthropic) {
      headers['anthropic-version'] = '2023-06-01';
      if (key) headers['x-api-key'] = key;
    } else if (key) headers.authorization = `Bearer ${key}`;
    let res: Response;
    try {
      res = await this.fetcher(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(90_000) });
    } catch (err) {
      throw new VisionError(`Couldn't reach the vision model at ${base}: ${String((err as Error)?.message ?? err)}`);
    }
    const raw = await res.text();
    let data: unknown = null;
    try {
      data = JSON.parse(raw);
    } catch {
      // Not JSON: said below.
    }
    if (!res.ok) {
      const said = (data as { error?: { message?: string } | string } | null)?.error;
      const message = typeof said === 'string' ? said : said?.message;
      throw new VisionError(`The vision model refused (${res.status})${message ? `: ${message.slice(0, 300)}` : ''}`);
    }
    const answer = anthropic
      ? ((data as { content?: { type: string; text?: string }[] } | null)?.content ?? []).map((c) => (c.type === 'text' ? (c.text ?? '') : '')).join('\n')
      : ((data as { choices?: { message?: { content?: string | { type: string; text?: string }[] } }[] } | null)?.choices?.[0]?.message?.content ?? '');
    return typeof answer === 'string' ? answer : answer.map((c) => c.text ?? '').join('\n');
  }
}
