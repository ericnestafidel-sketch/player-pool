import { and, eq, sql } from "drizzle-orm";
import { coaches, users } from "@/db/schema";
import { DELETED_ACCOUNT_DISPLAY_NAME } from "@/lib/founding";

/** SQL: this coaches row is not a Clerk-deleted / blanked account. */
export function coachAccountIsLiveSql() {
  return sql`(
    ${coaches.fullName} <> ${DELETED_ACCOUNT_DISPLAY_NAME}
    and not exists (
      select 1 from ${users}
      where ${users.id} = ${coaches.userId}
        and ${users.email} = ('deleted-' || ${coaches.userId} || '@deleted.invalid')
    )
  )`;
}

/** Founding badge held by a live coach. Blanked coaches do not occupy a spot. */
export function liveFoundingCoachWhere() {
  return and(eq(coaches.foundingCoach, true), coachAccountIsLiveSql());
}
