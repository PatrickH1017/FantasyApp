"use client";

// The bar across the top of every page inside one league — where ESPN puts League /
// My Team / Players / Settings. Scrolls sideways on a phone. Which item is "current" is
// worked out from the path, so it needs no props beyond the league.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ManagerViewToggle } from "@/components/fantasy/ManagerViewToggle";
import type { LeagueNavData } from "@/lib/queries/fantasy";

type Item = { label: string; href: string; current: (path: string) => boolean; emphasis?: boolean };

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
    }
    if (s!.hasDraft || s!.status === "SETUP") {
      items.push({
        label: s!.status === "DRAFTING" ? "Draft room" : "Draft",
        href: `${seasonBase}/draft`,
        current: (p) => p.startsWith(`${seasonBase}/draft`),
        emphasis: s!.status === "DRAFTING",
      });
    }
  }
  items.push({ label: "History", href: `${base}#history`, current: () => false });
  // Settings is the commissioner's page; a manager sees the read-only version of it.
  items.push({ label: "Settings", href: `${base}/settings`, current: (p) => p.startsWith(`${base}/settings`) || p.startsWith(`${base}/import`) });

  return (
    <nav aria-label={`${league.name} sections`} className="mb-5 border-b border-edge">
      <div className="scroll-hidden -mb-px flex gap-1 overflow-x-auto pb-px">
        {items.map((item) => {
          const active = item.current(pathname);
          return (
            <Link
              key={item.label}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                active ? "border-accent text-fg" : `border-transparent hover:text-fg ${item.emphasis ? "text-accent" : "text-muted"}`
              }`}
            >
              {item.label}
            </Link>
          );
        })}
        {league.isCommissioner && <ManagerViewToggle managerView={Boolean(league.managerView)} />}
      </div>
    </nav>
  );
}
