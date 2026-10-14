import { describe, expect, it } from 'vitest'
import {
  addClassForm,
  canAddClass,
  canRemoveClass,
  canSetTeaDate,
  normalisePhone,
  removeClassForm,
  reportableChanges,
  type SchoolInfoValues,
  schoolAddressForm,
  schoolContactForm,
  schoolIdentityForm,
} from '../../src/tenancy/school-info.ts'

const base: SchoolInfoValues = {
  legalName: 'Nord AS',
  orgNumber: '923456783',
  visitStreet: 'Storgata 1',
  visitPostcode: '0150',
  visitCity: 'Oslo',
}

describe('schoolIdentityForm (AC-3)', () => {
  it('trims, strips spaces from the org number and stores empty options as undefined', () => {
    const parsed = schoolIdentityForm.parse({
      version: 1,
      displayName: '  Nord  ',
      legalName: '   ',
      orgNumber: '923 456 783',
      approvalReference: '',
    })
    expect(parsed).toEqual({
      version: 1,
      displayName: 'Nord',
      legalName: undefined,
      orgNumber: '923456783',
      approvalReference: undefined,
    })
  })

  it('refuses an empty name and a bad org number', () => {
    expect(
      schoolIdentityForm
        .safeParse({
          version: 1,
          displayName: '',
          orgNumber: '123456789',
        })
        .error?.issues.map((i) => i.path[0]),
    ).toEqual(['displayName', 'orgNumber'])
  })
})

describe('schoolAddressForm (AC-5)', () => {
  it('takes all three parts or none', () => {
    expect(
      schoolAddressForm.safeParse({
        version: 1,
        street: '',
        postcode: '',
        city: '',
      }).success,
    ).toBe(true)
    expect(
      schoolAddressForm.safeParse({
        version: 1,
        street: 'Storgata 1',
        postcode: '0150',
        city: 'Oslo',
      }).success,
    ).toBe(true)
    const partly = schoolAddressForm.safeParse({
      version: 1,
      street: 'Storgata 1',
    })
    expect(partly.error?.issues[0]?.message).toBe('address_incomplete')
    expect(partly.error?.issues[0]?.path).toEqual([])
  })

  it('needs exactly four digits', () => {
    const bad = schoolAddressForm.safeParse({
      version: 1,
      street: 'a',
      postcode: '015',
      city: 'b',
    })
    expect(bad.error?.issues[0]?.path).toEqual(['postcode'])
  })
})

describe('schoolContactForm (AC-6)', () => {
  it('removes spaces from the phone and lower cases the email', () => {
    expect(
      schoolContactForm.parse({
        version: 1,
        name: '',
        phone: '+47 123 45 678',
        email: 'Post@Nord.NO',
      }),
    ).toEqual({
      version: 1,
      name: undefined,
      phone: '+4712345678',
      email: 'post@nord.no',
    })
    expect(normalisePhone(' 1 2 ')).toBe('12')
  })

  it('refuses a short phone and a bad email, but allows both empty', () => {
    expect(
      schoolContactForm.safeParse({ version: 1, phone: '1234', email: 'x' })
        .error?.issues.length,
    ).toBeGreaterThanOrEqual(2)
    expect(
      schoolContactForm.safeParse({ version: 1, phone: '', email: '' }).success,
    ).toBe(true)
  })
})

describe('reportableChanges (AC-8)', () => {
  it('records nothing when nothing changed', () => {
    expect(reportableChanges(base, base)).toEqual([])
  })

  it('gives one kind per changed group', () => {
    expect(
      reportableChanges(base, {
        ...base,
        legalName: 'Sør AS',
        orgNumber: '123456785',
        visitStreet: 'x',
        visitPostcode: '0001',
        visitCity: 'y',
      }),
    ).toEqual([
      'legal_name_changed',
      'org_number_changed',
      'place_of_business_changed',
    ])
  })

  it('sees a cleared place of business', () => {
    expect(
      reportableChanges(base, {
        ...base,
        visitStreet: undefined,
        visitPostcode: undefined,
        visitCity: undefined,
      }),
    ).toEqual(['place_of_business_changed'])
  })
})

describe('class rules (AC-11, AC-12, AC-13)', () => {
  const today = '2026-10-06'

  it('takes only real calendar days', () => {
    const add = (offeredFrom: string) =>
      addClassForm.safeParse({ classCode: 'B', offeredFrom }).success
    expect(add('2028-02-29')).toBe(true)
    expect(add('2026-02-29')).toBe(false)
    expect(add('2026-02-31')).toBe(false)
    expect(add('2026-13-01')).toBe(false)
  })

  it('refuses a start after today', () => {
    expect(canAddClass([], '2026-10-07', today)).toEqual({
      ok: false,
      error: 'in_future',
    })
  })

  it('refuses a start inside an earlier period, allows one from its end', () => {
    const periods = [{ removedOn: '2026-05-01' }]
    expect(canAddClass(periods, '2026-04-30', today)).toEqual({
      ok: false,
      error: 'overlaps_previous',
    })
    expect(canAddClass(periods, '2026-05-01', today).ok).toBe(true)
  })

  it('removes from the start to today', () => {
    const row = { offeredFrom: '2026-01-10' }
    expect(canRemoveClass(row, '2026-01-09', today)).toEqual({
      ok: false,
      error: 'before_start',
    })
    expect(canRemoveClass(row, '2026-10-07', today)).toEqual({
      ok: false,
      error: 'in_future',
    })
    expect(canRemoveClass(row, today, today).ok).toBe(true)
  })

  it('takes no TEA date after today, and clearing it', () => {
    expect(canSetTeaDate('2026-10-07', today).ok).toBe(false)
    expect(canSetTeaDate(undefined, today).ok).toBe(true)
  })

  it('needs a reason to remove', () => {
    expect(
      removeClassForm.safeParse({
        id: '0199a1b2-0000-7000-8000-000000000001',
        version: 1,
        removedOn: today,
        reason: '  ',
      }).success,
    ).toBe(false)
  })
})
