import { describe, expect, it } from "vitest";
import { isAllowedMediaHost, isEmbeddableMedia, normalizeMediaUrl } from "./media";

describe("media allowlist", () => {
  it("allows the known hosts and their subdomains only", () => {
    expect(isAllowedMediaHost("media1.giphy.com")).toBe(true);
    expect(isAllowedMediaHost("c.tenor.com")).toBe(true);
    expect(isAllowedMediaHost("i.imgur.com")).toBe(true);
    expect(isAllowedMediaHost("imgur.com")).toBe(false); // album pages aren't images
    expect(isAllowedMediaHost("evil-giphy.com")).toBe(false);
    expect(isAllowedMediaHost("giphy.com.evil.example")).toBe(false);
  });

  it("keeps direct https links on allowed hosts, drops the fragment", () => {
    expect(normalizeMediaUrl("https://media.tenor.com/abc/tenor.gif#x")).toBe("https://media.tenor.com/abc/tenor.gif");
    expect(normalizeMediaUrl("https://i.imgur.com/abc123.jpg")).toBe("https://i.imgur.com/abc123.jpg");
  });

  it("turns a Giphy page link into the media file", () => {
    expect(normalizeMediaUrl("https://giphy.com/gifs/nfl-touchdown-dance-3o7TKr3nzbh5WgCFxe")).toBe(
      "https://media.giphy.com/media/3o7TKr3nzbh5WgCFxe/giphy.gif",
    );
    expect(normalizeMediaUrl("https://giphy.com/gifs/3o7TKr3nzbh5WgCFxe")).toBe(
      "https://media.giphy.com/media/3o7TKr3nzbh5WgCFxe/giphy.gif",
    );
  });

  it("rejects everything else", () => {
    expect(normalizeMediaUrl("http://media.giphy.com/media/x/giphy.gif")).toBeNull(); // not https
    expect(normalizeMediaUrl("https://example.com/cat.gif")).toBeNull();
    expect(normalizeMediaUrl("https://tenor.com/view/some-gif-123")).toBeNull();
    expect(normalizeMediaUrl("https://giphy.com/channel/nfl")).toBeNull();
    expect(normalizeMediaUrl("not a url")).toBeNull();
    expect(normalizeMediaUrl("")).toBeNull();
    expect(isEmbeddableMedia(null)).toBe(false);
    expect(isEmbeddableMedia("https://pbs.twimg.com/media/abc.jpg")).toBe(true);
  });
});
