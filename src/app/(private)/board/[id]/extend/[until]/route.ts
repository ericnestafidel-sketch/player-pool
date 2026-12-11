import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { extendBoardPost, extendPath } from "@/lib/need-lifecycle";
import { coachExtendPath } from "@/lib/redirects";
import { getRequestViewer } from "@/lib/viewer";
import { VERIFY_EMAIL_PATH } from "@/lib/verified-email";

/** One tap from the closing-soon email. Auth and ownership are checked before any date changes. */
export async function GET(_request: Request, context: { params: Promise<{ id: string; until: string }> }) {
  const { id, until } = await context.params;
  const path = extendPath(id, until);
  if (!coachExtendPath(path)) redirect("/board");
  const viewer = await getRequestViewer();
  if (!viewer) redirect(`/sign-in?redirect_url=${encodeURIComponent(path)}`);
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  const result = await extendBoardPost(viewer, id, until);
  if (!result.ok) redirect(`/board/${id}?extend=denied`);
  revalidatePath("/board");
  revalidatePath(`/board/${id}`);
  redirect(`/board/${id}?extended=${result.changed ? "1" : "0"}`);
}
