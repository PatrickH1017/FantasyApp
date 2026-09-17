// Where a thread lives. Posts about a player keep their /players/{id}/threads/{id} address
// (every existing link still works); a general post, with no primary player, lives at
// /threads/{id}. Client-safe.

export function threadPath(thread: { id: string; playerId: string | null }): string {
  return thread.playerId ? `/players/${thread.playerId}/threads/${thread.id}` : `/threads/${thread.id}`;
}

/** Where "back" goes from a thread: its community, else the primary player's page, else the primary team's, else home. */
export function threadParentPath(thread: { playerId: string | null; teams?: { id: string }[]; community?: { slug: string } | null }): string {
  if (thread.community) return `/c/${thread.community.slug}`;
  if (thread.playerId) return `/players/${thread.playerId}`;
  const team = thread.teams?.[0];
  return team ? `/teams/${team.id}` : "/";
}
