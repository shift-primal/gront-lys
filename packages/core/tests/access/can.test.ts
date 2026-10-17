import { describe, expect, it } from 'vitest'
import type { AccessActor, MemberActor } from '../../src/access/actor.ts'
import {
  type AccessAction,
  type CaseAction,
  can,
  canChange,
  caseActionKeys,
} from '../../src/access/can.ts'
import type { CaseTarget } from '../../src/access/case.ts'
import { isCaseLeader } from '../../src/access/case.ts'
import {
  type SchoolActionKey,
  schoolActionKeys,
  schoolActions,
} from '../../src/access/school.ts'
import type { DeputyArea, MemberRole } from '../../src/tenancy/values.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const deputyId = '0199a1b2-0000-7000-8000-00000000000d'
const teacherId = '0199a1b2-0000-7000-8000-00000000000b'
const officeId = '0199a1b2-0000-7000-8000-00000000000c'
const otherId = '0199a1b2-0000-7000-8000-00000000000e'

function member(
  role: MemberRole,
  memberId: string,
  extra: Partial<MemberActor> = {},
): MemberActor {
  return {
    kind: 'member',
    memberId,
    role,
    access: 'full',
    deputyAreas: role === 'deputy_lead' ? ['mc'] : [],
    ...extra,
  }
}

const leader = member('faglig_leder', leaderId)
const deputy = member('deputy_lead', deputyId)
const teacher = member('teacher', teacherId)
const office = member('office', officeId)
const system: AccessActor = { kind: 'system' }

function target(extra: Partial<CaseTarget> = {}): CaseTarget {
  return {
    type: 'deviation',
    step: 'reported',
    ownerMemberId: leaderId,
    audience: 'standard',
    area: 'mc',
    people: [{ memberId: teacherId, role: 'reporter' }],
    ...extra,
  }
}

function onCase(
  actor: AccessActor,
  action: CaseAction,
  t: CaseTarget = target(),
) {
  return can(actor, { kind: 'case', target: t, ...action } as AccessAction)
}

describe('school actions (AC-2)', () => {
  const roles: Record<MemberRole, MemberActor> = {
    faglig_leder: leader,
    deputy_lead: deputy,
    teacher,
    office,
  }

  it.each(
    schoolActionKeys.flatMap((key) =>
      Object.entries(roles).map(([role, actor]) => [key, role, actor] as const),
    ),
  )('%s for %s follows the matrix', (key, role, actor) => {
    const rule = schoolActions[key as SchoolActionKey]
    const allowed = (rule.roles as readonly string[]).includes(role)
    expect(can(actor, { kind: 'school', key }).ok).toBe(allowed)
    if (!allowed) {
      expect(can(actor, { kind: 'school', key })).toEqual({
        ok: false,
        error: 'forbidden',
      })
    }
  })

  it('lets a teacher view their own card, never someone else’s', () => {
    const own = { kind: 'school', key: 'teacher.viewCard' } as const
    expect(can(teacher, { ...own, targetMemberId: teacherId }).ok).toBe(true)
    expect(can(teacher, { ...own, targetMemberId: otherId }).ok).toBe(false)
    expect(can(office, { ...own, targetMemberId: officeId }).ok).toBe(false)
  })

  it('lets a teacher or deputy edit their own contact only (spec 0013)', () => {
    const own = { kind: 'school', key: 'teacher.editOwnContact' } as const
    expect(can(teacher, { ...own, targetMemberId: teacherId }).ok).toBe(true)
    expect(can(teacher, { ...own, targetMemberId: otherId }).ok).toBe(false)
    expect(can(office, { ...own, targetMemberId: officeId }).ok).toBe(false)
    expect(can(leader, { ...own, targetMemberId: teacherId }).ok).toBe(false)
  })

  it('lets anyone view their own health certificate', () => {
    const health = { kind: 'school', key: 'teacher.viewHealth' } as const
    expect(can(office, { ...health, targetMemberId: officeId }).ok).toBe(true)
    expect(can(deputy, { ...health, targetMemberId: teacherId }).ok).toBe(false)
  })

  it('refuses writes in a closed school with read_only, reads still pass', () => {
    const closed = member('faglig_leder', leaderId, { access: 'read_only' })
    expect(can(closed, { kind: 'school', key: 'member.invite' })).toEqual({
      ok: false,
      error: 'read_only',
    })
    expect(can(closed, { kind: 'school', key: 'auditLog.read' }).ok).toBe(true)
  })

  it('never runs a school action for the system', () => {
    expect(can(system, { kind: 'school', key: 'case.list' }).ok).toBe(false)
  })
})

