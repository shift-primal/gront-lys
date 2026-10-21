import { describe, expect, it } from 'vitest'
import { refusalText } from '../../../src/features/school-info/words'

// The school page's refusals (spec 0011): a class code the server does not know gets its own
// words, not the plain retry line (issue 164).
describe('refusalText', () => {
  it('words an unknown class', () => {
    expect(refusalText('unknown_class')).toBe(
      'Vi kjenner ikke denne klassen. Last inn siden på nytt.',
    )
  })
})
