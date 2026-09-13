"use client";

// Tick the players on one roster — the shape both the commissioner's trade panel and a
// manager's trade offer are built from.

export type RosterPlayer = { id: string; name: string; position: string };

export function PlayerChecklist({
  title,
  players,
  chosen,
  onToggle,
}: {
  title: string;
  players: RosterPlayer[];
  chosen: Set<string>;
  onToggle: (id: string) => void;
}) {
  return (
    <fieldset className="rounded-xl border border-edge bg-card p-3">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">{title}</legend>
      <ul className="max-h-56 space-y-1 overflow-y-auto text-sm">
        {players.map((p) => (
          <li key={p.id}>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={chosen.has(p.id)} onChange={() => onToggle(p.id)} className="h-4 w-4 accent-[var(--accent)]" />
              <span className="truncate">{p.name}</span>
              <span className="text-xs text-muted">{p.position}</span>
            </label>
          </li>
        ))}
        {players.length === 0 && <li className="text-xs text-muted">Empty roster.</li>}
      </ul>
    </fieldset>
  );
}
