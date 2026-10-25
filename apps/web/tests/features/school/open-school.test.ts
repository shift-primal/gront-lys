import type { Db, SchoolScope, Tx } from '@gront-lys/db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { configureSchoolFns } from '../../../src/features/access/school-fn.ts'
import { signedInAs } from '../../support/signed-in'

vi.mock('@tanstack/react-start', () => import('../../support/start.ts'))

const fake = vi.hoisted(() => {
  const tx = { name: 'school transaction' }
  const ownDb = { name: 'own connection' }
  // What the next `withSchool` opens: a scope, or the refusal it answers.
  const opens: { next: unknown } = { next: undefined }
  const recordAuditEvent = vi.fn(async (_tx: unknown, _input: unknown) => {})
  return {
    tx,
    ownDb,
    opens,
    withSchool: vi.fn(
      async (
        _db: unknown,
        _input: unknown,
        fn: (tx: unknown, scope: unknown) => Promise<unknown>,
      ) => {
        const next = opens.next as { error?: string } | object
        if ('error' in next) return { ok: false, error: next.error }
        return { ok: true, value: await fn(tx, next) }
      },
    ),
    readSchoolName: vi.fn(),
    memberNames: vi.fn(
      async (_tx: unknown, ids: readonly string[]) =>
        new Map(ids.map((id) => [id, 'Kari Lærer'])),
    ),
    rememberLastSchool: vi.fn(async () => {}),
    accountSecurityFacts: vi.fn(),
    recordAuditEvent,
    // The savepoint is the database's; here the record simply comes before the body.
    withAuditRead: vi.fn(
      async (
        auditTx: unknown,
        input: unknown,
        body: () => Promise<unknown>,
      ): Promise<unknown> => {
        await recordAuditEvent(auditTx, input)
        return body()
      },
    ),
  }
})
vi.mock('@gront-lys/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@gront-lys/db')>()),
  withSchool: fake.withSchool,
  readSchoolName: fake.readSchoolName,
  memberNames: fake.memberNames,
  rememberLastSchool: fake.rememberLastSchool,
  accountSecurityFacts: fake.accountSecurityFacts,
  withAuditRead: fake.withAuditRead,
}))
vi.mock('../../../src/features/auth/server.ts', () => ({
  serverContext: () => ({ db: fake.ownDb }),
}))

const { openSchool } = await import(
  '../../../src/features/school/open-school.ts'
)

const userId = '0199a1b2-0000-7000-8000-000000000001'
const db = { name: 'pooled db' } as unknown as Db
const tx = fake.tx as unknown as Tx

function scope(overrides: Partial<SchoolScope> = {}): SchoolScope {
  return {
    schoolId: '0199a1b2-0000-7000-8000-00000000050a',
    memberId: '0199a1b2-0000-7000-8000-00000000060a',
    role: 'faglig_leder',
    access: 'full',
    deputyAreas: [],
    ...overrides,
  }
}

let signedInUserId: string | undefined
const warn = vi.fn()

beforeEach(() => {
  signedInUserId = userId
  fake.opens.next = scope()
  fake.withSchool.mockClear()
  fake.readSchoolName.mockReset().mockResolvedValue('Trafikkskole Sør')
  fake.rememberLastSchool.mockClear()
  fake.recordAuditEvent.mockClear()
  fake.accountSecurityFacts.mockReset().mockResolvedValue({
    isSystemAdmin: false,
    leaderSchoolCount: 1,
    twoFactorEnabled: true,
  })
  warn.mockClear()
  configureSchoolFns({
    db,
    resolveSession: async () => signedInAs(signedInUserId),
    logger: { warn },
  })
})

afterEach(() => {
  configureSchoolFns(undefined)
})

