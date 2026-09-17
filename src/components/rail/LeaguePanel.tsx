"use client";

// The Hub's rail panel (DESIGN_NOTES §11): while you're on a league's pages, the right
// rail's lower card is the league itself — the commissioner's polls (ask, vote, close),
// the members, and the settings at a glance. Fetched when the panel first shows and after
// every vote or poll change.

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { Glyph, PanelHeader } from "@/components/rail/RailShell";
import { UserLink } from "@/components/UserLink";
import { closeLeaguePoll, createLeaguePoll, voteLeaguePoll } from "@/lib/actions/fantasy";
import type { LeaguePanel as Data, LeaguePollView } from "@/lib/queries/league-panel";

const cache = new Map<string, Data>();

async function fetchPanel(leagueId: string): Promise<Data> {
  const res = await fetch(`/api/rail/league/${encodeURIComponent(leagueId)}`);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't load the league.");
  return ((await res.json()) as { panel: Data }).panel;
}

export function LeaguePanel({ leagueId, onClose }: { leagueId: string; onClose?: () => void }) {
  const [data, setData] = useState<Data | null>(cache.get(leagueId) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function reload() {
    try {
      const next = await fetchPanel(leagueId);
      cache.set(leagueId, next);
      setData(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load the league.");
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetchPanel(leagueId)
      .then((next) => {
        if (cancelled) return;
        cache.set(leagueId, next);
        setData(next);
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Couldn't load the league."));
    return () => {
      cancelled = true;
    };
  }, [leagueId]);

  /** Runs a league action, then re-reads the panel so counts and states are the server's. */
  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.error ?? "Something went wrong.");
      await reload();
    });
  }

  return (
    <>
      <PanelHeader icon={<Glyph size={32}>🏛️</Glyph>} title={data?.league.name ?? "League"} subtitle="Polls, members and settings" onClose={onClose} />
      <div className={`min-h-0 flex-1 overflow-y-auto ${pending ? "opacity-70" : ""}`}>
        {error && <p className="px-3 py-2 text-sm text-danger">{error}</p>}
        {!data && !error && <p className="px-3 py-4 text-sm text-muted">Loading…</p>}
        {data && (
          <>
            <Heading>Polls</Heading>
            {data.polls.length === 0 && <p className="px-3 py-2 text-xs text-muted">{data.canRun ? "Ask the league something." : "No polls yet."}</p>}
            <ul className="divide-y divide-edge">
              {data.polls.map((poll) => (
                <li key={poll.id} className="px-3 py-2">
                  <Poll poll={poll} canVote={data.canVote} canRun={data.canRun} pending={pending} onVote={(optionId) => run(() => voteLeaguePoll(poll.id, optionId))} onClose={() => run(() => closeLeaguePoll(poll.id))} />
                </li>
              ))}
            </ul>
            {data.canRun && <NewPoll pending={pending} onCreate={(question, options) => run(() => createLeaguePoll(leagueId, { question, options }))} />}

            <Heading>Members</Heading>
            <ul className="divide-y divide-edge">
              {data.members.map((m) => (
                <li key={m.teamId} className="flex items-center gap-2 px-3 py-1.5">
                  <TeamBadge team={m} size={22} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {m.name}
                      {m.isViewer && <span className="ml-1 text-[9px] font-semibold uppercase tracking-wide text-accent">you</span>}
                    </span>
                    <span className="block truncate text-[11px] text-muted">
                      {m.owner ? (
                        <UserLink userId={m.owner.id} className="hover:underline">
                          {m.owner.username}
                        </UserLink>
                      ) : (
                        "unclaimed"
                      )}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="px-3 py-1.5 text-[11px] text-muted">
              Commissioner{" "}
              <UserLink userId={data.league.commissioner.id} className="text-fg hover:underline">
                {data.league.commissioner.username}
              </UserLink>{" "}
              · up to {data.settings.maxTeams} teams
            </p>

            <Heading>Settings</Heading>
            <dl className="space-y-1 px-3 py-2 text-[11px]">
              <Row label="Scoring" value={data.settings.scoring} />
              <Row label="Lineup" value={data.settings.lineup} />
              <Row label="Roster" value={data.settings.bench} />
              <Row label="Season" value={data.settings.season} />
              <Row label="Access" value={data.settings.visibility} />
            </dl>
            <Link href={`/fantasy/${leagueId}/settings`} className="block border-t border-edge px-3 py-2 text-center text-xs text-accent hover:bg-hover">
              {data.canRun ? "Settings, invites & scoring →" : "Settings & scoring →"}
            </Link>
          </>
        )}
      </div>
    </>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <div className="border-y border-edge bg-hover/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted first:border-t-0">{children}</div>;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-14 shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 flex-1">{value}</dd>
    </div>
  );
}

function Poll({ poll, canVote, canRun, pending, onVote, onClose }: { poll: LeaguePollView; canVote: boolean; canRun: boolean; pending: boolean; onVote: (optionId: string) => void; onClose: () => void }) {
  const closed = poll.closedAt !== null;
  const leader = Math.max(0, ...poll.options.map((o) => o.votes));
  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium">{poll.question}</p>
        {closed ? (
          <span className="shrink-0 rounded-full border border-edge px-1.5 py-px text-[10px] text-muted">closed</span>
        ) : (
          canRun && (
            <button type="button" onClick={onClose} disabled={pending} className="shrink-0 text-[10px] text-muted underline-offset-2 hover:text-fg hover:underline disabled:opacity-60">
              close
            </button>
          )
        )}
      </div>
      <ul className="mt-1 space-y-1">
        {poll.options.map((o) => {
          const pct = poll.total ? Math.round((o.votes / poll.total) * 100) : 0;
          const mine = o.id === poll.viewerOptionId;
          const clickable = canVote && !closed;
          return (
            <li key={o.id}>
              <button
                type="button"
                disabled={!clickable || pending}
                onClick={() => clickable && onVote(o.id)}
                aria-pressed={mine}
                className={`relative w-full overflow-hidden rounded-md border px-2 py-1 text-left text-xs ${mine ? "border-accent" : "border-edge"} ${clickable ? "hover:border-accent" : "cursor-default"}`}
              >
                <span className={`absolute inset-y-0 left-0 ${mine ? "bg-accent-soft" : "bg-hover"}`} style={{ width: `${pct}%` }} aria-hidden="true" />
                <span className="relative flex items-center gap-2">
                  <span className={`min-w-0 flex-1 truncate ${poll.total > 0 && o.votes === leader ? "font-semibold" : ""}`}>
                    {o.label}
                    {mine && <span className="ml-1 text-[10px] text-accent">your vote</span>}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted">
                    {pct}% · {o.votes}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-1 text-[10px] text-muted">
        {poll.total} {poll.total === 1 ? "vote" : "votes"}
        {!canVote && !closed && " · members vote"}
      </p>
    </div>
  );
}

function NewPoll({ pending, onCreate }: { pending: boolean; onCreate: (question: string, options: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  if (!open) {
    return (
      <div className="px-3 py-2">
        <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-dashed border-edge px-3 py-1 text-xs font-medium text-muted hover:border-accent hover:text-fg">
          + New poll
        </button>
      </div>
    );
  }
  const filled = options.map((o) => o.trim()).filter(Boolean);
  return (
    <form
      className="space-y-1.5 px-3 py-2"
      onSubmit={(e) => {
        e.preventDefault();
        onCreate(question, filled);
        setOpen(false);
        setQuestion("");
        setOptions(["", ""]);
      }}
    >
      <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask the league…" required maxLength={200} className="w-full rounded-md border border-edge bg-bg px-2 py-1 text-xs outline-none focus:border-accent" />
      {options.map((o, i) => (
        <input
          key={i}
          value={o}
          onChange={(e) => setOptions((all) => all.map((x, j) => (j === i ? e.target.value : x)))}
          placeholder={`Option ${i + 1}`}
          maxLength={60}
          className="w-full rounded-md border border-edge bg-bg px-2 py-1 text-xs outline-none focus:border-accent"
        />
      ))}
      <div className="flex items-center gap-2">
        {options.length < 6 && (
          <button type="button" onClick={() => setOptions((all) => [...all, ""])} className="text-[11px] text-muted hover:text-fg">
            + option
          </button>
        )}
        <span className="flex-1" />
        <button type="button" onClick={() => setOpen(false)} className="text-[11px] text-muted hover:text-fg">
          Cancel
        </button>
        <button type="submit" disabled={pending || filled.length < 2 || question.trim().length < 3} className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-fg disabled:opacity-60">
          Open poll
        </button>
      </div>
    </form>
  );
}
