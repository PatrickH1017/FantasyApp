// Site-wide facts used by the footer, info pages, and metadata. Edit here, not in
// components. Anything that might differ per deployment reads from NEXT_PUBLIC_* env
// vars so it can be set on Vercel without a code change.

export const SITE = {
  name: "WaiverTag",
  tagline: "player-by-player fantasy buzz",
  description: "Player-indexed fantasy football discussion — every player has a page.",
  /** Shown on the contact page. Empty string shows a "not set yet" note instead. */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "",
  /** Optional socials — leave empty to hide. */
  social: {
    x: process.env.NEXT_PUBLIC_SOCIAL_X ?? "",
    discord: process.env.NEXT_PUBLIC_SOCIAL_DISCORD ?? "",
  },
  launchedYear: 2026,
} as const;

export type FooterLink = { href: string; label: string; external?: boolean };

/** Footer columns. Add a link here and it appears site-wide. */
export const FOOTER_COLUMNS: { heading: string; links: FooterLink[] }[] = [
  {
    heading: "Explore",
    links: [
      { href: "/", label: "Players" },
      { href: "/teams", label: "Teams" },
      { href: "/communities", label: "Communities" },
      { href: "/?top=week", label: "Top posts" },
      { href: "/league-winner", label: "League Winner" },
      { href: "/notifications", label: "Notifications" },
    ],
  },
  {
    // The site's own column. Its neighbour's "League Winner" link above is the award game
    // (/league-winner) — same words, different thing, so renaming one never means the other.
    heading: SITE.name,
    links: [
      { href: "/about", label: "About" },
      { href: "/contact", label: "Contact" },
    ],
  },
  {
    heading: "Legal",
    links: [
      { href: "/privacy", label: "Privacy" },
      { href: "/terms", label: "Terms" },
    ],
  },
];
