import type { Metadata } from "next";
import Link from "next/link";
import { BracketMatchCard } from "@/components/BracketMatchCard";
import { BracketOverview } from "@/components/BracketOverview";
import { LeagueWinnerAdmin } from "@/components/LeagueWinnerAdmin";
import { LeagueWinnerPicker, ReigningTag } from "@/components/LeagueWinnerPicker";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { RelativeTime } from "@/components/RelativeTime";
import { UserLink } from "@/components/UserLink";
import { getCurrentUser } from "@/lib/auth";
import { plural } from "@/lib/format";
import { seasonYearFor, suggestedBracketStart, suggestedCloseDate } from "@/lib/league-winner";
import { isAdmin } from "@/lib/permissions";
import {
  countDistinctPicked,
  getBracket,
  getCurrentSeason,
  getPickStandings,
  getUserPick,
  listCallers,
  listEligiblePlayers,
  listPastSeasons,
  type BracketView,
  type SeasonView,
} from "@/lib/queries/league-winner";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "League Winner",
  description: "Vote for the late-round pick who wins championships. Call it early, earn the badge.",
};

const closeFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/New_York",
  timeZoneName: "short",
});

export default async function LeagueWinnerPage() {
  const [user, season] = await Promise.all([getCurrentUser(), getCurrentSeason()]);
  const admin = isAdmin(user);
  const hasBracket = Boolean(season && season.bracketRound > 0);

  const [standings, pick, eligible, callers, bracket, distinctPicked, pastSeasons] = await Promise.all([
    season ? getPickStandings(season.year, 10) : Promise.resolve([]),
    season && user ? getUserPick(season.year, user.id) : Promise.resolve(null),
    season?.isOpen ? listEligiblePlayers(season.minRank) : Promise.resolve([]),
    season?.winner ? listCallers(season.year, season.winner.id) : Promise.resolve([]),
    season && hasBracket ? getBracket(season.year, user?.id ?? null) : Promise.resolve(null),
    season && admin ? countDistinctPicked(season.year) : Promise.resolve(0),
    listPastSeasons(season?.year ?? Number.MAX_SAFE_INTEGER),
  ]);

  const suggestedYear = season ? season.year + 1 : seasonYearFor();

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <header className="mb-6">
        <h1 className="text-2xl font-bold">
          🏆 League Winner{season ? ` ${season.year}` : ""}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Every year a handful of players drafted late end up starting in most leagues and
          winning people championships. Call yours before the deadline. In December the most-picked
          players go head-to-head in a bracket and the community votes one of them the League
          Winner — and everyone who picked him early gets the{" "}
          <span className="font-medium text-fg">🏆 Called it</span> badge on their name for good.
        </p>
        {season?.previousWinner && (
          <p className="mt-2 text-xs text-muted">
            Last year&apos;s League Winner:{" "}
            <Link href={`/players/${season.previousWinner.id}`} className="hover:text-fg hover:underline">
              {season.previousWinner.name}
            </Link>
          </p>
        )}
      </header>

      {admin && (
        <div className="mb-6">
          <LeagueWinnerAdmin
            // Remount when the phase changes so form defaults (round close, etc.) follow the season.
            key={season ? `${season.status}-${season.bracketRound}` : "none"}
            season={season}
            standings={standings}
            distinctPicked={distinctPicked}
            suggestedYear={suggestedYear}
            suggestedCloseAt={suggestedCloseDate(suggestedYear)}
            suggestedBracketStartAt={suggestedBracketStart(suggestedYear)}
          />
        </div>
      )}

      {!season && (
        <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
          The season hasn&apos;t opened yet. Check back soon.
        </p>
      )}

      {season && (
        <>
          <StatusLine season={season} />

          {season.status === "COMPLETE" && season.winner && (
            <section className="mb-8 rounded-xl border border-accent bg-accent-soft/40 p-5">
              <div className="flex flex-wrap items-center gap-4">
                <PlayerAvatar
                  name={season.winner.name}
                  photoUrl={season.winner.photoUrl}
                  size={72}
                  injuryStatus={season.winner.injuryStatus}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold uppercase tracking-wide text-accent">
                    {season.year} League Winner
                  </div>
                  <Link href={`/players/${season.winner.id}`} className="text-2xl font-bold hover:underline">
                    {season.winner.name}
                  </Link>
                  <div className="text-sm text-muted">
                    {season.winner.position} · {season.winner.team ?? "FA"}
                  </div>
                </div>
              </div>
              <div className="mt-4 text-sm">
                <span className="font-medium">{plural(callers.length, "person", "people")} called it:</span>{" "}
                {callers.length === 0 ? (
                  <span className="text-muted">nobody — brutal.</span>
                ) : (
                  callers.map((c, i) => (
                    <span key={c.id}>
                      {i > 0 && ", "}
                      <UserLink userId={c.id} className="hover:underline">
                        {c.username}
                      </UserLink>
                    </span>
                  ))
                )}
              </div>
            </section>
          )}

          {season.status === "BRACKET" && bracket && (
            <LiveRound season={season} bracket={bracket} isSignedIn={Boolean(user)} />
          )}

          {bracket && (
            <section className="mb-8">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
                The bracket
                <span className="ml-2 font-normal normal-case tracking-normal">
                  {bracket.size} players · seeded by picks
                </span>
              </h2>
              <BracketOverview bracket={bracket} />
            </section>
          )}

          {season.status !== "COMPLETE" && (
            <section className="mb-8">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Your pick</h2>
              <LeagueWinnerPicker
                eligible={eligible}
                currentPick={pick}
                isSignedIn={Boolean(user)}
                isOpen={season.isOpen}
                previousWinnerId={season.previousWinner?.id ?? null}
              />
              {season.isOpen && (
                <p className="mt-2 text-xs text-muted">
                  Eligible: players outside the preseason top {season.minRank} by Sleeper rank when
                  predictions opened — the ones nobody spent an early pick on.
                </p>
              )}
            </section>
          )}

          <section className="mb-8">
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
              Most picked
              {season.totalPicks > 0 && (
                <span className="ml-2 font-normal normal-case tracking-normal">
                  {plural(season.totalPicks, "pick")} total
                </span>
              )}
            </h2>
            {standings.length === 0 ? (
              <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
                No picks yet — be the first to call it.
              </p>
            ) : (
              <ol className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
                {standings.map((s, i) => (
                  <li key={s.player.id}>
                    <Link
                      href={`/players/${s.player.id}`}
                      className="flex items-center gap-3 px-3 py-2.5 hover:bg-hover"
                    >
                      <span className="w-5 text-right text-sm font-semibold tabular-nums text-muted">
                        {i + 1}
                      </span>
                      <PlayerAvatar
                        name={s.player.name}
                        photoUrl={s.player.photoUrl}
                        size={36}
                        injuryStatus={s.player.injuryStatus}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-medium">{s.player.name}</span>
                          {s.player.id === season.previousWinner?.id && <ReigningTag />}
                        </div>
                        <div className="text-xs text-muted">
                          {s.player.position} · {s.player.team ?? "FA"}
                        </div>
                      </div>
                      <div className="text-right text-sm tabular-nums">
                        <div className="font-semibold">{plural(s.count, "pick")}</div>
                        <div className="text-xs text-muted">{Math.round(s.share * 100)}%</div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}

      {pastSeasons.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Past winners</h2>
          <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
            {pastSeasons.map((s) => (
              <li key={s.year}>
                <Link href={`/players/${s.winner.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-hover">
                  <span className="w-12 text-sm font-semibold tabular-nums text-muted">{s.year}</span>
                  <PlayerAvatar name={s.winner.name} photoUrl={s.winner.photoUrl} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{s.winner.name}</div>
                    <div className="text-xs text-muted">
                      {s.winner.position} · {s.winner.team ?? "FA"}
                    </div>
                  </div>
                  <div className="text-right text-xs text-muted">
                    {plural(s.callerCount, "person", "people")} called it
                    <br />
                    of {plural(s.totalPicks, "pick")}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

/** One line that says what phase the season is in and what happens next. */
function StatusLine({ season }: { season: SeasonView }) {
  let content: React.ReactNode;
  if (season.status === "PREDICTIONS" && season.isOpen) {
    content = (
      <>
        <span className="font-medium">Predictions are open.</span>{" "}
        <span className="text-muted">
          They close {closeFormat.format(season.predictionsCloseAt)} (
          <RelativeTime date={season.predictionsCloseAt} />) · {plural(season.totalPicks, "pick")} so far.
        </span>
      </>
    );
  } else if (season.status === "PREDICTIONS" || season.status === "LOCKED") {
    content = (
      <>
        <span className="font-medium">Predictions are locked.</span>{" "}
        <span className="text-muted">
          {plural(season.totalPicks, "pick")} are in.{" "}
          {season.bracketStartsAt
            ? `The bracket opens ${closeFormat.format(season.bracketStartsAt)} — the ${season.bracketMaxSize} most-picked players, one round every ${season.bracketRoundDays === 7 ? "week" : plural(season.bracketRoundDays, "day")}.`
            : "The bracket opens in December, when the fantasy playoffs start."}
        </span>
      </>
    );
  } else if (season.status === "BRACKET") {
    content = (
      <>
        <span className="font-medium">
          Bracket · {season.bracketRoundName} (round {season.bracketRound} of {season.bracketTotalRounds}).
        </span>{" "}
        <span className="text-muted">
          {season.bracketOpen && season.bracketRoundClosesAt ? (
            <>
              Voting closes {closeFormat.format(season.bracketRoundClosesAt)} (
              <RelativeTime date={season.bracketRoundClosesAt} />).
            </>
          ) : (
            "Voting for this round has closed — results are being tallied."
          )}
        </span>
      </>
    );
  } else {
    content = <span className="font-medium">The {season.year} League Winner has been crowned.</span>;
  }
  return <section className="mb-6 rounded-xl border border-edge bg-card px-4 py-3 text-sm">{content}</section>;
}

/** The matches people can vote in right now, one big card each. */
function LiveRound({ season, bracket, isSignedIn }: { season: SeasonView; bracket: BracketView; isSignedIn: boolean }) {
  const round = bracket.rounds.find((r) => r.round === bracket.currentRound);
  if (!round) return null;
  return (
    <section className="mb-8">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
        {season.bracketOpen ? "Vote now" : "This round"}
        <span className="ml-2 font-normal normal-case tracking-normal">{round.name}</span>
      </h2>
      {!isSignedIn && season.bracketOpen && (
        <p className="mb-2 text-xs text-muted">
          <Link href="/welcome?next=%2Fleague-winner" className="text-accent hover:underline">
            Sign in
          </Link>{" "}
          to vote — one vote per match, and you can change it until the round closes.
        </p>
      )}
      <div className="space-y-3">
        {round.matches.map((m) => (
          <BracketMatchCard key={m.id} match={m} isLive={season.bracketOpen} isSignedIn={isSignedIn} />
        ))}
      </div>
    </section>
  );
}
