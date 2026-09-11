import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "About" };

export default function AboutPage() {
  return (
    <>
      <h1>About {SITE.name}</h1>
      <p>
        {SITE.name} is a discussion site organized by <strong>NFL player</strong> instead of
        by topic. Every tracked player has a permanent page where people post start/sit
        calls, injury reactions, trade takes, and hot takes — ranked by votes, with a
        chronological view alongside.
      </p>
      <h2>Why player pages?</h2>
      <p>
        Fantasy questions are almost always about one player: <em>is he playing, is he
        hurt, do I start him?</em> Group chats and generic forums bury that under everything
        else. A page per player means the answer is always in one place.
      </p>
      <h2>Where the data comes from</h2>
      <ul>
        <li>Player info, injury designations, and trending adds/drops: Sleeper&apos;s public API.</li>
        <li>Headlines: ESPN&apos;s public news feed, linked back to the source.</li>
        <li>Everything else: people like you.</li>
      </ul>
      <p>
        {SITE.name} is free to use. Reading never needs an account; posting, voting, building
        a team, and alerts do.
      </p>
      <p>
        Questions or ideas? <Link href="/contact">Get in touch</Link>.
      </p>
    </>
  );
}