describe('who leads a case (AC-6)', () => {
  it('is the faglig leder everywhere', () => {
    expect(isCaseLeader(leader, target({ audience: 'restricted' }))).toBe(true)
  })

  it('is a deputy in their own area, unless the case is restricted', () => {
    expect(isCaseLeader(deputy, target())).toBe(true)
    expect(isCaseLeader(deputy, target({ audience: 'team' }))).toBe(true)
    expect(isCaseLeader(deputy, target({ audience: 'restricted' }))).toBe(false)
    expect(isCaseLeader(deputy, target({ area: 'tractor' }))).toBe(false)
    expect(isCaseLeader(deputy, target({ area: undefined }))).toBe(false)
  })

  it('is nobody for a deputy with no current assignment', () => {
    expect(isCaseLeader(member('deputy_lead', deputyId, {}), target())).toBe(
      true,
    )
    const none = member('deputy_lead', deputyId, { deputyAreas: [] })
    expect(isCaseLeader(none, target())).toBe(false)
  })
})

describe('case actions (AC-7)', () => {
  const owned = target({ ownerMemberId: teacherId })

  it('lets an owner who is a teacher work the case but not reshape it', () => {
    for (const key of [
      'changeStep',
      'changeTitle',
      'changeDue',
      'addPerson',
    ] as const) {
      expect(onCase(teacher, { key }, owned).ok).toBe(true)
    }
    for (const key of [
      'cancel',
      'reopen',
      'changeSeverity',
      'changeCategory',
      'changeOwner',
    ] as const) {
      expect(onCase(teacher, { key }, owned)).toEqual({
        ok: false,
        error: 'forbidden',
      })
    }
    expect(
      onCase(teacher, { key: 'changeClass', toArea: 'mc' }, owned).ok,
    ).toBe(false)
  })

  it('gives someone merely on the case no spine rights', () => {
    expect(onCase(teacher, { key: 'changeStep' }).ok).toBe(false)
    expect(onCase(office, { key: 'changeTitle' }).ok).toBe(false)
  })

  it('gives a deputy leader rights in their area, and only within it for the class', () => {
    expect(onCase(deputy, { key: 'cancel' }).ok).toBe(true)
    expect(onCase(deputy, { key: 'changeOwner' }).ok).toBe(true)
    expect(onCase(deputy, { key: 'changeClass', toArea: 'mc' }).ok).toBe(true)
    expect(onCase(deputy, { key: 'changeClass', toArea: 'am146' }).ok).toBe(
      false,
    )
    expect(onCase(deputy, { key: 'changeClass' }).ok).toBe(false)
    expect(
      onCase(deputy, { key: 'cancel' }, target({ audience: 'restricted' })).ok,
    ).toBe(false)
  })

  it('keeps the category for leaders, like the severity (spec 0018, AC-1)', () => {
    expect(onCase(leader, { key: 'changeCategory' }).ok).toBe(true)
    expect(onCase(deputy, { key: 'changeCategory' }).ok).toBe(true)
    expect(
      onCase(deputy, { key: 'changeCategory' }, target({ area: 'tractor' })).ok,
    ).toBe(false)
    expect(onCase(teacher, { key: 'changeCategory' }).ok).toBe(false)
    expect(
      onCase(teacher, { key: 'changeFields', fields: ['category'] }, owned).ok,
    ).toBe(false)
    expect(
      canChange(teacher, owned, {
        events: [
          {
            kind: 'category_changed',
            actor: { kind: 'member', memberId: teacherId },
            body: { from: 'near_miss', to: 'other' },
          },
        ],
      }),
    ).toEqual({ ok: false, error: 'forbidden' })
  })

  it('lets the faglig leder move the class anywhere, and clear it', () => {
    expect(onCase(leader, { key: 'changeClass' }).ok).toBe(true)
  })

  it('keeps redaction for the faglig leder', () => {
    expect(onCase(leader, { key: 'redact' }).ok).toBe(true)
    expect(onCase(deputy, { key: 'redact' }).ok).toBe(false)
    expect(onCase(system, { key: 'redact' }).ok).toBe(false)
  })

  it('allows changeFields only when every changed field is allowed', () => {
    const fields = { key: 'changeFields' } as const
    expect(
      onCase(teacher, { ...fields, fields: ['title', 'due'] }, owned).ok,
    ).toBe(true)
    expect(
      onCase(teacher, { ...fields, fields: ['title', 'severity'] }, owned).ok,
    ).toBe(false)
    expect(
      onCase(deputy, { ...fields, fields: ['class'], toArea: 'mc' }).ok,
    ).toBe(true)
    expect(onCase(deputy, { ...fields, fields: ['class'] }).ok).toBe(false)
  })

  it('lets the system do everything but redact', () => {
    for (const key of caseActionKeys.filter((k) => k !== 'redact')) {
      expect(
        onCase(system, {
          key,
          toArea: undefined,
          toAudience: 'team',
        } as CaseAction).ok,
      ).toBe(true)
    }
  })

  it('refuses every case write in a closed school with read_only first', () => {
    const closed = member('faglig_leder', leaderId, { access: 'read_only' })
    expect(onCase(closed, { key: 'changeStep' })).toEqual({
      ok: false,
      error: 'read_only',
    })
  })
})

