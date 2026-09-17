"use client";

// A textarea that offers @-mention suggestions (DESIGN_NOTES §11): type "@" and a couple of
// letters and matching accounts drop down under the box; pick one (click, or ↑/↓ + Enter)
// and the token "@Their_Name" replaces what you typed. The token is what the server
// resolves to an account when the post is saved — the suggestion list is a convenience,
// not the source of truth, so a name typed from memory works too. Suggestions come from
// the same /api/search the header uses.
//
// Works controlled (`value` + `onValueChange`, the Moment composer's counter needs it) or
// uncontrolled (`defaultValue`), and passes everything else through to the <textarea>.

import { useEffect, useRef, useState, type TextareaHTMLAttributes } from "react";
import { UserAvatar } from "@/components/UserAvatar";
import { mentionHandle, mentionQueryAt } from "@/lib/mentions";
import { SEARCH_MIN } from "@/lib/queries/search-shared";

type Suggestion = { id: string; username: string; avatarUrl?: string | null };

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "defaultValue" | "onChange"> & {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
};

export function MentionTextarea({ value, defaultValue, onValueChange, className, ...rest }: Props) {
  const [inner, setInner] = useState(defaultValue ?? "");
  const text = value ?? inner;
  const ref = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<{ start: number; query: string } | null>(null);
  const [options, setOptions] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(0);

  function update(next: string) {
    if (value === undefined) setInner(next);
    onValueChange?.(next);
  }

  /** After every edit or caret move: are we on an "@partial"? */
  function refreshQuery() {
    const el = ref.current;
    if (!el) return;
    setQuery(mentionQueryAt(el.value, el.selectionStart ?? el.value.length));
  }

  // The suggestion list is derived: cleared by the same handlers that clear the query.
  const searching = query !== null && query.query.length >= SEARCH_MIN;
  useEffect(() => {
    if (!searching || !query) return;
    const controller = new AbortController();
    const id = setTimeout(async () => {
      try {
        // A token spells spaces as underscores; the search wants the name as written.
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.query.replace(/_/g, " "))}&limit=5`, { signal: controller.signal });
        if (!res.ok) return;
        const data = (await res.json()) as { users: Suggestion[] };
        setOptions(data.users);
        setActive(0);
      } catch {
        /* typing on */
      }
    }, 150);
    return () => {
      clearTimeout(id);
      controller.abort();
    };
  }, [query, searching]);

  function pick(user: Suggestion) {
    const el = ref.current;
    if (!el || !query) return;
    const token = `@${mentionHandle(user.username)} `;
    const end = query.start + 1 + query.query.length;
    const next = text.slice(0, query.start) + token + text.slice(end);
    update(next);
    setQuery(null);
    setOptions([]);
    // Put the caret after the inserted token once React has painted the new value.
    const caret = query.start + token.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  }

  const open = searching && options.length > 0;

  return (
    <div className="relative">
      <textarea
        {...rest}
        ref={ref}
        value={text}
        className={className}
        onChange={(e) => {
          update(e.target.value);
          // selectionStart is current inside the change event.
          setQuery(mentionQueryAt(e.target.value, e.target.selectionStart ?? e.target.value.length));
        }}
        onKeyUp={(e) => {
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) refreshQuery();
        }}
        onClick={refreshQuery}
        onBlur={() =>
          setTimeout(() => {
            setQuery(null);
            setOptions([]);
          }, 150)
        }
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % options.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i - 1 + options.length) % options.length);
          } else if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            pick(options[active]);
          } else if (e.key === "Escape") {
            setQuery(null);
            setOptions([]);
          }
        }}
        aria-autocomplete="list"
      />
      {open && (
        <ul role="listbox" aria-label="People to mention" className="absolute left-0 z-20 mt-1 w-64 overflow-hidden rounded-lg border border-edge bg-card shadow-lg">
          {options.map((u, i) => (
            <li key={u.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(u)}
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === active ? "bg-hover" : ""}`}
              >
                <UserAvatar name={u.username} avatarUrl={u.avatarUrl ?? null} size={20} />
                <span className="min-w-0 flex-1 truncate">{u.username}</span>
                <span className="text-xs text-muted">@{mentionHandle(u.username)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
