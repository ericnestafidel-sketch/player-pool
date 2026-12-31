/** Facebook, Messenger, and Instagram in-app browsers often stall Clerk JS. */
export function isMetaInAppBrowser(userAgent: string | null | undefined): boolean {
  const ua = userAgent ?? "";
  return /FBAN|FBAV|FB_IAB|FBIOS|FB4A|Instagram|Messenger|MessengerLite/i.test(ua);
}
