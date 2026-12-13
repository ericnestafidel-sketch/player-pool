import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { UserProfile } from "@clerk/nextjs";
import { clerkConfigured, getRequestViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Verify your email", robots: { index: false, follow: false } };

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<main className="form-wrap">Loading…</main>}>
      <VerifyEmail />
    </Suspense>
  );
}

/** Shown to a signed-in user whose primary email is not verified (or whose status Clerk could not confirm). */
async function VerifyEmail() {
  await connection();
  if (!clerkConfigured()) redirect("/");
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (viewer.emailVerified) redirect("/continue");
  return (
    <main className="form-wrap">
      <h1>Please verify your email</h1>
      <p className="lead">
        Verify the email address on your account before you use player profiles, coach search,
        messages, or the Coach Needs Board. Open your profile below, go to Email addresses, and
        verify your primary email.
      </p>
      <UserProfile routing="hash" />
      <p className="meta">
        Already verified? <Link href="/continue">Continue to Player Pool</Link>.
      </p>
    </main>
  );
}
