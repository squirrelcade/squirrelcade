/** Which photos of which game couldn't be saved, one line per game in the order they were taken. */
export function failedLines(failed: readonly { key: string; game: string; slot: string }[]): string[] {
  const games = new Map<string, { game: string; slots: string[] }>();
  // By copy, not by name: two copies of one game stay two lines.
  for (const { key, game, slot } of failed) {
    const entry = games.get(key);
    if (entry) entry.slots.push(slot);
    else games.set(key, { game, slots: [slot] });
  }
  return [...games.values()].map(({ game, slots }) => `${game}: ${slots.join(', ')} couldn't be saved.`);
}

export const signOutText = (n: number) =>
  n === 1 ? "1 photo isn't saved yet. Sign out and lose it?" : `${n} photos aren't saved yet. Sign out and lose them?`;

export const savingText = (n: number) => (n === 1 ? 'Saving 1 photo…' : `Saving ${n} photos…`);
