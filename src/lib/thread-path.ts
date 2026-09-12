// Where a thread lives. Posts about a player keep their /players/{id}/threads/{id} address
// (every existing link still works); a general post, with no primary player, lives at
// /threads/{id}. Client-safe.

export function threadPath(thread: { id: string; playerId: string | null }): string {
  return thread.playerId ? `/players/${thread.playerId}/threads/${thread.id}` : `/threads/${thread.id}`;
}

/** Where "back" goes from a thread: the primary player's page, or home. */
export function threadParentPath(thread: { playerId: string | null }): string {
  return thread.playerId ? `/players/${thread.playerId}` : "/";
}
