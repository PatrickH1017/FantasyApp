import { COLOR_CLASS, teamBadge } from "@/lib/fantasy/logo";

type Props = {
  team: { name: string; logo?: string | null; logoColor?: string | null };
  size?: number;
  /** Last season's winner — a crown rides on the badge everywhere the team shows up. */
  champion?: boolean;
};

/** A franchise's badge: its emoji on a coloured disc (derived from the name until it picks one). */
export function TeamBadge({ team, size = 28, champion = false }: Props) {
  const { logo, color } = teamBadge(team);
  const disc = (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full ${COLOR_CLASS[color]}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.55), lineHeight: 1 }}
    >
      {logo}
    </span>
  );
  if (!champion) return disc;
  return (
    <span className="relative inline-flex shrink-0" title={`${team.name} — defending champion`}>
      {disc}
      <span
        aria-label="Defending champion"
        role="img"
        className="absolute -right-1 -top-1 leading-none"
        style={{ fontSize: Math.max(9, Math.round(size * 0.42)) }}
      >
        👑
      </span>
    </span>
  );
}
