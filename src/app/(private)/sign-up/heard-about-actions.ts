"use server";

import { cookies } from "next/headers";
import {
  HEARD_ABOUT_COOKIE,
  normalizeHeardAbout,
  SOURCE_COOKIE_MAX_AGE,
} from "@/lib/signup-source";

/** Stores the optional "How did you hear about us?" answer in a first-party cookie until the parent account is created. */
export async function rememberHeardAbout(formData: FormData) {
  const answer = normalizeHeardAbout(formData.get("heardAbout"));
  const store = await cookies();
  if (answer) {
    store.set(HEARD_ABOUT_COOKIE, answer, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SOURCE_COOKIE_MAX_AGE,
    });
  } else {
    store.delete(HEARD_ABOUT_COOKIE);
  }
}
