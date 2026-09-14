// "Would going back keep you on LeagueWinner, and where would it land?" — the router has no
// API for that, and the obvious substitutes lie. `document.referrer` keeps whatever the
// document loaded with through every client-side navigation (so a thread opened from the
// homepage still claims it came from Google), and `history.length` counts entries belonging
// to other sites. So we keep our own picture of the stack: NavHistoryProbe reports the URL
// as it renders, BackLink says when it jumps, and anything we can't account for falls back
// to a plain link — the cost of guessing wrong is dumping someone out of the site.
//
// Browser-only state. The probe never calls in during server rendering: this module lives
// as long as the server process, and one visitor's navigation must not look like history to
// the next visitor's cold page load.

/** Path of each history entry this document knows about. Index 0 is the entry it loaded with. */
let entries: string[] = [];
/** Where in `entries` we currently are. -1 until the first report. */
let index = -1;
/** The URL we believe the tab is showing, so the same URL reported twice counts once. */
let current: { pathname: string; search: string } | null = null;
/** Steps BackLink asked the browser to take, until one of the two halves below applies them. */
let pendingBack = 0;
/** Set once a jump has been applied, so the other half knows its turn is already spoken for. */
let appliedBack = false;
/** The browser's own back button moved us somewhere we can't place. Then we stop guessing. */
let trusted = true;

export function noteUrl(pathname: string, search: string): void {
  if (current && current.pathname === pathname && current.search === search) return;
  current = { pathname, search };

  if (index < 0) {
    // The entry the document loaded with — not a move we made.
    entries = [pathname];
    index = 0;
    return;
  }
  // Our own jump reaches us twice — as this re-render and as the popstate event — and the
  // order isn't ours to choose: the router registers its popstate listener before ours, so
  // the new URL is usually rendered first. Whichever arrives first applies the move; the
  // other recognises that its turn is already spoken for and stays out of it.
  if (applyPendingBack() || takeAppliedBack()) return;

  // A push replaces anything that was ahead of us, exactly like the real history stack.
  entries = entries.slice(0, index + 1);
  entries.push(pathname);
  index = entries.length - 1;
}

/** BackLink announces its jump here, so going back doesn't cost us track of where we are. */
export function noteBackJump(steps: number): void {
  pendingBack = steps;
  appliedBack = false;
}

/** popstate. Ours is bookkeeping; anyone else's is the back/forward buttons, which we can't place. */
export function noteHistoryMoved(): void {
  if (applyPendingBack() || takeAppliedBack()) return;
  trusted = false;
}

function applyPendingBack(): boolean {
  if (pendingBack === 0) return false;
  index = Math.max(0, index - pendingBack);
  pendingBack = 0;
  appliedBack = true;
  return true;
}

function takeAppliedBack(): boolean {
  if (!appliedBack) return false;
  appliedBack = false;
  return true;
}

/**
 * How many entries "back" must skip to reach the last page with a different path — the sort
 * tabs you flipped on the way don't count as somewhere you came from. 0 means there's
 * nothing of ours back there (a shared link opened cold, a refresh, an arrival from another
 * site), and the caller should use its own fallback destination instead.
 */
export function backSteps(): number {
  if (!trusted || index < 0) return 0;
  const here = entries[index];
  let i = index - 1;
  while (i >= 0 && entries[i] === here) i -= 1;
  return i >= 0 ? index - i : 0;
}
