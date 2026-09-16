import { describe, expect, it } from "vitest";
import { screenFields, screenText } from "@/lib/moderation/language";

describe("language screening", () => {
  it("leaves ordinary trash talk alone", () => {
    for (const text of [
      "Start him, his matchup is trash",
      "What a shit call by the refs",
      "I'm going to kill you this week, my RB room is stacked",
      "That trade was an absolute robbery, you bastard",
      "Damn, this guy is a beast",
    ]) {
      expect(screenText(text).action, text).toBe("allow");
    }
  });

  it("does not trip over innocent words that contain filtered ones", () => {
    for (const text of ["Scunthorpe United", "He plays in Penistone", "Analysis of the matchup", "Classic assist"]) {
      expect(screenText(text).action, text).toBe("allow");
    }
  });

  it("flags serious disrespect without blocking it", () => {
    const result = screenText("you absolute retard");
    expect(result.action).toBe("flag");
    expect(result.terms).toContain("retard");
  });

  it("blocks hate slurs", () => {
    expect(screenText("shut up you fag").action).toBe("block");
    const result = screenText("nigger");
    expect(result.action).toBe("block");
    expect(result.terms).toContain("nigger");
  });

  it("sees through leetspeak, casing and trailing punctuation", () => {
    for (const text of ["n1gg3r", "n!gger", "FAG", "Fag.", "fagg0t"]) {
      expect(screenText(text).action, text).toBe("block");
    }
  });

  // Documented gap, not an aspiration: catching these would mean stripping spaces and
  // punctuation before matching, which reads "proof a genius" as a slur. Pinned so a
  // library upgrade that changes the behaviour shows up in this suite.
  it("does not catch letters split by spaces or punctuation, by design", () => {
    for (const text of ["n i g g e r", "f.a.g", "ni&&er"]) {
      expect(screenText(text).action, text).toBe("allow");
    }
  });

  it("blocks blatant threats and self-harm harassment", () => {
    for (const text of ["kys", "kill yourself", "kill urself", "I know where you live", "hope you die", "I'll kill your family"]) {
      expect(screenText(text).action, text).toBe("block");
    }
  });

  it("allows empty and whitespace text", () => {
    expect(screenText("").action).toBe("allow");
    expect(screenText("   ").action).toBe("allow");
    expect(screenText(null).action).toBe("allow");
  });

  it("takes the worst result across a post's fields, and keeps every matched term", () => {
    const result = screenFields("Perfectly fine title", "you retard", "kys");
    expect(result.action).toBe("block");
    expect(result.terms).toContain("retard");
    expect(result.terms.some((t) => t.startsWith("threat:"))).toBe(true);
  });

  it("reports flag when only a flag-level term appears anywhere", () => {
    expect(screenFields("clean", "what a cunt", null).action).toBe("flag");
  });
});
