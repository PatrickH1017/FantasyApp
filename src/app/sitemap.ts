import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { listPlayers } from "@/lib/queries/players";

export const dynamic = "force-dynamic";

// Every tracked player page plus the static pages. Threads are reachable from the player
// pages, so they're left out to keep this small.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const players = await listPlayers();
  const now = new Date();
  return [
    { url: `${env.baseUrl}/`, lastModified: now, changeFrequency: "hourly", priority: 1 },
    { url: `${env.baseUrl}/league-winner`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${env.baseUrl}/about`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${env.baseUrl}/contact`, changeFrequency: "monthly", priority: 0.2 },
    { url: `${env.baseUrl}/privacy`, changeFrequency: "yearly", priority: 0.1 },
    { url: `${env.baseUrl}/terms`, changeFrequency: "yearly", priority: 0.1 },
    ...players.map((p) => ({
      url: `${env.baseUrl}/players/${p.id}`,
      lastModified: now,
      changeFrequency: "hourly" as const,
      priority: 0.6,
    })),
  ];
}
