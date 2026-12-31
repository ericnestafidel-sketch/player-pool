import type { Metadata } from "next";
import { siteOrigin } from "@/lib/launch";

/** Indexable marketing and legal pages. Signed-in app routes are not in this list. */
export const PUBLIC_PATHS = [
  "/",
  "/pricing",
  "/coaches",
  "/coaches/how-approval-works",
  "/board",
  "/request-metro",
  "/indianapolis-12u",
  "/chicago-12u",
  "/cincinnati-12u",
  "/guest-players",
  "/pickup/cooperstown-july14",
  "/privacy",
  "/terms",
  "/conduct",
  "/contact",
] as const;

export type PublicPath = (typeof PUBLIC_PATHS)[number];

export function publicPageUrl(path: PublicPath): string {
  return path === "/" ? siteOrigin() : `${siteOrigin()}${path}`;
}

export function publicMetadata(input: {
  title: string;
  description: string;
  path: PublicPath;
  /** Exact <title> when the page title must not get the " · Player Pool" suffix. Also used for social cards. */
  absoluteTitle?: string;
}): Metadata {
  const branded = input.absoluteTitle ?? `${input.title} · Player Pool`;
  return {
    title: input.absoluteTitle ? { absolute: input.absoluteTitle } : input.title,
    description: input.description,
    alternates: { canonical: input.path },
    openGraph: {
      title: branded,
      description: input.description,
      url: input.path,
      siteName: "Player Pool",
      type: "website",
      locale: "en_US",
      images: [
        {
          url: "/opengraph-image",
          width: 1200,
          height: 630,
          alt: "Player Pool is launching in Indiana, Illinois, and Ohio",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: branded,
      description: input.description,
      images: ["/twitter-image"],
    },
    robots: { index: true, follow: true },
  };
}

/** Organization and WebSite only. No address, phone, or email. */
export function siteJsonLd(origin = siteOrigin()) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: "Coach Eric LLC",
        legalName: "Coach Eric LLC",
        alternateName: "Player Pool",
        url: origin,
        description:
          "Coach Eric LLC doing business as Player Pool, launching in Indiana, Illinois, and Ohio.",
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        name: "Player Pool",
        url: origin,
        publisher: { "@id": `${origin}/#organization` },
        description:
          "Parents list a travel baseball player by number, USSSA level, county, and state. Hand-approved coaches search for tryouts.",
      },
    ],
  };
}

/** Exact <title> for the indexable Coach Needs Board. */
export const BOARD_TITLE = "Travel Baseball Roster Openings — Coach Needs Board IN IL OH | Player Pool";

/** Meta description for /board. Always includes the live open-Needs count. */
export function boardIndexDescription(openCount: number): string {
  const count = Number.isFinite(openCount) && openCount > 0 ? Math.trunc(openCount) : 0;
  const noun = count === 1 ? "open need" : "open needs";
  return `${count} ${noun} from hand-approved travel coaches in Indiana, Illinois, and Ohio. Listings show age group, positions, county, and state only — no team, coach, town, or contact details.`;
}

export type FaqItem = { question: string; answer: string };

/** FAQPage JSON-LD. Call this only for questions that are visible on the same page. */
export function faqPageJsonLd(items: readonly FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

export type Crumb = { name: string; path: string };

/** BreadcrumbList for a subpage. Home has no breadcrumb. */
export function breadcrumbJsonLd(items: readonly Crumb[], origin = siteOrigin()) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.path === "/" ? origin : `${origin}${item.path}`,
    })),
  };
}

const BREADCRUMBS: Record<Exclude<PublicPath, "/">, readonly Crumb[]> = {
  "/pricing": [
    { name: "Home", path: "/" },
    { name: "Pricing", path: "/pricing" },
  ],
  "/coaches": [
    { name: "Home", path: "/" },
    { name: "Coaches", path: "/coaches" },
  ],
  "/coaches/how-approval-works": [
    { name: "Home", path: "/" },
    { name: "Coaches", path: "/coaches" },
    { name: "How coach approval works", path: "/coaches/how-approval-works" },
  ],
  "/board": [
    { name: "Home", path: "/" },
    { name: "Coach Needs Board", path: "/board" },
  ],
  "/request-metro": [
    { name: "Home", path: "/" },
    { name: "Request your area outside Indiana, Illinois, and Ohio", path: "/request-metro" },
  ],
  "/indianapolis-12u": [
    { name: "Home", path: "/" },
    { name: "Indianapolis 12U", path: "/indianapolis-12u" },
  ],
  "/chicago-12u": [
    { name: "Home", path: "/" },
    { name: "Chicago 12U", path: "/chicago-12u" },
  ],
  "/cincinnati-12u": [
    { name: "Home", path: "/" },
    { name: "Cincinnati 12U", path: "/cincinnati-12u" },
  ],
  "/guest-players": [
    { name: "Home", path: "/" },
    { name: "Guest players", path: "/guest-players" },
  ],
  "/pickup/cooperstown-july14": [
    { name: "Home", path: "/" },
    { name: "Cooperstown Pickup", path: "/pickup/cooperstown-july14" },
  ],
  "/privacy": [
    { name: "Home", path: "/" },
    { name: "Privacy", path: "/privacy" },
  ],
  "/terms": [
    { name: "Home", path: "/" },
    { name: "Terms", path: "/terms" },
  ],
  "/conduct": [
    { name: "Home", path: "/" },
    { name: "Coach Code of Conduct", path: "/conduct" },
  ],
  "/contact": [
    { name: "Home", path: "/" },
    { name: "Contact", path: "/contact" },
  ],
};

export function breadcrumbsFor(path: Exclude<PublicPath, "/">): readonly Crumb[] {
  return BREADCRUMBS[path];
}

/** JSON for a script tag: "<" is escaped so page text can never close the tag. */
export function jsonLdScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
