"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setViewAs } from "@/lib/actions/auth";
import { ROLE_LABEL, viewableRoles, type Role } from "@/lib/permissions";

/**
 * "View as" for admins and moderators: browse the site with a lower role's permissions
 * to see what other people see. The real role is always offered as the way back.
 *
 * `className` lets the header give it a fixed-width slot (DESIGN_NOTES §11).
 */
export function ViewAsSwitch({ actual, current, className = "" }: { actual: Role; current: Role; className?: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const options = viewableRoles(actual);
  if (options.length === 0) return null;
  const previewing = current !== actual;

  return (
    <label
      title="See the site the way a moderator or a regular user sees it. Only affects your own browsing."
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs ${
        previewing ? "border-accent text-accent" : "border-edge text-muted"
      } ${className}`}
    >
      <span aria-hidden="true">👁</span>
      <span className="sr-only">View the site as</span>
      <select
        value={current}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as Role;
          startTransition(async () => {
            await setViewAs(next === actual ? null : next);
            router.refresh();
          });
        }}
        className="bg-transparent text-xs outline-none"
      >
        <option value={actual}>{ROLE_LABEL[actual] ?? "you"} (you)</option>
        {options.map((r) => (
          <option key={r} value={r}>
            as {ROLE_LABEL[r] ?? "user"}
          </option>
        ))}
      </select>
    </label>
  );
}
