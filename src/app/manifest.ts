import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

// Web app manifest: lets phones "Add to Home Screen" and open LeagueWinner full-screen,
// with its own icon and splash colour — the first step of the mobile app path.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE.name,
    short_name: SITE.name,
    description: SITE.description,
    start_url: "/",
    display: "standalone",
    // Phone-first, and a rotate that reflows the page is a giveaway. Installed only —
    // a browser tab still rotates normally.
    orientation: "portrait",
    background_color: "#0b0e12",
    theme_color: "#0b0e12",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
