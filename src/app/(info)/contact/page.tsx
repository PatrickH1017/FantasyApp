import type { Metadata } from "next";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Contact" };

export default function ContactPage() {
  return (
    <>
      <h1>Contact</h1>
      <p>
        Found a bug, have a feature idea, or want a player added? We&apos;d like to hear it.
      </p>
      {SITE.contactEmail ? (
        <p>
          Email <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>.
        </p>
      ) : (
        <p className="rounded-xl border border-dashed border-edge px-4 py-4 text-sm text-muted">
          A contact email hasn&apos;t been set yet. Set{" "}
          <code className="rounded bg-hover px-1">NEXT_PUBLIC_CONTACT_EMAIL</code> in the
          environment and it will appear here.
        </p>
      )}
      <h2>Player data</h2>
      <p>
        Player details, injury designations, and headlines are pulled automatically from
        public sources and refreshed on a schedule. If something looks wrong for a player,
        it usually corrects itself on the next sync; if it doesn&apos;t, let us know.
      </p>
    </>
  );
}
