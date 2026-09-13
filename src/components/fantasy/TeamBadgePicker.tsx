"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setTeamBadge } from "@/lib/actions/fantasy";
import { COLOR_CLASS, TEAM_COLORS, TEAM_LOGOS, teamBadge } from "@/lib/fantasy/logo";

type Props = { leagueId: string; year: number; teamId: string; name: string; logo: string | null; logoColor: string | null };

/** "Change badge" — pick an emoji and a colour. No uploads; the set is fixed. */
export function TeamBadgePicker({ leagueId, year, teamId, name, logo, logoColor }: Props) {
  const current = teamBadge({ name, logo, logoColor });
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-1 text-xs text-accent underline-offset-2 hover:underline">
        Change badge
      </button>
    );
  }
  return (
    <div className="mt-2 rounded-xl border border-edge bg-card p-3">
      <div className="mb-2 flex flex-wrap gap-1">
        {TEAM_LOGOS.map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setPick((p) => ({ ...p, logo: l }))}
            aria-pressed={pick.logo === l}
            aria-label={`Badge ${l}`}
            className={`flex h-8 w-8 items-center justify-center rounded-full border text-base ${pick.logo === l ? "border-accent" : "border-edge hover:border-accent"}`}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap gap-1">
        {TEAM_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setPick((p) => ({ ...p, color: c }))}
            aria-pressed={pick.color === c}
            aria-label={`Colour ${c}`}
            className={`flex h-8 w-8 items-center justify-center rounded-full border text-base ${COLOR_CLASS[c]} ${pick.color === c ? "border-accent" : "border-transparent"}`}
          >
            {pick.logo}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await setTeamBadge(leagueId, year, teamId, pick.logo, pick.color);
              if (!result.ok) setError(result.error);
              else {
                setOpen(false);
                router.refresh();
              }
            })
          }
          className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save badge"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted hover:text-fg">
          Cancel
        </button>
        {error && (
          <span role="alert" className="text-xs text-danger">
            {error}
          </span>
        )}
      </div>
    </div>
  );
}
