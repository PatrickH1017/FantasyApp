"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import {
  addFranchise,
  advancePlayoffRound,
  assignFranchise,
  claimFranchise,
  releaseFranchise,
  beginDraft,
  beginPlayoffs,
  createLeague,
  deleteLeague,
  enterScore,
  inviteMember,
  joinFantasyLeague,
  regenerateInviteCode,
  revokeInvite,
  setLeagueVisibility,
  openLeagueSeason,
  pullWeekStats,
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
        <VisibilitySelect name="isPublic" label="Viewing" defaultValue={false} />
        <VisibilitySelect name="openJoin" label="Joining" defaultValue={false} />
        <label className="block text-xs text-muted">
          Max teams
          <input name="maxTeams" type="number" min={2} max={12} defaultValue={12} className={`${inputClass} mt-1 w-full`} />
        </label>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Roster construction (QB 1 · RB 2 · WR 2 · TE 1 · FLEX 1 · K 1 · D/ST 1 · Bench 6 · IR 1)</summary>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-9">
          {field("QB", "qbSlots", 1, 3)}
          {field("RB", "rbSlots", 2, 4)}
          {field("WR", "wrSlots", 2, 4)}
          {field("TE", "teSlots", 1, 3)}
          {field("FLEX", "flexSlots", 1, 3)}
          {field("Bench", "benchSlots", 6, 10)}
          {field("K", "kSlots", 1, 2)}
          {field("D/ST", "defSlots", 1, 2)}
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

/** Who owns a franchise: claim it yourself, seat a member by name/email, or free it up. */
export function FranchiseOwnerControls({ leagueId, teamId, owned, viewerHasTeam }: { leagueId: string; teamId: string; owned: boolean; viewerHasTeam: boolean }) {
  const [assigning, setAssigning] = useState(false);
  const [state, action, pending] = useActionState<FantasyFormState, FormData>(assignFranchise.bind(null, leagueId, teamId), {});
  if (owned) {
    return (
      <ActionButton action={() => releaseFranchise(leagueId, teamId)} confirm="Release this franchise from its owner? Their roster stays with the team.">
        release owner
      </ActionButton>
    );
  }
  if (assigning) {
    return (
      <form action={action} className="flex flex-wrap items-center justify-end gap-2">
        <input name="who" required autoFocus placeholder="Display name or email" className={`${inputClass} w-48 px-2 py-1`} />
        <button type="submit" disabled={pending} className={quietClass}>
          {pending ? "…" : "Assign"}
        </button>
        <button type="button" onClick={() => setAssigning(false)} className="text-xs text-muted hover:text-fg">
          cancel
        </button>
        {state.error && (
          <span role="alert" className="basis-full text-right text-xs text-danger">
            {state.error}
          </span>
        )}
      </form>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-2">
      {!viewerHasTeam && (
        <ActionButton action={() => claimFranchise(leagueId, teamId)} primary>
          Claim as mine
        </ActionButton>
      )}
      <button type="button" onClick={() => setAssigning(true)} className={quietClass}>
        Assign…
      </button>
    </span>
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
  statsFeed = false,
}: {
  leagueId: string;
  year: number;
  seasonId: string;
  status: string;
  picksLeft: number;
  unscoredWeeks: number[];
  playoffRoundScored: boolean;
  /** A stats feed key is configured: offer to pull the real week before scoring it. */
  statsFeed?: boolean;
}) {
  const nextWeek = unscoredWeeks[0];
  return (
    <div className="flex flex-wrap items-center gap-2">
      {statsFeed && (status === "IN_SEASON" || status === "PLAYOFFS") && nextWeek !== undefined && <PullStatsButton leagueId={leagueId} year={year} week={nextWeek} />}
      {status === "SETUP" && <StartDraftForm leagueId={leagueId} year={year} seasonId={seasonId} />}
      {status === "DRAFTING" && (
        <>
          <Link href={`/fantasy/${leagueId}/${year}/draft`} className={primaryClass}>
            Enter the draft room →
          </Link>
          <span className="text-sm text-muted">{picksLeft} picks to go</span>
        </>
      )}
      {status === "IN_SEASON" && nextWeek !== undefined && (
        <ActionButton action={() => simulateWeekScores(leagueId, year, seasonId, nextWeek)} primary>
          Score week {nextWeek}
        </ActionButton>
      )}
      {status === "IN_SEASON" && nextWeek === undefined && (
        <ActionButton action={() => beginPlayoffs(leagueId, year, seasonId)} primary>
          Seed the playoffs
        </ActionButton>
      )}
      {status === "PLAYOFFS" && !playoffRoundScored && nextWeek !== undefined && (
        <ActionButton action={() => simulateWeekScores(leagueId, year, seasonId, nextWeek)} primary>
          Score this playoff round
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

/** "Pull real stats for week N": the feed writes the week's stat lines; scoring then reads them. */
function PullStatsButton({ leagueId, year, week }: { leagueId: string; year: number; week: number }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await pullWeekStats(leagueId, year, week);
            setMessage(result.ok ? { ok: true, text: result.message } : { ok: false, text: result.error });
            if (result.ok) router.refresh();
          })
        }
        className={quietClass}
      >
        {pending ? "Pulling…" : `Pull real stats for week ${week}`}
      </button>
      {message && <span className={`basis-full text-xs ${message.ok ? "text-muted" : "text-danger"}`}>{message.text}</span>}
    </span>
  );
}

const CLOCKS = [30, 60, 90, 120, 180] as const;

/** Setup → draft: pick the clock, run the lottery, land in the room. */
function StartDraftForm({ leagueId, year, seasonId }: { leagueId: string; year: number; seasonId: string }) {
  const [clock, setClock] = useState<number>(90);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="text-sm text-muted">
        Pick clock{" "}
        <select value={clock} onChange={(e) => setClock(Number(e.target.value))} className={`${inputClass} py-1.5`}>
          {CLOCKS.map((s) => (
            <option key={s} value={s}>
              {s < 60 ? `${s}s` : `${s / 60} min`}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await beginDraft(leagueId, year, seasonId, clock);
            if (!result.ok) setError(result.error);
            else router.push(`/fantasy/${leagueId}/${year}/draft`);
          });
        }}
        className={primaryClass}
      >
        {pending ? "Drawing the order…" : "Run the lottery & open the draft room"}
      </button>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </div>
  );
}

