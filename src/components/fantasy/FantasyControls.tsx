"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import {
  addFranchise,
  advancePlayoffRound,
  beginDraft,
  beginPlayoffs,
  createLeague,
  deleteLeague,
  draftNext,
  enterScore,
  inviteMember,
  joinFantasyLeague,
  regenerateInviteCode,
  revokeInvite,
  setLeagueVisibility,
  openLeagueSeason,
  removeFranchise,
  simulateWeekScores,
  type FantasyFormState,
  type FantasyResult,
} from "@/lib/actions/fantasy";
import { SCORING_PRESETS } from "@/lib/fantasy/scoring";

const inputClass =
  "rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent";
const primaryClass =
  "rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60";
const quietClass =
  "rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium hover:border-accent disabled:opacity-60";

/** A button that runs one server action, confirms if asked, shows its error, refreshes on success. */
export function ActionButton({
  action,
  children,
  confirm,
  primary = false,
  danger = false,
}: {
  action: () => Promise<FantasyResult>;
  children: React.ReactNode;
  confirm?: string;
  primary?: boolean;
  danger?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          setError(null);
          startTransition(async () => {
            const result = await action();
            if (!result.ok) setError(result.error);
            else router.refresh();
          });
        }}
        className={primary ? primaryClass : `${quietClass} ${danger ? "text-muted hover:border-danger hover:text-danger" : ""}`}
      >
        {pending ? "…" : children}
      </button>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

function FormStatus({ state }: { state: FantasyFormState }) {
  if (state.error)
    return (
      <p role="alert" className="text-sm text-danger">
        {state.error}
      </p>
    );
  if (state.success) return <p className="text-sm text-accent">{state.success}</p>;
  return null;
}

