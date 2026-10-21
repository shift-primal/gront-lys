import type { Db, MySchool, Tx } from '@gront-lys/db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  configureAccountFns,
  type SignedIn,
} from '../../../src/features/access/account-fn.ts'
import { configurePlatformFns } from '../../../src/features/access/platform-fn.ts'
import { signedInAs } from '../../support/signed-in'

vi.mock('@tanstack/react-start', () => import('../../support/start.ts'))

const fake = vi.hoisted(() => {
  const tx = { name: 'account transaction' }
  return {
    tx,
    withAccount: vi.fn(
      async (_db: unknown, _ctx: unknown, fn: (tx: unknown) => unknown) =>
        fn(tx),
    ),
    readLastSchoolId: vi.fn(),
    readMySchools: vi.fn(),
    isSystemAdmin: vi.fn(),
    accountSecurityFacts: vi.fn(),
  }
})
vi.mock('@gront-lys/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@gront-lys/db')>()),
  withAccount: fake.withAccount,
  readLastSchoolId: fake.readLastSchoolId,
  readMySchools: fake.readMySchools,
  isSystemAdmin: fake.isSystemAdmin,
  accountSecurityFacts: fake.accountSecurityFacts,
}))

const { accountLanding, mySchools } = await import(
  '../../../src/features/account/landing.ts'
)

const userId = '0199a1b2-0000-7000-8000-000000000001'
const db = { name: 'pooled db' } as unknown as Db
const platformDb = { name: 'platform db' } as unknown as Db
const tx = fake.tx as unknown as Tx

function school(slug: string, overrides: Partial<MySchool> = {}): MySchool {
  return {
    schoolId: `id-${slug}`,
    slug,
    displayName: `Trafikkskole ${slug}`,
    role: 'faglig_leder',
    schoolStatus: 'active',
    access: 'full',
    ...overrides,
  }
}

let signedIn: SignedIn | undefined

beforeEach(() => {
  signedIn = {
    userId,
    sessionId: '0199a1b2-0000-7000-8000-0000000000a1',
  }
  fake.withAccount.mockClear()
  fake.readLastSchoolId.mockReset().mockResolvedValue(undefined)
  fake.readMySchools.mockReset().mockResolvedValue([])
  fake.isSystemAdmin.mockReset().mockResolvedValue(false)
  fake.accountSecurityFacts.mockReset().mockResolvedValue({
    isSystemAdmin: false,
    leaderSchoolCount: 0,
    twoFactorEnabled: false,
  })
  configureAccountFns({ db, resolveSession: async () => signedIn })
  configurePlatformFns({
    db: platformDb,
    resolveSession: async () => signedInAs(signedIn?.userId),
    logger: { warn: () => {} },
  })
})

afterEach(() => {
  configureAccountFns(undefined)
  configurePlatformFns(undefined)
})

