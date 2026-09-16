// Language screening for anything a person types that other people read: post titles and
// bodies, comments, display names, bios, league and team names.
//
// The bar the owner set is deliberately **mild**: ordinary swearing and fantasy-football
// trash talk are fine and pass untouched. Only serious disrespect gets acted on, and even
// then most of it is *flagged for a moderator* rather than blocked — the point is to put a
// human in front of the decision, not to auto-punish anyone over a word list.
//
//   allow → nothing happens, nothing is recorded
//   flag  → the post goes through, a row lands in the moderator queue (/mods/staff)
//   block → the post is refused with a plain error, and the attempt is queued as urgent
//
// Detection is local (the `obscenity` word list, MIT, no network, no per-request cost),
// with its recommended transformers so `n1gg3r` and `n i g g e r` are caught too.
//
// Known limits, stated rather than papered over:
//   - A word list cannot see intent. Threats usually contain no "bad" word at all
//     ("I know where you live"), so the THREATS list below catches only the blatant,
//     unambiguous phrasings. Real threat detection needs a classifier, not a list; until
//     one exists, reporting and moderator judgement cover the rest, as they do today.
//   - The patterns below deliberately do NOT match sports trash talk. "I'm going to kill
//     you this week" is a fantasy matchup, not a threat, and must keep working.
//   - Substring false positives (the "Scunthorpe problem") are handled by the library's
//     word-boundary assertions; the tests cover the classic cases.
//   - Letters split by spaces or punctuation ("n i g g e r", "f.a.g") get through.
//     `obscenity` ships a transformer that strips non-letters before matching, which would
//     catch them — and would also read "proof a genius" or "sofa guy" as a slur, because
//     stripping the spaces runs the words together. Since this tier *blocks* a post,
//     a false positive costs more than a miss, so the transformer stays off and the
//     character-splitting gap is left for humans to catch. The tests pin this behaviour so
//     a library upgrade that changes it is visible rather than silent.
import { englishDataset, englishRecommendedTransformers, type MatchPayload, RegExpMatcher } from "obscenity";

export type ScreeningAction = "allow" | "flag" | "block";
export type Screening = {
  action: ScreeningAction;
  /** What matched, for the moderator queue. Never shown to the author. */
  terms: string[];
};

/**
 * The short list that stops a post outright: unambiguous hate slurs. Everything here is a
 * word whose presence is the problem, regardless of how it's framed.
 */
const BLOCK_WORDS = new Set([
  "nigger", "kike", "chink", "chingchong", "abo", "abeed", "africoon", "arabush", "boonga",
  "fag", "dyke", "tranny",
]);

/**
 * Serious disrespect that a moderator should see, but that doesn't stop the post: slurs
 * with common non-slur uses, and language that's usually abuse but sometimes isn't.
 */
const FLAG_WORDS = new Set(["negro", "retard", "spastic", "cunt", "rape"]);

/**
 * Blatant threats and self-harm harassment. Kept tight on purpose — every pattern here
 * should be one nobody says accidentally, and none of them match "I'll kill you this week".
 */
const THREATS: { id: string; pattern: RegExp }[] = [
  { id: "kill-yourself", pattern: /\bk(?:ill)?\s*(?:your|ur)\s*self\b/i },
  { id: "kys", pattern: /\bkys\b/i },
  { id: "know-where-you-live", pattern: /\b(?:know|find)\s+where\s+(?:you|u)\s+live\b/i },
  { id: "hope-you-die", pattern: /\bhope\s+(?:you|u)\s+(?:die|get\s+hit|get\s+shot)\b/i },
  { id: "kill-your-family", pattern: /\bkill\s+(?:your|ur|his|her|their)\s+(?:family|kids|children|mom|mother|dad|father)\b/i },
];

const matcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

/**
 * The dataset's own word for a match, e.g. "cunt". Built once: the lookup wants a whole
 * match payload, and the id → word mapping never changes at runtime.
 */
const wordForTerm = new Map<number, string>();
function termWord(match: MatchPayload): string {
  const cached = wordForTerm.get(match.termId);
  if (cached) return cached;
  const word = englishDataset.getPayloadWithPhraseMetadata(match).phraseMetadata?.originalWord ?? String(match.termId);
  wordForTerm.set(match.termId, word);
  return word;
}

/** Screens one piece of text. Empty and whitespace-only text is always allowed. */
export function screenText(text: string | null | undefined): Screening {
  if (!text || !text.trim()) return { action: "allow", terms: [] };

  const blocked = new Set<string>();
  const flagged = new Set<string>();

  for (const match of matcher.getAllMatches(text, true)) {
    const word = termWord(match);
    if (BLOCK_WORDS.has(word)) blocked.add(word);
    else if (FLAG_WORDS.has(word)) flagged.add(word);
    // Everything else in the list is ordinary profanity: allowed, and not recorded.
  }
  for (const threat of THREATS) {
    if (threat.pattern.test(text)) blocked.add(`threat:${threat.id}`);
  }

  if (blocked.size > 0) return { action: "block", terms: [...blocked, ...flagged] };
  if (flagged.size > 0) return { action: "flag", terms: [...flagged] };
  return { action: "allow", terms: [] };
}

/**
 * Screens several fields as one submission — a post is its title *and* its body, and the
 * worst result across them decides what happens to the whole thing.
 */
export function screenFields(...fields: (string | null | undefined)[]): Screening {
  const terms = new Set<string>();
  let action: ScreeningAction = "allow";
  for (const field of fields) {
    const result = screenText(field);
    for (const term of result.terms) terms.add(term);
    if (result.action === "block") action = "block";
    else if (result.action === "flag" && action === "allow") action = "flag";
  }
  return { action, terms: [...terms] };
}

/** What a blocked author is told. Deliberately plain, and never repeats the word back. */
export const BLOCKED_MESSAGE =
  "That reads as a slur or a threat, so it wasn't posted. If you think that's wrong, contact us and a moderator will look.";
