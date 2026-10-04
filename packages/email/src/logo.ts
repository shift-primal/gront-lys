// The header shows the logo image once you add `apps/web/public/email/logo.png` (2x, about
// 240×64) and set this to true; until then it shows "Grønt Lys" as teal text (spec 0009).
export const hasLogo = false

// The only thing an email loads from outside itself: the same URL for every recipient.
export function logoUrl(appUrl: string): string {
  return new URL('/email/logo.png', appUrl).toString()
}
