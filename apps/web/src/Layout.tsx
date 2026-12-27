import { SETTINGS_PAGES } from '@squirrelcade/core';
import { ActionIcon, Anchor, AppShell, Badge, Burger, Button, Group, Menu, NavLink, ScrollArea, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { useDisclosure, useMediaQuery } from '@mantine/hooks';
import { IconBooks, IconSun, IconVideoFilled, IconChevronDown, IconHelp, IconListCheck, IconLogout, IconMenu2, IconPlus, IconServer, IconSettings, IconUser, IconUsersGroup } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ActivityIndicator } from './Activity';
import { Brand } from './Brand';
import { ErrorBoundary } from './ErrorBoundary';
import { GameDrawer } from './GameDrawer';
import { HeaderSearch } from './Search';
import { PhotoSaving } from './PhotoSaving';
import { TalkButton } from './Talk';
import { api } from './api';
import { useIntegrations } from './pages/system/Integrations';
import { usePhotosOnSignOut, useSendKeptPhotos } from './copyPhotos';
import { clearCopy } from './offline';
import { PasswordModal } from './Password';
import { useFeature, usePageTitle, useSession, useSetting, useSettings } from './hooks';
import { DEEP_BUTTON } from './look';
import { Acorn, LeavesMark, NutshellMark, RootsMark, StashMark } from './Acorn';

/**
 * The rule the menu is sorted by, said under each section's name (the owner, 2026-10-16): the Stash is what you have,
 * Acorns is games coming in and going out (and Stash updates with them: PriceCharting's exports in, your copies out).
 */
export const SECTION_RULE = {
  stash: 'The games you have',
  acorns: 'Games coming in and going out',
  nutshell: 'Your collection, by the numbers',
  roots: 'Games in their time, and since',
  leaves: 'Your magazines, read and searched',
} as const;

const SYSTEM_PAGES = [
  { path: '/system/status', label: 'Status' },
  { path: '/system/tasks', label: 'Tasks' },
  { path: '/system/backups', label: 'Backups' },
  { path: '/system/logs', label: 'Logs' },
  { path: '/system/users', label: 'Users' },
];

/** A friend as the menu lists them (GET /api/v1/friends). */
interface MenuFriend {
  id: number;
  name: string;
  createdAt: string;
  file: { receivedAt: string } | null;
}

/** Friends named in the menu: the rest are on All friends. */
const MENU_FRIENDS = 8;
/** When a friend was last active: their last file, or when they were added. */
const activity = (f: MenuFriend) => f.file?.receivedAt ?? f.createdAt;

const MAIN_PAGES: Record<string, string> = {
  '/collection': 'Stash',
  '/collection/add': 'Add a game',
  '/coming': 'On the way',
  '/intake': 'Intake',
  '/collection/copies': 'Copies',
  '/collection/upgrades': 'Upgrades',
  '/collection/improve': 'Improve your collection',
  '/collection/recent': 'Recently added',
  '/collection/sales': 'Sales',
  '/collection/backlog': 'Backlog',
  '/collection/loans': 'Loans',
  '/collection/places': 'Places',
  '/collection/audit': 'Collection audit',
  '/collection/audit/shelf': 'Photograph a shelf',
  '/collection/audit/tick': 'Tick by hand',
  '/collection/audit/unseen': 'Not seen yet',
  '/collection/sale': 'For sale',
  '/collection/statistics': 'Statistics',
  '/collection/report': 'Collection report',
  '/consoles': 'Consoles',
  '/sets': 'Sets',
  '/friends': 'Friends',
  '/pc': 'PC library',
  '/pc/wishlist': 'PC wishlist',
  '/review': 'Review',
  '/wishlist': 'Acorns wishlist',
  '/acorns': 'Acorns ranking',
  '/wishlist/rules': 'Your buying rules',
  '/wishlist/coming-soon': 'Coming soon',
  '/wishlist/past': 'Past releases',
  '/wishlist/deals': 'Deals',
  '/today': 'Today',
  '/store': 'Store Mode',
  '/store/list': 'Check a list',
  '/store/photo': 'Check a shelf',
  '/updates': 'Stash updates',
  '/notes': 'Your notes',
  '/roots': 'Roots',
  '/leaves': 'Leaves',
  '/leaves/search': 'Search the magazines',
  '/leaves/guides': 'Strategy guides',
  '/leaves/undated': 'Name these',
  '/leaves/review': 'Review the magazines',
};

