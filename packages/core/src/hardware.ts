/**
 * Hardware in a collection (T-217, D205): PriceCharting lists a console, a controller or an accessory like a game, on its
 * console ("Nintendo 64 Console" under Nintendo 64). Squirrelcade tells them apart by PriceCharting's names, so they
 * stay out of game counts, catalogs, Review and IGDB, and show as Your hardware; the owner can correct any of them.
 */

export type HardwareKind = 'console' | 'controller' | 'accessory';

/**
 * A console: "<the console> Console" or "<...> System", with a model or color after it ("Nintendo 64 Console Jungle
 * Green", "PlayStation 2 Slim Console", "Xbox 360 S Console 250GB"). Not a game with the word in its name ("System
 * Shock", "Catan: Console Edition", "Jet Set Radio: Future System"): the word is never first, and never before Edition.
 */
const CONSOLE = /^(?!(?:console|system)\b)[\w\s.:&'+-]{2,60}?\b(?:console|system)\b(?!\s*(?:edition|shock|crash|rush|failure|error|of|wars))(?:\s+[\w\s.()/-]{0,40})?$/i;

/** Words a console's own title has around Console or System, and a game's doesn't. */
const CONSOLE_HINT = /\b(console|system)\s*$|\b(console|system)\s+(?:\d+\s*(?:gb|tb)|slim|lite|mini|pro|oled|black|white|red|blue|green|grey|gray|silver|gold|purple|pink|yellow|orange|clear|crystal|limited|bundle|jungle|atomic|neon|special)\b|\b(slim|lite|mini|pro|oled|s|x|one)\s+(console|system)\b/i;

const CONTROLLER = /\b(controllers?|gamepad|joy-?cons?|joystick|dualshock|dualsense|wii remote|wiimote|nunchuc?k|arcade stick|fight ?stick|steering wheel|pro controller)\b/i;

const ACCESSORY =
  /\b(memory card|controller pak|rumble pak|expansion pak|transfer pak|ac adapter|power (?:supply|adapter|cord|cable)|av cables?|composite cables?|component cables?|hdmi cables?|link cable|multi-?tap|zapper|light gun|sensor bar|kinect sensor|playstation (?:camera|eye)|playstation move(?=\s*$|\s+(?:motion|navigation|controller|charging|starter|shooting|sharp|racing|pack|bundle|camera|eye))|charging (?:station|dock|stand|grip)|charge kit|headset|memory unit|rf (?:switch|adapter)|game boy player|super game boy|wii motion ?plus|play ?&? ?charge)\b/i;

/**
 * Games named after hardware (1.4.0, D217: a game read as an accessory was left out of its catalog, so the wishlist
 * suggested it to its owner): a title starting "Zapper:" (Zapper: One Wicked Cricket), and a game sold with a headset.
 */
const GAME_NAMED_AFTER_HARDWARE = /^zapper\s*:|\bheadset bundle\b|\bwith headset\b/i;

/**
 * A console sold under its own name, without the word Console or System (D300): "Nintendo Switch Lite [Yellow]", "Xbox
 * One X 1TB [Fallout 76 Bundle]". Only full names, since a short one can start a game ("Wii Sports", "Jaguar XJ220").
 */
const CONSOLE_NAME =
  /^(?:new )?(?:nintendo (?:switch(?: 2)?|64|wii(?: u)?|gamecube|ds|2ds|3ds|entertainment system)|super nintendo|playstation (?:[2-5]|vita|portable)|playstation|ps vita|psp|xbox(?: 360| one| series [xs])?|wii(?: u)?|gamecube|game boy(?: advance| color| pocket| light)?|sega (?:genesis|saturn|dreamcast|master system|game gear|nomad)|atari (?:2600|5200|7800|lynx|jaguar)|turbografx-16)(?=\s|$)/i;

/** What a console's name goes on with when it's the machine: its model, its storage, its color, how it's sold. */
const MODEL = /^(?:oled|lite|slim|super slim|mini|pro|digital|sp|micro|xl|ll|i|s|x|jr|classic|elite|fat|original|model|day|one|\d{4}|\d+(?:gb|tb)|\d+(?:st|nd|rd|th)|anniversary|limited|special|launch|collectors?|edition|bundle|set|black|white|red|blue|green|gr[ae]y|silver|gold|purple|pink|yellow|orange|clear|crystal|turquoise|coral|teal|indigo|platinum|neon|jungle|ice|smoke|grape|berry|kiwi|dandelion|cobalt|onyx|pearl|midnight|starlight|glacier|and|&|\/|-)$/i;

/** Words that only the way it's sold has: not enough by themselves to call it the machine. */
const SOLD_AS = /^(?:edition|set|limited|special|and|&|\/|-|one|day|original|classic)$/i;

/** Parts sold with a console's name in front and a size or color after it: not the machine. */
const PART = /\b(?:hard drives?|hdd|ssd|memory|expansion card|storage|case|cover|skin|faceplate|grip|stand|dock|charger|battery|screen|manual|box only|cable|camera|kinect(?! bundle)|disc drive)\b/i;

/** A console by its own name and nothing but a model, storage, color or bundle after it (D300). */
function isNamedConsole(title: string): boolean {
  const name = CONSOLE_NAME.exec(title)?.[0];
  if (!name) return false;
  const rest = title.slice(name.length);
  // "Nintendo Switch with Gray Joy-Con": what comes with it doesn't change what it is.
  const plain = rest.replace(/\s(?:with|w\/)\s.*$/i, '');
  const comesWith = plain !== rest && (CONTROLLER.test(rest) || ACCESSORY.test(rest) || PART.test(rest));
  if (PART.test(plain)) return false;
  const words = (text: string) => text.replace(/[[\](),:]/g, ' ').split(/\s+/).filter(Boolean);
  const outside = words(plain.replace(/\[[^\]]*\]/g, ' '));
  const inside = words([...plain.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]).join(' '));
  const says = (list: string[]) => list.some((w) => MODEL.test(w) && !SOLD_AS.test(w));
  // Its storage, or a model and then a bundle's or an edition's name ("Xbox One S 500GB Battlefield 1 Bundle").
  if (outside.some((w) => /^\d+(?:gb|tb)$/i.test(w)) && !CONTROLLER.test(plain)) return true;
  if (/^(?:oled|lite|slim|pro|xl|s|x|sp)$/i.test(outside[0] ?? '') && /\b(?:bundle|edition)\b/i.test(plain) && !CONTROLLER.test(plain)) return true;
  return outside.every((w) => MODEL.test(w)) && (comesWith || says(outside) || says(inside));
}

/** Whether a PriceCharting name is hardware, and which kind; null for a game. */
export function hardwareKind(title: string): HardwareKind | null {
  const t = title.trim();
  if (!t) return null;
  if (GAME_NAMED_AFTER_HARDWARE.test(t)) return null;
  if (isNamedConsole(t)) return 'console';
  if (ACCESSORY.test(t)) return 'accessory';
  if (CONTROLLER.test(t) && !/\b(game|edition)\b/i.test(t)) return 'controller';
  if (CONSOLE.test(t) && CONSOLE_HINT.test(t)) return 'console';
  return null;
}

/** How a kind of hardware reads ("Console", "Controller", "Accessory"). */
export const HARDWARE_LABELS: Record<HardwareKind, string> = { console: 'Console', controller: 'Controller', accessory: 'Accessory' };
