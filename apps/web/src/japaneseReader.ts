import { count } from './format';

/** The Japanese reader and what waits for it (GET /api/v1/magazines/reader); null when none is set up. */
export interface JapaneseReader {
  answers: boolean;
  /** It was down earlier in tonight's reading hours, so it's left alone until the next night. */
  restsTonight: boolean;
  first: { issues: number; pages: number };
  /** Older text, to be read again. */
  again: { issues: number; pages: number };
  hours: number | null;
  unchecked: number;
}

const issues = (n: number) => `${count(n)} ${n === 1 ? 'issue' : 'issues'}`;

/** Whether the reader is up, and what that means for the reading. */
export function readerState(r: JapaneseReader): { title: string; body: string | null } {
  if (!r.answers)
    return {
      title: "It doesn't answer",
      body: "Nothing at its address answers as the Japanese reader. Check that it's running and that the address above is right. Until then the Japanese issues wait for it and keep the text they have, and the others are read as usual.",
    };
  return { title: 'It answers', body: r.restsTonight ? "It was down earlier tonight, so it's left alone until the next night's reading." : null };
}

/** What waits for the reader, a sentence or two a line. */
export function readerLeft(r: JapaneseReader): string[] {
  const lines: string[] = [];
  const all = r.first.issues + r.again.issues;
  const pages = r.first.pages + r.again.pages;
  if (all > 0) {
    const hours = r.hours ? `, about ${count(r.hours)} ${r.hours === 1 ? 'hour' : 'hours'} of reading` : '';
    lines.push(`${count(pages)} ${pages === 1 ? 'page' : 'pages'} left for it to read, in ${issues(all)}${hours}.`);
  } else if (r.unchecked === 0) lines.push('No Japanese issue waits for it.');
  if (r.again.issues > 0)
    lines.push(
      `${r.again.issues === all ? (all === 1 ? 'It already has' : 'They already have') : `${count(r.again.issues)} of those already ${r.again.issues === 1 ? 'has' : 'have'}`} text from another reader. Issues like that are read again at night, once every other issue has been read. An issue keeps its old text until all of its new text is there.`,
    );
  if (r.unchecked > 0)
    lines.push(`${count(r.unchecked)} ${r.unchecked === 1 ? "magazine's language hasn't" : "magazines' languages haven't"} been checked yet, so ${all > 0 ? 'more' : 'some'} may wait for it.`);
  return lines;
}
