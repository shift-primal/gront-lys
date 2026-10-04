import { createHmac, hkdfSync } from 'node:crypto'
import { throttleKeyPrefixes } from '@gront-lys/core/auth'
import { describe, expect, it } from 'vitest'
import {
  inviteThrottleKey,
  normaliseEmail,
  throttleHasher,
} from '../../../src/features/auth/throttle-keys.ts'

const secret = 'a-test-secret-that-is-at-least-32-characters-long'

describe('normaliseEmail', () => {
  it('trims and lowercases, so one person is one email whatever they type (AC-1)', () => {
    expect(normaliseEmail('  Ola.Nordmann@Example.NO \n')).toBe(
      'ola.nordmann@example.no',
    )
  })
})

describe('throttleHasher (spec 0006, value sourcing: throttle keys)', () => {
  const keysFor = throttleHasher(secret)

  it('gives each kind its own rate_limit prefix', () => {
    const keys = keysFor('ola@example.no', '203.0.113.7')

    expect(keys.email_ip.startsWith(throttleKeyPrefixes.email_ip)).toBe(true)
    expect(keys.email.startsWith(throttleKeyPrefixes.email)).toBe(true)
    expect(keys.reset_email.startsWith(throttleKeyPrefixes.reset_email)).toBe(
      true,
    )
  })

  it('never stores the email or the IP in plain text', () => {
    const keys = keysFor('Ola@Example.no', '203.0.113.7')

    for (const key of Object.values(keys)) {
      expect(key.toLowerCase()).not.toContain('ola')
      expect(key.toLowerCase()).not.toContain('example')
      expect(key).not.toContain('203.0.113.7')
    }
  })

  it('counts an email the same with any letter case or spaces around it (AC-3)', () => {
    expect(keysFor('  OLA@example.NO ', '203.0.113.7')).toEqual(
      keysFor('ola@example.no', '203.0.113.7'),
    )
  })

  it('splits the email and IP count by IP, while the email counts stay shared across IPs (AC-3, AC-7)', () => {
    const home = keysFor('ola@example.no', '203.0.113.7')
    const office = keysFor('ola@example.no', '198.51.100.20')

    expect(home.email_ip).not.toBe(office.email_ip)
    expect(home.email).toBe(office.email)
    expect(home.reset_email).toBe(office.reset_email)
  })

  it('puts requests with no IP in one stable bucket, apart from any real IP', () => {
    const none = keysFor('ola@example.no', undefined)

    expect(keysFor('ola@example.no', undefined).email_ip).toBe(none.email_ip)
    expect(none.email_ip).not.toBe(
      keysFor('ola@example.no', '203.0.113.7').email_ip,
    )
  })

  it('keeps different emails apart', () => {
    const ola = keysFor('ola@example.no', '203.0.113.7')
    const kari = keysFor('kari@example.no', '203.0.113.7')

    expect(ola.email_ip).not.toBe(kari.email_ip)
    expect(ola.email).not.toBe(kari.email)
    expect(ola.reset_email).not.toBe(kari.reset_email)
  })

  it('keys the hash with the secret, so nobody can rebuild a key from an email alone', () => {
    const other = throttleHasher(
      'another-secret-that-is-also-32-characters-plus',
    )

    expect(other('ola@example.no', '203.0.113.7')).not.toEqual(
      keysFor('ola@example.no', '203.0.113.7'),
    )
  })

  it('derives the HMAC key from the secret with HKDF (info email-throttle), as the spec sets out', () => {
    const key = Buffer.from(
      hkdfSync('sha256', secret, '', 'email-throttle', 32),
    )
    const hmac = (value: string) =>
      createHmac('sha256', key).update(value).digest('base64url')

    expect(keysFor('Ola@Example.no', '203.0.113.7')).toEqual({
      email_ip: `signin-email-ip:${hmac('ola@example.no:203.0.113.7')}`,
      email: `signin-email:${hmac('ola@example.no')}`,
      reset_email: `reset-email:${hmac('ola@example.no')}`,
    })
  })
})

describe('inviteThrottleKey (spec 0008, AC-10)', () => {
  const keyFor = inviteThrottleKey(secret)

  it('keys an IP with HMAC under its own HKDF info, never holding the IP itself', () => {
    const key = Buffer.from(
      hkdfSync('sha256', secret, '', 'invite-throttle', 32),
    )
    const expected = createHmac('sha256', key)
      .update('203.0.113.7')
      .digest('base64url')

    const made = keyFor('203.0.113.7')

    expect(made).toBe(`${throttleKeyPrefixes.invite_ip}${expected}`)
    expect(made).not.toContain('203.0.113.7')
  })

  it('gives each IP its own key, and an unknown IP one shared key', () => {
    expect(keyFor('203.0.113.7')).not.toBe(keyFor('203.0.113.8'))
    expect(keyFor(undefined)).toBe(keyFor(undefined))
    expect(keyFor(undefined)).toBe(keyFor('unknown'))
  })

  it('differs from the sign in keys and between secrets', () => {
    const other = inviteThrottleKey(
      'another-secret-that-is-also-32-characters-plus',
    )
    expect(other('203.0.113.7')).not.toBe(keyFor('203.0.113.7'))
    expect(keyFor('203.0.113.7').startsWith('invite:')).toBe(true)
  })
})
