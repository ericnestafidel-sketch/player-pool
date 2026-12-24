import { clerkClient } from "@clerk/nextjs/server";

/** Revoke every open Clerk session for this user. A missing Clerk key is a no-op. */
export async function revokeUserSessions(userId: string): Promise<number> {
  if (!process.env.CLERK_SECRET_KEY) return 0;
  const client = await clerkClient();
  const list = await client.sessions.getSessionList({ userId, status: "active" });
  const sessions = Array.isArray(list) ? list : list.data;
  let revoked = 0;
  for (const session of sessions) {
    try {
      await client.sessions.revokeSession(session.id);
      revoked += 1;
    } catch (error) {
      console.error("Could not revoke a coach session", error instanceof Error ? error.name : "");
    }
  }
  return revoked;
}
