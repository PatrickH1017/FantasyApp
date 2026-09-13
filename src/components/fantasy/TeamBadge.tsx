import { COLOR_CLASS, teamBadge } from "@/lib/fantasy/logo";

type Props = { team: { name: string; logo?: string | null; logoColor?: string | null }; size?: number };

/** A franchise's badge: its emoji on a coloured disc (derived from the name until it picks one). */
export function TeamBadge({ team, size = 28 }: Props) {
  const { logo, color } = teamBadge(team);
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full ${COLOR_CLASS[color]}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.55), lineHeight: 1 }}
    >
      {logo}
    </span>
  );
}
