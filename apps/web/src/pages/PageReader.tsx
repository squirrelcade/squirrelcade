import { ActionIcon, Box, Group, NumberInput, Stack, Text } from '@mantine/core';
import { useHotkeys, useMediaQuery } from '@mantine/hooks';
import { IconArrowLeft, IconChevronLeft, IconChevronRight, IconZoomIn, IconZoomOut } from '@tabler/icons-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useSetting } from '../hooks';
import { clampPage, pageBefore, spreadAt } from '../spread';

/**
 * A scan's pages (D177), a magazine's or a guide's: a page at a time on a phone, two side by side on a wide screen
 * (Settings > Magazines), turned by the arrows, the arrow keys or a swipe; zoomed with the buttons or a double tap. It
 * opens at ?page=, or where it was left.
 */
export function PageReader({
  back,
  title,
  pages,
  src,
  placeKey,
  extra,
  overlay,
  still = false,
  children,
}: {
  back: { to: string; label: string };
  title: ReactNode;
  pages: number;
  /** A page's picture, for a width in CSS pixels. */
  src: (n: number, width: number) => string;
  /** Where this browser keeps the place. */
  placeKey: string;
  /** More buttons, after the page arrows. */
  extra?: (left: number) => ReactNode;
  /** What's drawn over a page. */
  overlay?: (n: number, img: HTMLImageElement | null) => ReactNode;
  /** No edge arrows: the page is being drawn on. */
  still?: boolean;
  /** What stands under the pages. */
  children?: ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const wide = useMediaQuery('(min-width: 62em)') ?? false;
  const twoPages = useSetting('magazines.twoPages', true) && wide;
  const edgeArrows = useSetting('magazines.edgeArrows', true);
  const stored = (() => {
    try {
      return Number(localStorage.getItem(placeKey)) || 1;
    } catch {
      return 1;
    }
  })();
  const page = Math.max(1, Number(params.get('page')) || stored);
  const [zoom, setZoom] = useState(1);
  const { left, shown } = spreadAt(page, pages, twoPages);
  const step = shown.length;
  const go = (n: number) => {
    const to = clampPage(n, pages);
    try {
      localStorage.setItem(placeKey, String(to));
    } catch {
      // Storage off: the place isn't kept.
    }
    const next = new URLSearchParams(params);
    next.set('page', String(to));
    // The state says where the reader was opened from, for the way back.
    setParams(next, { replace: true, state });
  };
  const forward = () => go(left + step);
  const backward = () => go(pageBefore(left, twoPages));
  useHotkeys([
    ['ArrowRight', forward],
    ['ArrowLeft', backward],
  ]);
  const touch = useRef<number | null>(null);
  // The edge arrows stand inside the scroll bar, so it can still be dragged.
  const scroller = useRef<HTMLDivElement | null>(null);
  const [scrollBar, setScrollBar] = useState(0);
  const measure = () => {
    const el = scroller.current;
    if (el) setScrollBar(el.offsetWidth - el.clientWidth);
  };
  const imgs = useRef<(HTMLImageElement | null)[]>([]);
  const [, setLoaded] = useState(0);
  useEffect(() => setZoom(1), [left]);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [zoom, left]);
  return (
    <Stack gap="xs">
      <Group justify="space-between" wrap="wrap" gap="xs">
        <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
          <ActionIcon component={Link} to={back.to} variant="subtle" aria-label={back.label}>
            <IconArrowLeft size={18} />
          </ActionIcon>
          <Text fw={600} truncate>
            {title}
          </Text>
        </Group>
        <Group gap={4}>
          <ActionIcon variant="default" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} aria-label="Zoom out" disabled={zoom <= 1}>
            <IconZoomOut size={16} />
          </ActionIcon>
          <ActionIcon variant="default" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} aria-label="Zoom in">
            <IconZoomIn size={16} />
          </ActionIcon>
          <ActionIcon variant="default" onClick={backward} disabled={left <= 1} aria-label="Previous page">
            <IconChevronLeft size={16} />
          </ActionIcon>
          <NumberInput size="xs" w={70} min={1} max={pages} value={page} onChange={(v) => typeof v === 'number' && go(v)} aria-label="Page" />
          <Text size="xs" c="dimmed">
            of {pages}
          </Text>
          <ActionIcon variant="default" onClick={forward} disabled={left + step > pages} aria-label="Next page">
            <IconChevronRight size={16} />
          </ActionIcon>
          {extra?.(left)}
        </Group>
      </Group>
      <Box pos="relative">
        <Box
          ref={scroller}
          style={{ overflow: 'auto', maxHeight: 'calc(100dvh - 140px)', touchAction: zoom > 1 ? 'pan-x pan-y' : 'pan-y' }}
          onTouchStart={(e) => {
            touch.current = zoom === 1 ? (e.touches[0]?.clientX ?? null) : null;
          }}
          onTouchEnd={(e) => {
            const start = touch.current;
            const end = e.changedTouches[0]?.clientX;
            touch.current = null;
            if (start === null || end === undefined || Math.abs(end - start) < 60) return;
            if (end < start) forward();
            else backward();
          }}
          onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
        >
          <Group gap={4} wrap="nowrap" justify="center" align="flex-start" style={{ width: `${zoom * 100}%` }}>
            {shown.map((n, k) => (
              <Box key={n} pos="relative" style={{ flex: `0 1 ${100 / shown.length}%`, lineHeight: 0 }}>
                <img
                  ref={(el) => {
                    imgs.current[k] = el;
                  }}
                  src={src(n, (window.innerWidth * zoom) / shown.length)}
                  alt={`Page ${n}`}
                  style={{ width: '100%', height: 'auto', display: 'block' }}
                  onLoad={() => {
                    setLoaded((x) => x + 1);
                    measure();
                  }}
                />
                {overlay?.(n, imgs.current[k] ?? null)}
              </Box>
            ))}
          </Group>
        </Box>
        {/* A comic reader's turn (the owner: "a full page, but really narrow sort of arrow to the left and right"). */}
        {edgeArrows && !still && left > 1 && (
          <button type="button" className="sc-edge-turn sc-edge-turn-back" onClick={backward} aria-label="Back a page" title="Back a page">
            <IconChevronLeft size={20} />
          </button>
        )}
        {edgeArrows && !still && left + step <= pages && (
          <button type="button" className="sc-edge-turn sc-edge-turn-on" style={{ right: scrollBar }} onClick={forward} aria-label="Forward a page" title="Forward a page">
            <IconChevronRight size={20} />
          </button>
        )}
      </Box>
      {children}
      {/* The next pages, fetched ahead so a turn is at once. */}
      <div style={{ display: 'none' }} aria-hidden="true">
        {[left + step, left + step + 1].filter((n) => n <= pages).map((n) => (
          <img key={n} src={src(n, (window.innerWidth * zoom) / shown.length)} alt="" loading="eager" />
        ))}
      </div>
    </Stack>
  );
}
