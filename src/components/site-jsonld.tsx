import { breadcrumbsFor, breadcrumbJsonLd, faqPageJsonLd, jsonLdScript, siteJsonLd, type FaqItem, type PublicPath } from "@/lib/seo";

export function SiteJsonLd() {
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(siteJsonLd()) }} />
  );
}

export function BreadcrumbJsonLd({ path }: { path: Exclude<PublicPath, "/"> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbJsonLd(breadcrumbsFor(path))) }}
    />
  );
}

/** Only render this where the same questions and answers are visible on the page. */
export function FaqJsonLd({ items }: { items: readonly FaqItem[] }) {
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(faqPageJsonLd(items)) }} />
  );
}
