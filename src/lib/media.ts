// Which pasted links may be rendered *inline* as a picture or GIF in a Moment.
//
// Anything can be typed into a post body and shown as a plain link; this allowlist only
// governs what the site itself embeds as an <img>. Restricting embeds to hosts that run
// their own content moderation (Giphy, Tenor, Imgur, Reddit, X's image CDN) is real risk
// reduction — but it is not moderation; the same report-and-review path as text applies.
// Same idea as next.config.ts limiting headshots to Sleeper's CDN. Client-safe.

export const ALLOWED_MEDIA_HOSTS: readonly string[] = [
  // Giphy — media*.giphy.com, i.giphy.com
  "giphy.com",
  // Tenor
  "tenor.com",
  "tenor.co",
  // Imgur direct images
  "i.imgur.com",
  // Reddit-hosted images
  "i.redd.it",
  "preview.redd.it",
  // X / Twitter image CDN
  "pbs.twimg.com",
  // Unsplash
  "images.unsplash.com",
];

/** A host matches if it is the allowed host or a subdomain of it (media1.giphy.com → giphy.com). */
export function isAllowedMediaHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return ALLOWED_MEDIA_HOSTS.some((allowed) => h === allowed || h.endsWith(`.${allowed}`));
}

/**
 * Turns what people actually paste into a URL the <img> tag can load, or null when the
 * link isn't something we embed. Giphy/Tenor *page* links become the media file where the
 * mapping is unambiguous; everything else must already be a direct https link on an
 * allowed host.
 */
export function normalizeMediaUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (!isAllowedMediaHost(url.hostname)) return null;

  // https://giphy.com/gifs/<slug>-<ID>  →  https://media.giphy.com/media/<ID>/giphy.gif
  const host = url.hostname.toLowerCase();
  if (host === "giphy.com" || host === "www.giphy.com") {
    const m = url.pathname.match(/^\/gifs\/(?:.*-)?([A-Za-z0-9]+)\/?$/);
    if (!m) return null;
    return `https://media.giphy.com/media/${m[1]}/giphy.gif`;
  }
  // Tenor page links (tenor.com/view/…) don't map to a media file without their API; only
  // direct media.tenor.com / c.tenor.com links embed.
  if (host === "tenor.com" || host === "www.tenor.com") return null;

  url.hash = "";
  return url.toString();
}

/** Is this stored link something the site should draw as a picture (vs. show as text)? */
export function isEmbeddableMedia(url: string | null | undefined): url is string {
  return typeof url === "string" && normalizeMediaUrl(url) !== null;
}
