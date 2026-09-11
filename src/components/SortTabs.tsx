import Link from "next/link";
import type { ThreadSort, TopWindow } from "@/lib/validation";

type Props = {
  basePath: string;
  sort: ThreadSort;
  window: TopWindow;
};

const WINDOWS: { value: TopWindow; label: string }[] = [
  { value: "day", label: "24h" },
  { value: "week", label: "Week" },
  { value: "all", label: "All time" },
];

/** Top / Recent tabs, plus a time-window picker that only applies to Top. Pure links, so it works without JS. */
export function SortTabs({ basePath, sort, window }: Props) {
  const tab = (value: ThreadSort, label: string) => (
    <Link
      href={value === "top" ? `${basePath}?sort=top&t=${window}` : `${basePath}?sort=recent`}
      aria-current={sort === value ? "page" : undefined}
      className={`-mb-px border-b-2 px-1 pb-2 text-sm font-medium ${
        sort === value ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <div className="mb-3 flex items-end justify-between border-b border-edge">
      <nav className="flex gap-4" aria-label="Sort threads">
        {tab("top", "Top")}
        {tab("recent", "Recent")}
      </nav>
      {sort === "top" && (
        <div className="mb-2 flex gap-1" role="group" aria-label="Time window">
          {WINDOWS.map((w) => (
            <Link
              key={w.value}
              href={`${basePath}?sort=top&t=${w.value}`}
              aria-pressed={window === w.value}
              className={`rounded-full px-2.5 py-0.5 text-xs ${
                window === w.value ? "bg-accent text-accent-fg" : "text-muted hover:bg-hover hover:text-fg"
              }`}
            >
              {w.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
