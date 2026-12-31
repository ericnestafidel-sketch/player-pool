import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  ANNOUNCEMENT_POSTAL_ADDRESS,
  announcementCopyIsPrivate,
  announcementEmailText,
  parseAnnouncementBody,
  runAnnouncement,
  selectAnnouncementRecipients,
  signNewsUnsubscribe,
  verifyNewsUnsubscribe,
  type AnnouncementCandidate,
  type AnnouncementStore,
  type SendClaim,
} from "@/lib/announcement-mail";
import { POST as announcementsPOST } from "@/app/api/admin/announcements/route";

const SECRET = "announcement-test-secret";
const NOW = new Date("2027-01-01T15:00:00.000Z");

function candidate(overrides: Partial<AnnouncementCandidate> = {}): AnnouncementCandidate {
  return {
    userId: "user_parent",
    email: "parent@example.com",
    role: "parent",
    newsEmails: true,
    emailVerified: true,
    suppressed: false,
    parentAccount: true,
    publishedNonTestListing: true,
    testOnlyParent: false,
    approvedCoach: false,
    testCoach: false,
    ...overrides,
  };
}

function memoryStore(rows: AnnouncementCandidate[]): AnnouncementStore & {
  sends: Map<string, string>;
  campaigns: Map<string, { subject: string; body: string }>;
} {
  const sends = new Map<string, string>();
  const campaigns = new Map<string, { subject: string; body: string }>();
  return {
    sends,
    campaigns,
    async loadCandidates() {
      return rows;
    },
    async loadCampaign(key) {
      return campaigns.get(key) ?? null;
    },
    async saveCampaign(key, subject, body) {
      const existing = campaigns.get(key);
      if (existing) return existing.subject === subject && existing.body === body ? "exists" : "mismatch";
      campaigns.set(key, { subject, body });
      return "saved";
    },
    async claimSend(key, email) {
      const id = `${key}:${email}`;
      const status = sends.get(id);
      if (status === "sent" || status === "sending") return status === "sent" ? "already_sent" : "in_flight";
      sends.set(id, "sending");
      return "claimed" satisfies SendClaim;
    },
    async markSend(key, email, status) {
      sends.set(`${key}:${email}`, status);
    },
  };
}

test("recipient selection keeps verified parents and approved coaches and drops the rest", () => {
  const selected = selectAnnouncementRecipients([
    candidate(),
    candidate({
      userId: "user_parent_account",
      email: "nopublish@example.com",
      publishedNonTestListing: false,
    }),
    candidate({
      userId: "user_coach",
      email: "coach@example.com",
      role: "coach",
      parentAccount: false,
      publishedNonTestListing: false,
      approvedCoach: true,
    }),
    candidate({ userId: "user_unverified", email: "unverified@example.com", emailVerified: false }),
    candidate({ userId: "user_admin", email: "admin@example.com", role: "admin" }),
    candidate({
      userId: "user_test_parent",
      email: "testparent@example.com",
      publishedNonTestListing: false,
      testOnlyParent: true,
    }),
    candidate({
      userId: "user_test_coach",
      email: "testcoach@example.com",
      role: "coach",
      parentAccount: false,
      publishedNonTestListing: false,
      approvedCoach: true,
      testCoach: true,
    }),
    candidate({
      userId: "user_pending",
      email: "pending@example.com",
      role: "coach",
      parentAccount: false,
      publishedNonTestListing: false,
      approvedCoach: false,
    }),
    candidate({ userId: "user_optout", email: "optout@example.com", newsEmails: false }),
    candidate({ userId: "user_bounce", email: "bounce@example.com", suppressed: true }),
    candidate({ userId: "user_dup", email: "Parent@example.com" }),
  ]);
  assert.deepEqual(
    selected.recipients.map((row) => row.email).sort(),
    ["coach@example.com", "nopublish@example.com", "parent@example.com"],
  );
  assert.equal(selected.counts.recipientCount, 3);
  assert.equal(selected.counts.parents, 2);
  assert.equal(selected.counts.coaches, 1);
});

test("news opt-out drops a recipient and does not require changing match-alert flags", () => {
  const optedOut = selectAnnouncementRecipients([candidate({ newsEmails: false })]);
  assert.equal(optedOut.counts.recipientCount, 0);
  const optedIn = selectAnnouncementRecipients([candidate({ newsEmails: true })]);
  assert.equal(optedIn.counts.recipientCount, 1);
});

