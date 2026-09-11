import Link from "next/link";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { InjuryBadge } from "@/components/InjuryBadge";
import { compactNumber } from "@/lib/format";
import type { TrendingEntry } from "@/lib/queries/trending";

function reason(entry: TrendingEntry): string {
  if (entry.activityScore > 0) {
    const a = entry.activity;
    const parts: string[] = [];
    const posts = a.userThreads + a.seededThreads;
    if (posts) parts.push(`${posts} ${posts === 1 ? "post" : "posts"}`);
    if (a.comments) parts.push(`${a.comments} ${a.comments === 1 ? "comment" : "comments"}`);
    if (a.votes) parts.push(`${a.votes} ${a.votes === 1 ? "vote" : "votes"}`);
    return parts.join(" · ");
  }
  if (entry.player.trendingAdds) {
    return `🔥 +${compactNumber(entry.player.trendingAdds)} adds on Sleeper`;
  }
  return "";
}

export function TrendingStrip({ entries }: { entries: TrendingEntry[] }) {
  if (entries.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">
        Nothing is trending yet. Run <code className="rounded bg-hover px-1">npm run sync</code> to
        pull players and news, then start a thread.
      </p>
    );
  }

  return (
    <div className="scroll-strip -mx-4 flex gap-3 overflow-x-auto px-4 pb-2">
      {entries.map(({ player, ...entry }) => (
        <Link
          key={player.id}
          href={`/players/${player.id}`}
          className="flex w-44 shrink-0 flex-col gap-2 rounded-xl border border-edge bg-card p-3 transition-colors hover:border-accent"
        >
          <div className="flex items-center gap-2">
            <PlayerAvatar name={player.name} photoUrl={player.photoUrl} size={36} />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold leading-tight">{player.name}</div>
              <div className="text-xs text-muted">
                {player.position} · {player.team ?? "FA"}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
            <span className="truncate">{reason({ player, ...entry })}</span>
            <InjuryBadge status={player.injuryStatus} bodyPart={player.injuryBodyPart} />
          </div>
        </Link>
      ))}
    </div>
  );
}
