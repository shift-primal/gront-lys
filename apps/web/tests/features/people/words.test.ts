import { describe, expect, it } from 'vitest'
import { refusalText } from '../../../src/features/people/words'

// The people page's refusals (spec 0010): every code the server answers has its own words, so
// none falls through to the plain retry line (issue 164).
describe('refusalText', () => {
  it('words the daily invite cap', () => {
    expect(refusalText('too_many_invites')).toBe(
      'Du har sendt mange invitasjoner i dag. Prøv igjen i morgen, eller lag en lenke.',
    )
  })

  it('reads an unknown code as the plain retry line', () => {
    expect(refusalText('no_such_code')).toBe(refusalText('constructor'))
  })
})
