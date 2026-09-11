import { ThreadRow } from "@/components/ThreadRow";
import type { ThreadSummary } from "@/lib/queries/threads";

type Props = {
  threads: ThreadSummary[];
  isSignedIn: boolean;
  emptyMessage?: string;
};

export function ThreadList({ threads, isSignedIn, emptyMessage = "No threads yet." }: Props) {
  if (threads.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
        {emptyMessage}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
      {threads.map((t) => (
        <ThreadRow key={t.id} thread={t} isSignedIn={isSignedIn} />
      ))}
    </ul>
  );
}
