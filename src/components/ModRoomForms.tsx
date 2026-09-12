"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { commentOnModTicket, createModTicket, deleteModTicket, setModTicketStatus, type ModFormState } from "@/lib/actions/mods";
import { THREAD_BODY_MAX, THREAD_TITLE_MAX } from "@/lib/validation";

const input = "w-full rounded-lg border border-edge bg-bg px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent";
const primary = "rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60";
const quiet = "rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium hover:border-accent disabled:opacity-60";

export function NewTicketForm() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ModFormState, FormData>(createModTicket, {});
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mb-4 w-full rounded-xl border border-edge bg-card px-4 py-3 text-left text-sm text-muted hover:border-accent hover:text-fg">
        Open a ticket — a situation to handle, an idea for the site, something you need an admin for…
      </button>
    );
  }
  return (
    <form action={action} className="mb-4 space-y-2 rounded-xl border border-accent bg-card p-4">
      <input name="title" required autoFocus maxLength={THREAD_TITLE_MAX} defaultValue={state.values?.title} placeholder="What is it?" className={`${input} font-medium`} />
      <textarea name="body" required rows={5} maxLength={THREAD_BODY_MAX} defaultValue={state.values?.body} placeholder="Details, links, what you'd like to happen" className={`${input} resize-y`} />
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-hover hover:text-fg">
          Cancel
        </button>
        <button type="submit" disabled={pending} className={primary}>
          {pending ? "Opening…" : "Open ticket"}
        </button>
      </div>
    </form>
  );
}

export function TicketCommentForm({ ticketId }: { ticketId: string }) {
  const [state, action, pending] = useActionState<ModFormState, FormData>(commentOnModTicket.bind(null, ticketId), {});
  return (
    <form action={action} className="space-y-2">
      <textarea name="body" required rows={3} maxLength={THREAD_BODY_MAX} placeholder="Reply" className={`${input} resize-y`} />
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <div className="flex justify-end">
        <button type="submit" disabled={pending} className={primary}>
          {pending ? "Posting…" : "Reply"}
        </button>
      </div>
    </form>
  );
}

export function TicketControls({ ticketId, status, canDelete }: { ticketId: string; status: "OPEN" | "RESOLVED"; canDelete: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Something went wrong.");
      else router.refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={pending} onClick={() => run(() => setModTicketStatus(ticketId, status === "OPEN" ? "RESOLVED" : "OPEN"))} className={status === "OPEN" ? primary : quiet}>
        {status === "OPEN" ? "Mark resolved" : "Reopen"}
      </button>
      {canDelete && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (window.confirm("Delete this ticket and its replies?")) run(() => deleteModTicket(ticketId));
          }}
          className={`${quiet} text-muted hover:border-danger hover:text-danger`}
        >
          Delete
        </button>
      )}
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </div>
  );
}
