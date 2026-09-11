import Link from "next/link";
import { InjuryBadge } from "@/components/InjuryBadge";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import type { PlayerSummary } from "@/lib/queries/players";

type Props = {
  players: PlayerSummary[];
  /** "grid" for profile pages, "strip" for the compact homepage row. */
  variant?: "grid" | "strip";
};

/** Read-only view of a team: avatars, names, and — the part that matters on Sunday — injury badges. */
export function RosterList({ players, variant = "grid" }: Props) {
  if (variant === "strip") {
    return (
      <div className="scroll-strip -mx-4 flex gap-2 overflow-x-auto px-4 pb-2">
        {players.map((p) => (
          <Link
            key={p.id}
            href={`/players/${p.id}`}
            className="flex shrink-0 items-center gap-2 rounded-full border border-edge bg-card py-1 pl-1 pr-3 text-sm transition-colors hover:border-accent"
          >
            <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={28} />
            <span className="font-medium">{p.name}</span>
            <span className="text-xs text-muted">{p.position}</span>
            <InjuryBadge status={p.injuryStatus} bodyPart={p.injuryBodyPart} />
          </Link>
        ))}
      </div>
    );
  }

  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {players.map((p) => (
        <li key={p.id}>
          <Link
            href={`/players/${p.id}`}
            className="flex items-center gap-3 rounded-xl border border-edge bg-card px-3 py-2 transition-colors hover:border-accent"
          >
            <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={32} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-medium">{p.name}</span>
                <InjuryBadge status={p.injuryStatus} bodyPart={p.injuryBodyPart} />
              </div>
              <div className="text-xs text-muted">
                {p.position} · {p.team ?? "FA"}
              </div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
