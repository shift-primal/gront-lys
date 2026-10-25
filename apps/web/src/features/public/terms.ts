// The product choices `/vilkar` names (spec 0027, AC-3): numbers, not words, so they live here
// next to `operator.ts` instead of in `nb.json`. Each one left unset renders a "Mangler" box
// where it is used, and `legalText` may not turn `final` until all are set (issue 120).
export const productTerms: {
  // Kroner per school per month, without VAT.
  readonly monthlyPrice: number | undefined
  // Days from the invoice to its due date.
  readonly paymentDays: number | undefined
  // Months of notice for either party, counted from the end of the month.
  readonly noticeMonths: number | undefined
  // The monthly availability target in percent, planned maintenance not counted.
  readonly uptimeTarget: number | undefined
  // Working days to the first reply on a support email.
  readonly supportReplyDays: number | undefined
  // Days of notice before planned maintenance that takes the service down.
  readonly maintenanceNoticeDays: number | undefined
} = {
  monthlyPrice: undefined,
  paymentDays: undefined,
  noticeMonths: undefined,
  uptimeTarget: undefined,
  supportReplyDays: undefined,
  maintenanceNoticeDays: undefined,
}
