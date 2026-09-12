// Everything inside one league gets the league nav bar. The gate runs here too, but each
// page still gates itself before fetching (a layout alone leaks through streaming).
import { notFound } from "next/navigation";
import { LeagueNav } from "@/components/fantasy/LeagueNav";
import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import { getLeagueNav } from "@/lib/queries/fantasy";

export default async function LeagueLayout({ children, params }: LayoutProps<"/fantasy/[leagueId]">) {
  const user = await requireFantasyAdmin();
  const { leagueId } = await params;
  const league = await getLeagueNav(leagueId, user.id);
  if (!league) notFound();
  return (
    <>
      <LeagueNav league={league} />
      {children}
    </>
  );
}
