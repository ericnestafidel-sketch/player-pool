import { connection } from "next/server";
import type { Metadata } from "next";
import { Suspense } from "react";
import { supportEmail } from "@/lib/legal";
import { BreadcrumbJsonLd } from "@/components/site-jsonld";
import { publicMetadata } from "@/lib/seo";
import { sendContact } from "./actions";
import { SafetyNotice } from "@/components/safety-notice";

export const metadata: Metadata = publicMetadata({
  title: "Contact",
  description: "Email Coach Eric LLC dba Player Pool, or send a note with the contact form.",
  path: "/contact",
});

export default function ContactPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string; limited?: string }>;
}) {
  return (
    <Suspense fallback={<main className="form-wrap">Loading…</main>}>
      <Contact searchParams={searchParams} />
    </Suspense>
  );
}

async function Contact({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string; limited?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const email = supportEmail();
  return (
    <main className="form-wrap">
      <BreadcrumbJsonLd path="/contact" />
      <h1>Contact</h1>
      <p className="lead">
        Email us at <a href={`mailto:${email}`}>{email}</a>, or send a note with this form.
      </p>
      <p className="meta">An email report goes to staff review. It does not automatically suspend a coach.</p>
      <SafetyNotice />
      {params.sent === "1" ? <p className="meta">Thanks. We received your note.</p> : null}
      {params.error === "invalid" ? (
        <p className="field-error">
          Check the name, email, and message. Use a real email address, and write at least a short note.
        </p>
      ) : null}
      {params.error === "1" ? (
        <p className="field-error">We could not deliver that note yet. A mailbox is not connected.</p>
      ) : null}
      {params.limited === "1" ? (
        <p className="field-error">
          Too many notes were sent recently. Please try again later, or email us directly.
        </p>
      ) : null}
      <form action={sendContact} className="section-card">
        <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: "1px", height: "1px", overflow: "hidden" }}>
          <label htmlFor="website">Leave this field empty</label>
          <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <label htmlFor="name">Name</label>
        <input id="name" name="name" required maxLength={80} />
        <label htmlFor="email">Your email</label>
        <input id="email" name="email" type="email" required maxLength={120} />
        <label htmlFor="message">Message</label>
        <textarea id="message" name="message" required minLength={8} maxLength={2000} rows={6} />
        <button className="btn gold" type="submit">
          Send
        </button>
      </form>
    </main>
  );
}
