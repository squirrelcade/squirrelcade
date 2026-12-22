import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

/**
 * Brings the part of the page a link named (its #hash) into view, once: a link to "/coming#coming-12" lands on
 * that entry rather than the top of the page. `ready` is false while the page is still loading what it shows.
 */
export function useHashScroll(ready = true): void {
  const { hash } = useLocation();
  const done = useRef('');
  useEffect(() => {
    if (!ready || !hash || done.current === hash) return;
    const el = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!el) return;
    done.current = hash;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash, ready]);
}
