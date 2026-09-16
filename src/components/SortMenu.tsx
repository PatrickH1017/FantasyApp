"use client";

// The phone-width sort control for the homepage feeds (DESIGN_NOTES §14): one small
// dropdown holding whatever sorts the active feed offers, instead of a tab row that no
// longer fits once Moments adds its own. Desktop keeps the flat row. A native <select>,
// so it uses the phone's own picker; choosing navigates to the option's link.

import { useRouter } from "next/navigation";

export type SortOption = { value: string; label: string; href: string };

export function SortMenu({ options, current, label = "Sort" }: { options: SortOption[]; current: string; label?: string }) {
  const router = useRouter();
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-muted">
      <span className="sr-only">{label}</span>
      <select
        value={current}
        onChange={(e) => {
          const next = options.find((o) => o.value === e.target.value);
          if (next) router.push(next.href);
        }}
        aria-label={label}
        className="rounded-full border border-edge bg-card px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-fg outline-none focus:border-accent"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
