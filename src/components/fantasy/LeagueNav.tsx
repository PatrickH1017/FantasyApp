"use client";

// The bar across the top of every page inside one league — where ESPN puts League /
// My Team / Players / Settings. Scrolls sideways on a phone. Which item is "current" is
// worked out from the path, so it needs no props beyond the league.

import { usePathname } from "next/navigation";
import { TabLink } from "@/components/TabLink";
import { ManagerViewToggle } from "@/components/fantasy/ManagerViewToggle";
import type { LeagueNavData } from "@/lib/queries/fantasy";

type Item = { label: string; href: string; current: (path: string) => boolean; emphasis?: boolean; badge?: number };

export function LeagueNav({ league }: { league: LeagueNavData }) {
  const pathname = usePathname();
  const base = `/fantasy/${league.id}`;
  const s = league.season;
  const seasonBase = s ? `${base}/${s.year}` : null;

  const items: Item[] = [];
  // Your own team comes first — it's where you go most.
  if (seasonBase && league.myTeamSeasonId) {
    const mine = `${seasonBase}/teams/${league.myTeamSeasonId}`;
    items.push({ label: "My roster", href: mine, current: (p) => p === mine, emphasis: true });
  }
  items.push({ label: "League hub", href: base, current: (p) => p === base });
  if (seasonBase) {
    items.push({
      label: s!.status === "SETUP" ? `${s!.year} season` : s!.status === "COMPLETE" ? `${s!.year} standings` : "Standings",
      href: seasonBase,
      current: (p) => p === seasonBase,
    });
    if (s!.status === "IN_SEASON" || s!.status === "PLAYOFFS" || s!.status === "COMPLETE") {
      items.push({
        label: "Scoreboard",
        href: `${seasonBase}/scoreboard`,
        current: (p) => p.startsWith(`${seasonBase}/scoreboard`) || p.startsWith(`${seasonBase}/matchups`),
      });
    }
    items.push({
      label: "Teams",
      href: `${seasonBase}/teams`,
      current: (p) => p.startsWith(`${seasonBase}/teams`) && p !== `${seasonBase}/teams/${league.myTeamSeasonId}`,
    });
    if (s!.status === "IN_SEASON" || s!.status === "PLAYOFFS") {
      items.push({ label: "Free agents", href: `${seasonBase}/players`, current: (p) => p.startsWith(`${seasonBase}/players`) });
      // The badge is the point of this tab: it's how you learn someone sent you an offer.
      items.push({
        label: "Trades",
        href: `${seasonBase}/trades`,
        current: (p) => p.startsWith(`${seasonBase}/trades`),
        badge: league.pendingTrades,
        emphasis: league.pendingTrades > 0,
      });
    }
    // The draft room and settings are staff-only pages; a visitor reading the demo would
    // just hit a 404, so they don't go in the bar.
    if (league.staff && (s!.hasDraft || s!.status === "SETUP")) {
      items.push({
        label: s!.status === "DRAFTING" ? "Draft room" : "Draft",
        href: `${seasonBase}/draft`,
        current: (p) => p.startsWith(`${seasonBase}/draft`),
        emphasis: s!.status === "DRAFTING",
      });
    }
  }
  // Its own page now (DESIGN_NOTES §11): seasons, all-time, head-to-head — the Hub is this season.
  items.push({ label: "History", href: `${base}/history`, current: (p) => p.startsWith(`${base}/history`) });
  // Settings is the commissioner's page; a manager sees the read-only version of it.
  if (league.staff) {
    items.push({ label: "Settings", href: `${base}/settings`, current: (p) => p.startsWith(`${base}/settings`) || p.startsWith(`${base}/import`) });
  }

  return (
    // The tabs scroll sideways; the manager-view toggle sits outside that strip so it is
    // always in view — it is how a commissioner gets back, and it must never be swiped off.
    <nav aria-label={`${league.name} sections`} className="mb-5 flex items-end gap-2 border-b border-edge">
      <div className="scroll-strip -mb-px flex min-w-0 flex-1 gap-1 overflow-x-auto pb-px">
        {items.map((item) => {
          const active = item.current(pathname);
          return (
            <TabLink
              key={item.label}
              href={item.href}
              current={active}
              className={`shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                active ? "border-accent text-fg" : `border-transparent hover:text-fg ${item.emphasis ? "text-accent" : "text-muted"}`
              }`}
            >
              {item.label}
              {item.badge ? (
                <span className="ml-1.5 rounded-full bg-accent px-1.5 py-px text-[10px] font-bold text-accent-fg" aria-label={`${item.badge} waiting`}>
                  {item.badge}
                </span>
              ) : null}
            </TabLink>
          );
        })}
      </div>
      {league.isCommissioner && (
        <div className="shrink-0 pb-1.5">
          <ManagerViewToggle managerView={Boolean(league.managerView)} />
        </div>
      )}
    </nav>
  );
}
