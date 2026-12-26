import type { Metadata } from "next";
import { Outfit, Source_Sans_3 } from "next/font/google";
import { Suspense } from "react";
import { ClerkProvider } from "@clerk/nextjs";
import { Analytics } from "@vercel/analytics/next";
import { SiteFooter } from "@/components/footer";
import { FooterMetroSlot } from "@/components/footer-metro-slot";
import { RequestMetroSection } from "@/components/request-metro";
import { IncompletePlayerNudge } from "@/components/incomplete-player-nudge";
import { MetaPixelGate } from "@/components/meta-pixel-gate";
import { SiteHeader } from "@/components/site-header";
import { SiteJsonLd } from "@/components/site-jsonld";
import { UtmCapture } from "@/components/utm-capture";
import { bingVerificationMetadata } from "@/lib/bing";
import { siteOrigin } from "@/lib/launch";
import { clerkConfigured } from "@/lib/viewer";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-outfit",
});

const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-source-sans",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin()),
  title: {
    default: "Travel baseball in Indiana, Illinois, and Ohio",
    template: "%s · Player Pool",
  },
  description:
    "Player Pool is launching in Indiana, Illinois, and Ohio. Parents list a player by number, USSSA level, county, and state. Approved coaches search for travel baseball tryouts. Free for coaches.",
  applicationName: "Player Pool",
  openGraph: {
    siteName: "Player Pool",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
  },
  verification: bingVerificationMetadata(),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const shell = (
    <>
      {!clerkConfigured() ? (
        <div className="setup-banner">
          Sign-in is not configured in this build yet. Add Clerk keys, then redeploy.
        </div>
      ) : (
        <Suspense fallback={null}>
          <IncompletePlayerNudge />
        </Suspense>
      )}
      <SiteHeader />
      <div className="page">{children}</div>
      <SiteFooter
        metro={
          <Suspense fallback={null}>
            <FooterMetroSlot>
              <RequestMetroSection compact headingId="request-metro-footer-heading" statusFromQuery />
            </FooterMetroSlot>
          </Suspense>
        }
      />
    </>
  );

  return (
    <html lang="en" className={`${outfit.variable} ${sourceSans.variable}`}>
      <body>
        <SiteJsonLd />
        <UtmCapture />
        <Suspense fallback={null}>
          <MetaPixelGate />
        </Suspense>
        {clerkConfigured() ? <ClerkProvider>{shell}</ClerkProvider> : shell}
        <Analytics />
      </body>
    </html>
  );
}
