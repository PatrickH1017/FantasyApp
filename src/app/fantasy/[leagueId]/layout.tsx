// Everything inside one league gets the league nav bar. The gate runs here too, but each
// page still gates itself before fetching (a layout alone leaks through streaming).
import { notFound } from "next/navigation";
import { LeagueNav } from "@/components/fantasy/LeagueNav";
import { requireLeagueView } from "@/lib/fantasy/gate";
import { leagueViewer } from "@/lib/fantasy/viewer";
import { getLeagueNav } from "@/lib/queries/fantasy";

export default async function LeagueLayout({ children, params }: LayoutProps<"/fantasy/[leagueId]">) {
  const { leagueId } = await params;
  const { user, staff } = await requireLeagueView(leagueId);
  const league = await getLeagueNav(leagueId, user?.id ?? "");
  if (!league) notFound();
  const viewer = await leagueViewer(user, league);
  return (
    <>
      <LeagueNav league={{ ...league, isCommissioner: viewer.isCommissioner, managerView: viewer.managerView, staff }} />
      {children}
    </>
  );
}
