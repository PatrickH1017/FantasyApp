"use client";

// "Are you sure?" without leaving the app. window.confirm() drops a grey system dialog in
// front of the page — jarring, unstyled, and on a phone it looks like the browser is
// warning you about the site. This asks in place instead: the trigger opens a small card
// under it with the question and the two answers, Escape or a click outside cancels.

import { useState } from "react";

type Props = {
  /** The trigger's label. */
  children: React.ReactNode;
  question: string;
  /** The button that goes through with it. Defaults to "Yes". */
  confirmLabel?: string;
  /** Extra line under the question — what this will actually do. */
  detail?: string;
  onConfirm: () => void;
  disabled?: boolean;
  /** Styling for the trigger. */
  className?: string;
  /** Red confirm button, for anything that takes something away. */
  danger?: boolean;
  /** Which edge the card lines up with. */
  align?: "left" | "right";
};

export function ConfirmButton({ children, question, confirmLabel = "Yes", detail, onConfirm, disabled, className = "", danger = false, align = "right" }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex">
      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} aria-expanded={open} className={className}>
        {children}
      </button>
      {open && (
        <>
          {/* Anything outside the card cancels — the same escape hatch a tap outside gives. */}
          <button type="button" aria-label="Cancel" onClick={() => setOpen(false)} className="fixed inset-0 z-30 cursor-default" />
          <div
            role="dialog"
            aria-label={question}
            onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
            className={`absolute top-full z-40 mt-1.5 w-60 rounded-xl border border-edge bg-card p-3 text-left shadow-lg ${align === "right" ? "right-0" : "left-0"}`}
          >
            <p className="text-sm font-medium">{question}</p>
            {detail && <p className="mt-1 text-xs text-muted">{detail}</p>}
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-edge px-2.5 py-1 text-xs font-medium hover:border-accent">
                Cancel
              </button>
              <button
                type="button"
                ref={(el) => el?.focus()}
                onClick={() => {
                  setOpen(false);
                  onConfirm();
                }}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold text-accent-fg hover:opacity-90 ${danger ? "bg-danger" : "bg-accent"}`}
              >
                {confirmLabel}
              </button>
            </div>
          </div>
        </>
      )}
    </span>
  );
}
