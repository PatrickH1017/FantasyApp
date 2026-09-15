import Link from "next/link";
import { SiteWordmark } from "@/components/SiteWordmark";
import { FOOTER_COLUMNS, SITE } from "@/lib/site";

export function SiteFooter() {
  const year = new Date().getFullYear();
  const socials = [
    SITE.social.x && { href: SITE.social.x, label: "X / Twitter" },
    SITE.social.discord && { href: SITE.social.discord, label: "Discord" },
  ].filter((s): s is { href: string; label: string } => Boolean(s));

  return (
    <footer className="mt-16 border-t border-edge bg-card">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div className="grid gap-8 sm:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Link href="/" className="text-lg font-bold tracking-tight">
              <SiteWordmark />
            </Link>
            <p className="mt-2 max-w-xs text-sm text-muted">
              Every NFL player has a page. Start/sit debate, injury news, and buzz — ranked by
              the people who actually play.
            </p>
            {socials.length > 0 && (
              <ul className="mt-3 flex gap-3 text-sm">
                {socials.map((s) => (
                  <li key={s.href}>
                    <a
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-muted hover:text-fg hover:underline"
                    >
                      {s.label} ↗
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {FOOTER_COLUMNS.map((col) => (
            <nav key={col.heading} aria-label={col.heading}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                {col.heading}
              </h2>
              <ul className="space-y-1.5 text-sm">
                {col.links.map((l) => (
                  <li key={l.href}>
                    {l.external ? (
                      <a
                        href={l.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-fg/80 hover:text-fg hover:underline"
                      >
                        {l.label} ↗
                      </a>
                    ) : (
                      <Link href={l.href} className="text-fg/80 hover:text-fg hover:underline">
                        {l.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-edge pt-4 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <span>
            © {year} {SITE.name}. Not affiliated with the NFL, Sleeper, or ESPN.
          </span>
          <span>Player data and trends via Sleeper · headlines via ESPN.</span>
        </div>
      </div>
    </footer>
  );
}
