import type { Metadata } from "next";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy" };

// Starter text — review before launch. Keep it honest about what the app actually stores.
export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy</h1>
      <p>
        <em>Last updated: {SITE.launchedYear}.</em> This is a plain-language summary of what{" "}
        {SITE.name} stores and why.
      </p>
      <h2>What we store</h2>
      <ul>
        <li>
          <strong>Account:</strong> your username, email address, and a hashed password.
          The email is used only to sign you in (and, later, for password resets and any
          alerts you opt into).
        </li>
        <li>
          <strong>What you post:</strong> threads, comments, and votes, shown publicly under
          your username.
        </li>
        <li>
          <strong>Your players and alerts:</strong> the players you add and the alert rules you
          set. Your list of players is public unless you switch it to private.
        </li>
        <li>
          <strong>League Winner:</strong> your pick and your bracket votes. Picks are shown in
          aggregate (&ldquo;12 people picked X&rdquo;); if your pick wins, your name is listed
          among the people who called it and you get a badge.
        </li>
        <li>
          <strong>A session cookie</strong> so you stay signed in. No advertising or
          third-party tracking cookies.
        </li>
        <li>
          <strong>Short-lived abuse counters:</strong> how many sign-in, sign-up, and
          password-reset attempts came from an email address or IP address in the last hour,
          so the site can slow down guessing. They expire automatically.
        </li>
      </ul>
      <h2>What we don&apos;t do</h2>
      <ul>
        <li>Sell or share your email or activity with anyone.</li>
        <li>Show your email to other users.</li>
      </ul>
      <h2>Deleting your account</h2>
      <p>Contact us and we&apos;ll remove your account and everything attached to it.</p>
    </>
  );
}