describe('accountLanding (spec 0006, AC-1)', () => {
  it('sends one school straight to it', async () => {
    fake.readMySchools.mockResolvedValue([school('sor')])

    await expect(accountLanding({ data: {} })).resolves.toEqual({
      ok: true,
      value: { kind: 'school', slug: 'sor' },
    })
  })

  it('sends two schools with no last school to the picker', async () => {
    fake.readMySchools.mockResolvedValue([school('nord'), school('sor')])

    await expect(accountLanding({ data: {} })).resolves.toEqual({
      ok: true,
      value: { kind: 'picker' },
    })
  })

  it('goes back to the last school opened, when there are several (AC-13)', async () => {
    fake.readLastSchoolId.mockResolvedValue('id-sor')
    fake.readMySchools.mockResolvedValue([school('nord'), school('sor')])

    await expect(accountLanding({ data: {} })).resolves.toEqual({
      ok: true,
      value: { kind: 'school', slug: 'sor' },
    })
  })

  it('sends an account with no school to no_school', async () => {
    await expect(accountLanding({ data: {} })).resolves.toEqual({
      ok: true,
      value: { kind: 'no_school' },
    })
  })

  it('sends a system admin with no school to the admin area, read on the platform connection (spec 0008, AC-16)', async () => {
    fake.isSystemAdmin.mockResolvedValue(true)

    await expect(accountLanding({ data: {} })).resolves.toEqual({
      ok: true,
      value: { kind: 'admin' },
    })
    expect(fake.isSystemAdmin).toHaveBeenCalledWith(platformDb, { userId })
  })

  it('lands on no_school, with a warn line, when the platform connection fails (issue 161)', async () => {
    const warn = vi.fn()
    configurePlatformFns({
      db: platformDb,
      resolveSession: async () => signedInAs(signedIn?.userId),
      logger: { warn },
    })
    fake.isSystemAdmin.mockRejectedValue(new Error('connection refused'))

    await expect(accountLanding({ data: {} })).resolves.toEqual({
      ok: true,
      value: { kind: 'no_school' },
    })
    expect(warn).toHaveBeenCalledWith(
      { event: 'platform_read_failed', action: 'account_landing' },
      'platform_read_failed',
    )
  })

  it('asks nothing about the admin row when there is a school to open', async () => {
    fake.readMySchools.mockResolvedValue([school('sor')])
    fake.isSystemAdmin.mockResolvedValue(true)

    await expect(accountLanding({ data: {} })).resolves.toEqual({
      ok: true,
      value: { kind: 'school', slug: 'sor' },
    })
    expect(fake.isSystemAdmin).not.toHaveBeenCalled()
  })

  it('reads the last school and the schools of the signed in account only, under its RLS context', async () => {
    await accountLanding({ data: {} })

    expect(fake.withAccount).toHaveBeenCalledWith(
      db,
      { userId },
      expect.any(Function),
    )
    expect(fake.readLastSchoolId).toHaveBeenCalledWith(tx, { userId })
    expect(fake.readMySchools).toHaveBeenCalledWith(tx, { userId })
  })

  it('sends a leader without two factor to the setup first, whatever school they have (spec 0014, AC-4)', async () => {
    fake.readMySchools.mockResolvedValue([school('sor')])
    fake.accountSecurityFacts.mockResolvedValue({
      isSystemAdmin: false,
      leaderSchoolCount: 1,
      twoFactorEnabled: false,
    })

    await expect(accountLanding({ data: {} })).resolves.toEqual({
      ok: true,
      value: { kind: 'two_factor_setup' },
    })
    expect(fake.accountSecurityFacts).toHaveBeenCalledWith(tx, { userId })
  })

  it('lets a leader with two factor on land as before (spec 0014, AC-4)', async () => {
    fake.readMySchools.mockResolvedValue([school('sor')])
    fake.accountSecurityFacts.mockResolvedValue({
      isSystemAdmin: true,
      leaderSchoolCount: 1,
      twoFactorEnabled: true,
    })

    await expect(accountLanding({ data: {} })).resolves.toEqual({
      ok: true,
      value: { kind: 'school', slug: 'sor' },
    })
  })

  it('answers unauthenticated when signed out, so the caller sends them to /logg-inn (AC-5)', async () => {
    signedIn = undefined

    await expect(accountLanding({ data: {} })).resolves.toEqual({
      ok: false,
      error: 'unauthenticated',
    })
    expect(fake.readMySchools).not.toHaveBeenCalled()
  })
})

describe('mySchools (AC-16)', () => {
  it('gives /velg-skole each school’s slug, name, role and how it opens, in the order read', async () => {
    fake.readMySchools.mockResolvedValue([
      school('nord', { displayName: 'Trafikkskole Nord', role: 'teacher' }),
      school('vest', {
        displayName: 'Trafikkskole Vest',
        schoolStatus: 'suspended',
        access: 'paused',
      }),
      school('ost', {
        displayName: 'Trafikkskole Øst',
        schoolStatus: 'closed',
        access: 'read_only',
      }),
    ])

    await expect(mySchools({ data: {} })).resolves.toEqual({
      ok: true,
      value: [
        {
          slug: 'nord',
          displayName: 'Trafikkskole Nord',
          role: 'teacher',
          access: 'full',
        },
        {
          slug: 'vest',
          displayName: 'Trafikkskole Vest',
          role: 'faglig_leder',
          access: 'paused',
        },
        {
          slug: 'ost',
          displayName: 'Trafikkskole Øst',
          role: 'faglig_leder',
          access: 'read_only',
        },
      ],
    })
  })

  it('leaves out the school ids and statuses the page does not need', async () => {
    fake.readMySchools.mockResolvedValue([school('sor')])

    const answer = await mySchools({ data: {} })

    const [row] = answer.ok ? answer.value : []
    expect(Object.keys(row ?? {}).sort()).toEqual([
      'access',
      'displayName',
      'role',
      'slug',
    ])
  })

  it('answers two_factor_setup_required to a system admin without two factor, reading no school (spec 0014, AC-4)', async () => {
    fake.accountSecurityFacts.mockResolvedValue({
      isSystemAdmin: true,
      leaderSchoolCount: 0,
      twoFactorEnabled: false,
    })

    await expect(mySchools({ data: {} })).resolves.toEqual({
      ok: false,
      error: 'two_factor_setup_required',
    })
    expect(fake.readMySchools).not.toHaveBeenCalled()
  })

  it('answers unauthenticated when signed out (AC-14)', async () => {
    signedIn = undefined

    await expect(mySchools({ data: {} })).resolves.toEqual({
      ok: false,
      error: 'unauthenticated',
    })
  })
})
