/**
 * The title "It's here" starts from, for a listing that isn't matched to a game: the name the person typed in the
 * search, even when they picked none of its results, before the shop's own title.
 */
export function hereTitle(item: { title?: string | null; listingTitle?: string | null } | null, typed: string): string {
  return typed.trim() || item?.title || item?.listingTitle || '';
}
