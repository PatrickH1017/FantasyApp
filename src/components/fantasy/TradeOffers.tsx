"use client";

// Manager-to-manager trades. Unlike the commissioner's panel — which swaps players on the
// spot — an offer here is a request: it sits in the other manager's inbox until they
// accept or turn it down, and only then do the rosters move.

import { useState } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { PlayerChecklist, type RosterPlayer } from "@/components/fantasy/PlayerChecklist";
import { useAction } from "@/components/fantasy/use-action";
import { answerTradeOffer, sendTradeOffer } from "@/lib/actions/fantasy";

const primary = "rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-50";
const quiet = "rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium hover:border-accent disabled:opacity-60";
const select = "rounded-lg border border-edge bg-card px-2 py-1.5 text-sm outline-none focus:border-accent";

type Team = { id: string; name: string; players: RosterPlayer[] };

export function TradeBuilder({
  leagueId,
  year,
  seasonId,
  me,
  others,
  initialPartnerId,
  initialWanted = [],
}: {
  leagueId: string;
  year: number;
  seasonId: string;
  me: Team;
  others: Team[];
  /** Prefilled by "Trade for" on a player: that team, with that player already ticked. */
  initialPartnerId?: string;
  initialWanted?: string[];
}) {
  const startPartner = initialPartnerId && others.some((o) => o.id === initialPartnerId) ? initialPartnerId : (others[0]?.id ?? "");
  const [partnerId, setPartnerId] = useState(startPartner);
  const [give, setGive] = useState<Set<string>>(new Set());
  // A "Trade for" link names a player; only tick him if he is actually on that roster — a
  // stale link (he was just traded away) must not send an offer nobody can accept.
  const [want, setWant] = useState<Set<string>>(() => {
    const roster = others.find((o) => o.id === startPartner);
    return new Set(initialWanted.filter((id) => roster?.players.some((p) => p.id === id)));
  });
  const [message, setMessage] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const { error, pending, run } = useAction();
  const partner = others.find((o) => o.id === partnerId);

  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setter(next);
    setDone(null);
  };

  if (others.length === 0) return <p className="text-sm text-muted">Nobody else in the league yet.</p>;
  return (
    <div className="space-y-3">
      <label className="block text-xs text-muted">
        Trade with
        <select
          value={partnerId}
          onChange={(e) => {
            setPartnerId(e.target.value);
            setWant(new Set());
            setDone(null);
          }}
          className={`${select} mt-1 block w-full sm:w-64`}
        >
          {others.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <PlayerChecklist title="You give" players={me.players} chosen={give} onToggle={(id) => toggle(give, setGive, id)} />
        {partner && <PlayerChecklist title={`You get from ${partner.name}`} players={partner.players} chosen={want} onToggle={(id) => toggle(want, setWant, id)} />}
      </div>
      <label className="block text-xs text-muted">
        Note (optional)
        <input
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={300}
          placeholder="Why this works for both of us…"
          className="mt-1 block w-full rounded-lg border border-edge bg-card px-3 py-2 text-sm text-fg outline-none placeholder:text-muted focus:border-accent"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending || !partner || (give.size === 0 && want.size === 0)}
          onClick={() =>
            run(
              () => sendTradeOffer(leagueId, year, seasonId, me.id, { toTeamSeasonId: partnerId, give: [...give], get: [...want], message }),
              () => {
                setGive(new Set());
                setWant(new Set());
                setMessage("");
                setDone(`Offer sent to ${partner?.name ?? "them"}.`);
              },
            )
          }
          className={primary}
        >
          {pending ? "Sending…" : "Send offer"}
        </button>
        {error && (
          <span role="alert" className="text-sm text-danger">
            {error}
          </span>
        )}
        {done && <span className="text-sm text-accent">{done}</span>}
      </div>
    </div>
  );
}

/** The two answers on an offer you were sent, or the way out of one you sent. */
export function TradeAnswer({ leagueId, year, offerId, kind, summary }: { leagueId: string; year: number; offerId: string; kind: "incoming" | "outgoing"; summary: string }) {
  const { error, pending, run } = useAction();
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {kind === "incoming" ? (
        <>
          <ConfirmButton
            question="Accept this trade?"
            detail={`${summary} The players move as soon as you accept.`}
            confirmLabel="Accept"
            disabled={pending}
            onConfirm={() => run(() => answerTradeOffer(leagueId, year, offerId, "ACCEPT"))}
            className={primary}
          >
            {pending ? "…" : "Accept"}
          </ConfirmButton>
          <ConfirmButton question="Turn this offer down?" confirmLabel="Turn down" danger disabled={pending} onConfirm={() => run(() => answerTradeOffer(leagueId, year, offerId, "REJECT"))} className={quiet}>
            Turn down
          </ConfirmButton>
        </>
      ) : (
        <ConfirmButton question="Take this offer back?" confirmLabel="Withdraw" danger disabled={pending} onConfirm={() => run(() => answerTradeOffer(leagueId, year, offerId, "WITHDRAW"))} className={quiet}>
          Withdraw
        </ConfirmButton>
      )}
      {error && (
        <span role="alert" className="basis-full text-right text-xs text-danger">
          {error}
        </span>
      )}
    </div>
  );
}
