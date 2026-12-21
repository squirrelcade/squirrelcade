import { Alert, Anchor, Badge, Button, Card, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { IconExternalLink, IconPackages } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router';
import { Acorns, Chest } from '../Acorn';
import { api } from '../api';
import { ConsoleMark } from '../ConsoleMark';
import { GameTitle } from '../GameDrawer';
import { money } from '../format';
import { usePageTitle, useSetting } from '../hooks';

/** One game of a lot, as Deal check read it (GET /api/v1/deal-check/lot/:id). */
interface LotGame {
  words: string;
  from: string;
  answer: {
    title: string;
    platform: string | null;
    platformKey: string | null;
    answer: 'own' | 'elsewhere' | 'maybe' | 'need';
    why: string;
    match: { title: string } | null;
    wishlist: { acorns: number } | null;
    valueCents: number | null;
    chest: 'own' | 'coming' | 'elsewhere' | 'none';
    ownedOn: string[];
    marks: { key: string; name: string; owned: boolean }[];
  };
}

interface KeptLot {
  title: string;
  priceCents: number | null;
  shippingCents: number | null;
  url: string | null;
  checkedAt: string;
  games: LotGame[];
  verdict: {
    verdict: 'worth-a-look' | 'maybe' | 'skip';
    why: string;
    newGames: number;
    wishlistGames: number;
    dupes: number;
    unsure: number;
    totalCents: number | null;
    perNewGameCents: number | null;
  };
  prompt: string;
  leftOut: number;
}

const SAID = { 'worth-a-look': 'Worth a look', maybe: 'Maybe', skip: 'Skip' } as const;
const TONE = { 'worth-a-look': 'go', maybe: 'warn', skip: 'plain' } as const;

/** What the owner has of a game, in words, beside its chest. */
const HAVE = { own: 'Owned', coming: 'On the way', elsewhere: 'Owned on another console', none: 'Not owned' } as const;

function Game({ g, currency }: { g: LotGame; currency: string }) {
  const a = g.answer;
  const title = a.match?.title ?? a.title;
  const have = a.answer === 'maybe' ? 'Not sure' : HAVE[a.chest];
  const yours = a.chest === 'own' || a.chest === 'elsewhere';
  const chestSays = a.chest === 'elsewhere' ? `Stash (owned on ${a.ownedOn.join(', ')}, not this console)` : yours ? 'Stash (owned)' : 'Stash (unowned)';
  return (
    <Card withBorder padding="sm">
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="sm">
        <Group wrap="nowrap" align="flex-start" gap="xs" style={{ minWidth: 0 }}>
          <Chest owned={yours} label={chestSays} />
          <Stack gap={4} style={{ minWidth: 0 }}>
            {a.platformKey ? (
              <GameTitle platformKey={a.platformKey} title={title} fw={600} size="sm">
                {title}
              </GameTitle>
            ) : (
              <Text size="sm" fw={600}>
                {title}
              </Text>
            )}
            <Text size="xs" c="dimmed">
              {have}
              {a.platform ? ` · ${a.platform}` : ''}
              {a.valueCents != null ? ` · ${money(a.valueCents, currency)}` : ''}
            </Text>
            {a.marks.length > 0 && (
              <Group gap={4}>
                {a.marks.map((m) => (
                  <ConsoleMark key={m.key} platformKey={m.key} name={m.name} owned={m.owned} />
                ))}
              </Group>
            )}
            {g.words.toLowerCase() !== title.toLowerCase() && (
              <Text size="xs" c="dimmed">
                Read as “{g.words}” from the {g.from}
              </Text>
            )}
          </Stack>
        </Group>
        {a.wishlist && <Acorns n={a.wishlist.acorns} />}
      </Group>
    </Card>
  );
}

/**
 * One eBay lot's page (T-779): every game Deal check read in it, owned or not, with the acorns of the ones wanted.
 * The server keeps the last few checks in memory, so an old link asks for the lot to be checked again.
 */
export function LotPage() {
  const { id } = useParams();
  const appName = useSetting('general.instanceName', 'Squirrelcade') || 'Squirrelcade';
  usePageTitle('Lot', appName);
  const currency = useSetting('general.currency', 'USD') || 'USD';
  const [copied, setCopied] = useState(false);
  const lot = useQuery({
    queryKey: ['lot', id],
    queryFn: () => api<KeptLot>(`/deal-check/lot/${encodeURIComponent(id ?? '')}`),
    retry: false,
  });

  if (lot.isPending) return <Loader />;
  if (lot.error || !lot.data)
    return (
      <Alert title="This lot check is gone">
        Squirrelcade only keeps the last few lots it checked. Click the lot badge on the listing to check it again.
      </Alert>
    );

  const { title, url, priceCents, shippingCents, games, verdict: v, prompt, leftOut } = lot.data;
  // Wanted first (most acorns), then the other games not owned, the doubtful ones, and the ones already owned.
  const rank = (g: LotGame) => (g.answer.answer === 'maybe' ? 2 : g.answer.chest === 'none' || g.answer.chest === 'elsewhere' ? 1 : 3);
  const sorted = [...games].sort((x, y) => (y.answer.wishlist?.acorns ?? -1) - (x.answer.wishlist?.acorns ?? -1) || rank(x) - rank(y));

  return (
    <Stack maw={720}>
      <Group gap="xs">
        <Badge color="grape" size="lg" leftSection={<IconPackages size={14} />}>
          Lot of {games.length}
        </Badge>
      </Group>
      <Title order={2}>{title}</Title>
      <Group gap="md">
        {priceCents != null && (
          <Text fw={600}>
            {money(priceCents, currency)}
            {shippingCents ? ` + ${money(shippingCents, currency)} shipping` : ''}
          </Text>
        )}
        {url && /^https:\/\//i.test(url) && (
          <Anchor href={url} target="_blank" rel="noreferrer">
            <Group gap={4}>
              Open the listing
              <IconExternalLink size={14} />
            </Group>
          </Anchor>
        )}
      </Group>
      <div className="sc-verdict" data-tone={TONE[v.verdict]}>
        <span className="sc-verdict-word">{SAID[v.verdict]}</span>
        <span className="sc-verdict-reason">{v.why}</span>
      </div>
      <Text size="sm">
        {v.newGames} new to you · {v.wishlistGames} on your wishlist · {v.dupes} you have
        {v.unsure ? ` · ${v.unsure} unsure` : ''}
        {v.perNewGameCents != null ? ` · ${money(v.perNewGameCents, currency)} per new game` : ''}
        {leftOut ? ` · ${leftOut} not checked (too many for one go)` : ''}
      </Text>
      <Group>
        <Button
          variant="default"
          onClick={() => {
            void navigator.clipboard?.writeText(prompt).then(() => setCopied(true));
          }}
        >
          {copied ? 'Copied' : 'Copy prompt for Claude'}
        </Button>
      </Group>
      {sorted.map((g, i) => (
        <Game key={`${g.words}|${i}`} g={g} currency={currency} />
      ))}
    </Stack>
  );
}
