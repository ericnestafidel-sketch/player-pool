import { UserButton } from "@clerk/nextjs";
import { connection } from "next/server";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin-nav";
import { PlayerSignupCallToAction } from "@/components/player-signup-gate";
import { playerSignupStatus } from "@/lib/signup-access";
import { withRedirect } from "@/lib/redirects";
import { unfinishedSetupNav } from "@/lib/setup-nav";
import { clerkConfigured, getRequestViewer } from "@/lib/viewer";
import { TournamentLinks } from "@/components/tournament-links";

export function SiteHeader() {
  return (
    <header className="site-header">
      <Link className="logo" href="/">
        <Image className="logo-badge" src="/player-pool-logo.png" alt="" width={40} height={40} />
        Player Pool
      </Link>
      <nav>
        <Link href="/#how">How it works</Link>
        <Link href="/#safety">Safety</Link>
        <Link href="/pricing">Pricing</Link>
        <TournamentLinks />
        <Link href="/coaches">Coaches: request access</Link>
        <Suspense
          fallback={
            <>
              <BoardNavLink signedIn={false} />
              <Link href="/sign-in">Sign in</Link>
            </>
          }
        >
          <HeaderSession />
        </Suspense>
      </nav>
    </header>
  );
}

function BoardNavLink({ signedIn }: { signedIn: boolean }) {
  return (
    <Link href={signedIn ? "/board" : withRedirect("/sign-in", "/board")}>Coach Needs Board</Link>
  );
}

async function HeaderSession() {
  await connection();
  if (!clerkConfigured()) {
    return (
      <>
        <BoardNavLink signedIn={false} />
        <Link href="/sign-in">Sign in</Link>
      </>
    );
  }
  const [viewer, signupStatus] = await Promise.all([getRequestViewer(), playerSignupStatus()]);
  if (!viewer) {
    return (
      <>
        <BoardNavLink signedIn={false} />
        <Link href="/sign-in">Sign in</Link>
        <PlayerSignupCallToAction href={withRedirect("/sign-up", "/parent/player/new")} status={signupStatus} tone="nav">
          List a player
        </PlayerSignupCallToAction>
      </>
    );
  }
  const setup = unfinishedSetupNav(viewer);
  return (
    <>
      <BoardNavLink signedIn />
      {viewer.role === "parent" ? (
        <>
          <Link href="/parent">Your players</Link>
          <Link href="/parent/inbox">Messages</Link>
        </>
      ) : null}
      {viewer.role === "coach" && viewer.coachStatus === "approved" ? (
        <>
          <Link href="/coach/search">Search</Link>
          <Link href="/coach/messages">Messages</Link>
          <Link href="/coach/profile">Team card</Link>
        </>
      ) : null}
      {viewer.role === "coach" && viewer.coachStatus !== "approved" ? (
        <Link href="/coach/pending">Request status</Link>
      ) : null}
      {viewer.role === "admin" ? <AdminNav tone="header" /> : null}
      {setup ? <Link href={setup.href}>{setup.label}</Link> : null}
      <span className="nav-user">
        <UserButton />
      </span>
    </>
  );
}
