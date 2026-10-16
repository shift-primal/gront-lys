import { describe, expect, it } from 'vitest'
import {
  codeFailureMessage,
  emailSchema,
  firstError,
  setupFailureMessage,
  signInFailureMessage,
  signInNotice,
} from '../../../src/features/auth/messages.ts'

describe('signInFailureMessage', () => {
  it('says the same for a wrong password and an unknown email (AC-2)', () => {
    const wrongPassword = signInFailureMessage({ ok: false, status: 401 })
    const badInput = signInFailureMessage({ ok: false, status: 400 })

    expect(wrongPassword).toBe('Feil e-post eller passord')
    expect(badInput).toBe(wrongPassword)
  })

  it('gives the minutes left in the window when throttled, rounded up (AC-3)', () => {
    expect(
      signInFailureMessage({
        ok: false,
        status: 429,
        code: 'EMAIL_THROTTLED',
        retryAfterSeconds: 900,
      }),
    ).toBe('For mange forsøk. Prøv igjen om 15 minutter.')
    expect(
      signInFailureMessage({ ok: false, status: 429, retryAfterSeconds: 61 }),
    ).toBe('For mange forsøk. Prøv igjen om 2 minutter.')
  })

  it('falls back to one minute when the IP limit gives no retry time (AC-3)', () => {
    expect(signInFailureMessage({ ok: false, status: 429 })).toBe(
      'For mange forsøk. Prøv igjen om 1 minutt.',
    )
  })

  it('shows a plain retry line for a server error or a lost connection', () => {
    expect(signInFailureMessage({ ok: false, status: 500 })).toBe(
      'Noe gikk galt. Prøv igjen om litt.',
    )
    expect(signInFailureMessage({ ok: false, status: 403 })).toBe(
      'Noe gikk galt. Prøv igjen om litt.',
    )
  })
})

describe('signInNotice', () => {
  it('confirms a changed password after a reset (AC-8)', () => {
    expect(signInNotice('passord-endret')).toBe(
      'Passordet er endret. Logg inn med det nye passordet.',
    )
  })

  it('confirms a password set through an invite whose own sign in failed (spec 0008, AC-11)', () => {
    expect(signInNotice('passord-satt')).toBe(
      'Passordet er satt. Logg inn for å fortsette.',
    )
  })

  it('shows nothing for any other value, so the link cannot carry made up text', () => {
    expect(signInNotice('noe-annet')).toBeUndefined()
    expect(signInNotice('')).toBeUndefined()
    expect(signInNotice(undefined)).toBeUndefined()
  })
})

describe('emailSchema', () => {
  const schema = emailSchema()

  it('accepts an email and trims the spaces around it', () => {
    expect(schema.parse('  ola@example.no ')).toBe('ola@example.no')
  })

  it('asks for the email when the field is empty or only spaces (AC-16)', () => {
    for (const value of ['', '   ']) {
      const result = schema.safeParse(value)
      expect(result.success).toBe(false)
      expect(result.error?.issues[0]?.message).toBe('Skriv e-posten din')
    }
  })

  it('asks for a valid email when it is not one', () => {
    const result = schema.safeParse('ola.example.no')

    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(
      'Skriv en gyldig e-post, for eksempel navn@skole.no',
    )
  })
})

describe('firstError', () => {
  it('returns a plain string error', () => {
    expect(firstError(['Skriv passordet ditt'])).toBe('Skriv passordet ditt')
  })

  it('returns the message of a Zod issue', () => {
    expect(
      firstError([{ code: 'custom', message: 'Skriv e-posten din' }]),
    ).toBe('Skriv e-posten din')
  })

  it('skips entries with no usable message and takes the first one that has it', () => {
    expect(
      firstError([undefined, null, 42, { message: 7 }, {}, 'Andre feil']),
    ).toBe('Andre feil')
  })

  it('returns undefined when there are no errors', () => {
    expect(firstError([])).toBeUndefined()
    expect(firstError([undefined, { code: 'custom' }])).toBeUndefined()
  })
})

describe('codeFailureMessage (spec 0014, AC-3)', () => {
  const fail = (status: number, code?: string) =>
    ({ ok: false, status, code }) as const

  it('asks again on a wrong code, keeping the step', () => {
    expect(codeFailureMessage(fail(401, 'INVALID_CODE'), 'app')).toEqual({
      text: 'Koden stemmer ikke. Sjekk at klokken på telefonen er riktig.',
      restart: false,
    })
    expect(
      codeFailureMessage(fail(401, 'INVALID_BACKUP_CODE'), 'recovery'),
    ).toEqual({
      text: 'Koden stemmer ikke, eller den er brukt før.',
      restart: false,
    })
  })

  it('sends the person back to the password when the step expired or took five wrong codes', () => {
    expect(
      codeFailureMessage(fail(401, 'INVALID_TWO_FACTOR_COOKIE'), 'app'),
    ).toEqual({
      text: 'Innloggingen tok for lang tid. Start på nytt.',
      restart: true,
    })
    expect(
      codeFailureMessage(
        fail(400, 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE'),
        'app',
      ),
    ).toEqual({
      text: 'For mange feil koder. Logg inn på nytt.',
      restart: true,
    })
  })

  it('names the minutes left on the code lock, and when the rate limit refuses', () => {
    expect(
      codeFailureMessage(
        { ok: false, status: 429, code: 'CODE_LOCKED', retryAfterSeconds: 840 },
        'app',
      ).text,
    ).toBe('For mange feil koder. Prøv igjen om 14 minutter.')
    expect(
      codeFailureMessage(
        { ok: false, status: 429, code: 'CODE_LOCKED', retryAfterSeconds: 30 },
        'app',
      ).text,
    ).toBe('For mange feil koder. Prøv igjen om 1 minutt.')
    expect(
      codeFailureMessage(
        { ok: false, status: 429, retryAfterSeconds: 60 },
        'recovery',
      ).text,
    ).toBe('For mange forsøk. Prøv igjen om 1 minutt.')
  })

  it('falls back to a plain retry line for anything else', () => {
    expect(codeFailureMessage(fail(500), 'app').text).toBe(
      'Noe gikk galt. Prøv igjen om litt.',
    )
  })
})

describe('setupFailureMessage (spec 0014, AC-1)', () => {
  it('says "Feil passord" for a wrong password, and a retry line for anything else', () => {
    expect(
      setupFailureMessage({ ok: false, status: 400, code: 'INVALID_PASSWORD' }),
    ).toBe('Feil passord')
    expect(setupFailureMessage({ ok: false, status: 500 })).toBe(
      'Noe gikk galt. Prøv igjen om litt.',
    )
  })
})
