import { describe, expect, it } from "vitest";
import { extractMentionHandles, mentionHandle, mentionQueryAt, splitMentions, type MentionRef } from "./mentions";

describe("mentionHandle", () => {
  it("turns a username into a token", () => {
    expect(mentionHandle("Fantasy Mike")).toBe("Fantasy_Mike");
    expect(mentionHandle("  O'Brien ")).toBe("O'Brien");
  });
});

describe("extractMentionHandles", () => {
  it("finds tokens at word boundaries, once each, without trailing punctuation", () => {
    expect(extractMentionHandles("hey @Mike and @fantasy_mike, what about @Mike?")).toEqual(["Mike", "fantasy_mike"]);
    expect(extractMentionHandles("(@O'Brien) said so. Thanks @Sam.")).toEqual(["O'Brien", "Sam"]);
  });

  it("ignores emails and mid-word @", () => {
    expect(extractMentionHandles("mail me at bob@example.com")).toEqual([]);
    expect(extractMentionHandles("look@this")).toEqual([]);
    expect(extractMentionHandles("@ alone or @@ is nothing")).toEqual([]);
  });
});

describe("splitMentions", () => {
  const refs: MentionRef[] = [
    { userId: "u1", handle: "Fantasy_Mike", username: "Fantasy Mike" },
    { userId: "u2", handle: "sam", username: "Sam Renamed" },
  ];

  it("turns resolved tokens into mention parts and leaves the rest as text", () => {
    expect(splitMentions("cc @Fantasy_Mike — @Sam. also @nobody", refs)).toEqual([
      { text: "cc " },
      { mention: refs[0] },
      { text: " — " },
      { mention: refs[1] },
      { text: ". also @nobody" },
    ]);
  });

  it("is a single text run when there is nothing to link", () => {
    expect(splitMentions("plain text", refs)).toEqual([{ text: "plain text" }]);
    expect(splitMentions("@sam", [])).toEqual([{ text: "@sam" }]);
  });
});

describe("mentionQueryAt", () => {
  it("reports the partial handle the caret is on", () => {
    expect(mentionQueryAt("hello @mi", 9)).toEqual({ start: 6, query: "mi" });
    expect(mentionQueryAt("hello @mi there", 9)).toEqual({ start: 6, query: "mi" });
    expect(mentionQueryAt("hello @mi there", 15)).toBeNull();
    expect(mentionQueryAt("email bob@ex", 12)).toBeNull();
    expect(mentionQueryAt("@", 1)).toBeNull();
  });
});