/** The browser tab title for a page; null for a platform's, a set's or a friend's page, which shows its name. */
function pageTitle(path: string): string | null {
  if (path.startsWith('/consoles/') || path.startsWith('/sets/') || path.startsWith('/friends/') || path.startsWith('/help')) return null;
  const settingsPage = SETTINGS_PAGES.find((p) => path === `/settings/${p.id}`);
  if (settingsPage) return `${settingsPage.title} · Settings`;
  return MAIN_PAGES[path] ?? SYSTEM_PAGES.find((p) => p.path === path)?.label ?? '';
}

/** The frame around every page: the header (activity indicator, account menu) and the navigation, which folds away on phones. */
export function Layout({ children }: { children: ReactNode }) {
  const [opened, { toggle, close }] = useDisclosure();
  // On a phone, the redesign's bar at the bottom (0.51.0): Today, Collection, Scan (Store Mode, D153), Shelf (Check a shelf,
  // T-406, unless turned off), Wishlist, and More (the menu).
  const phone = useMediaQuery('(max-width: 47.99em)') ?? false;
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // The version this server runs (shown at the menu's bottom, D170).
  const version = useQuery({ queryKey: ['health'], queryFn: () => api<{ version: string }>('/health'), staleTime: 10 * 60_000 }).data?.version ?? null;
  const { data: session } = useSession();
  const { data: settings } = useSettings();
  const path = location.pathname;
  usePageTitle(pageTitle(path), settings?.['general.instanceName'] || 'Squirrelcade');

  // The badge counts look-alike questions; games the catalog holds for review wait on the Review page without nagging.
  // A viewer looks and changes nothing: the owner's pages (Review, updates, settings, system) aren't in their menu.
  const owner = session?.role !== 'viewer';
  useSendKeptPhotos(!!session?.authenticated && owner);
  const photos = usePhotosOnSignOut();
  const accountName = session?.username ?? (session?.via === 'local' ? 'Local network' : 'Signed in');
  // Optional parts that are off (Settings > Features) leave the menu.
  const pcOn = useFeature('pc');
  // PC deals need PC game prices (IsThereAnyDeal or GG.deals).
  const pricesOn = useFeature('itad');
  const pcView = new URLSearchParams(location.search).get('view');
  // Roots (the Top 100 lists and console history, D165).
  const historyOn = useFeature('history');
  const leavesOn = useFeature('magazines');
  const guidesOn = useSetting('magazines.guides', false);
  const leavesViewers = useSetting('magazines.viewers', false);
  const rootsView = pcView;
  // Deals come from PriceCharting's emails: listed while collection updates from email read them.
  const mailOn = useFeature('mail');
  const dealEmails = useSetting('mail.deals', true);
  const dealsOn = mailOn && dealEmails !== false;
  // What the owner played and their copies' details are the owner's, unless shared with viewers.
  const playShown = useSetting('security.viewersSeePlay', true) || owner;
  const detailsShown = useSetting('security.viewersSeeCopyDetails', false) || owner;
  // Check a shelf one tap away on a phone (T-406, Settings > Interface > Navigation): Shelf in the bar at the bottom.
  const shelfTab = useSetting('interface.shelfShortcuts', true) !== false;
  const [password, setPassword] = useState(false);
  const review = useQuery({ queryKey: ['catalogs', 'review'], queryFn: () => api<{ lookAlikes: unknown[] }>('/review'), enabled: !!session?.authenticated && owner });
  // Copies a file no longer has wait there too (0.19.0).
  const goneCopies = useQuery({ queryKey: ['collection', 'missing'], queryFn: () => api<unknown[]>('/collection/missing'), enabled: !!session?.authenticated && owner });
  const reviewCount = (review.data?.lookAlikes.length ?? 0) + (goneCopies.data?.length ?? 0);
  // The integrations in red count on System too (T-202), so a failing part is seen with the menu folded.
  const integrations = useIntegrations(!!session?.authenticated && owner);
  const redCount = integrations.data?.lines.filter((l) => l.light === 'red').length ?? 0;
  // Friends by name in the menu (0.58.0): the most recently active first, at most MENU_FRIENDS; All friends has them all.
  const friends = useQuery({ queryKey: ['friends'], queryFn: () => api<{ friends: MenuFriend[] }>('/friends'), enabled: !!session?.authenticated && owner });
  const friendList = [...(friends.data?.friends ?? [])].sort((a, b) => activity(b).localeCompare(activity(a)) || a.name.localeCompare(b.name));
  // The menu's sections (0.58.0, the owner's layout): the Stash is what you have; Acorns is games coming in and going out
  // (For sale and Sales; Stash updates too since 2026-10-16, PriceCharting's exports in and your new copies out).
  const inAcorns =
    path.startsWith('/wishlist') ||
    path === '/acorns' ||
    path === '/collection/add' ||
    path === '/coming' ||
    path === '/intake' ||
    path === '/collection/sale' ||
    path === '/collection/sales' ||
    path === '/updates' ||
    path === '/pc/wishlist';
  // On the way (D156): games bought that haven't arrived, shown on its own switch (Settings > Features: D195).
  const comingOn = useSetting('orders.page', true) === true && owner;
  const coming = useQuery({ queryKey: ['coming'], queryFn: () => api<{ items: unknown[] }>('/coming'), enabled: !!session?.authenticated && comingOn, staleTime: 60_000 });
  const comingCount = coming.data?.items.length ?? 0;
  // Intake (D265): every game on its way in, from bought to ripped, on its own switch.
  const intakeOn = useSetting('intake.page', true) === true && owner;
  // Statistics and Report are the Nutshell's (the Almanac's from 2026-10-06), with the consoles and sets; their addresses stay.
  const inNutshell = path.startsWith('/consoles') || path.startsWith('/series') || path.startsWith('/sets') || path === '/collection/statistics' || path === '/collection/report';
  // The PC library is the Stash's, its wishlist and deals Acorns' (the owner's idea, 2026-10-23: D165), counted apart.
  const inCollection = (path.startsWith('/collection') || path === '/pc') && !inAcorns && !inNutshell;
  const reviewBadge =
    reviewCount > 0 ? (
      <Badge size="xs" variant="light" color="yellow">
        {reviewCount}
      </Badge>
    ) : undefined;

  const link = (to: string, label: string, icon?: ReactNode, badge?: ReactNode) => (
    <NavLink key={to} component={Link} to={to} label={label} leftSection={icon} rightSection={badge} active={path === to} onClick={close} />
  );

  async function signOut() {
    if (!photos.mayLeave()) return;
    await api('/auth/logout', { method: 'POST' });
    // Store Mode's copy of the collection doesn't stay in the browser of someone who signed out.
    // Nor do photos still waiting to be saved.
    await Promise.all([clearCopy(), photos.drop()]);
    await queryClient.invalidateQueries({ queryKey: ['session'] });
    navigate('/');
  }

  return (
    <AppShell header={{ height: 56 }} navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }} footer={{ height: 64, collapsed: !phone }} padding="md">
      {/* The kit's chrome: header and menu a step darker than the page, a cade line under the header (0.47.0). */}
      <AppShell.Header style={{ background: 'var(--sc-chrome)', borderBottom: '2px solid var(--sc-cade)' }}>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap" className="sc-brand-bar">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Menu" />
            {/* The squirrel and the name lead home, to Today, from every page (the owner, 2026-10-06). */}
            <Link to="/today" className="sc-brand-link" aria-label={`${settings?.['general.instanceName'] || 'Squirrelcade'}: Today`} onClick={close}>
              <Brand name={settings?.['general.instanceName'] || 'Squirrelcade'} />
            </Link>
          </Group>
          <Group gap="xs" wrap="nowrap">
            {/* Scan in one tap, Store Mode with the camera already on: how it's used in a shop, on a phone (an icon there; a
                deep green button with its name on a wider screen, as the redesign draws it). Called Scan, what it does (D153). */}
            <Tooltip label="Scan a game">
              <ActionIcon component={Link} to="/store?scan=1" variant="subtle" color="gray" size="lg" aria-label="Scan a game" hiddenFrom="sm">
                <IconVideoFilled size={20} />
              </ActionIcon>
            </Tooltip>
            <Button component={Link} to="/store?scan=1" visibleFrom="sm" radius={10} style={DEEP_BUTTON} leftSection={<IconVideoFilled size={18} />} aria-label="Scan a game">
              Scan
            </Button>
            <HeaderSearch />
            <TalkButton />
            {owner && <ActivityIndicator />}
            <Menu position="bottom-end" withinPortal>
              <Menu.Target>
                <UnstyledButton aria-label={`Account: ${accountName}${owner ? '' : ' Viewer'}`}>
                  <Group gap={8} wrap="nowrap">
                    {session?.username ? (
                      <span className="sc-avatar sc-pixel" aria-hidden="true" data-letter={session.username.slice(0, 1).toUpperCase()} />
                    ) : (
                      <IconUser size={18} />
                    )}
                    <Text size="sm" visibleFrom="xs">
                      {accountName}
                    </Text>
                    {!owner && (
                      <Badge size="xs" variant="light" color="gray" visibleFrom="xs" style={{ textTransform: 'none' }}>
                        Viewer
                      </Badge>
                    )}
                    <IconChevronDown size={14} />
                  </Group>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                {owner ? (
                  <Menu.Item leftSection={<IconSettings size={16} />} component={Link} to="/settings/security">
                    Account and security
                  </Menu.Item>
                ) : (
                  <Menu.Item leftSection={<IconSettings size={16} />} onClick={() => setPassword(true)}>
                    Change password
                  </Menu.Item>
                )}
                {session?.via === 'session' && (
                  <Menu.Item leftSection={<IconLogout size={16} />} onClick={signOut}>
                    Sign out
                  </Menu.Item>
                )}
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs" style={{ background: 'var(--sc-chrome)', borderRight: '1px solid var(--sc-line)' }}>
        <AppShell.Section grow component={ScrollArea}>
          {link('/today', 'Today', <IconSun size={18} />)}
          {/* Check a shelf (D147), near the top for a phone in a store (T-406): a photo of a shelf, which games you have and need. */}
          {link('/store/photo', 'Check a shelf', <IconBooks size={18} />)}
          {/*
            Like Radarr's menus: a section opens its first page and shows its pages underneath, open while one of them is
            showing. A NavLink with pages under it cancels its own click (to fold them), so it navigates here.
            The Stash (the collection, named for what a squirrel keeps, 2026-10-06): the games you have, and keeping them
            up to date.
          */}
          {/* Each section says what it's for under its name, the rule the menu is sorted by (the owner, 2026-10-16). */}
          <NavLink label="Stash" description={SECTION_RULE.stash} leftSection={<StashMark size={16} />} opened={inCollection} href="/collection" onClick={() => navigate('/collection')} childrenOffset={28}>
            {link('/collection', 'Stash')}
            {/* The copies just in, finished in one place: condition, price paid, the rip, where it's kept (D161). */}
            {owner && link('/collection/recent', 'Recently added')}
            {link('/collection/copies', 'Copies')}
            {link('/collection/upgrades', 'Upgrades')}
            {owner && link('/collection/improve', 'Improve')}
            {playShown && link('/collection/backlog', 'Backlog')}
            {detailsShown && link('/collection/loans', 'Loans')}
            {detailsShown && link('/collection/places', 'Places')}
            {/* The collection audit (1.5.0, R05): shelf by shelf, what's logged and what isn't. */}
            {owner && link('/collection/audit', 'Collection audit')}
            {pcOn && link('/pc', 'PC library')}
          </NavLink>
          {/* Acorns: games coming in (the Acorns wishlist and its pages, On the way, Stash updates' exports) and going out
              (for sale, sold, Stash updates' sends to PriceCharting), and the ranking: the rules that give acorns (D121;
              the owner's layout in 0.58.0; Stash updates moved here 2026-10-16). */}
          <NavLink label="Acorns" description={SECTION_RULE.acorns} leftSection={<Acorn size={18} />} opened={inAcorns} href="/wishlist" onClick={() => navigate('/wishlist')} childrenOffset={28}>
            {owner && link('/collection/add', 'Add a game')}
            {comingOn && link('/coming', 'On the way', undefined, comingCount > 0 ? <Badge size="xs" variant="light" color="forest">{comingCount}</Badge> : undefined)}
            {intakeOn && link('/intake', 'Intake')}
            {owner && link('/updates', 'Stash updates')}
            {link('/wishlist', 'Acorns wishlist')}
            {link('/wishlist/coming-soon', 'Coming soon')}
            {link('/wishlist/past', 'Past releases')}
            {dealsOn && link('/wishlist/deals', 'Deals')}
            {detailsShown && link('/collection/sale', 'For sale')}
            {owner && link('/collection/sales', 'Sales')}
            {owner && link('/acorns', 'Acorns ranking')}
            {owner && link('/wishlist/rules', 'Your buying rules')}
            {pcOn && <NavLink component={Link} to="/pc/wishlist" label="PC wishlist" active={path === '/pc/wishlist' && pcView !== 'deals'} onClick={close} />}
            {pcOn && pricesOn && <NavLink component={Link} to="/pc/wishlist?view=deals" label="PC deals" active={path === '/pc/wishlist' && pcView === 'deals'} onClick={close} />}
          </NavLink>
          {/* The Nutshell (D163; Data until 2026-10-06, then the Almanac): your collection in a nutshell, the consoles with
              their catalogs, sets of your own, and the collection counted (Statistics) and listed to print (Report). */}
          <NavLink label="Nutshell" description={SECTION_RULE.nutshell} leftSection={<NutshellMark size={18} />} opened={inNutshell} href="/consoles" onClick={() => navigate('/consoles')} childrenOffset={28}>
            {link('/consoles', 'Consoles')}
            {link('/series', 'Series')}
            {link('/sets', 'Sets')}
            {link('/collection/statistics', 'Statistics')}
            {link('/collection/report', 'Report')}
          </NavLink>
          {/* Roots (D165): games in their time and since, each console's history and Top 100, the timeline; with the
              Top 100 lists and history on (Settings > Features). Its consoles and timeline stay linked from Platforms. */}
          {historyOn && (
            <NavLink label="Roots" description={SECTION_RULE.roots} leftSection={<RootsMark size={18} />} opened={path.startsWith('/roots')} href="/roots" onClick={() => navigate('/roots')} childrenOffset={28}>
              <NavLink component={Link} to="/roots" label="Consoles" active={path.startsWith('/roots') && !['timeline', 'now-in', 'time-machine', 'top20'].includes(rootsView ?? '')} onClick={close} />
              <NavLink component={Link} to="/roots?view=top20" label="Top 20" active={path === '/roots' && rootsView === 'top20'} onClick={close} />
              <NavLink component={Link} to="/roots?view=timeline" label="Timeline" active={path === '/roots' && rootsView === 'timeline'} onClick={close} />
              <NavLink component={Link} to="/roots?view=now-in" label="Now in" active={path === '/roots' && rootsView === 'now-in'} onClick={close} />
              <NavLink component={Link} to="/roots?view=time-machine" label="Time machine" active={path === '/roots' && rootsView === 'time-machine'} onClick={close} />
            </NavLink>
          )}
          {/* Leaves (D177): the magazine scans, with Leaves on (Settings > Features), for viewers when the owner lets them. */}
          {leavesOn && (owner || leavesViewers) && (
            <NavLink label="Leaves" description={SECTION_RULE.leaves} leftSection={<LeavesMark size={18} />} opened={path.startsWith('/leaves')} href="/leaves" onClick={() => navigate('/leaves')} childrenOffset={28}>
              <NavLink component={Link} to="/leaves" label="Magazines" active={path === '/leaves' || /^\/leaves\/(\d+|issue)/.test(path)} onClick={close} />
              <NavLink component={Link} to="/leaves/search" label="Search" active={path === '/leaves/search'} onClick={close} />
              {guidesOn && <NavLink component={Link} to="/leaves/guides" label="Guides" active={/^\/leaves\/guides?(\/|$)/.test(path)} onClick={close} />}
              {owner && <NavLink component={Link} to="/leaves/review" label="Review" active={path === '/leaves/review'} onClick={close} />}
            </NavLink>
          )}
          {/* Friends (0.56.0, D131): all of them, then each by name (their page has Compare and Trades), and adding one. */}
          {owner && (
            <NavLink label="Friends" leftSection={<IconUsersGroup size={18} />} opened={path.startsWith('/friends')} href="/friends" onClick={() => navigate('/friends')} childrenOffset={28}>
              {link('/friends', 'All friends', undefined, friendList.length > MENU_FRIENDS ? <Badge size="xs" variant="light" color="gray">{friendList.length}</Badge> : undefined)}
              {friendList.slice(0, MENU_FRIENDS).map((f) => (
                <NavLink key={f.id} component={Link} to={`/friends/${f.id}`} label={f.name} description={f.file ? undefined : 'No file yet'} active={path === `/friends/${f.id}`} onClick={close} />
              ))}
              <NavLink component={Link} to="/friends?add=1" label="Add a friend" leftSection={<IconPlus size={14} />} active={false} onClick={close} />
            </NavLink>
          )}
          {owner && (
            <NavLink component="button" type="button" label="Settings" leftSection={<IconSettings size={18} />} defaultOpened={path.startsWith('/settings')} childrenOffset={28}>
              {SETTINGS_PAGES.filter((p) => p.id !== 'wishlist' && (p.id !== 'pc' || pcOn)).map((p) => link(`/settings/${p.id}`, p.title))}
            </NavLink>
          )}
          {owner && (
            // Review sits under System (0.45.0); its count shows on System too, so it's seen with the menu folded.
            <NavLink
              component="button"
              type="button"
              label="System"
              leftSection={<IconServer size={18} />}
              rightSection={
                reviewCount + redCount > 0 ? (
                  <Badge size="xs" variant="light" color={redCount > 0 ? 'red' : 'yellow'}>
                    {reviewCount + redCount}
                  </Badge>
                ) : undefined
              }
              defaultOpened={path.startsWith('/system') || path === '/review'}
              childrenOffset={28}
            >
              {link('/review', 'Review', <IconListCheck size={16} />, reviewBadge)}
              {SYSTEM_PAGES.map((p) => link(p.path, p.label))}
            </NavLink>
          )}
          <NavLink component={Link} to="/help" label="Help" leftSection={<IconHelp size={18} />} active={path.startsWith('/help')} onClick={close} />
          {/* PriceCharting supports Squirrelcade's use of its values on one condition: credit it, with a link (2026-10-06). */}
          <Text size="xs" className="sc-muted" px="sm" pt="md" pb={0}>
            Values from{' '}
            <Anchor href="https://www.pricecharting.com" target="_blank" rel="noreferrer" size="xs" inherit>
              PriceCharting
            </Anchor>
          </Text>
          {/* The version this server runs, small and grey (D170, the owner: "visible, but not conspicuous"), so an update can be checked at a glance. */}
          {version && (
            <Text size="10px" className="sc-muted" px="sm" pb="xs" title="The version of Squirrelcade this server runs">
              Squirrelcade {version.replace(/-([0-9a-f]{7,})$/, ' · $1')}
            </Text>
          )}
        </AppShell.Section>
      </AppShell.Navbar>
      <PasswordModal opened={password} onClose={() => setPassword(false)} />

      <AppShell.Footer hiddenFrom="sm" withBorder={false}>
        <nav className="sc-tabbar" aria-label="Main places">
          {(
            [
              ['/today', 'Today', <IconSun size={22} />, path === '/today' || path === '/'],
              ['/collection', 'Stash', <StashMark size={20} />, inCollection],
            ] as [string, string, ReactNode, boolean][]
          ).map(([to, label, icon, on]) => (
            <Link key={to} to={to} className="sc-tab" aria-current={on ? 'page' : undefined} onClick={close}>
              {icon}
              {label}
            </Link>
          ))}
          <Link to="/store?scan=1" className="sc-tab" aria-current={path === '/store' ? 'page' : undefined} onClick={close}>
            <span className="sc-tab-store" aria-hidden="true">
              <IconVideoFilled size={18} />
            </span>
            Scan
          </Link>
          {shelfTab && (
            <Link to="/store/photo" className="sc-tab" aria-current={path === '/store/photo' ? 'page' : undefined} onClick={close}>
              <IconBooks size={22} />
              Shelf
            </Link>
          )}
          <Link to="/wishlist" className="sc-tab" aria-current={inAcorns ? 'page' : undefined} onClick={close}>
            <Acorn size={22} />
            Acorns
          </Link>
          <button type="button" className="sc-tab" aria-expanded={opened} onClick={toggle}>
            <IconMenu2 size={22} />
            More
          </button>
        </nav>
      </AppShell.Footer>

      <AppShell.Main>
        {children}
        {/* Any page opens a game here with GameTitle (the "game" URL parameter). */}
        <ErrorBoundary resetKey={location.search} compact>
          <GameDrawer />
        </ErrorBoundary>
      </AppShell.Main>
      <PhotoSaving floating />
    </AppShell>
  );
}
