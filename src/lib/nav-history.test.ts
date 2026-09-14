import { describe, expect, it, vi } from "vitest";

/** The tracker is module state (one per document), so each case gets its own copy. */
async function tracker() {
  vi.resetModules();
  return import("@/lib/nav-history");
}

describe("nav-history", () => {
  it("offers no back on a page opened cold", async () => {
    const { noteUrl, backSteps } = await tracker();
    noteUrl("/players/9509/threads/abc", "");
    expect(backSteps()).toBe(0);
  });

  it("goes back one step to the page you came from", async () => {
    const { noteUrl, backSteps } = await tracker();
    noteUrl("/", "");
    noteUrl("/players/9509/threads/abc", "");
    expect(backSteps()).toBe(1);
  });

  it("steps over query-only moves, like flipping the comment sort", async () => {
    const { noteUrl, backSteps } = await tracker();
    noteUrl("/", "");
    noteUrl("/players/9509/threads/abc", "");
    noteUrl("/players/9509/threads/abc", "sort=recent");
    noteUrl("/players/9509/threads/abc", "sort=recent&window=day");
    expect(backSteps()).toBe(3);
  });

  it("still offers nothing when the only history is your own sort tabs", async () => {
    const { noteUrl, backSteps } = await tracker();
    noteUrl("/players/9509/threads/abc", "");
    noteUrl("/players/9509/threads/abc", "sort=recent");
    expect(backSteps()).toBe(0);
  });

  it("ignores a URL it already holds", async () => {
    const { noteUrl, backSteps } = await tracker();
    noteUrl("/", "");
    noteUrl("/", "");
    noteUrl("/players/9509/threads/abc", "");
    noteUrl("/players/9509/threads/abc", "");
    expect(backSteps()).toBe(1);
  });

  // The real order in the browser: the router renders the new URL before our own popstate
  // listener runs, because the router registered its listener first.
  it("keeps working when the jump is rendered before the popstate arrives", async () => {
    const { noteUrl, noteBackJump, noteHistoryMoved, backSteps } = await tracker();
    noteUrl("/", "");
    noteUrl("/players/9509/threads/abc", "");
    noteBackJump(backSteps());
    noteUrl("/", "");
    noteHistoryMoved();
    noteUrl("/threads/def", "");
    expect(backSteps()).toBe(1);
  });

  it("keeps working after its own back jump", async () => {
    const { noteUrl, noteBackJump, noteHistoryMoved, backSteps } = await tracker();
    noteUrl("/", "");
    noteUrl("/players/9509/threads/abc", "");
    noteBackJump(backSteps());
    noteHistoryMoved();
    noteUrl("/", "");
    // A second thread from the same feed is still one step from home.
    noteUrl("/threads/def", "");
    expect(backSteps()).toBe(1);
  });

  it("gives up after the browser's own back button, which it can't place", async () => {
    const { noteUrl, noteHistoryMoved, backSteps } = await tracker();
    noteUrl("/", "");
    noteUrl("/players/9509/threads/abc", "");
    noteHistoryMoved();
    noteUrl("/", "");
    noteUrl("/threads/def", "");
    expect(backSteps()).toBe(0);
  });

  it("drops the entries a new push leaves ahead of it", async () => {
    const { noteUrl, noteBackJump, noteHistoryMoved, backSteps } = await tracker();
    noteUrl("/", "");
    noteUrl("/players/9509", "");
    noteUrl("/players/9509/threads/abc", "");
    noteBackJump(2);
    noteHistoryMoved();
    noteUrl("/", "");
    noteUrl("/players/4046", "");
    expect(backSteps()).toBe(1);
  });
});
