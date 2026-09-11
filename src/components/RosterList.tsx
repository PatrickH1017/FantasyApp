import Link from "next/link";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import type { PlayerSummary } from "@/lib/queries/players";

type Props = { players: PlayerSummary[] };

/** Read-only grid of a team (public profiles): avatars, names, and injury badges. */
export function RosterList({ players }: Props) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {players.map((p) => (
        <li key={p.id}>
          <Link
            href={`/players/${p.id}`}
            className="flex items-center gap-3 rounded-xl border border-edge bg-card px-3 py-2 transition-colors hover:border-accent"
          >
            <PlayerAvatar
              name={p.name}
              photoUrl={p.photoUrl}
              size={36}
              injuryStatus={p.injuryStatus}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-medium">{p.name}</span>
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
