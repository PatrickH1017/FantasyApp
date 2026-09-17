"use client";

// A link to a profile that previews it on hover — desktop only, by decision
// (DESIGN_NOTES §11): X/Twitter's own hover card is desktop-only too, and on a phone tapping
// through to /u/[id] shows everything the card would. Touch devices get a plain link.
//
// Data comes from GET /api/v1/users/:id (the mobile app's endpoint) on the first hover,
// after a short delay so a cursor crossing a byline doesn't fire a request, and is cached
// per user for the life of the page — twenty bylines from one person fetch once.
//
// The card is rendered in a portal on <body> with fixed positioning, because bylines sit
// inside lists with `overflow-hidden` rounded corners that would clip an in-place popover.

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { RoleBadge, UserBadges } from "@/components/ModerationControls";
import { ProfileBanner } from "@/components/ProfileBanner";
import { UserAvatar } from "@/components/UserAvatar";
import { bylineBadges } from "@/lib/badges";
import type { Role } from "@/lib/permissions";

type Preview = {
  id: string;
  username: string;
  displayName: string | null;
  /** The account tier (crown), already resolved by the server — ADMIN is never stored. */
  role: Role;
  badges: { badge: string; label: string }[];
  displayBadge: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bannerFocus?: number;
  bio: string | null;
  aura: number;
  threadCount: number;
  momentCount: number;
  followerCount: number;
};

const cache = new Map<string, Promise<Preview | null>>();

function loadPreview(userId: string): Promise<Preview | null> {
  const cached = cache.get(userId);
  if (cached) return cached;
  const p = fetch(`/api/v1/users/${encodeURIComponent(userId)}?tab=threads&limit=1`)
    .then(async (res) => {
      if (!res.ok) return null;
      const json = (await res.json()) as { profile?: Preview };
      return json.profile ?? null;
    })
    .catch(() => null);
  cache.set(userId, p);
  return p;
}

const OPEN_DELAY_MS = 300;
const CLOSE_DELAY_MS = 150;
const CARD_WIDTH = 288; // w-72

type Props = {
  userId: string;
  className?: string;
  children: ReactNode;
};

export function UserLink({ userId, className = "", children }: Props) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Preview | null | undefined>(undefined);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const anchorRef = useRef<HTMLAnchorElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const canHover = useRef(false);

  useEffect(() => {
    canHover.current = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  }, []);

  function clearTimer() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }

  function place() {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const margin = 8;
    const left = Math.min(Math.max(rect.left, margin), window.innerWidth - CARD_WIDTH - margin);
    setPos({ top: rect.bottom + 6, left });
  }

  function scheduleOpen() {
    if (!canHover.current) return;
    clearTimer();
    timer.current = setTimeout(async () => {
      place();
      setOpen(true);
      if (preview === undefined) setPreview(await loadPreview(userId));
    }, OPEN_DELAY_MS);
  }

  function scheduleClose() {
    clearTimer();
    timer.current = setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
  }

  // Close on scroll/resize rather than trying to follow the anchor around.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, { passive: true });
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  useEffect(() => clearTimer, []);

  return (
    <>
      <Link
        ref={anchorRef}
        href={`/u/${userId}`}
        className={className}
        onMouseEnter={scheduleOpen}
        onMouseLeave={scheduleClose}
        onFocus={scheduleOpen}
        onBlur={scheduleClose}
      >
        {children}
      </Link>
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-label={preview ? `${preview.username}'s profile` : "Profile preview"}
            onMouseEnter={clearTimer}
            onMouseLeave={scheduleClose}
            style={{ position: "fixed", top: pos.top, left: pos.left, width: CARD_WIDTH }}
            className="z-40 overflow-hidden rounded-xl border border-edge bg-card text-fg shadow-xl motion-safe:animate-fade-up"
          >
            {preview === undefined || preview === null ? (
              <div className="p-4 text-sm text-muted">{preview === null ? "Couldn't load this profile." : "Loading…"}</div>
            ) : (
              <HoverCardBody preview={preview} />
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

function HoverCardBody({ preview }: { preview: Preview }) {
  const name = preview.displayName ?? preview.username;
  return (
    <div>
      <ProfileBanner url={preview.bannerUrl} focus={preview.bannerFocus} className="h-16 rounded-none" />
      <div className="px-4 pb-4">
        <div className="-mt-6 mb-2">
          <span className="inline-block rounded-full ring-4 ring-card">
            <UserAvatar name={name} avatarUrl={preview.avatarUrl} size={48} />
          </span>
        </div>
        {/* Name, then the tier and the marks it wears — the same set a byline shows, with
            the tier spelled out since the card has the room. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-base font-bold leading-tight">{name}</span>
          <RoleBadge role={preview.role} showLabel />
          <UserBadges badges={bylineBadges(preview.badges, preview.displayBadge)} />
        </div>
        {preview.displayName && <div className="truncate text-sm text-muted">@{preview.username}</div>}
        {preview.bio && <p className="mt-2 line-clamp-2 text-sm">{preview.bio}</p>}
        <dl className="mt-3 flex gap-4 text-sm">
          <Stat label="aura" value={preview.aura} />
          <Stat label="threads" value={preview.threadCount} />
          <Stat label="moments" value={preview.momentCount} />
          <Stat label="followers" value={preview.followerCount} />
        </dl>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-muted">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
