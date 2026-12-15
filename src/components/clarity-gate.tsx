import { auth } from "@clerk/nextjs/server";
import { ClarityTag } from "@/components/clarity-tag";
import { clarityProjectId } from "@/lib/clarity";
import { clerkConfigured } from "@/lib/viewer";

/**
 * Clarity loads only after legal review and only for signed-out visitors.
 * The path check is in the client tag so a later navigation onto a form stops it.
 */
export async function ClarityGate() {
  const projectId = clarityProjectId();
  if (!projectId) return null;
  if (clerkConfigured()) {
    try {
      const { userId } = await auth();
      if (userId) return null;
    } catch {
      return null;
    }
  }
  return <ClarityTag projectId={projectId} />;
}
