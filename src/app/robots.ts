import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

// Public reading is the product; keep crawlers out of anything personal or transactional.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/notifications", "/forgot", "/reset", "/welcome", "/fantasy", "/mods", "/search"] },
    sitemap: `${env.baseUrl}/sitemap.xml`,
  };
}
