// Who runs Grønt Lys, shown on the public pages (spec 0027, AC-7). Data, not words, so it lives
// here instead of in `nb.json`. Each one left unset renders a "Mangler" box where it is used.
export const operator: {
  readonly name: string | undefined
  readonly orgNumber: string | undefined
  readonly email: string | undefined
} = {
  name: undefined,
  orgNumber: undefined,
  email: undefined,
}
