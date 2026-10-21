import { type DerivedTitleInput, teaTrainingOn } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { categoryLabel, numericDayText } from '#/features/cases/labels'

// The title (spec 0021, AC-2): "<feiltype>, <klasse>, <opplæringsdato>", built here with Paraglide
// and never with the elevnummer, so the student never shows in a list, the inbox, a log or an
// email.
export function teaTitle(input: {
  readonly category: string
  readonly classCode: string
  readonly trainingOn: string
}): string {
  return m.tea_title({
    error: categoryLabel('tea_deviation', input.category),
    classCode: input.classCode,
    date: numericDayText(input.trainingOn),
  })
}

// Core's `derivedTitle`: the same title again for the case as a change leaves it, so changing
// the error type, the class or the training date renames it in the inbox and lists (issue 164).
export function derivedTitle(input: DerivedTitleInput): string | undefined {
  if (input.type !== 'tea_deviation') return undefined
  const trainingOn = teaTrainingOn(input.sections)
  if (!input.category || !input.classCode || !trainingOn) return undefined
  return teaTitle({
    category: input.category,
    classCode: input.classCode,
    trainingOn,
  })
}
