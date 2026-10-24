import { isValidOrgNumber } from '@gront-lys/core/tenancy'
import { describe, expect, it } from 'vitest'
import {
  demoAccounts,
  demoCards,
  demoCases,
  demoClasses,
  demoFollowUps,
  demoMembers,
  demoSchools,
  needsTwoFactor,
} from '../../src/seed/demo-data.ts'

const slugs = new Set(demoSchools.map((s) => s.slug))
const emails = new Set(demoAccounts.map((a) => a.email))
const personOf = (m: (typeof demoMembers)[number]) =>
  m.email ?? `${m.givenName} ${m.familyName}`
const memberAt = (school: string, person: string) =>
  demoMembers.find((m) => m.school === school && personOf(m) === person)

describe('the demo data (spec 0017)', () => {
  it('keeps spec 0012 edge cases as they were (AC-3)', () => {
    expect(
      demoSchools
        .filter((s) => ['vest', 'ost'].some((x) => s.slug.endsWith(x)))
        .map((s) => [s.slug, s.status]),
    ).toEqual([
      ['trafikkskole-vest', 'suspended'],
      ['trafikkskole-ost', 'closed'],
    ])
    expect(memberAt('trafikkskole-sor', 'nils@example.no')).toMatchObject({
      role: 'faglig_leder',
      status: 'invited',
      invitedBy: 'ola@example.no',
    })
    expect(memberAt('trafikkskole-nord', 'kari@example.no')?.status).toBe(
      'deactivated',
    )
    expect(memberAt('trafikkskole-nord', 'Per Hansen')?.status).toBe('no_login')
  })

  it('uses made up @example.no accounts and valid org numbers (AC-1)', () => {
    expect(demoAccounts.every((a) => a.email.endsWith('@example.no'))).toBe(
      true,
    )
    expect(demoSchools.every((s) => isValidOrgNumber(s.orgNumber))).toBe(true)
    expect(new Set(demoSchools.map((s) => s.orgNumber)).size).toBe(
      demoSchools.length,
    )
  })

  it('names only schools and accounts it makes, and an inviter before its invitee', () => {
    for (const [i, m] of demoMembers.entries()) {
      expect(slugs.has(m.school)).toBe(true)
      if (m.email) expect(emails.has(m.email)).toBe(true)
      if (m.invitedBy) {
        const inviter = demoMembers.findIndex(
          (x) => x.school === m.school && x.email === m.invitedBy,
        )
        expect(inviter).toBeGreaterThanOrEqual(0)
        expect(inviter).toBeLessThan(i)
      }
    }
    expect(demoClasses.every((c) => slugs.has(c.school))).toBe(true)
  })

  it('gives every active school but Fjord one active faglig leder (AC-5, AC-6)', () => {
    const leaders = (slug: string) =>
      demoMembers.filter(
        (m) =>
          m.school === slug &&
          m.role === 'faglig_leder' &&
          m.status === 'active',
      ).length
    for (const s of demoSchools) {
      expect(leaders(s.slug)).toBe(
        s.slug === 'trafikkskole-fjord' || s.slug === 'trafikkskole-vest'
          ? 0
          : 1,
      )
    }
  })

  it('puts cards only on teachers and leaders, with the warnings the card shows (AC-8)', () => {
    for (const card of demoCards) {
      const member = memberAt(card.school, card.person)
      expect(member, card.person).toBeDefined()
      expect(member?.role).not.toBe('office')
      expect(card.competences.length).toBeGreaterThan(0)
    }
    const nord = demoCards.filter((c) => c.school === 'trafikkskole-nord')
    // Spec 0023: periods ending this year (yellow), later ones, and a person with no period end
    // at all. None ends before this year: no period ends before 31 December 2026 (tlf § 36).
    expect(demoCards.every((c) => (c.periodEndsYears ?? 0) >= 0)).toBe(true)
    expect(
      nord.filter((c) => c.periodEndsYears === 0).length,
    ).toBeGreaterThanOrEqual(2)
    expect(nord.some((c) => c.periodEndsYears === undefined)).toBe(true)
    expect(
      nord.some(
        (c) =>
          c.periodEndsYears !== undefined &&
          (c.continuingEducation ?? []).some((p) => p.part === 'leader'),
      ),
    ).toBe(true)
    expect(nord.some((c) => c.employmentStatus === 'substitute')).toBe(true)
    expect(nord.some((c) => !c.teachesFirstAid)).toBe(true)
    // Only Per teaches first aid without the instructor competence, so his warning stands out.
    expect(
      demoCards
        .filter(
          (c) =>
            c.teachesFirstAid &&
            !c.competences.some((k) => k.kind === 'first_aid_instructor'),
        )
        .map((c) => c.person),
    ).toEqual(['Per Hansen'])
  })

  it('leaves one Nord class unconfirmed in TEA (AC-7)', () => {
    expect(
      demoClasses.some(
        (c) =>
          c.school === 'trafikkskole-nord' && c.teaConfirmedDays === undefined,
      ),
    ).toBe(true)
  })

  it('has cases reported by active members, filling every inbox group in Nord (AC-9)', () => {
    expect(new Set(demoCases.map((c) => c.key)).size).toBe(demoCases.length)
    for (const c of demoCases) {
      expect(memberAt(c.school, c.reporter)?.status).toBe('active')
    }
    const nord = demoCases.filter((c) => c.school === 'trafikkskole-nord')
    expect(nord).toHaveLength(5)
    expect(
      nord.some((c) => c.finalStep !== 'closed' && (c.dueDays ?? 0) < 0),
    ).toBe(true)
    expect(
      nord.some(
        (c) =>
          c.finalStep === 'reported' &&
          c.dueDays !== undefined &&
          c.dueDays > 0 &&
          c.dueDays <= 7,
      ),
    ).toBe(true)
    expect(nord.some((c) => c.finalStep === 'closed')).toBe(true)
    // A close from handling needs a saved conclusion (spec 0018, AC-11).
    for (const c of demoCases.filter((d) => d.finalStep === 'closed')) {
      expect(c.conclusion, c.key).toBeDefined()
    }
    expect(
      nord.some((c) => c.dueDays === undefined && c.finalStep === 'reported'),
    ).toBe(true)
  })

  it('gives each follow up an active owner and a deadline ahead (spec 0019)', () => {
    expect(new Set(demoFollowUps.map((f) => f.key)).size).toBe(
      demoFollowUps.length,
    )
    for (const f of demoFollowUps) {
      expect(memberAt(f.school, f.owner)?.status, f.key).toBe('active')
      expect(f.dueDays, f.key).toBeGreaterThan(0)
    }
  })

  it('holds admins and active leaders to two factor, no one else (AC-10)', () => {
    expect(
      demoAccounts.filter((a) => needsTwoFactor(a.email)).map((a) => a.email),
    ).toEqual([
      'admin@example.no',
      'drift@example.no',
      'ola@example.no',
      'kari@example.no',
      'silje@example.no',
      'erik@example.no',
    ])
  })
})
