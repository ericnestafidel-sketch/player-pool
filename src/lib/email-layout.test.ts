import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  coachApplicationReceivedCopy,
  coachDeclinedCopy,
  coachInfoRequestCopy,
  needExpiryReminderCopy,
  needPostedCopy,
} from "@/lib/alerts-mail";
import { coachWelcomeCopy } from "@/lib/coach-welcome";
import {
  EMAIL_LOGO_HEIGHT,
  EMAIL_LOGO_WIDTH,
  buildTransactionalEmail,
  emailLogoUrl,
  resendEmailBody,
} from "@/lib/email-layout";
import { notificationCopy } from "@/lib/message-text";
import { newPlayerAlertCopy } from "@/lib/new-player-alert";
import { parentWelcomeCopy } from "@/lib/parent-welcome";
import { giftCreditEmailText } from "@/lib/referral-rules";
import { inactivityNoticeCopy } from "@/lib/retention";

function withEnv(name: string, value: string | undefined, run: () => void) {
  const previous = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  try {
    run();
  } finally {
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  }
}

const LOGO_TAG =
  '<img src="https://player-pool.net/player-pool-logo.png" alt="Player Pool" width="160" height="160"';

function assertBranded(email: { subject: string; text: string; html: string }, copy: { subject: string; text: string }) {
  assert.equal(email.subject, copy.subject);
  assert.equal(email.text, copy.text);
  assert.ok(email.html.includes(LOGO_TAG), "html is missing the absolute Player Pool logo");
  assert.match(email.html, /The Player Pool team/);
  assert.match(email.html, /<a href="https:\/\/player-pool\.net"[^>]*>player-pool\.net<\/a>/);
  assert.doesNotMatch(email.html, /<svg/i);
  assert.doesNotMatch(email.html, /\bEric\b|O'Hair/);
  assert.doesNotMatch(email.html, /Coach Eric LLC/);
  assert.doesNotMatch(email.html, /\d{2,5}\s+[A-Z][a-z]+\s+(Street|St|Road|Rd|Ave|Avenue)\b/);
}

test("the email builder returns html with the logo and the original plain text", () => {
  withEnv("APP_URL", undefined, () => {
    assert.equal(emailLogoUrl(), "https://player-pool.net/player-pool-logo.png");
    assert.equal(EMAIL_LOGO_WIDTH, 160);
    assert.equal(EMAIL_LOGO_HEIGHT, 160);
    const copy = { subject: "Welcome to Player Pool", text: "Hello there.\n\nThe Player Pool team" };
    const email = buildTransactionalEmail(copy);
    assertBranded(email, copy);
    assert.equal(email.html.split("The Player Pool team").length - 1, 1);
    assert.match(email.html, /<table/);
    assert.match(email.html, /bgcolor="#f4f6f8"/);
  });
});

test("the logo URL follows APP_URL and stays an absolute PNG", () => {
  withEnv("APP_URL", "https://preview.example/", () => {
    const email = buildTransactionalEmail({ subject: "Hi", text: "Hello" });
    assert.match(email.html, /src="https:\/\/preview\.example\/player-pool-logo\.png"/);
    assert.match(email.html, /alt="Player Pool"/);
    assert.match(email.html, /width="160"/);
    assert.match(email.html, /height="160"/);
    assert.match(email.html, /href="https:\/\/preview\.example"/);
    assert.doesNotMatch(email.html, /\.svg/i);
    assert.equal(email.text, "Hello");
  });
});

test("html escapes message text and still linkifies https URLs", () => {
  withEnv("APP_URL", undefined, () => {
    const text = 'See <script>alert(1)</script> & "quotes"\n\nhttps://player-pool.net/parent.';
    const email = buildTransactionalEmail({ subject: "Hello <script>", text });
    assert.equal(email.text, text);
    assert.doesNotMatch(email.html, /<script>/);
    assert.match(email.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(email.html, /&amp;/);
    assert.match(email.html, /&quot;quotes&quot;/);
    assert.match(email.html, /<title>Hello &lt;script&gt;<\/title>/);
    assert.match(
      email.html,
      /<a href="https:\/\/player-pool\.net\/parent" style="color:#0f2a4a;text-decoration:underline;">https:\/\/player-pool\.net\/parent<\/a>\./,
    );
  });
});

test("every user-facing email copy is branded without changing its plain text", () => {
  withEnv("APP_URL", undefined, () => {
    const support = "help@example.com";
    const copies = [
      coachApplicationReceivedCopy({ fullName: "Sam Rivera", support }),
      coachDeclinedCopy({ fullName: "Sam Rivera", support, reason: "The roster link did not open." }),
      coachInfoRequestCopy({
        fullName: "Sam Rivera",
        note: "Please send a league listing.",
        pendingLink: "https://player-pool.net/coach/pending",
        support,
      }),
      needPostedCopy({
        title: "12U · Pitcher",
        link: "https://player-pool.net/board/11111111-1111-4111-8111-111111111111",
        closesOnLabel: "June 10, 2027",
      }),
      needExpiryReminderCopy({
        title: "12U · Pitcher",
        closesOnLabel: "June 10, 2027",
        extendLink: "https://player-pool.net/board/11111111-1111-4111-8111-111111111111/extend/2027-06-24",
        needLink: "https://player-pool.net/board/11111111-1111-4111-8111-111111111111",
      }),
      parentWelcomeCopy({
        displayName: "Sam Rivera",
        parentLink: "https://player-pool.net/parent",
        contactLink: "https://player-pool.net/contact",
        launchPhase: true,
        freeSeasonGranted: false,
      }),
      coachWelcomeCopy({
        fullName: "Sam Rivera",
        searchLink: "https://player-pool.net/coach/search",
        postLink: "https://player-pool.net/board/new",
        boardLink: "https://player-pool.net/board",
        contactLink: "https://player-pool.net/contact",
        settingsLink: "https://player-pool.net/coach/profile",
        unsubscribeUrl: "https://player-pool.net/unsubscribe/22222222-2222-4222-8222-222222222222",
      }),
      notificationCopy("https://player-pool.net/parent/inbox/abc"),
      { subject: "A free season listing credit on Player Pool", text: giftCreditEmailText() },
      newPlayerAlertCopy({
        player: {
          id: "11111111-1111-4111-8111-111111111111",
          ageGroup: "12U",
          positions: ["Pitcher"],
          skillLevels: ["AA"],
        },
        county: { state: "IN", name: "Hamilton", lat: 40, lng: -86 },
        playerLink: "https://player-pool.net/players/11111111-1111-4111-8111-111111111111",
        unsubscribeUrl: "https://player-pool.net/unsubscribe/22222222-2222-4222-8222-222222222222",
      }),
      inactivityNoticeCopy({ parentLink: "https://player-pool.net/parent", support }),
    ];
    assert.ok(copies.length >= 11);
    for (const copy of copies) {
      assertBranded(buildTransactionalEmail(copy), copy);
    }
  });
});

test("the Resend payload keeps text, html, and optional headers", () => {
  withEnv("APP_URL", undefined, () => {
    const body = resendEmailBody({
      from: "Player Pool <alerts@player-pool.net>",
      to: "coach@example.com",
      subject: "Hello",
      text: "Body line\n\nThe Player Pool team",
      headers: {
        "List-Unsubscribe": "<https://player-pool.net/unsubscribe/x>",
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });
    assert.equal(body.from, "Player Pool <alerts@player-pool.net>");
    assert.deepEqual(body.to, ["coach@example.com"]);
    assert.equal(body.text, "Body line\n\nThe Player Pool team");
    assert.ok(body.html.includes(LOGO_TAG));
    assert.equal(body.headers?.["List-Unsubscribe"], "<https://player-pool.net/unsubscribe/x>");
    assert.equal(body.reply_to, undefined);

    const reply = resendEmailBody({
      from: "Player Pool <alerts@player-pool.net>",
      to: "help@example.com",
      replyTo: "parent@example.com",
      subject: "Player Pool contact form",
      text: "Sam wrote:\n\nHello",
    });
    assert.equal(reply.reply_to, "parent@example.com");
    assert.equal(reply.headers, undefined);
    assert.equal(reply.text, "Sam wrote:\n\nHello");
    assert.ok(reply.html.includes('alt="Player Pool"'));
  });
});

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      found.push(...sourceFiles(full));
      continue;
    }
    if (!entry.endsWith(".ts") && !entry.endsWith(".tsx")) continue;
    if (entry.endsWith(".test.ts") || entry.endsWith(".test.tsx")) continue;
    found.push(full);
  }
  return found;
}

test("every Resend send builds html and text through the shared body", () => {
  const root = path.join(process.cwd(), "src");
  const senders = sourceFiles(root).filter((file) => readFileSync(file, "utf8").includes("api.resend.com/emails"));
  assert.deepEqual(
    senders.map((file) => path.relative(root, file)).sort(),
    [
      "app/(public)/contact/actions.ts",
      "lib/alerts-mail.ts",
      "lib/marketplace-mail.ts",
      "lib/new-player-alert.ts",
      "lib/notify.ts",
    ].sort(),
  );
  for (const file of senders) {
    const source = readFileSync(file, "utf8");
    const fetches = source.match(/api\.resend\.com\/emails/g)?.length ?? 0;
    const bodies = source.match(/JSON\.stringify\(\s*resendEmailBody\(/g)?.length ?? 0;
    assert.equal(bodies, fetches, file);
  }
});
