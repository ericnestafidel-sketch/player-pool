import { PRODUCTION_ORIGIN, siteOrigin } from "@/lib/launch";

/**
 * Shared layout for every transactional email. Table markup and inline styles,
 * because Gmail and Outlook drop embedded stylesheets, flexbox, and SVG images.
 * The plain-text body is left unchanged and sent beside this HTML.
 */

/** Public mark. 192×192 PNG, served from /public. SVG is not used: Gmail and Outlook block it. */
export const EMAIL_LOGO_PATH = "/player-pool-logo.png";

/**
 * Header size. The file is 192×192, so 160px sits in the 160–200px header range
 * and scales down slightly instead of stretching a smaller asset.
 */
export const EMAIL_LOGO_WIDTH = 160;
export const EMAIL_LOGO_HEIGHT = 160;

const TEAM_SIGNATURE = "The Player Pool team";

export type TransactionalEmail = {
  subject: string;
  text: string;
  html: string;
};

export function emailOrigin(): string {
  return (siteOrigin() || PRODUCTION_ORIGIN).replace(/\/$/, "");
}

/** Absolute logo URL. APP_URL when set, otherwise https://player-pool.net. */
export function emailLogoUrl(origin = emailOrigin()): string {
  return `${origin.replace(/\/$/, "")}${EMAIL_LOGO_PATH}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Bare http(s) URLs become links. Trailing sentence punctuation stays outside the link. */
function linkifyLine(line: string): string {
  const re = /https?:\/\/[^\s<>"']+/g;
  let html = "";
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(line))) {
    const index = match.index;
    html += escapeHtml(line.slice(last, index));
    let url = match[0];
    let trailing = "";
    const trailingMatch = /[.,;:]+$/.exec(url);
    if (trailingMatch && trailingMatch[0].length < url.length) {
      trailing = trailingMatch[0];
      url = url.slice(0, -trailing.length);
    }
    html += `<a href="${escapeHtml(url)}" style="color:#0f2a4a;text-decoration:underline;">${escapeHtml(url)}</a>`;
    html += escapeHtml(trailing);
    last = index + match[0].length;
  }
  html += escapeHtml(line.slice(last));
  return html;
}

/** Paragraphs of the plain-text body, without a trailing team sign-off (the footer owns that line). */
function bodyParagraphs(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const parts = normalized
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length > 0 && parts[parts.length - 1] === TEAM_SIGNATURE) parts.pop();
  return parts;
}

function renderBody(text: string): string {
  const parts = bodyParagraphs(text);
  if (parts.length === 0) return "";
  const rows = parts
    .map((part) => {
      const inner = part.split("\n").map((line) => linkifyLine(line)).join("<br>");
      return `<tr><td style="padding:0 0 16px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#1b2430;">${inner}</td></tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>`;
}

function preheader(text: string): string {
  const first = bodyParagraphs(text)[0] ?? "Player Pool";
  const flat = first.replace(/\s+/g, " ").trim() || "Player Pool";
  return flat.length > 140 ? `${flat.slice(0, 137)}...` : flat;
}

function siteLabel(origin: string): string {
  try {
    return new URL(origin).host || "player-pool.net";
  } catch {
    return "player-pool.net";
  }
}

export function buildTransactionalEmail(input: { subject: string; text: string }): TransactionalEmail {
  const origin = emailOrigin();
  const logo = emailLogoUrl(origin);
  const width = String(EMAIL_LOGO_WIDTH);
  const height = String(EMAIL_LOGO_HEIGHT);
  const html = [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(input.subject)}</title>`,
    "</head>",
    '<body style="margin:0;padding:0;background-color:#f4f6f8;">',
    `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;color:#f4f6f8;">${escapeHtml(preheader(input.text))}</div>`,
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f6f8" style="background-color:#f4f6f8;">',
    "<tr>",
    '<td align="center" style="padding:24px 12px;">',
    '<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;">',
    "<tr>",
    '<td align="center" style="padding:28px 24px 8px;">',
    `<img src="${escapeHtml(logo)}" alt="Player Pool" width="${width}" height="${height}" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:${width}px;height:${height}px;">`,
    "</td>",
    "</tr>",
    "<tr>",
    '<td style="padding:8px 32px 0;">',
    renderBody(input.text),
    "</td>",
    "</tr>",
    "<tr>",
    '<td style="padding:8px 32px 28px;border-top:1px solid #e2e8f0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#4a5568;">',
    `${TEAM_SIGNATURE}<br>`,
    `<a href="${escapeHtml(origin)}" style="color:#0f2a4a;text-decoration:underline;">${escapeHtml(siteLabel(origin))}</a>`,
    "</td>",
    "</tr>",
    "</table>",
    "</td>",
    "</tr>",
    "</table>",
    "</body>",
    "</html>",
  ].join("");
  return { subject: input.subject, text: input.text, html };
}

export type ResendEmailBody = {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  reply_to?: string;
  headers?: Record<string, string>;
};

/** JSON body for a Resend send. Always includes html and the original plain text. */
export function resendEmailBody(input: {
  from: string;
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  headers?: Record<string, string>;
}): ResendEmailBody {
  const email = buildTransactionalEmail({ subject: input.subject, text: input.text });
  return {
    from: input.from,
    to: [input.to],
    subject: email.subject,
    text: email.text,
    html: email.html,
    ...(input.replyTo ? { reply_to: input.replyTo } : {}),
    ...(input.headers && Object.keys(input.headers).length > 0 ? { headers: input.headers } : {}),
  };
}
