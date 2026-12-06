"use server";

import { redirect } from "next/navigation";
import { submitCoachApplication, type FieldErrors } from "@/lib/accounts";
import {
  valuesFromFormData,
  type CoachApplicationValues,
} from "@/lib/coach-application";
import { getRequestViewer } from "@/lib/viewer";

export type CoachFormState = {
  error?: string;
  fieldErrors: FieldErrors;
  values?: CoachApplicationValues;
  revision?: number;
};

export async function submitCoach(
  _previous: CoachFormState,
  formData: FormData,
): Promise<CoachFormState> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/coach/sign-up");
  const result = await submitCoachApplication(viewer, formData);
  if (result.ok) redirect("/coach/pending");
  return {
    error: result.error,
    fieldErrors: result.fieldErrors,
    values: valuesFromFormData(formData),
    revision: Date.now(),
  };
}
