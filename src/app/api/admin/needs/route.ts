import { adminApiAuthorized, unauthorized } from "@/lib/admin-api-auth";
import { parseFillIn } from "@/lib/board-rules";
import {
  auditNeedNotes,
  listNeedsForCoach,
  loadNeedForAdmin,
  lookupCoach,
  postNeedOnBehalf,
  updateNeedForAdmin,
  type NeedPatch,
  type OnBehalfInput,
} from "@/lib/on-behalf-need";


const NO_STORE = { "Cache-Control": "no-store" };

function str(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function list(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string").map((item) => item.trim());
  if (typeof value === "string") return value.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

function present(body: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;
}

async function readJsonObject(request: Request): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; response: Response }> {
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    return { ok: true, body: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, response: Response.json({ ok: false, error: "Send a JSON object." }, { status: 400, headers: NO_STORE }) };
  }
}

/**
 * POST /api/admin/needs  (Authorization: Bearer $ADMIN_API_TOKEN)
 * Body: { coachEmail | coachId, ageGroup, positions[], skillLevels[]?, state, county,
 *         startsOn, endsOn, closesOn?, playersNeeded, eventName?, notes?, teamName?,
 *         neededBy?, fillIn? }
 * skillLevels is optional. Omit it or send [] for a Need that is not limited to a USSSA level.
 * When it is sent, every label must be on the list and there can be at most two.
 * Creates a Need under the approved coach's account. 201 { ok, id, title, url }.
 */
export async function POST(request: Request) {
  if (!adminApiAuthorized(request)) return unauthorized();
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  const input: OnBehalfInput = {
    teamName: str(body.teamName),
    ageGroup: str(body.ageGroup),
    positions: list(body.positions),
    skillLevels: list(body.skillLevels),
    state: str(body.state),
    county: str(body.county),
    eventName: str(body.eventName),
    startsOn: str(body.startsOn),
    endsOn: str(body.endsOn),
    closesOn: str(body.closesOn),
    playersNeeded: str(body.playersNeeded),
    notes: str(body.notes),
    neededBy: str(body.neededBy),
    fillIn: parseFillIn(body.fillIn),
    pickupEvent: str(body.pickupEvent),
    spotsFilled: str(body.spotsFilled),
  };
  const result = await postNeedOnBehalf(
    { coachEmail: str(body.coachEmail), coachId: str(body.coachId) },
    input,
  );
  if (!result.ok) {
    return Response.json(
      { ok: false, error: result.error, fieldErrors: result.fieldErrors },
      { status: result.status, headers: NO_STORE },
    );
  }
  return Response.json({ ok: true, id: result.id, title: result.title, url: result.url }, { status: 201, headers: NO_STORE });
}

/**
 * GET /api/admin/needs?audit=1               -> { ok, audit } counts and ids of Needs whose note or county the public board hides
 * GET /api/admin/needs?id=<needId>            -> { ok, need } with live true/false
 * GET /api/admin/needs?coachEmail=<email>    -> { ok, coach: { exists, approved }, needs: [...] }
 * GET /api/admin/needs?coachId=<id>          -> same
 */
export async function GET(request: Request) {
  if (!adminApiAuthorized(request)) return unauthorized();
  const params = new URL(request.url).searchParams;
  if (params.get("audit")) {
    return Response.json({ ok: true, audit: await auditNeedNotes() }, { headers: NO_STORE });
  }
  const id = params.get("id")?.trim() ?? "";
  if (id) {
    const need = await loadNeedForAdmin(id);
    if (!need) return Response.json({ ok: false, error: "No Need with that id." }, { status: 404, headers: NO_STORE });
    return Response.json({ ok: true, need }, { headers: NO_STORE });
  }
  const coach = await lookupCoach({
    coachEmail: params.get("coachEmail") ?? "",
    coachId: params.get("coachId") ?? "",
  });
  if ("error" in coach) return Response.json({ ok: false, error: coach.error }, { status: 400, headers: NO_STORE });
  const needs = coach.coachId ? await listNeedsForCoach(coach.coachId) : [];
  return Response.json(
    { ok: true, coach: { exists: coach.exists, approved: coach.approved, status: coach.status }, needs },
    { headers: NO_STORE },
  );
}

/**
 * PATCH /api/admin/needs  (Authorization: Bearer $ADMIN_API_TOKEN)
 * Body: { id, startsOn?, endsOn?, closesOn?, playersNeeded?, notes?, ageGroup?, positions?, skillLevels?, county?, state?, neededBy?, fillIn? }
 * skillLevels, when present, replaces the stored list. [] clears it and is valid.
 * Updates only the fields that are present. Same checks as a coach editing the post, including the
 * public note filter. Does not email parents. 200 { ok, need } in the same shape as GET ?id=.
 */
export async function PATCH(request: Request) {
  if (!adminApiAuthorized(request)) return unauthorized();
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  const id = str(body.id);
  if (!id) return Response.json({ ok: false, error: "Give the Need id (id)." }, { status: 400, headers: NO_STORE });
  const patch: NeedPatch = {};
  if (present(body, "startsOn")) patch.startsOn = str(body.startsOn);
  if (present(body, "endsOn")) patch.endsOn = str(body.endsOn);
  if (present(body, "closesOn")) patch.closesOn = str(body.closesOn);
  if (present(body, "playersNeeded")) patch.playersNeeded = str(body.playersNeeded);
  if (present(body, "notes")) patch.notes = str(body.notes);
  if (present(body, "ageGroup")) patch.ageGroup = str(body.ageGroup);
  if (present(body, "positions")) patch.positions = list(body.positions);
  if (present(body, "skillLevels")) patch.skillLevels = list(body.skillLevels);
  if (present(body, "county")) patch.county = str(body.county);
  if (present(body, "state")) patch.state = str(body.state);
  if (present(body, "neededBy")) patch.neededBy = body.neededBy === null ? null : str(body.neededBy);
  if (present(body, "fillIn")) patch.fillIn = parseFillIn(body.fillIn);
  if (present(body, "spotsFilled")) patch.spotsFilled = str(body.spotsFilled);
  const result = await updateNeedForAdmin(id, patch);
  if (!result.ok) {
    return Response.json(
      { ok: false, error: result.error, fieldErrors: result.fieldErrors },
      { status: result.status, headers: NO_STORE },
    );
  }
  return Response.json({ ok: true, need: result.need }, { headers: NO_STORE });
}
