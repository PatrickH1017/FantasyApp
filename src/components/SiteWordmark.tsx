import { SITE } from "@/lib/site";

/**
 * The site's name as a logo: the emblem, then the name with its second half in the accent
 * colour. Header and footer both render this, so the wordmark can't drift out of step with
 * SITE.name — it used to be spelled out by hand in both files, which is exactly how half a
 * rename gets left behind.
 *
 * The emblem is the icon mark from the final logo (public/brand/mark.svg, cut from
 * logo-final.svg — see DESIGN_NOTES §15). The name stays text rather than the lockup image:
 * text scales cleanly, needs no request, and follows the theme, and the emblem carries the
 * brand's own colours regardless. The split is taken from the name's own second capital
 * ("WaiverTag" → Waiver + Tag), so a future rename is still one line in site.ts.
 */
export function SiteWordmark({ className, mark = true }: { className?: string; mark?: boolean }) {
  const [, first, second] = SITE.name.match(/^(.+?)([A-Z].*)$/) ?? [];
  return (
    <span className={`inline-flex items-center gap-1.5 ${className ?? ""}`}>
      {mark && (
        // A plain img: one cached request, no hydration, and it scales like text does.
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/brand/mark.svg" alt="" aria-hidden="true" width={24} height={24} className="h-6 w-6 shrink-0" />
      )}
      <span>
        {first ?? SITE.name}
        {second && <span className="text-accent">{second}</span>}
      </span>
    </span>
  );
}
