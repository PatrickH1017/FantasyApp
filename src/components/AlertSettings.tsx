"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setNotificationRule } from "@/lib/actions/notifications";
import { RULE_KINDS, type RuleType } from "@/lib/notifications/rules";
import type { RuleView } from "@/lib/queries/notifications";

type Props = {
  /** A specific player, or null for "everyone on my team". */
  playerId: string | null;
  subject: string; // "Josh Allen" / "everyone on my team"
  rules: RuleView[];
  isSignedIn: boolean;
  /** Start expanded (profile Team tab) instead of behind a 🔔 button (player page). */
  defaultOpen?: boolean;
};

type RuleState = Record<RuleType, { enabled: boolean; threshold: number }>;

function initialState(rules: RuleView[]): RuleState {
  const state = {} as RuleState;
  for (const kind of RULE_KINDS) {
    const existing = rules.find((r) => r.type === kind.type);
    state[kind.type] = {
      enabled: Boolean(existing),
      threshold: existing?.threshold ?? kind.threshold?.default ?? 0,
    };
  }
  return state;
}

/** Checkbox-per-rule panel. Each change saves immediately; thresholds save on blur/Enter. */
export function AlertSettings({ playerId, subject, rules, isSignedIn, defaultOpen = false }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const [state, setState] = useState<RuleState>(() => initialState(rules));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  const activeCount = Object.values(state).filter((s) => s.enabled).length;

  function requireSignIn(): boolean {
    if (isSignedIn) return true;
    router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
    return false;
  }

  function save(type: RuleType, next: { enabled: boolean; threshold: number }) {
    if (!requireSignIn()) return;
    const previous = state[type];
    setError(null);
    setState((s) => ({ ...s, [type]: next }));
    startTransition(async () => {
      const result = await setNotificationRule({
        playerId,
        type,
        enabled: next.enabled,
        threshold: next.threshold || undefined,
      });
      if (!result.ok) {
        setState((s) => ({ ...s, [type]: previous }));
        setError(result.error);
      }
    });
  }

  const toggleButton = (
    <button
      type="button"
      onClick={() => {
        if (requireSignIn()) setOpen((o) => !o);
      }}
      aria-expanded={open}
      className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${
        open ? "border-accent" : "border-edge hover:border-accent"
      } bg-card`}
    >
      🔔 Alerts{activeCount > 0 ? ` · ${activeCount} on` : ""}
    </button>
  );

  if (!open) return toggleButton;

  const panel = (
    <section
      className={`rounded-xl border border-edge bg-card p-4 ${
        defaultOpen ? "" : "absolute right-0 top-full z-20 mt-2 w-[min(24rem,calc(100vw-2rem))] shadow-lg"
      }`}
      aria-label={`Alerts for ${subject}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">🔔 Alerts for {subject}</h3>
        {!defaultOpen && (
          <button type="button" onClick={() => setOpen(false)} className="text-xs text-muted hover:text-fg">
            close
          </button>
        )}
      </div>
      <ul className="space-y-2">
        {RULE_KINDS.map((kind) => {
          const s = state[kind.type];
          return (
            <li key={kind.type} className="flex flex-wrap items-start gap-x-3 gap-y-1 text-sm">
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={s.enabled}
                  disabled={pending}
                  onChange={(e) => save(kind.type, { ...s, enabled: e.target.checked })}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <span>
                  <span className="font-medium">{kind.label}</span>
                  <span className="block text-xs text-muted">{kind.description}</span>
                </span>
              </label>
              {kind.threshold && (
                <label className="ml-6 flex items-center gap-1 text-xs text-muted sm:ml-auto">
                  over
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    value={s.threshold}
                    disabled={pending}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        [kind.type]: { ...prev[kind.type], threshold: Number(e.target.value) },
                      }))
                    }
                    onBlur={() => {
                      if (s.enabled && s.threshold >= 1) save(kind.type, s);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    }}
                    className="w-20 rounded-md border border-edge bg-bg px-2 py-1 text-right text-sm text-fg"
                  />
                  {kind.threshold.label}
                </label>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      <p className="mt-3 text-xs text-muted">
        Alerts show up under the 🔔 in the header. Email and push delivery aren&apos;t wired
        up yet.
      </p>
    </section>
  );

  if (defaultOpen) return panel;
  return (
    <div className="relative">
      {toggleButton}
      {panel}
    </div>
  );
}