/**
 * One Public/Private switch. Two of these per league: "Viewing" (can outsiders see the
 * league — and its close games on the homepage) and "Joining" (can anyone claim a spot,
 * or invite only). Submits "true"/"false"; the action reads it with flag().
 */
const VISIBILITY_OPTIONS = {
  isPublic: { private: "Private — members only", public: "Public — anyone can follow along" },
  openJoin: { private: "Private — invite only", public: "Public — anyone can join" },
} as const;

function VisibilitySelect({ name, label, defaultValue }: { name: keyof typeof VISIBILITY_OPTIONS; label: string; defaultValue: boolean }) {
  const o = VISIBILITY_OPTIONS[name];
  return (
    <label className="block text-xs text-muted">
      {label}
      <select name={name} defaultValue={String(defaultValue)} className={`${inputClass} mt-1 w-full`}>
        <option value="false">{o.private}</option>
        <option value="true">{o.public}</option>
      </select>
    </label>
  );
}

/** Commissioner: who can see it, who can join it, and capacity. */
export function VisibilityForm({
  leagueId,
  isPublic,
  openJoin,
  maxTeams,
  teamCount,
}: {
  leagueId: string;
  isPublic: boolean;
  openJoin: boolean;
  maxTeams: number;
  teamCount: number;
}) {
  const [state, action, pending] = useActionState<FantasyFormState, FormData>(setLeagueVisibility.bind(null, leagueId), {});
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        {/* key= so a fresh save shows the saved value rather than a stale default */}
        <VisibilitySelect key={`v${isPublic}`} name="isPublic" label="Viewing" defaultValue={isPublic} />
        <VisibilitySelect key={`j${openJoin}`} name="openJoin" label="Joining" defaultValue={openJoin} />
        <label className="block text-xs text-muted">
          Max teams
          <input name="maxTeams" type="number" min={Math.max(2, teamCount)} max={12} defaultValue={maxTeams} className={`${inputClass} mt-1 block w-full sm:w-20`} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={quietClass}>
          {pending ? "Saving…" : "Save"}
        </button>
        <FormStatus state={state} />
      </div>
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
