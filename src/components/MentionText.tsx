import { UserLink } from "@/components/UserLink";
import { splitMentions, type MentionRef } from "@/lib/mentions";

type Props = {
  text: string;
  mentions: readonly MentionRef[];
  /**
   * Links (the default) go through UserLink, so desktop gets the hover card. Inside a
   * row that is itself a link, pass `linked={false}` — a link can't nest a link — and the
   * mention is just marked.
   */
  linked?: boolean;
  className?: string;
};

/**
 * A body with its @-mentions turned into profile links (DESIGN_NOTES §11). Each mention
 * shows the account's *current* username, whatever was typed when the post was written —
 * the join row remembers who was meant, so a renamed account stays the same person.
 */
export function MentionText({ text, mentions, linked = true, className = "" }: Props) {
  const parts = splitMentions(text, mentions);
  return (
    <span className={className}>
      {parts.map((part, i) =>
        "text" in part ? (
          <span key={i}>{part.text}</span>
        ) : linked ? (
          <UserLink key={i} userId={part.mention.userId} className="font-medium text-accent hover:underline">
            @{part.mention.username}
          </UserLink>
        ) : (
          <span key={i} className="font-medium text-accent">
            @{part.mention.username}
          </span>
        ),
      )}
    </span>
  );
}
