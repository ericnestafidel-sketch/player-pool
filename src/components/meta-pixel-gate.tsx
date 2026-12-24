import { auth } from "@clerk/nextjs/server";
import { MetaPixel } from "@/components/meta-pixel";
import { metaPixelId } from "@/lib/meta-pixel";
import { clerkConfigured } from "@/lib/viewer";

/** Pixel stays off for signed-in visitors. Path checks live in the client tag. */
export async function MetaPixelGate() {
  const pixelId = metaPixelId();
  if (!pixelId) return null;
  if (clerkConfigured()) {
    try {
      const { userId } = await auth();
      if (userId) return null;
    } catch {
      return null;
    }
  }
  return <MetaPixel pixelId={pixelId} />;
}
