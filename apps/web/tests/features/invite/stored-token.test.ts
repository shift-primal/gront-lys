import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  forgetToken,
  takeToken,
} from '../../../src/features/invite/stored-token.ts'

// Spec 0008, AC-10, AC-12: the token is read from the fragment, the fragment leaves the
// address bar at once, and the token waits in this tab's sessionStorage.

const token = 'Tok_en-'.repeat(7).slice(0, 43)

function fakeWindow(url: string, stored: Map<string, string> = new Map()) {
  const location = new URL(url)
  const replaced: string[] = []
  const win = {
    location,
    history: {
      state: { key: 'k' },
      replaceState: (_state: unknown, _title: string, next: string) => {
        replaced.push(next)
        const moved = new URL(next, location)
        location.hash = moved.hash
      },
    },
    sessionStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    },
  }
  return { win, replaced, stored }
}

describe('takeToken and forgetToken', () => {
  const global = globalThis as { window?: unknown }
  let before: unknown

  beforeEach(() => {
    before = global.window
  })

  afterEach(() => {
    global.window = before
  })

  it('takes the token from the fragment, stores it and clears the fragment', () => {
    const fake = fakeWindow(`https://app.no/invitasjon#t=${token}`)
    global.window = fake.win

    expect(takeToken()).toBe(token)
    expect(fake.replaced).toEqual(['/invitasjon'])
    expect(fake.stored.get('gl_invite')).toBe(token)
  })

  it('reads the stored token back when the page opens with no fragment, after sign in', () => {
    const fake = fakeWindow(
      'https://app.no/invitasjon',
      new Map([['gl_invite', token]]),
    )
    global.window = fake.win

    expect(takeToken()).toBe(token)
    expect(fake.replaced).toEqual([])
  })

  it('answers nothing for a missing or malformed token, but still clears the fragment', () => {
    const empty = fakeWindow('https://app.no/invitasjon')
    global.window = empty.win
    expect(takeToken()).toBeUndefined()

    const bad = fakeWindow('https://app.no/invitasjon#t=kort')
    global.window = bad.win
    expect(takeToken()).toBeUndefined()
    expect(bad.replaced).toEqual(['/invitasjon'])
  })

  it('still works for this page view when storage is blocked', () => {
    const fake = fakeWindow(`https://app.no/invitasjon#t=${token}`)
    Object.defineProperty(fake.win, 'sessionStorage', {
      get: () => {
        throw new Error('blocked')
      },
    })
    global.window = fake.win

    expect(takeToken()).toBe(token)
    expect(() => forgetToken()).not.toThrow()
  })

  it('forgets the stored token', () => {
    const fake = fakeWindow(
      'https://app.no/invitasjon',
      new Map([['gl_invite', token]]),
    )
    global.window = fake.win

    forgetToken()

    expect(fake.stored.has('gl_invite')).toBe(false)
  })
})
