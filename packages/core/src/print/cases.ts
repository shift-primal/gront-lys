// The case types a leader may print (spec 0036, AC-11). Meetings, follow ups and hospitering wait
// for the archive (#145).
export const printableCaseTypes = ['deviation', 'tea_deviation'] as const

export type PrintableCaseType = (typeof printableCaseTypes)[number]

export function isPrintableCaseType(type: string): type is PrintableCaseType {
  return (printableCaseTypes as readonly string[]).includes(type)
}
