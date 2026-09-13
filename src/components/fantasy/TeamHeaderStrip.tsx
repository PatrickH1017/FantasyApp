import Link from "next/link";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { waiverLabel } from "@/lib/fantasy/waivers";
import type { TeamHeader, TeamMatchupCard } from "@/lib/queries/fantasy";

type Props = { header: TeamHeader; leagueId: string; year: number; regularSeasonWeeks: number; teamSeasonId: string };

/** ESPN-style strip above a roster: this week's game, next week's, and the waiver position. */
export function TeamHeaderStrip({ header, leagueId, year, regularSeasonWeeks, teamSeasonId }: Props) {
  const { current, next, waiverPriority, waiverOrder } = header;
  if (!current && !next && waiverPriority === null) return null;
  return (
    <section className="mb-6 grid gap-3 sm:grid-cols-3">
      {current && <MatchupPanel card={current} label={current.scored ? "Last game" : "This week"} leagueId={leagueId} year={year} regularSeasonWeeks={regularSeasonWeeks} from={teamSeasonId} highlight />}
      {next && <MatchupPanel card={next} label="Next week" leagueId={leagueId} year={year} regularSeasonWeeks={regularSeasonWeeks} from={teamSeasonId} />}
      <div className="rounded-xl border border-edge bg-card p-3">
        <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">Waiver order</div>
        <div className="mt-1 text-lg font-bold">{waiverLabel(waiverPriority, waiverOrder.length)}</div>
        <div className="mt-1 truncate text-xs text-muted" title={waiverOrder.map((t, i) => `${i + 1}. ${t.name}`).join("\n")}>
          {waiverOrder.slice(0, 3).map((t, i) => `${i + 1}. ${t.name}`).join(" · ")}
          {waiverOrder.length > 3 && " …"}
        </div>
        <p className="mt-1 text-[11px] text-muted">A pickup sends you to the back.</p>
      </div>
    </section>
  );
}

function MatchupPanel({
  card,
  label,
  leagueId,
  year,
  regularSeasonWeeks,
  from,
  highlight = false,
}: {
  card: TeamMatchupCard;
  label: string;
  leagueId: string;
  year: number;
  regularSeasonWeeks: number;
  /** The roster this panel sits on — the box score sends you back here. */
  from: string;
  highlight?: boolean;
}) {
  const weekLabel = card.isPlayoff ? `Playoffs · round ${card.week - regularSeasonWeeks}` : `Week ${card.week}`;
  return (
    <Link href={`/fantasy/${leagueId}/${year}/matchups/${card.matchupId}?from=${from}`} className={`rounded-xl border p-3 transition-colors hover:border-accent ${highlight ? "border-accent" : "border-edge"} bg-card`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</span>
        <span className="text-[10px] text-muted">{weekLabel}</span>
      </div>
      {card.opponent ? (
        <>
          <div className="mt-1 flex items-center gap-2">
            <TeamBadge team={{ name: card.opponent.name, logo: card.opponent.logo, logoColor: card.opponent.logoColor }} size={28} />
            <div className="min-w-0">
              <div className="text-[11px] text-muted">{card.home ? "vs" : "@"}</div>
              <div className="truncate text-sm font-semibold">{card.opponent.name}</div>
            </div>
          </div>
          {card.scored ? (
            <div className="mt-1 text-sm tabular-nums">
              <span className={card.myScore! > card.theirScore! ? "font-semibold text-accent" : ""}>{card.myScore!.toFixed(1)}</span>
              <span className="text-muted"> – </span>
              <span className={card.theirScore! > card.myScore! ? "font-semibold" : ""}>{card.theirScore!.toFixed(1)}</span>
            </div>
          ) : (
            <div className="mt-1 text-xs text-muted">Not scored yet</div>
          )}
        </>
      ) : (
        <div className="mt-2 text-sm font-semibold text-muted">Bye week</div>
      )}
    </Link>
  );
}
