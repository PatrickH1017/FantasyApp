import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DraftRoom } from "@/components/fantasy/DraftRoom";
import { getDraftRoom, getLeague, getSeason, listDraftPool } from "@/lib/queries/fantasy";
import { leagueViewer } from "@/lib/fantasy/viewer";

type Props = { params: Promise<{ leagueId: string; year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireFantasyAdmin();
  const { leagueId, year } = await params;
  const season = await getSeason(leagueId, Number(year));
  return { title: season ? `Draft · ${season.league.name} ${season.year}` : "Draft" };
}

export default async function DraftRoomPage({ params }: Props) {
  const user = await requireFantasyAdmin();
  const { leagueId, year } = await params;
  const [season, league] = await Promise.all([getSeason(leagueId, Number(year)), getLeague(leagueId)]);
  if (!season || !league) notFound();
  const [room, pool] = await Promise.all([getDraftRoom(season.id), listDraftPool()]);
  if (!room) notFound();
  const { canRun } = await leagueViewer(user, { commissionerId: league.commissioner.id });

  return (
    <main>
      <Link href={`/fantasy/${leagueId}/${year}`} className="text-sm text-muted hover:underline">
        ← {season.league.name} {season.year}
      </Link>
      <h1 className="mt-1 mb-4 text-2xl font-bold">Draft room</h1>
      {room.status === "NOT_STARTED" ? (
        <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
          The draft hasn&apos;t started — run the lottery from the{" "}
          <Link href={`/fantasy/${leagueId}/${year}`} className="text-accent hover:underline">
            season page
          </Link>
          .
        </p>
      ) : (
        <DraftRoom initial={room} pool={pool} viewer={{ id: user.id, isAdmin: canRun }} commissionerId={canRun ? league.commissioner.id : ""} />
      )}
    </main>
  );
}
