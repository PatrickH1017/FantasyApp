"use client";

// Both rails (DESIGN_NOTES §11), composed from one shell: the left rail holds one roster
// panel per fantasy team the viewer owns; the right rail stacks the live scoreboard above
// the viewer's favourite NFL teams. The server (`SideRail`) decides the lists; the panels
// fetch their own data when they first show. Adding a panel is one entry here.

import { RailShell, Glyph, useMediaQuery, WIDE_QUERY, type RailPanel } from "@/components/rail/RailShell";
import { FavoritesPanel } from "@/components/rail/FavoritesPanel";
import { RosterPanel } from "@/components/rail/RosterPanel";
import { ScoreboardPanel } from "@/components/rail/ScoreboardPanel";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import type { RailTab } from "@/lib/queries/rail";

type Props = {
  /** The viewer's fantasy teams — the left rail. Empty means no left rail at all. */
  tabs: RailTab[];
  /** Signed in: the right rail also gets the favourite-teams card. */
  signedIn: boolean;
};

export function SideRailClient({ tabs, signedIn }: Props) {
  const wide = useMediaQuery(WIDE_QUERY);

  const left: RailPanel[] = tabs.map((tab) => ({
    id: tab.id,
    label: `${tab.name} — ${tab.league.name}`,
    icon: (size) => <TeamBadge team={tab} size={size} />,
    render: ({ onClose }) => <RosterPanel tab={tab} onClose={onClose} />,
  }));

  const right: RailPanel[] = [
    { id: "scoreboard", label: "Scoreboard", icon: (size) => <Glyph size={size}>🏈</Glyph>, render: ({ onClose }) => <ScoreboardPanel onClose={onClose} /> },
  ];
  if (signedIn) {
    right.push({ id: "favorites", label: "Your teams", icon: (size) => <Glyph size={size}>⭐</Glyph>, render: ({ onClose }) => <FavoritesPanel onClose={onClose} /> });
  }

  return (
    <>
      {left.length > 0 && <RailShell side="left" layout="tabs" panels={left} wide={wide} />}
      <RailShell side="right" layout="stack" panels={right} wide={wide} />
    </>
  );
}
