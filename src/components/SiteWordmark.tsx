import { SITE } from "@/lib/site";

/**
 * The site's name as a logo: the second half picks up the accent colour. Header and footer
 * both render this, so the wordmark can't drift out of step with SITE.name — it used to be
 * spelled out by hand in both files, which is exactly how half a rename gets left behind.
 *
 * The split is taken from the name's own second capital ("WaiverTag" → Waiver + Tag), so a
 * future rename is still one line in site.ts. A name without a second capital simply renders
 * whole, in one colour.
 */
export function SiteWordmark({ className }: { className?: string }) {
  const [, first, second] = SITE.name.match(/^(.+?)([A-Z].*)$/) ?? [];
  return (
    <span className={className}>
      {first ?? SITE.name}
      {second && <span className="text-accent">{second}</span>}
    </span>
  );
}
