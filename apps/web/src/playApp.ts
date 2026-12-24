/**
 * Squirrelcade Plays, the separate program that plays games on a computer (D278). Everything the two agree on is here:
 * the link that opens a game in it, and which games get the button. Squirrelcade works the same without it.
 */

/** The app's name, as the button and its messages say it. */
export const PLAY_APP = 'Squirrelcade Plays';

/** What the link needs of a game: the console the drawer is about, and the title it shows. */
export interface PlayableGame {
  platformKey: string;
  title: string;
  /** Whether RomM has the game, owned or not (a match by title alone counts). */
  inRomm: boolean;
}

/**
 * The link that opens a game's page in the app (it starts nothing). It names the game by its console's key and its title, which every game has:
 * catalog and IGDB numbers are missing for PC games and for games no catalog lists.
 */
export function playAppLink(game: Pick<PlayableGame, 'platformKey' | 'title'>): string {
  return `squirrelcade-play://game/${encodeURIComponent(game.platformKey)}/${encodeURIComponent(game.title)}`;
}

/** Whether a game's drawer has the button: only a game with a ROM (the owner's choice), with the setting on, and never for a viewer. */
export function showsPlayApp(on: boolean, game: Pick<PlayableGame, 'inRomm'>, canEdit: boolean): boolean {
  return on && canEdit && game.inRomm;
}

/** How long the app gets to come up before the page says what it needs. */
export const PLAY_APP_WAIT = 2500;

/** An iPhone or iPad: Safari shows an error for a link no app opens, and the app isn't made for them. */
export function isAppleTouch(nav: { userAgent: string; maxTouchPoints?: number }): boolean {
  return /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1);
}

/**
 * Waits to see whether a link to the app opened something, and calls `missing` when nothing seems to have. A browser
 * never says so itself: the only sign is the page losing the focus (to the app, or to the browser's "Open it?").
 */
export function watchForApp(missing: () => void, win: Window = window, wait = PLAY_APP_WAIT): () => void {
  const stop = () => {
    win.clearTimeout(timer);
    win.removeEventListener('blur', stop);
    win.removeEventListener('pagehide', stop);
    win.document.removeEventListener('visibilitychange', stop);
  };
  const timer = win.setTimeout(() => {
    stop();
    missing();
  }, wait);
  win.addEventListener('blur', stop);
  win.addEventListener('pagehide', stop);
  win.document.addEventListener('visibilitychange', stop);
  return stop;
}