describe('sections, notes and sharing (AC-10, AC-11, AC-12)', () => {
  const withAffected = target({
    people: [
      { memberId: teacherId, role: 'reporter' },
      { memberId: otherId, role: 'affected' },
    ],
  })
  const affected = member('teacher', otherId)

  it('lets the section writers write, and nobody else', () => {
    const save = { key: 'saveSection', section: 'description' } as const
    expect(onCase(teacher, save, withAffected).ok).toBe(true)
    expect(onCase(affected, save, withAffected).ok).toBe(false)
    const entry = { key: 'addEntry', section: 'facts' } as const
    expect(onCase(deputy, entry, withAffected).ok).toBe(true)
    expect(onCase(teacher, entry, withAffected).ok).toBe(false)
  })

  it('leaves an unknown section to core', () => {
    expect(onCase(office, { key: 'saveSection', section: 'nope' }).ok).toBe(
      true,
    )
  })

  it('lets only the notes readers add a note', () => {
    expect(onCase(leader, { key: 'addNote' }).ok).toBe(true)
    expect(onCase(teacher, { key: 'addNote' }).ok).toBe(false)
  })

  it('lets only a leader of the case share', () => {
    const share = { key: 'shareEntry', section: 'facts' } as const
    expect(onCase(deputy, share, withAffected).ok).toBe(true)
    expect(
      onCase(teacher, share, target({ ownerMemberId: teacherId })).ok,
    ).toBe(false)
  })
})

