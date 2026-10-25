import { osloDay } from '../oslo.ts'

// A printout's file name (spec 0036, AC-10), dated by the Oslo print day. A slug is ASCII already
// (spec 0008), and a case reference is "AVV-12".
export type PrintFileInput =
  | { readonly kind: 'plan'; readonly slug: string; readonly year: number }
  | { readonly kind: 'case'; readonly slug: string; readonly reference: string }
  | { readonly kind: 'approvals'; readonly slug: string }
  // The change notice to Statens vegvesen (spec 0038, AC-20).
  | { readonly kind: 'notice'; readonly slug: string }

export function printFileName(input: PrintFileInput, now: Date): string {
  const day = osloDay(now)
  switch (input.kind) {
    case 'plan':
      return `${input.slug}-arsplan-${input.year}-${day}.pdf`
    case 'case':
      return `${input.slug}-${input.reference}-${day}.pdf`
    case 'approvals':
      return `${input.slug}-godkjenninger-${day}.pdf`
    case 'notice':
      return `${input.slug}-endringsmelding-${day}.pdf`
  }
}