test("announcement copy allows the site URL and postal footer and rejects Player # or contact details", () => {
  const body = [
    "Happy New Year, and thanks for being part of Player Pool from the start.",
    "See the board: https://player-pool.net/board",
    "Eric O'Hair, Player Pool",
  ].join("\n");
  assert.equal(announcementCopyIsPrivate(body), true);
  const composed = announcementEmailText(body, "https://player-pool.net/news-unsubscribe/token");
  assert.equal(announcementCopyIsPrivate(composed), true);
  assert.match(composed, /you have a Player Pool account/);
  assert.match(composed, new RegExp(ANNOUNCEMENT_POSTAL_ADDRESS.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(announcementCopyIsPrivate("Ask about Player #104"), false);
  assert.equal(announcementCopyIsPrivate("Email coach@example.com"), false);
  assert.equal(announcementCopyIsPrivate("Call 317-555-0100"), false);
});

test("signed news unsubscribe tokens verify and reject tampering", () => {
  const previous = process.env.ACTION_TOKEN_SECRET;
  process.env.ACTION_TOKEN_SECRET = SECRET;
  try {
    const token = signNewsUnsubscribe("user_parent", NOW);
    assert.ok(token);
    const verified = verifyNewsUnsubscribe(token!, NOW);
    assert.equal(verified.ok, true);
    if (verified.ok) assert.equal(verified.userId, "user_parent");
    assert.equal(verifyNewsUnsubscribe(`${token}x`, NOW).ok, false);
  } finally {
    if (previous === undefined) delete process.env.ACTION_TOKEN_SECRET;
    else process.env.ACTION_TOKEN_SECRET = previous;
  }
});

test("dry run counts recipients and sends nothing", async () => {
  const store = memoryStore([
    candidate(),
    candidate({
      userId: "user_coach",
      email: "coach@example.com",
      role: "coach",
      parentAccount: false,
      publishedNonTestListing: false,
      approvedCoach: true,
    }),
  ]);
  let sends = 0;
  const result = await runAnnouncement({
    key: "new-year-2027",
    subject: "Happy New Year",
    text: "See the board: https://player-pool.net/board",
    dryRun: true,
    store,
    mailer: async () => {
      sends += 1;
      return "sent";
    },
    gapMs: 0,
  });
  assert.equal(result.ok, true);
  if (result.ok && result.dryRun) {
    assert.equal(result.recipientCount, 2);
    assert.equal(result.parents, 1);
    assert.equal(result.coaches, 1);
  }
  assert.equal(sends, 0);
  assert.equal(store.sends.size, 0);
  assert.equal(store.campaigns.size, 0);
});

test("a real send is idempotent per key and recipient", async () => {
  const previous = process.env.ACTION_TOKEN_SECRET;
  process.env.ACTION_TOKEN_SECRET = SECRET;
  const store = memoryStore([candidate(), candidate({ userId: "user_two", email: "two@example.com" })]);
  const mailed: string[] = [];
  const mailer = async (to: string) => {
    mailed.push(to);
    return "sent" as const;
  };
  try {
    const first = await runAnnouncement({
      key: "new-year-2027",
      subject: "Happy New Year — big things coming in 2027",
      text: "See the board: https://player-pool.net/board",
      dryRun: false,
      store,
      mailer,
      gapMs: 0,
    });
    assert.equal(first.ok, true);
    if (first.ok && !first.dryRun) {
      assert.equal(first.sent, 2);
      assert.equal(first.skipped, 0);
      assert.equal(first.failed, 0);
    }
    const second = await runAnnouncement({
      key: "new-year-2027",
      subject: "Happy New Year — big things coming in 2027",
      text: "See the board: https://player-pool.net/board",
      dryRun: false,
      store,
      mailer,
      gapMs: 0,
    });
    assert.equal(second.ok, true);
    if (second.ok && !second.dryRun) {
      assert.equal(second.sent, 0);
      assert.equal(second.skipped, 2);
    }
    assert.deepEqual(mailed.sort(), ["parent@example.com", "two@example.com"]);
  } finally {
    if (previous === undefined) delete process.env.ACTION_TOKEN_SECRET;
    else process.env.ACTION_TOKEN_SECRET = previous;
  }
});

test("a failed recipient is retried and a sent recipient is not emailed again", async () => {
  const previous = process.env.ACTION_TOKEN_SECRET;
  process.env.ACTION_TOKEN_SECRET = SECRET;
  const store = memoryStore([candidate()]);
  let attempts = 0;
  try {
    const first = await runAnnouncement({
      key: "new-year-2027",
      subject: "Happy New Year",
      text: "See the board: https://player-pool.net/board",
      dryRun: false,
      store,
      mailer: async () => {
        attempts += 1;
        return "failed";
      },
      gapMs: 0,
    });
    assert.equal(first.ok, true);
    if (first.ok && !first.dryRun) assert.equal(first.failed, 1);
    const second = await runAnnouncement({
      key: "new-year-2027",
      subject: "Happy New Year",
      text: "See the board: https://player-pool.net/board",
      dryRun: false,
      store,
      mailer: async () => {
        attempts += 1;
        return "sent";
      },
      gapMs: 0,
    });
    assert.equal(second.ok, true);
    if (second.ok && !second.dryRun) {
      assert.equal(second.sent, 1);
      assert.equal(second.failed, 0);
    }
    assert.equal(attempts, 2);
    assert.equal(store.sends.get("new-year-2027:parent@example.com"), "sent");
  } finally {
    if (previous === undefined) delete process.env.ACTION_TOKEN_SECRET;
    else process.env.ACTION_TOKEN_SECRET = previous;
  }
});

test("the New Year draft stays within the announcement privacy check", () => {
  const text = [
    "Happy New Year, and thanks for being part of Player Pool from the start.",
    "A month ago this was just an idea. Today: 22 players listed, 21 teams with openings on the board, coaches signing up across Indiana, Illinois, and Ohio, and Perfect Game sharing us with their families.",
    "We expect a big 2027. Spring tryouts and roster moves are coming, and the first 100 players are still free — 78 spots left.",
    "Need a player? Need a team? Player Pool's got you.",
    "See the board: https://player-pool.net/board",
    "Eric O'Hair, Player Pool",
  ].join("\n");
  const parsed = parseAnnouncementBody({
    key: "new-year-2027",
    subject: "Happy New Year — big things coming in 2027",
    text,
    dryRun: false,
  });
  assert.equal(parsed.ok, true);
});

test("parse rejects private copy and defaults dryRun on", () => {
  const dry = parseAnnouncementBody({ key: "new-year-2027" });
  assert.equal(dry.ok, true);
  if (dry.ok) assert.equal(dry.dryRun, true);
  const blocked = parseAnnouncementBody({
    key: "new-year-2027",
    subject: "Hello",
    text: "Player #104 is ready",
    dryRun: false,
  });
  assert.equal(blocked.ok, false);
});

test("the announcements route uses admin bearer auth and dry-run counts", async () => {
  const token = "a".repeat(40);
  const before = process.env.ADMIN_API_TOKEN;
  const previousDb = process.env.DATABASE_URL;
  process.env.ADMIN_API_TOKEN = token;
  delete process.env.DATABASE_URL;
  try {
    const denied = await announcementsPOST(
      new Request("https://player-pool.net/api/admin/announcements", {
        method: "POST",
        body: JSON.stringify({ key: "new-year-2027", dryRun: true }),
      }),
    );
    assert.equal(denied.status, 401);
    const route = readFileSync(path.join(process.cwd(), "src/app/api/admin/announcements/route.ts"), "utf8");
    assert.match(route, /adminApiAuthorized/);
    assert.match(route, /recipientCount/);
    assert.match(route, /maxDuration = 60/);
    const lib = readFileSync(path.join(process.cwd(), "src/lib/announcement-mail.ts"), "utf8");
    assert.match(lib, /sendNotificationsEmail/);
    assert.match(lib, /List-Unsubscribe|unsubscribeUrl/);
    assert.match(lib, /emailIsSuppressed/);
    const mail = readFileSync(path.join(process.cwd(), "src/lib/marketplace-mail.ts"), "utf8");
    assert.match(mail, /notifications@player-pool.net/);
    assert.match(mail, /List-Unsubscribe-Post/);
  } finally {
    if (before === undefined) delete process.env.ADMIN_API_TOKEN;
    else process.env.ADMIN_API_TOKEN = before;
    if (previousDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDb;
  }
});

test("privacy and terms describe Player Pool news and one-click unsubscribe", () => {
  const privacy = readFileSync(path.join(process.cwd(), "src/content/legal/privacy.md"), "utf8");
  const terms = readFileSync(path.join(process.cwd(), "src/content/legal/terms.md"), "utf8");
  for (const doc of [privacy, terms]) {
    assert.match(doc, /Player Pool news/);
    assert.match(doc, /one-click unsubscribe/);
    assert.match(doc, /notifications@player-pool.net/);
    assert.doesNotMatch(doc, /We don't send marketing emails/);
    assert.doesNotMatch(doc, /lawyer reviewed|attorney reviewed|reviewed by counsel/i);
  }
  assert.match(privacy, /\*\*Last updated December 31, 2026\*\*/);
  assert.match(terms, /\*\*Last updated December 31, 2026\*\*/);
  assert.match(privacy, /52 E Main St Ste 3 #2172, Danville, IN 46122/);
  const parent = readFileSync(path.join(process.cwd(), "src/app/(private)/parent/page.tsx"), "utf8");
  const coach = readFileSync(path.join(process.cwd(), "src/app/(private)/coach/profile/page.tsx"), "utf8");
  assert.match(parent, /Player Pool news/);
  assert.match(coach, /Player Pool news/);
});