describe('changing the audience (AC-9)', () => {
  const to = (toAudience: 'restricted' | 'standard' | 'team') =>
    ({ key: 'changeAudience', toAudience }) as const

  it('lets the faglig leder set any audience', () => {
    expect(onCase(leader, to('restricted')).ok).toBe(true)
    expect(onCase(leader, to('team')).ok).toBe(true)
  })

  it('lets a deputy leader only widen standard to team', () => {
    expect(onCase(deputy, to('team')).ok).toBe(true)
    expect(onCase(deputy, to('restricted')).ok).toBe(false)
    expect(
      onCase(deputy, to('standard'), target({ audience: 'team' })).ok,
    ).toBe(false)
  })

  it('refuses the owner and everyone else', () => {
    expect(
      onCase(teacher, to('team'), target({ ownerMemberId: teacherId })).ok,
    ).toBe(false)
  })
})

describe('creating a case (AC-8)', () => {
  const create = (
    audience: 'restricted' | 'standard' | 'team',
    area: DeputyArea | undefined = 'mc',
  ) =>
    ({
      kind: 'create',
      type: 'deviation',
      audience,
      area,
      ownerIsDefault: true,
    }) as const

  it('lets every role create a deviation with its default audience', () => {
    for (const actor of [leader, deputy, teacher, office]) {
      expect(can(actor, create('standard')).ok).toBe(true)
    }
  })

  it('lets anyone narrow, and only a leader for the class widen', () => {
    expect(can(teacher, create('restricted')).ok).toBe(true)
    expect(can(teacher, create('team'))).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(can(leader, create('team', 'tractor')).ok).toBe(true)
    expect(can(deputy, create('team')).ok).toBe(true)
    expect(can(deputy, create('team', 'am146')).ok).toBe(false)
  })

  it('lets only a leader name an owner other than the default', () => {
    const named = { ...create('standard'), ownerIsDefault: false }
    expect(can(teacher, named)).toEqual({ ok: false, error: 'forbidden' })
    expect(can(office, named).ok).toBe(false)
    expect(can(deputy, named).ok).toBe(true)
    expect(can(deputy, { ...named, area: 'am146' }).ok).toBe(false)
    expect(can(leader, { ...named, area: undefined }).ok).toBe(true)
  })

  it('refuses a create in a closed school with read_only', () => {
    const closed = member('faglig_leder', leaderId, { access: 'read_only' })
    expect(can(closed, create('standard'))).toEqual({
      ok: false,
      error: 'read_only',
    })
  })
})

describe('canChange: what a change really does (AC-7, AC-12)', () => {
  const owned = target({ ownerMemberId: teacherId })
  const entry = {
    kind: 'entry_added',
    actor: { kind: 'member', memberId: teacherId },
    sectionKey: 'facts',
    body: { content: { text: 'x' } },
  } as const
  const share = {
    kind: 'entry_shared',
    actor: { kind: 'member', memberId: teacherId },
    sectionKey: 'facts',
    body: { entryEventId: leaderId },
  } as const

  it('lets an owner add a fact, but not share it at once', () => {
    expect(canChange(teacher, owned, { events: [entry] }).ok).toBe(true)
    expect(canChange(teacher, owned, { events: [entry, share] })).toEqual({
      ok: false,
      error: 'forbidden',
    })
  })

  it('checks a link event as the link action, which a closed case allows (spec 0019, AC-9)', () => {
    const linked = {
      events: [
        {
          kind: 'link_added',
          actor: { kind: 'member', memberId: teacherId },
          body: { caseId: otherId, kind: 'created_from' },
        },
      ],
    } as const
    const closed = { ...owned, step: 'closed' }
    expect(canChange(teacher, owned, linked).ok).toBe(true)
    expect(canChange(teacher, closed, linked).ok).toBe(true)
    expect(canChange(office, owned, linked)).toEqual({
      ok: false,
      error: 'forbidden',
    })
  })

  it('checks a class move against the new area', () => {
    const moved = {
      events: [
        {
          kind: 'class_changed',
          actor: { kind: 'member', memberId: deputyId },
          body: { from: 'A', to: 'B' },
        },
      ],
    } as const
    expect(canChange(deputy, target(), moved, 'mc').ok).toBe(true)
    expect(canChange(deputy, target(), moved, undefined).ok).toBe(false)
  })
})
