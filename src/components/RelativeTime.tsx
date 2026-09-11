import { timeAgo } from "@/lib/format";

/** "2 hours ago" with the exact timestamp in a tooltip. Rendered on the server. */
export function RelativeTime({ date }: { date: Date }) {
  return (
    <time dateTime={date.toISOString()} title={date.toLocaleString("en-US")}>
      {timeAgo(date)}
    </time>
  );
}
