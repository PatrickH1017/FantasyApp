import { timeAgo } from "@/lib/format";

// Fixed zone + locale so the server and every client produce the identical string —
// a locale-dependent title would trip hydration on a phone in a different time zone.
const exact = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

/** "2 hours ago" with the exact (UTC) timestamp in a tooltip. Rendered on the server. */
export function RelativeTime({ date }: { date: Date }) {
  return (
    <time dateTime={date.toISOString()} title={`${exact.format(date)} UTC`}>
      {timeAgo(date)}
    </time>
  );
}