export function CreateLeagueForm() {
  const [state, action, pending] = useActionState<FantasyFormState, FormData>(createLeague, {});
  const field = (label: string, name: string, def: number, max: number) => (
    <label className="block text-xs text-muted">
      {label}
      <input name={name} type="number" min={0} max={max} defaultValue={def} className={`${inputClass} mt-1 w-full`} />
    </label>
  );
  return (
    <form action={action} className="space-y-3 rounded-xl border border-edge bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs text-muted sm:col-span-2">
          League name
          <input name="name" required maxLength={60} placeholder="e.g. The Boys League" className={`${inputClass} mt-1 w-full`} />
        </label>
        <label className="block text-xs text-muted">
          Scoring
          <select name="preset" defaultValue="halfPpr" className={`${inputClass} mt-1 w-full`}>
            {Object.entries(SCORING_PRESETS).map(([key, p]) => (
              <option key={key} value={key}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-muted">
          Playoff teams
          <select name="playoffTeams" defaultValue={6} className={`${inputClass} mt-1 w-full`}>
            {[4, 6, 8].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {field("Regular-season weeks", "regularSeasonWeeks", 14, 17)}
        {field("Playoff weeks", "playoffWeeks", 3, 4)}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Roster construction (QB 1 · RB 2 · WR 2 · TE 1 · FLEX 1 · Bench 6 · IR 1)</summary>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-7">
          {field("QB", "qbSlots", 1, 3)}
          {field("RB", "rbSlots", 2, 4)}
          {field("WR", "wrSlots", 2, 4)}
          {field("TE", "teSlots", 1, 3)}
          {field("FLEX", "flexSlots", 1, 3)}
          {field("Bench", "benchSlots", 6, 10)}
          {field("IR", "irSlots", 1, 3)}
        </div>
      </details>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={primaryClass}>
          {pending ? "Creating…" : "Create league"}
        </button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}

export function AddFranchiseForm({ leagueId }: { leagueId: string }) {
  const [state, action, pending] = useActionState<FantasyFormState, FormData>(addFranchise.bind(null, leagueId), {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input name="name" required maxLength={40} placeholder="Franchise name" className={inputClass} />
      <button type="submit" disabled={pending} className={quietClass}>
        {pending ? "Adding…" : "Add franchise"}
      </button>
      <FormStatus state={state} />
    </form>
  );
}

export function RemoveFranchiseButton({ teamId }: { teamId: string }) {
  return (
    <ActionButton action={() => removeFranchise(teamId)} confirm="Remove this franchise?" danger>
      remove
    </ActionButton>
  );
}

export function DeleteLeagueButton({ leagueId, name }: { leagueId: string; name: string }) {
  return (
    <ActionButton action={() => deleteLeague(leagueId)} confirm={`Delete "${name}" and every season, draft and result in it?`} danger>
      Delete league
    </ActionButton>
  );
}

export function OpenSeasonButton({ leagueId, year }: { leagueId: string; year: number }) {
  return (
    <ActionButton action={() => openLeagueSeason(leagueId, year)} primary>
      Open the {year} season
    </ActionButton>
  );
}

export function ScoreForm({ leagueId, year, matchupId, homeScore, awayScore }: { leagueId: string; year: number; matchupId: string; homeScore: number | null; awayScore: number | null }) {
  const [state, action, pending] = useActionState<FantasyFormState, FormData>(enterScore.bind(null, leagueId, year, matchupId), {});
  return (
    <form action={action} className="flex items-center gap-1.5">
      <input name="homeScore" type="number" step="0.01" min={0} max={500} defaultValue={homeScore ?? ""} aria-label="Home score" className={`${inputClass} w-20 px-2 py-1 text-right tabular-nums`} />
      <span className="text-xs text-muted">–</span>
      <input name="awayScore" type="number" step="0.01" min={0} max={500} defaultValue={awayScore ?? ""} aria-label="Away score" className={`${inputClass} w-20 px-2 py-1 tabular-nums`} />
      <button type="submit" disabled={pending} className={`${quietClass} px-2 py-1 text-xs`}>
        {pending ? "…" : "save"}
      </button>
      {state.error && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
    </form>
  );
}

/** The season's "what happens next" controls, driven by its status. */
export function SeasonControls({
  leagueId,
  year,
  seasonId,
  status,
  picksLeft,
  unscoredWeeks,
  playoffRoundScored,
}: {
  leagueId: string;
  year: number;
  seasonId: string;
  status: string;
  picksLeft: number;
  unscoredWeeks: number[];
  playoffRoundScored: boolean;
}) {
  const nextWeek = unscoredWeeks[0];
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "SETUP" && (
        <ActionButton action={() => beginDraft(leagueId, year, seasonId)} primary>
          Run the draft lottery &amp; open the draft
        </ActionButton>
      )}
      {status === "DRAFTING" && (
        <>
          <ActionButton action={() => draftNext(leagueId, year, seasonId, 1)}>Auto-pick next</ActionButton>
          <ActionButton action={() => draftNext(leagueId, year, seasonId, 12)}>Auto-pick a round</ActionButton>
          <ActionButton action={() => draftNext(leagueId, year, seasonId, picksLeft)} primary confirm={`Auto-draft all ${picksLeft} remaining picks?`}>
            Auto-draft the rest ({picksLeft})
          </ActionButton>
        </>
      )}
      {status === "IN_SEASON" && nextWeek !== undefined && (
        <ActionButton action={() => simulateWeekScores(leagueId, year, seasonId, nextWeek)} primary>
          Simulate week {nextWeek}
        </ActionButton>
      )}
      {status === "IN_SEASON" && nextWeek === undefined && (
        <ActionButton action={() => beginPlayoffs(leagueId, year, seasonId)} primary>
          Seed the playoffs
        </ActionButton>
      )}
      {status === "PLAYOFFS" && !playoffRoundScored && nextWeek !== undefined && (
        <ActionButton action={() => simulateWeekScores(leagueId, year, seasonId, nextWeek)} primary>
          Simulate this playoff round
        </ActionButton>
      )}
      {status === "PLAYOFFS" && playoffRoundScored && (
        <ActionButton action={() => advancePlayoffRound(leagueId, year, seasonId)} primary>
          Advance the bracket
        </ActionButton>
      )}
    </div>
  );
}

/** Commissioner: public/private + capacity. */
export function VisibilityForm({ leagueId, isPublic, maxTeams, teamCount }: { leagueId: string; isPublic: boolean; maxTeams: number; teamCount: number }) {
  const [state, action, pending] = useActionState<FantasyFormState, FormData>(setLeagueVisibility.bind(null, leagueId), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="flex items-center gap-2 text-sm">
        <input name="isPublic" type="checkbox" defaultChecked={isPublic} className="h-4 w-4 accent-[var(--accent)]" />
        Public — listed on Open leagues while there&apos;s room
      </label>
      <label className="block text-xs text-muted">
        Max teams
        <input name="maxTeams" type="number" min={Math.max(2, teamCount)} max={12} defaultValue={maxTeams} className={`${inputClass} mt-1 block w-20`} />
      </label>
      <button type="submit" disabled={pending} className={quietClass}>
        {pending ? "Saving…" : "Save"}
      </button>
      <FormStatus state={state} />
    </form>
  );
}

/** Commissioner: invite by display name or email. */
export function InviteForm({ leagueId }: { leagueId: string }) {
  const [state, action, pending] = useActionState<FantasyFormState, FormData>(inviteMember.bind(null, leagueId), {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input name="who" required placeholder="Display name or email" className={`${inputClass} w-64`} />
      <button type="submit" disabled={pending} className={quietClass}>
        {pending ? "Inviting…" : "Invite"}
      </button>
      <FormStatus state={state} />
    </form>
  );
}

export function RevokeInviteButton({ inviteId }: { inviteId: string }) {
  return (
    <ActionButton action={() => revokeInvite(inviteId)} danger>
      revoke
    </ActionButton>
  );
}

export function RegenerateCodeButton({ leagueId }: { leagueId: string }) {
  return (
    <ActionButton action={() => regenerateInviteCode(leagueId)} confirm="Make a new invite link? Anyone holding the old one won't be able to use it.">
      New link
    </ActionButton>
  );
}

/** Copies text to the clipboard — for the invite link. */
export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          window.prompt("Copy this link:", text);
        }
      }}
      className={quietClass}
    >
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}

/** The join page's chooser: claim an open franchise, or create your own when allowed. */
export function JoinChoice({
  leagueId,
  code,
  openFranchises,
  canCreate,
}: {
  leagueId: string;
  code: string | null;
  openFranchises: { id: string; name: string }[];
  canCreate: boolean;
}) {
  const [teamName, setTeamName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function join(choice: { teamId: string } | { teamName: string }) {
    setError(null);
    startTransition(async () => {
      const result = await joinFantasyLeague(leagueId, code, choice);
      if (!result.ok) setError(result.error);
      else router.push(`/fantasy/${leagueId}`);
    });
  }

  return (
    <div className="space-y-4">
      {openFranchises.length > 0 && (
        <div>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Claim a franchise</h2>
          <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
            {openFranchises.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
                <span className="min-w-0 flex-1 font-medium">{t.name}</span>
                <button type="button" disabled={pending} onClick={() => join({ teamId: t.id })} className={primaryClass}>
                  This one
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {canCreate && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            join({ teamName });
          }}
          className="rounded-xl border border-edge bg-card p-3"
        >
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
            {openFranchises.length > 0 ? "Or start your own" : "Name your team"}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input value={teamName} onChange={(e) => setTeamName(e.target.value)} required maxLength={40} placeholder="Team name" className={`${inputClass} w-64`} />
            <button type="submit" disabled={pending} className={primaryClass}>
              {pending ? "Joining…" : "Join with this team"}
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
