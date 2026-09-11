// Text pill for an injury designation — used where there's room for words (player page
// header, thread detail). In lists, the headshot carries the status instead
// (PlayerAvatar's `injuryStatus` prop), ESPN-style.
import { injuryStyle } from "@/lib/injury";

type Props = {
  status: string | null;
  bodyPart?: string | null;
  /** "short" = just the code (Q, O, IR); "full" = the word + body part ("Out · Ankle"). */
  variant?: "short" | "full";
};

export function InjuryBadge({ status, bodyPart, variant = "short" }: Props) {
  const style = injuryStyle(status);
  if (!style) return null;
  const title = bodyPart ? `${style.label} — ${bodyPart}` : style.label;

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${style.pill}`}
    >
      {variant === "full" ? style.label : style.code}
      {variant === "full" && bodyPart ? (
        <span className="font-medium normal-case tracking-normal">· {bodyPart}</span>
      ) : null}
    </span>
  );
}
