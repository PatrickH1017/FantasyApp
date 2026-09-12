"use client";

// The "add a start/sit poll" part of the new-thread form: 2–5 options, each a player
// picked from a search (or plain text). Serialised into a hidden `poll` field the
// createThread action reads; the page's own player is offered as the first option.

import { useEffect, useRef, useState } from "react";
import { POLL_LABEL_MAX, POLL_OPTIONS_MAX, POLL_OPTIONS_MIN, type PollInput } from "@/lib/validation";

type Option = { key: number; playerId: string | null; label: string };
type Suggestion = { id: string; name: string; position: string; team: string | null };

type Props = { player: { id: string; name: string } | null };

export function PollEditor({ player }: Props) {
  const [enabled, setEnabled] = useState(false);
  // The page's player leads the poll when there is one; a general post starts blank.
  const [options, setOptions] = useState<Option[]>([
    { key: 1, playerId: player?.id ?? null, label: player?.name ?? "" },
    { key: 2, playerId: null, label: "" },
  ]);
  const nextKey = useRef(3);

  const payload: PollInput | null = enabled ? { options: options.filter((o) => o.label.trim()).map((o) => ({ playerId: o.playerId, label: o.label.trim() })) } : null;

  if (!enabled) {
    return (
      <button type="button" onClick={() => setEnabled(true)} className="text-xs text-accent underline-offset-2 hover:underline">
        + Add a start/sit poll
      </button>
    );
  }
  return (
    <div className="rounded-lg border border-edge bg-bg p-3">
      <input type="hidden" name="poll" value={payload ? JSON.stringify(payload) : ""} />
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-semibold uppercase tracking-wide text-muted">📊 Start/sit poll</span>
        <button type="button" onClick={() => setEnabled(false)} className="text-muted hover:text-fg">
          remove poll
        </button>
      </div>
      <ul className="space-y-2">
        {options.map((o, i) => (
          <li key={o.key} className="flex items-center gap-2">
            <span className="w-4 text-xs text-muted">{i + 1}.</span>
            <OptionInput
              option={o}
              onChange={(next) => setOptions((os) => os.map((x) => (x.key === o.key ? { ...x, ...next } : x)))}
            />
            {options.length > POLL_OPTIONS_MIN && (
              <button type="button" onClick={() => setOptions((os) => os.filter((x) => x.key !== o.key))} aria-label="Remove option" className="text-xs text-muted hover:text-danger">
                ✕
              </button>
            )}
          </li>
        ))}
      </ul>
      {options.length < POLL_OPTIONS_MAX && (
        <button type="button" onClick={() => setOptions((os) => [...os, { key: nextKey.current++, playerId: null, label: "" }])} className="mt-2 text-xs text-accent underline-offset-2 hover:underline">
          + another option
        </button>
      )}
      <p className="mt-1 text-xs text-muted">Type a player&apos;s name and pick him from the list, or leave it as plain text (&ldquo;sit them both&rdquo;).</p>
    </div>
  );
}

function OptionInput({ option, onChange }: { option: Option; onChange: (next: Partial<Option>) => void }) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const query = option.label;

  // Look players up as the label is typed (debounced); a picked player shows no list.
  const searching = !option.playerId && query.trim().length >= 2;
  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/players?q=${encodeURIComponent(query.trim())}&limit=6&untracked=1`, { signal: controller.signal });
        if (!res.ok) return;
        const data = (await res.json()) as { players: Suggestion[] };
        setSuggestions(data.players);
        setOpen(true);
      } catch {
        /* typing on; ignore */
      }
    }, 200);
    return () => {
      clearTimeout(id);
      controller.abort();
    };
  }, [query, searching]);

  return (
    <div className="relative min-w-0 flex-1">
      <input
        value={option.label}
        maxLength={POLL_LABEL_MAX}
        onChange={(e) => onChange({ label: e.target.value, playerId: null })}
        onFocus={() => suggestions.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Player name or option"
        aria-label="Poll option"
        className={`w-full rounded-lg border px-3 py-1.5 text-sm outline-none placeholder:text-muted focus:border-accent ${option.playerId ? "border-accent bg-card" : "border-edge bg-card"}`}
      />
      {option.playerId && <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-[10px] font-semibold uppercase tracking-wide text-accent">player</span>}
      {open && searching && suggestions.length > 0 && (
        <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-edge bg-card shadow-lg">
          {suggestions.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange({ playerId: s.id, label: s.name });
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-hover"
              >
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                <span className="text-xs text-muted">
                  {s.position} · {s.team ?? "FA"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
