// Small pill for Sleeper's injury designation. Colors follow the usual fantasy-app
// convention: amber = might play, red = won't play, purple = suspended.

const STYLES: Record<string, { label: string; className: string }> = {
  Questionable: { label: "Q", className: "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200" },
  Doubtful: { label: "D", className: "bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-200" },
  Out: { label: "OUT", className: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200" },
  IR: { label: "IR", className: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200" },
  PUP: { label: "PUP", className: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200" },
  NA: { label: "NA", className: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200" },
  DNR: { label: "DNR", className: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200" },
  Sus: { label: "SUS", className: "bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200" },
};

type Props = {
  status: string | null;
  bodyPart?: string | null;
  /** "short" = just the code (list rows); "full" = code + body part (player header). */
  variant?: "short" | "full";
};

export function InjuryBadge({ status, bodyPart, variant = "short" }: Props) {
  if (!status) return null;
  const style = STYLES[status] ?? {
    label: status.toUpperCase(),
    className: "bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-100",
  };
  const title = bodyPart ? `${status} — ${bodyPart}` : status;

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${style.className}`}
    >
      {style.label}
      {variant === "full" && bodyPart ? (
        <span className="font-medium normal-case tracking-normal">· {bodyPart}</span>
      ) : null}
    </span>
  );
}
