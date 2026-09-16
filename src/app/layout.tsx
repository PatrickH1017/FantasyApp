import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { NavHistoryProbe } from "@/components/NavHistoryProbe";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SideRail } from "@/components/SideRail";
import { MobileNav } from "@/components/MobileNav";
import { env } from "@/lib/env";
import { SITE } from "@/lib/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Absolute URLs for Open Graph / canonical links. APP_URL is set on Vercel; locally it's
  // fine for these to resolve against localhost.
  metadataBase: new URL(env.baseUrl),
  title: {
    default: SITE.name,
    template: `%s · ${SITE.name}`,
  },
  description: SITE.description,
  applicationName: SITE.name,
  openGraph: {
    type: "website",
    siteName: SITE.name,
    title: SITE.name,
    description: SITE.description,
  },
  twitter: { card: "summary" },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: SITE.name },
};

export const viewport: Viewport = {
  // Matches --bg in globals.css so the browser chrome blends with the page in both modes.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0e12" },
  ],
  width: "device-width",
  initialScale: 1,
  // Lets the page paint under the notch / home indicator on phones ("Add to Home Screen").
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      {/* Bottom padding on phones makes room for the fixed tab bar (see MobileTabBar). */}
      <body className="flex min-h-full flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] sm:pb-0">
        {/* Renders nothing; it remembers where you came from, for BackLink. Suspense
            because it reads the query string (useSearchParams). */}
        <Suspense fallback={null}>
          <NavHistoryProbe />
        </Suspense>
        <SiteHeader />
        {/* Desktop-only left-edge tab rail; renders nothing until the viewer has a tab. */}
        <SideRail />
        <div className="flex-1">{children}</div>
        <SiteFooter />
        <MobileNav />
      </body>
    </html>
  );
}
