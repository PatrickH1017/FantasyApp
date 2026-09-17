"use client";

// Both rails (DESIGN_NOTES §11), composed from one shell: the left rail holds one roster
// panel per fantasy team the viewer owns; the right rail stacks the live scoreboard above
// the viewer's favourite NFL teams. The server (`SideRail`) decides the lists; the panels
// fetch their own data when they first show. Adding a panel is one entry here.

import { usePathname } from "next/navigation";
import { RailShell, Glyph, useMediaQuery, WIDE_QUERY, type RailPanel } from "@/components/rail/RailShell";
import { LeaguePanel } from "@/components/rail/LeaguePanel";
import { CommunitiesPanel } from "@/components/rail/CommunitiesPanel";
import { FavoritesPanel } from "@/components/rail/FavoritesPanel";
import { RosterPanel } from "@/components/rail/RosterPanel";
import { ScoreboardPanel } from "@/components/rail/ScoreboardPanel";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import type { RailTab } from "@/lib/queries/rail";

type Props = {
  /** The viewer's fantasy teams — the left rail's roster tabs (the Communities tab is always there). */
  tabs: RailTab[];
  /** Signed in: the right rail also gets the favourite-teams card. */
  signedIn: boolean;
};

/** On a league's pages the right rail's lower card is that league (DESIGN_NOTES §11). */
const LEAGUE_ROUTE = /^\/fantasy\/([A-Za-z0-9_-]+)(?:\/|$)/;
const NOT_LEAGUES = new Set(["join", "new"]);

export function SideRailClient({ tabs, signedIn }: Props) {
  const wide = useMediaQuery(WIDE_QUERY);
  const pathname = usePathname();
  const leagueMatch = LEAGUE_ROUTE.exec(pathname);
  const leagueId = leagueMatch && !NOT_LEAGUES.has(leagueMatch[1]) ? leagueMatch[1] : null;

  const left: RailPanel[] = tabs.map((tab) => ({
    id: tab.id,
    label: `${tab.name} — ${tab.league.name}`,
    icon: (size) => <TeamBadge team={tab} size={size} />,
    render: ({ onClose }) => <RosterPanel tab={tab} onClose={onClose} />,
  }));
  // Communities is the rail's second idea from the original ask (DESIGN_NOTES §11) — everyone gets it.
  left.push({ id: "communities", label: "Communities", icon: (size) => <Glyph size={size}>💬</Glyph>, render: ({ onClose }) => <CommunitiesPanel onClose={onClose} /> });

  const right: RailPanel[] = [
    { id: "scoreboard", label: "Scoreboard", icon: (size) => <Glyph size={size}>🏈</Glyph>, render: ({ onClose }) => <ScoreboardPanel onClose={onClose} /> },
  ];
  if (leagueId) {
    // The Hub and its season pages: the league's polls, members and settings take the
    // favourites card's slot (owner request); favourites are one click away anywhere else.
    right.push({ id: `league:${leagueId}`, label: "League", icon: (size) => <Glyph size={size}>🏛️</Glyph>, render: ({ onClose }) => <LeaguePanel leagueId={leagueId} onClose={onClose} /> });
  } else if (signedIn) {
    right.push({ id: "favorites", label: "Your teams", icon: (size) => <Glyph size={size}>⭐</Glyph>, render: ({ onClose }) => <FavoritesPanel onClose={onClose} /> });
  }

  return (
    <>
      <RailShell side="left" layout="tabs" panels={left} wide={wide} />
      <RailShell side="right" layout="stack" panels={right} wide={wide} />
    </>
  );
}
