import { requireLeagueView } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { RelativeTime } from "@/components/RelativeTime";
import { PlayerPeek } from "@/components/fantasy/PlayerPeek";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { TradeAnswer, TradeBuilder } from "@/components/fantasy/TradeOffers";
import { positionLabel } from "@/lib/fantasy/positions";
import { scoringStyle, type ScoringStyle } from "@/lib/fantasy/scoring";
import { leagueViewer } from "@/lib/fantasy/viewer";
import { getLeague, listSeasonRosters, listSeasonTeams, listTradeOffers, type TradeOfferView } from "@/lib/queries/fantasy";

type Props = {
  params: Promise<{ leagueId: string; year: string }>;
  /** `with` + `get` come from a "Trade for" button on a player, and prefill the builder. */
  searchParams: Promise<{ team?: string; with?: string; get?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { leagueId, year } = await params;
  await requireLeagueView(leagueId);
  return { title: `Trades · ${year}` };
}

const STATUS: Record<TradeOfferView["status"], string> = {
  PENDING: "Waiting",
  ACCEPTED: "Accepted",
  REJECTED: "Turned down",
  WITHDRAWN: "Withdrawn",
  VOID: "No longer possible",
};

/**
 * The trade board: offers waiting on you, offers you sent, a builder to send a new one,
 * and what the league has agreed to so far. An offer is a request — accepting is what
 * moves the players, and the rules are checked again at that moment.
 */
export default async function TradesPage({ params, searchParams }: Props) {
  const { leagueId, year } = await params;
  const { user } = await requireLeagueView(leagueId);
  const sp = await searchParams;
  const [season, league] = await Promise.all([listSeasonTeams(leagueId, Number(year)), getLeague(leagueId)]);
  if (!season || !league) notFound();

  const { canRun: canRunAny } = await leagueViewer(user, { commissionerId: league.commissioner.id });
  const mine = user === null ? undefined : season.teams.find((t) => t.owner?.id === user.id);
  const requested = sp.team ? season.teams.find((t) => t.id === sp.team) : undefined;
  const acting = requested && canRunAny ? requested : mine;
  const underway = season.status === "IN_SEASON" || season.status === "PLAYOFFS";

  const [offers, rosters] = await Promise.all([
    listTradeOffers(season.seasonId, acting ? { teamSeasonId: acting.id } : {}),
    underway && acting ? listSeasonRosters(season.seasonId) : [],
  ]);
  const incoming = acting ? offers.filter((o) => o.status === "PENDING" && o.to.teamSeasonId === acting.id) : [];
  const outgoing = acting ? offers.filter((o) => o.status === "PENDING" && o.from.teamSeasonId === acting.id) : [];
  const settled = offers.filter((o) => o.status !== "PENDING").slice(0, 12);
  const myRoster = acting ? rosters.find((r) => r.id === acting.id) : undefined;
  const scoring = scoringStyle(league.rules);

  return (
    <main>
      <header className="mb-5">
        <h1 className="text-2xl font-bold">Trades</h1>
        <p className="mt-1 text-sm text-muted">
          {acting ? (
            <>
              Offers to and from{" "}
              <Link href={`/fantasy/${leagueId}/${year}/teams/${acting.id}`} className="font-medium text-fg hover:underline">
                {acting.name}
              </Link>
              . Nothing moves until the other manager accepts.
            </>
          ) : (
            "Claim a team to send and answer trade offers."
          )}
        </p>
      </header>

      {!underway && <p className="mb-4 rounded-xl border border-dashed border-edge px-4 py-3 text-sm text-muted">Trades open once the season is under way.</p>}

      <Section title={`Waiting on you${incoming.length ? ` · ${incoming.length}` : ""}`} empty="Nothing in your inbox.">
        {incoming.map((o) => (
          <OfferCard key={o.id} offer={o} leagueId={leagueId} year={year} side="incoming" scoring={scoring} />
        ))}
      </Section>

      <Section title="You sent" empty="No offers out.">
        {outgoing.map((o) => (
          <OfferCard key={o.id} offer={o} leagueId={leagueId} year={year} side="outgoing" scoring={scoring} />
        ))}
      </Section>

      {underway && acting && myRoster && (
        <section className="mb-8 rounded-xl border border-edge bg-card p-4">
          <h2 className="mb-1 text-sm font-semibold">New offer</h2>
          <p className="mb-3 text-xs text-muted">Pick who goes each way. They get it in their inbox and decide.</p>
          <TradeBuilder
            leagueId={leagueId}
            year={Number(year)}
            seasonId={season.seasonId}
            me={{ id: myRoster.id, name: myRoster.name, players: myRoster.players }}
            others={rosters.filter((r) => r.id !== acting.id)}
            initialPartnerId={sp.with}
            initialWanted={sp.get ? [sp.get] : []}
          />
        </section>
      )}

      <Section title="Settled" empty="No answered offers yet.">
        {settled.map((o) => (
          <OfferCard key={o.id} offer={o} leagueId={leagueId} year={year} side="none" scoring={scoring} />
        ))}
      </Section>
    </main>
  );
}

function Section({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section className="mb-8">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{title}</h2>
      {children.length === 0 ? <p className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">{empty}</p> : <div className="space-y-3">{children}</div>}
    </section>
  );
}

function OfferCard({
  offer,
  leagueId,
  year,
  side,
  scoring,
}: {
  offer: TradeOfferView;
  leagueId: string;
  year: string;
  side: "incoming" | "outgoing" | "none";
  scoring: ScoringStyle | null;
}) {
  const summary = `${offer.from.name} sends ${names(offer.fromPlayers)}; ${offer.to.name} sends ${names(offer.toPlayers)}.`;
  return (
    <article className={`rounded-xl border p-3 ${offer.status === "PENDING" ? "border-accent" : "border-edge"} bg-card`}>
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span className="rounded-full border border-edge px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide">{STATUS[offer.status]}</span>
        <span>
          {offer.proposedBy ? offer.proposedBy.displayName : "A manager"} · <RelativeTime date={offer.createdAt} />
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SideList team={offer.from} players={offer.fromPlayers} label="gives" leagueId={leagueId} year={year} scoring={scoring} />
        <SideList team={offer.to} players={offer.toPlayers} label="gives" leagueId={leagueId} year={year} scoring={scoring} />
      </div>
      {offer.message && <p className="mt-2 rounded-lg bg-hover px-3 py-2 text-sm">{offer.message}</p>}
      {side !== "none" && (
        <div className="mt-3">
          <TradeAnswer leagueId={leagueId} year={Number(year)} offerId={offer.id} kind={side} summary={summary} />
        </div>
      )}
    </article>
  );
}

function SideList({
  team,
  players,
  label,
  leagueId,
  year,
  scoring,
}: {
  team: TradeOfferView["from"];
  players: TradeOfferView["fromPlayers"];
  label: string;
  leagueId: string;
  year: string;
  scoring: ScoringStyle | null;
}) {
  return (
    <div className="rounded-lg border border-edge p-2">
      <div className="mb-1 flex items-center gap-2 text-xs font-semibold">
        <TeamBadge team={team} size={20} />
        <Link href={`/fantasy/${leagueId}/${year}/teams/${team.teamSeasonId}`} className="truncate hover:underline">
          {team.name}
        </Link>
        <span className="font-normal text-muted">{label}</span>
      </div>
      {players.length === 0 ? (
        <p className="px-1 py-1 text-sm italic text-muted">nothing</p>
      ) : (
        <ul className="space-y-1">
          {players.map((p) => (
            <li key={p.id} className="flex items-center gap-2">
              <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={24} injuryStatus={p.injuryStatus} />
              <PlayerPeek playerId={p.id} scoring={scoring} className="min-w-0 flex-1 truncate text-sm hover:underline">
                {p.name}
              </PlayerPeek>
              <span className="shrink-0 text-xs text-muted">
                {positionLabel(p.position)} · {p.team ?? "FA"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const names = (players: TradeOfferView["fromPlayers"]) => (players.length === 0 ? "nothing" : players.map((p) => p.name).join(", "));
