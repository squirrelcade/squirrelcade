import { Group, Text } from '@mantine/core';
import squirrel from './squirrel.svg';

/**
 * The pixel squirrel (docs/brand), `size` pixels square. Part of the page's own code (small enough to be written into
 * it), so it's always the one this version draws, never an earlier one a browser or the offline copy kept.
 */
export function Squirrel({ size }: { size: number }) {
  return <img src={squirrel} alt="" width={size} height={size} />;
}

/** The two-color name (docs/brand), in the text around it. */
function Wordmark() {
  return (
    <>
      <span style={{ color: 'var(--sc-wordmark-squirrel)' }}>squirrel</span>
      <span style={{ color: 'var(--sc-wordmark-cade)' }}>cade</span>
    </>
  );
}

/** Squirrelcade's two spinoffs (D279), by the word that follows its name: the browser extension, and the app that plays games. */
export type Spinoff = 'Saves' | 'Plays';

/** A spinoff's name as its wordmark: Squirrelcade's own, then its word in gold. For headings; running text writes the name. */
export function SpinoffName({ name }: { name: Spinoff }) {
  return (
    <Text component="span" inherit ff="heading" fw={700} style={{ letterSpacing: '-0.3px', whiteSpace: 'nowrap' }}>
      <Wordmark /> <span style={{ color: 'var(--sc-wordmark-spinoff)' }}>{name}</span>
    </Text>
  );
}

/** A heading's words, with a spinoff's name ("Squirrelcade Saves") drawn as its wordmark. */
export function HeadingText({ text }: { text: string }) {
  if (text === 'Squirrelcade Saves') return <SpinoffName name="Saves" />;
  if (text === 'Squirrelcade Plays') return <SpinoffName name="Plays" />;
  return text;
}

/**
 * The header's brand: the pixel squirrel at twice its 16 pixels, and the name. The default name is the two-color
 * wordmark (docs/brand), its colors set for light and dark in main.tsx; a name the owner chose is shown as it is. The
 * name's size is index.html's (.sc-brand-name): smaller, then hidden, where the header has little room.
 */
export function Brand({ name }: { name: string }) {
  return (
    <Group gap={8} wrap="nowrap">
      <Squirrel size={32} />
      {name === 'Squirrelcade' ? (
        <Text component="span" className="sc-brand-name" ff="heading" fw={700} lh={1} style={{ letterSpacing: '-0.5px', whiteSpace: 'nowrap' }}>
          <Wordmark />
        </Text>
      ) : (
        <Text component="span" className="sc-brand-name" ff="heading" fw={600} lh={1.1} lineClamp={1}>
          {name}
        </Text>
      )}
    </Group>
  );
}
