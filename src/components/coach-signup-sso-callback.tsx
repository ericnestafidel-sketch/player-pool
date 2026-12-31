"use client";

import { HandleSSOCallback } from "@clerk/nextjs";
import { useRouter } from "next/navigation";

function go(url: string) {
  if (url.startsWith("http")) window.location.href = url;
  else window.location.assign(url);
}

export function CoachSignupSsoCallback({ applyPath }: { applyPath: string }) {
  const router = useRouter();
  return (
    <main className="coach-signup">
      <div className="auth-wrap">
        <h1>Finishing coach account</h1>
        <p className="lead">Stay on this page while Google finishes signing you in.</p>
        <HandleSSOCallback
          navigateToApp={({ session, decorateUrl }) => {
            if (session?.currentTask) return;
            go(decorateUrl(applyPath));
          }}
          navigateToSignIn={() => router.push("/sign-in")}
          navigateToSignUp={() => router.push(applyPath)}
        />
      </div>
    </main>
  );
}
