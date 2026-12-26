/**
 * Microsoft Clarity. Ships after the anonymous funnel events.
 * Pending legal review: the tag loads only when CLARITY_PROJECT_ID is set AND
 * CLARITY_LEGAL_REVIEW is exactly "approved".
 * Public marketing pages only, signed-out visitors only, all text and inputs masked.
 * Never on signed-in, profile, player, admin, or sign-up/form pages.
 */

export const CLARITY_PROJECT_ENV = "CLARITY_PROJECT_ID";
export const CLARITY_LEGAL_ENV = "CLARITY_LEGAL_REVIEW";
export const CLARITY_LEGAL_REVIEW_VALUE = "approved";

/** Signed-out marketing pages. Contact, legal, sign-up, and account pages are not in this list. */
export const CLARITY_MARKETING_PATHS = [
  "/",
  "/pricing",
  "/coaches",
  "/coaches/how-approval-works",
  "/board",
  "/indianapolis-12u",
  "/chicago-12u",
  "/cincinnati-12u",
  "/guest-players",
] as const;

const BLOCKED_PREFIXES = [
  "/admin",
  "/parent",
  "/coach",
  "/players",
  "/sign-in",
  "/sign-up",
  "/contact",
  "/request-metro",
  "/verify-email",
  "/continue",
  "/resume",
  "/privacy",
  "/terms",
  "/conduct",
];

export function clarityProjectId(
  env: { CLARITY_PROJECT_ID?: string; CLARITY_LEGAL_REVIEW?: string } = process.env as {
    CLARITY_PROJECT_ID?: string;
    CLARITY_LEGAL_REVIEW?: string;
  },
): string | null {
  if (env.CLARITY_LEGAL_REVIEW?.trim() !== CLARITY_LEGAL_REVIEW_VALUE) return null;
  const id = env.CLARITY_PROJECT_ID?.trim() ?? "";
  if (!/^[a-z0-9]+$/i.test(id) || id.length > 32) return null;
  return id;
}

export function isClarityMarketingPath(pathname: string): boolean {
  const path = pathname.split("?")[0]?.replace(/\/+$/, "") || "/";
  if (BLOCKED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return false;
  return (CLARITY_MARKETING_PATHS as readonly string[]).includes(path);
}

/** Inline bootstrap. Masks the whole document before the Clarity tag loads. Never unmasks. */
export function clarityBootstrap(projectId: string): string {
  const id = JSON.stringify(projectId);
  return `(function(){
var root=document.documentElement;
var body=document.body;
if(root)root.setAttribute("data-clarity-mask","true");
if(body){body.setAttribute("data-clarity-mask","true");body.classList.add("clarity-mask");}
(function(c,l,a,r,i,t,y){
c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
})(window,document,"clarity","script",${id});
})();`;
}
