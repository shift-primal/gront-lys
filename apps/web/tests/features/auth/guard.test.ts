import { isRedirect } from '@tanstack/react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const accountLanding = vi.hoisted(() => vi.fn())
vi.mock('../../../src/features/account/landing.ts', () => ({ accountLanding }))

const { landingHref, refusedRedirect, requireAccount, returnPath } =
  await import('../../../src/features/auth/guard.ts')

describe('landingHref (spec 0006, AC-1)', () => {
  it('sends one school to its I dag (spec 0032, AC-23)', () => {
    expect(landingHref({ kind: 'school', slug: 'trafikkskole-sor' })).toBe(
      '/s/trafikkskole-sor/i-dag',
    )
  })

  it('sends two or more schools to the picker', () => {
    expect(landingHref({ kind: 'picker' })).toBe('/velg-skole')
  })

  it('sends an account with no school to /ingen-skole', () => {
    expect(landingHref({ kind: 'no_school' })).toBe('/ingen-skole')
  })

  it('sends a system admin with no school to /admin (spec 0008, AC-16)', () => {
    expect(landingHref({ kind: 'admin' })).toBe('/admin')
  })

  it('sends an account that must set up two factor to its setup (spec 0014, AC-4)', () => {
    expect(landingHref({ kind: 'two_factor_setup' })).toBe('/konto/to-trinn')
  })
})

describe('returnPath (AC-5)', () => {
  it('keeps a same site path and its query', () => {
    expect(returnPath('/s/trafikkskole-sor?x=1')).toBe(
      '/s/trafikkskole-sor?x=1',
    )
    expect(returnPath('/konto')).toBe('/konto')
  })

  it('drops the hash, keeping only path and query', () => {
    expect(returnPath('/konto?fane=okter#topp')).toBe('/konto?fane=okter')
  })

  it('refuses every way out to another site, and the sign in page itself', () => {
    for (const til of [
      '//evil.example',
      'https://evil.example',
      '/\\evil.example',
      // `?til=/%09/evil.example` reaches the server decoded, as a tab.
      '/\t/evil.example',
      '/konto\tx',
      '/konto\nx',
      'konto',
      '/logg-inn',
    ]) {
      expect(returnPath(til), til).toBeUndefined()
    }
  })

  it('refuses a missing or empty til', () => {
    expect(returnPath(undefined)).toBeUndefined()
    expect(returnPath('')).toBeUndefined()
  })

  it('never hands back the host it parses against', () => {
    expect(returnPath('/konto')).not.toContain('gront-lys.invalid')
  })
})

describe('requireAccount (AC-5)', () => {
  beforeEach(() => {
    accountLanding.mockReset()
  })

  it('sends a signed out visit to /logg-inn with the page to come back to', async () => {
    accountLanding.mockResolvedValue({ ok: false, error: 'unauthenticated' })

    const thrown = await requireAccount({
      href: '/s/trafikkskole-sor?x=1',
    }).catch((error: unknown) => error)

    expect(isRedirect(thrown)).toBe(true)
    expect((thrown as { options: unknown }).options).toMatchObject({
      to: '/logg-inn',
      search: { til: '/s/trafikkskole-sor?x=1' },
    })
  })

  it('returns the landing target for a signed in visit', async () => {
    accountLanding.mockResolvedValue({
      ok: true,
      value: { kind: 'school', slug: 'trafikkskole-sor' },
    })

    await expect(requireAccount({ href: '/konto' })).resolves.toEqual({
      kind: 'school',
      slug: 'trafikkskole-sor',
    })
    expect(accountLanding).toHaveBeenCalledWith({ data: {} })
  })
})

describe('refusedRedirect', () => {
  const where = (error: string) => {
    try {
      refusedRedirect(error, { href: '/velg-skole' })
    } catch (thrown) {
      if (isRedirect(thrown)) return thrown.options
    }
    throw new Error('no redirect')
  }

  it('sends an account that owes two factor setup to it, not round to sign in and back', () => {
    expect(where('two_factor_setup_required')).toMatchObject({
      to: '/konto/to-trinn',
    })
  })

  it('sends anything else to sign in with the page to come back to', () => {
    expect(where('unauthenticated')).toMatchObject({
      to: '/logg-inn',
      search: { til: '/velg-skole' },
    })
  })
})
