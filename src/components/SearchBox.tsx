"use client";

// The header search. A text box from `sm` up; on a phone just a magnifying glass that
// expands into the box (the header has no room for more). Plain GET to /search, so it
// works without JavaScript too.

import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

export function SearchBox() {
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const initial = params.get("q") ?? "";

  const form = (
    <form action="/search" method="get" role="search" className="flex items-center gap-1">
      <input
        ref={inputRef}
        name="q"
        type="search"
        defaultValue={initial}
        placeholder="Players, people, posts"
        aria-label="Search players, people and posts"
        className="w-full rounded-lg border border-edge bg-bg px-3 py-1.5 text-sm outline-none placeholder:text-muted focus:border-accent sm:w-32 md:w-44 lg:w-56"
        onBlur={() => {
          if (!inputRef.current?.value) setOpen(false);
        }}
      />
      <button type="submit" aria-label="Search" className="rounded-md px-1.5 py-1 text-muted hover:bg-hover hover:text-fg">
        🔍
      </button>
    </form>
  );

  return (
    <>
      <div className="hidden sm:block">{form}</div>
      <div className="sm:hidden">
        {open ? (
          <div className="absolute inset-x-0 top-0 z-20 flex h-14 items-center gap-2 bg-card px-4">
            <div className="flex-1 [&>form>input]:w-full">{form}</div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close search" className="text-muted hover:text-fg">
              ✕
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              setTimeout(() => inputRef.current?.focus(), 0);
            }}
            aria-label="Search"
            className="rounded-md px-1.5 py-1 text-muted hover:bg-hover hover:text-fg"
          >
            🔍
          </button>
        )}
      </div>
    </>
  );
}
