import {
  type AuditSource,
  areaOf,
  auditEventKinds,
  auditSources,
} from '@gront-lys/core/audit'
import { accountEventKinds, signInFailedReasons } from '@gront-lys/core/auth'
import { caseEventKinds } from '@gront-lys/core/cases'
import { platformEventKinds } from '@gront-lys/core/platform'
import { memberEventKinds, schoolEventKinds } from '@gront-lys/core/tenancy'
import { describe, expect, it } from 'vitest'
import { accountEventText } from '../../../src/features/account/event-words'
import {
  actionText,
  actorText,
  auditTime,
  retentionText,
} from '../../../src/features/audit/words'

// What a printout's words name (spec 0036, AC-16): the plan's year, or the case's reference.
const printed = {
  plan_printed: { kind: 'plan', year: 2026 },
  case_printed: {
    kind: 'case',
    type: 'deviation',
    number: 12,
    reference: 'AVV-12',
  },
} as const

const kindsBySource: Readonly<Record<AuditSource, readonly string[]>> = {
  m: memberEventKinds,
  s: schoolEventKinds,
  c: caseEventKinds,
  p: platformEventKinds,
  a: auditEventKinds,
}

// Spec 0016, AC-12: every kind of the five school logs has bokmål words and an area, so a new
// kind fails here until it gets them, and so does every account kind and sign in failure reason.
describe('audit words', () => {
  it('words every kind of every log, and gives every log an area', () => {
    for (const source of auditSources) {
      expect(areaOf(source), source).toBeDefined()
      for (const kind of kindsBySource[source]) {
        const text = actionText({
          source,
          kind,
          fromRole: 'teacher',
          toRole: 'deputy_lead',
          object:
            source === 'a' ? printed[kind as keyof typeof printed] : undefined,
        })
        expect(text, `${source} ${kind}`).not.toBe(
          actionText({ source, kind: 'no_such_kind' }),
        )
        expect(text, `${source} ${kind}`).not.toMatch(/[{}_]/)
      }
    }
  })

  it('words every account kind and every reason a sign in failed', () => {
    const texts = [
      ...accountEventKinds
        .filter((kind) => kind !== 'sign_in_failed')
        .map((kind) => accountEventText({ kind })),
      ...signInFailedReasons.map((reason) =>
        accountEventText({ kind: 'sign_in_failed', reason }),
      ),
    ]
    for (const text of texts) expect(text).not.toMatch(/[{}_]/)
    expect(new Set(texts).size).toBe(texts.length)
    expect(
      accountEventText({ kind: 'sign_in_failed', reason: 'wrong_password' }),
    ).toBe('Mislykket innlogging: feil passord')
  })

  it('words a role change with both roles at the time', () => {
    expect(
      actionText({
        source: 'm',
        kind: 'role_changed',
        fromRole: 'teacher',
        toRole: 'deputy_lead',
      }),
    ).toBe('Endret rolle fra lærer til faglig medansvarlig')
    expect(
      actionText({ source: 'm', kind: 'member_invited', toRole: 'office' }),
    ).toBe('Inviterte som kontor')
  })

  // Spec 0036, AC-16.
  it('words a printout with the plan’s year, the case and its notes', () => {
    expect(
      actionText({
        source: 'a',
        kind: 'plan_printed',
        object: printed.plan_printed,
        withNotes: false,
      }),
    ).toBe('Skrev ut årsplanen for 2026')
    // With its executions (issue 236); a row from before migration 0046 always had them.
    for (const withNotes of [true, undefined]) {
      expect(
        actionText({
          source: 'a',
          kind: 'plan_printed',
          object: printed.plan_printed,
          withNotes,
        }),
      ).toBe('Skrev ut årsplanen for 2026 med gjennomføringer')
    }
    expect(
      actionText({
        source: 'a',
        kind: 'case_printed',
        object: printed.case_printed,
        withNotes: false,
      }),
    ).toBe('Skrev ut AVV-12')
    expect(
      actionText({
        source: 'a',
        kind: 'case_printed',
        object: printed.case_printed,
        withNotes: true,
      }),
    ).toBe('Skrev ut AVV-12 med interne notater')
    expect(actionText({ source: 'a', kind: 'approvals_printed' })).toBe(
      'Skrev ut godkjenningene',
    )
    // Spec 0038, AC-20.
    expect(
      actionText({
        source: 'a',
        kind: 'change_notice_printed',
        object: { kind: 'notice' },
      }),
    ).toBe('Skrev ut endringsmeldingen')
    expect(
      actionText({
        source: 'a',
        kind: 'change_notice_printed',
        object: { kind: 'notice', sentOn: '2026-10-20' },
      }),
    ).toBe('Skrev ut endringsmeldingen sendt 20.10.2026')
  })

  // AC-3.
  it('names the actor with their role, or support, the app, or a deleted user', () => {
    expect(
      actorText({
        kind: 'member',
        name: 'Kari Nordmann',
        role: 'faglig_leder',
      }),
    ).toBe('Kari Nordmann, faglig leder')
    expect(actorText({ kind: 'member' })).toBe('Slettet bruker')
    expect(actorText({ kind: 'support' })).toBe('Grønt Lys (support)')
    expect(actorText({ kind: 'system' })).toBe('Grønt Lys (automatisk)')
  })

  // AC-1: dd.mm.yyyy HH:mm in Europe/Oslo, in winter and in summer time.
  it('shows the time in Europe/Oslo', () => {
    expect(auditTime('2026-01-15T23:30:00.000000Z')).toBe('16.01.2026 00:30')
    expect(auditTime('2026-07-01T08:05:12.123456Z')).toBe('01.07.2026 10:05')
  })

  // AC-10.
  it('says when the oldest change and the oldest read are deleted, or only the rules', () => {
    expect(
      retentionText({
        changes: { oldestDay: '2026-03-01', deletesBy: '2031-03-02' },
        reads: { oldestDay: '2026-04-01', deletesBy: '2027-04-02' },
      }),
    ).toBe(
      'Endringer og utskrifter slettes når de er fem år gamle. Den eldste er fra 01.03.2026 og slettes senest 02.03.2031. Oppføringer om at noen åpnet skolen, loggen eller et lærerkort, slettes når de er ett år gamle. Den eldste er fra 01.04.2026 og slettes senest 02.04.2027. Hendelser i saker følger saken.',
    )
    expect(
      retentionText({
        reads: { oldestDay: '2026-04-01', deletesBy: '2027-04-02' },
      }),
    ).toBe(
      'Endringer og utskrifter slettes når de er fem år gamle. Oppføringer om at noen åpnet skolen, loggen eller et lærerkort, slettes når de er ett år gamle. Den eldste er fra 01.04.2026 og slettes senest 02.04.2027. Hendelser i saker følger saken.',
    )
    expect(retentionText({})).toBe(
      'Endringer og utskrifter slettes når de er fem år gamle. Oppføringer om at noen åpnet skolen, loggen eller et lærerkort, slettes når de er ett år gamle. Hendelser i saker følger saken.',
    )
  })
})