describe('openSchool (spec 0006, AC-13)', () => {
  it("opens the school by its slug for the signed in account, with its name, the member's own name and id, role and access", async () => {
    fake.opens.next = scope({ role: 'teacher' })

    const answer = await openSchool({ data: { slug: 'trafikkskole-sor' } })

    expect(answer).toEqual({
      ok: true,
      value: {
        displayName: 'Trafikkskole Sør',
        memberName: 'Kari Lærer',
        memberId: scope().memberId,
        role: 'teacher',
        access: 'full',
      },
    })
    expect(fake.withSchool).toHaveBeenCalledWith(
      db,
      { userId, slug: 'trafikkskole-sor' },
      expect.any(Function),
    )
    expect(fake.readSchoolName).toHaveBeenCalledWith(tx, {
      schoolId: scope().schoolId,
    })
  })

  it('records the open for the school log in the same transaction (spec 0016, AC-5)', async () => {
    await openSchool({ data: { slug: 'trafikkskole-sor' } })

    expect(fake.recordAuditEvent).toHaveBeenCalledExactlyOnceWith(tx, {
      schoolId: scope().schoolId,
      actorMemberId: scope().memberId,
      kind: 'school_opened',
      subjectMemberId: undefined,
      sessionId: signedInAs(userId)?.sessionId,
    })
  })

  it('remembers the school as the last one through the school transaction, never asking for a second connection', async () => {
    await openSchool({ data: { slug: 'trafikkskole-sor' } })

    expect(fake.rememberLastSchool).toHaveBeenCalledOnce()
    expect(fake.rememberLastSchool).toHaveBeenCalledWith(tx, {
      userId,
      schoolId: scope().schoolId,
    })
  })

  it('only reads on a hover preload: no remembered school, nothing in the school log (issue 164)', async () => {
    for (const access of ['full', 'read_only'] as const) {
      fake.opens.next = scope({ access })
      const answer = await openSchool({
        data: { slug: 'trafikkskole-sor', preload: true },
      })
      expect(answer).toMatchObject({ ok: true, value: { access } })
    }

    expect(fake.rememberLastSchool).not.toHaveBeenCalled()
    expect(fake.recordAuditEvent).not.toHaveBeenCalled()
  })

  it('opens a closed school read only and still remembers it, since its transaction cannot write', async () => {
    fake.opens.next = scope({ access: 'read_only' })

    const answer = await openSchool({ data: { slug: 'trafikkskole-ost' } })

    expect(answer).toEqual({
      ok: true,
      value: {
        displayName: 'Trafikkskole Sør',
        memberName: 'Kari Lærer',
        memberId: scope().memberId,
        role: 'faglig_leder',
        access: 'read_only',
      },
    })
    expect(fake.rememberLastSchool).toHaveBeenCalledWith(
      fake.ownDb,
      expect.objectContaining({ userId }),
    )
    // Its transaction is read only: the school log records nothing (spec 0016, AC-5).
    expect(fake.recordAuditEvent).not.toHaveBeenCalled()
  })

  it('answers paused for a suspended school and remembers nothing', async () => {
    fake.opens.next = { error: 'paused' }

    await expect(
      openSchool({ data: { slug: 'trafikkskole-vest' } }),
    ).resolves.toEqual({ ok: false, error: 'paused' })
    expect(fake.readSchoolName).not.toHaveBeenCalled()
    expect(fake.rememberLastSchool).not.toHaveBeenCalled()
  })

  it('answers not_found for a school the account is not a member of, and remembers nothing', async () => {
    fake.opens.next = { error: 'not_found' }

    await expect(
      openSchool({ data: { slug: 'trafikkskole-ost' } }),
    ).resolves.toEqual({ ok: false, error: 'not_found' })
    expect(fake.rememberLastSchool).not.toHaveBeenCalled()
  })

  it('answers not_found when signed out, without opening any school', async () => {
    signedInUserId = undefined

    await expect(
      openSchool({ data: { slug: 'trafikkskole-sor' } }),
    ).resolves.toEqual({ ok: false, error: 'not_found' })
    expect(fake.withSchool).not.toHaveBeenCalled()
    expect(fake.rememberLastSchool).not.toHaveBeenCalled()
  })

  it('logs a refusal with ids only, never the slug or a name', async () => {
    fake.opens.next = { error: 'paused' }

    await openSchool({ data: { slug: 'trafikkskole-vest' } })

    expect(warn).toHaveBeenCalledOnce()
    expect(JSON.stringify(warn.mock.calls[0])).not.toContain('trafikkskole')
  })

  it('shows an empty name rather than failing when the name cannot be read', async () => {
    fake.readSchoolName.mockResolvedValue(undefined)

    const answer = await openSchool({ data: { slug: 'trafikkskole-sor' } })

    expect(answer.ok && answer.value.displayName).toBe('')
  })

  it('refuses a slug that is not valid before it looks up the session', async () => {
    const resolveSession = vi.fn(async () => signedInAs(userId))
    configureSchoolFns({ db, resolveSession, logger: { warn } })

    await expect(
      openSchool({ data: { slug: 'Ikke gyldig!' } }),
    ).rejects.toThrow()
    expect(resolveSession).not.toHaveBeenCalled()
    expect(fake.withSchool).not.toHaveBeenCalled()
  })
})
