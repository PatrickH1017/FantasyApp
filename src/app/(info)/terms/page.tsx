import type { Metadata } from "next";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Terms" };

// Starter text — review before launch.
export default function TermsPage() {
  return (
    <>
      <h1>Terms of use</h1>
      <p>
        <em>Last updated: {SITE.launchedYear}.</em> Short version: be a decent person, and
        don&apos;t rely on this site for anything more serious than a fantasy lineup.
      </p>
      <h2>Your content</h2>
      <p>
        You own what you post. By posting you give {SITE.name} permission to display it on
        the site. Don&apos;t post anything you don&apos;t have the right to share.
      </p>
      <h2>Conduct</h2>
      <ul>
        <li>No harassment, hate, or threats.</li>
        <li>No spam, vote manipulation, or impersonation.</li>
        <li>One account per person.</li>
      </ul>
      <p>We may remove content or accounts that break these rules.</p>
      <h2>No guarantees</h2>
      <p>
        Player information and headlines come from third-party sources and can be wrong or
        late. {SITE.name} is provided as-is, with no warranty of any kind. It is not
        affiliated with the NFL, Sleeper, ESPN, or any team.
      </p>
    </>
  );
}
