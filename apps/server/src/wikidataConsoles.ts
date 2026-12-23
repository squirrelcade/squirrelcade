/**
 * Each console's items on Wikidata, by the app's key. Consoles the app keeps apart by region have
 * their Japanese key here, as in MAME_LISTS. Some have several items: the NES and the Family
 * Computer; the Nintendo 64 and its disks; the Neo Geo, its CDs, its arcade boards and its home
 * console; the Neo Geo Pocket and the Color; the DS and the DSi; the PC Engine and the SuperGrafx.
 *
 * They're downloaded in this order: the consoles of the magazines' years first, the newest last.
 */
export const WIKIDATA_CONSOLES: readonly { platform: string; items: readonly string[] }[] = [
  { platform: 'famicom', items: ['Q172742', 'Q491640'] },
  { platform: 'famicom-disk-system', items: ['Q135321'] },
  { platform: 'super-famicom', items: ['Q183259'] },
  { platform: 'game-boy', items: ['Q186437'] },
  { platform: 'mega-drive-japan', items: ['Q10676'] },
  { platform: 'pc-engine', items: ['Q1057377', 'Q202375'] },
  { platform: 'sega-master-system', items: ['Q209868'] },
  { platform: 'sega-game-gear', items: ['Q751719'] },
  { platform: 'sega-cd', items: ['Q1047516'] },
  { platform: 'sega-32x', items: ['Q1063978'] },
  { platform: 'neo-geo', items: ['Q1054350', 'Q2703883', 'Q3338058', 'Q64428080'] },
  { platform: '3do', items: ['Q229429'] },
  { platform: 'atari-lynx', items: ['Q753657'] },
  { platform: 'atari-jaguar', items: ['Q650601'] },
  { platform: 'virtual-boy', items: ['Q164651'] },
  { platform: 'playstation', items: ['Q10677'] },
  { platform: 'sega-saturn', items: ['Q200912'] },
  { platform: 'nintendo-64', items: ['Q184839', 'Q253044'] },
  { platform: 'game-boy-color', items: ['Q203992'] },
  { platform: 'neo-geo-pocket-color', items: ['Q1977455', 'Q939881'] },
  { platform: 'sega-dreamcast', items: ['Q184198'] },
  { platform: 'game-boy-advance', items: ['Q188642'] },
  { platform: 'playstation-2', items: ['Q10680'] },
  { platform: 'nintendo-gamecube', items: ['Q182172'] },
  { platform: 'xbox', items: ['Q132020'] },
  { platform: 'nintendo-ds', items: ['Q170323', 'Q637178'] },
  { platform: 'psp', items: ['Q170325'] },
  { platform: 'xbox-360', items: ['Q48263'] },
  { platform: 'wii', items: ['Q8079'] },
  { platform: 'playstation-3', items: ['Q10683'] },
  { platform: 'nintendo-3ds', items: ['Q203597'] },
  { platform: 'playstation-vita', items: ['Q188808'] },
  { platform: 'wii-u', items: ['Q56942'] },
  { platform: 'playstation-4', items: ['Q5014725'] },
  { platform: 'xbox-one', items: ['Q13361286'] },
  { platform: 'nintendo-switch', items: ['Q19610114'] },
  { platform: 'playstation-5', items: ['Q63184502'] },
  { platform: 'xbox-series-x', items: ['Q98973368'] },
  { platform: 'nintendo-switch-2', items: ['Q122761124'] },
];
