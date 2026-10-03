import { browsers, operatingSystems } from '@gront-lys/core/auth'
import { memberRoles } from '@gront-lys/core/tenancy'
import { describe, expect, it } from 'vitest'
import {
  browserName,
  osName,
  roleLabel,
} from '../../../src/features/account/labels.ts'

describe('roleLabel', () => {
  it('names each role in plain bokmål, as /velg-skole shows it (AC-16)', () => {
    expect(roleLabel('faglig_leder')).toBe('Faglig leder')
    expect(roleLabel('deputy_lead')).toBe('Faglig medansvarlig')
    expect(roleLabel('teacher')).toBe('Trafikklærer')
    expect(roleLabel('office')).toBe('Kontor')
  })

  it('never shows a role code, and gives every role its own label', () => {
    const labels = memberRoles.map(roleLabel)

    for (const [i, role] of memberRoles.entries()) {
      expect(labels[i]).not.toBe(role)
      expect(labels[i]?.trim()).not.toBe('')
    }
    expect(new Set(labels).size).toBe(memberRoles.length)
  })
})

describe('browserName and osName (AC-10)', () => {
  it('names every browser the session list can show, each once', () => {
    const labels = browsers.map(browserName)

    for (const label of labels) expect(label.trim()).not.toBe('')
    expect(new Set(labels).size).toBe(browsers.length)
  })

  it('names every operating system the session list can show, each once', () => {
    const labels = operatingSystems.map(osName)

    for (const label of labels) expect(label.trim()).not.toBe('')
    expect(new Set(labels).size).toBe(operatingSystems.length)
  })

  it('says unknown in bokmål rather than "other" when the agent is not recognised', () => {
    expect(browserName('other')).toBe('Ukjent nettleser')
    expect(osName('other')).toBe('ukjent system')
  })

  it('uses the product names people know', () => {
    expect(browserName('samsung')).toBe('Samsung Internet')
    expect(osName('macos')).toBe('macOS')
    expect(osName('ios')).toBe('iOS')
  })
})
