import { describe, expect, it } from 'vitest'
import {
  isStepUpRequired,
  stepUpCancelled,
  stepUpFailure,
} from '../../../src/features/account/step-up.tsx'
import { refusalText as adminRefusal } from '../../../src/features/admin/words.ts'
import { refusalText as peopleRefusal } from '../../../src/features/people/words.ts'

describe('step up in the browser (spec 0014, AC-7)', () => {
  it('knows the step up answer from any other refusal', () => {
    expect(
      isStepUpRequired({
        ok: false,
        error: 'step_up_required',
        twoFactor: true,
      }),
    ).toBe(true)
    expect(isStepUpRequired({ ok: false, error: 'not_found' })).toBe(false)
    expect(isStepUpRequired(stepUpCancelled)).toBe(false)
    expect(isStepUpRequired(undefined)).toBe(false)
  })

  it('says what went wrong in the spec’s words', () => {
    expect(stepUpFailure('wrong_password')).toBe('Feil passord')
    expect(stepUpFailure('wrong_code')).toBe('Koden stemmer ikke')
    expect(stepUpFailure('throttled')).toBe(
      'For mange forsøk. Prøv igjen om litt.',
    )
    expect(stepUpFailure(undefined)).toBe('Noe gikk galt. Prøv igjen om litt.')
  })
})

describe('the reset refusals (spec 0014, AC-11, AC-12)', () => {
  it('tells a leader to contact Grønt Lys for a protected account', () => {
    expect(peopleRefusal('account_protected')).toBe(
      'Kontakt Grønt Lys for å tilbakestille to-trinns for denne personen.',
    )
    expect(peopleRefusal('not_enabled')).toBe(
      'Personen har ikke to-trinns innlogging på.',
    )
  })

  it('names the admin refusals', () => {
    expect(adminRefusal('is_admin')).toMatch(/systemadministrator/)
    expect(adminRefusal('not_enabled')).toBe(
      'Lederen har ikke to-trinns innlogging på.',
    )
    expect(adminRefusal('no_leader')).toMatch(/ingen aktiv faglig leder/)
  })
})
