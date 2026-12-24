import { notifications } from '@mantine/notifications';
import { IconPlayerPlayFilled } from '@tabler/icons-react';
import { useRef } from 'react';
import { useCanEdit, useSetting } from './hooks';
import { isAppleTouch, PLAY_APP, playAppLink, showsPlayApp, watchForApp, type PlayableGame } from './playApp';

/**
 * Play on Squirrelcade Plays, at the top of a game's drawer (D278): opens the game in the app on this computer. A
 * browser can't tell a page whether the app is there, so when nothing comes up the page says what it needs.
 */
export function PlayAppButton({ game }: { game: PlayableGame }) {
  const on = useSetting('interface.playAppButton', false);
  const canEdit = useCanEdit();
  const stop = useRef<(() => void) | null>(null);
  if (!showsPlayApp(on, game, canEdit)) return null;
  const needsApp = () =>
    notifications.show({
      id: 'play-app',
      color: 'yellow',
      title: `Didn't ${PLAY_APP} open?`,
      message: `Games open in the ${PLAY_APP} app, which has to be installed on the computer you're using (Windows or Linux).`,
      autoClose: 12000,
    });
  return (
    <a
      className="sc-play-app"
      href={playAppLink(game)}
      onClick={(e) => {
        stop.current?.();
        notifications.hide('play-app');
        if (isAppleTouch(navigator)) {
          e.preventDefault();
          needsApp();
        } else stop.current = watchForApp(needsApp);
      }}
    >
      <IconPlayerPlayFilled size={18} aria-hidden />
      Play on {PLAY_APP}
    </a>
  );
}
