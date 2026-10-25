import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  draftMaxAgeMs,
  encodeDraft,
} from '../../../src/features/drafts/draft.ts'

const now = Date.UTC(2026, 9, 25, 12)

function memoryStorage(): Storage {
  const items = new Map<string, string>()
  return {
    get length() {
      return items.size
    },
    key: (i) => [...items.keys()][i] ?? null,
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => void items.set(k, v),
    removeItem: (k) => void items.delete(k),
    clear: () => items.clear(),
  }
}

// A fresh module per test: `clearDrafts` sets a flag for the rest of the page view.
async function load(store: Storage | 'throws') {
  vi.resetModules()
  vi.stubGlobal('window', {
    get localStorage() {
      if (store === 'throws') throw new Error('SecurityError')
      return store
    },
  })
  return import('../../../src/features/drafts/storage.ts')
}

const draft = (at: number) => encodeDraft({ text: 'x' }, undefined, at)

afterEach(() => {
  vi.unstubAllGlobals()
})

// Spec 0040, AC-4, AC-7, AC-9: the browser side of drafts.
describe('draft storage', () => {
  it('writes, reads and removes one member and form', async () => {
    const store = memoryStorage()
    const s = await load(store)
    s.writeDraft('m1', 'problem', draft(now))
    expect(s.readDraft('m1', 'problem')).toBe(draft(now))
    expect(s.readDraft('m2', 'problem')).toBeNull()
    s.removeDraft('m1', 'problem')
    expect(store.length).toBe(0)
  })

  it('is a no op when storage is refused', async () => {
    const s = await load('throws')
    expect(() => s.writeDraft('m1', 'problem', draft(now))).not.toThrow()
    expect(s.readDraft('m1', 'problem')).toBeNull()
    expect(s.latestDraft('m1', 'plan:2026:', now)).toBeUndefined()
    expect(() => s.pruneDrafts(now)).not.toThrow()
    expect(() => s.clearDrafts()).not.toThrow()
  })

  it('finds the newest fresh draft under a prefix and drops the others', async () => {
    const store = memoryStorage()
    const s = await load(store)
    s.writeDraft('m1', 'plan:2026:line:a', draft(now - 2000))
    s.writeDraft('m1', 'plan:2026:remove:b', draft(now - 1000))
    s.writeDraft('m1', 'plan:2026:lock:new', draft(now - draftMaxAgeMs - 1))
    s.writeDraft('m2', 'plan:2026:line:c', draft(now))
    expect(s.latestDraft('m1', 'plan:2026:', now)).toBe('plan:2026:remove:b')
    s.removeOtherDrafts('m1', 'plan:2026:', 'plan:2026:remove:b')
    expect(s.readDraft('m1', 'plan:2026:remove:b')).not.toBeNull()
    expect(s.readDraft('m1', 'plan:2026:line:a')).toBeNull()
    expect(s.readDraft('m2', 'plan:2026:line:c')).not.toBeNull()
  })

  it('prunes expired and broken drafts of any member, and leaves other keys', async () => {
    const store = memoryStorage()
    store.setItem('theme', 'dark')
    const s = await load(store)
    s.writeDraft('m1', 'a', draft(now))
    s.writeDraft('m2', 'b', draft(now - draftMaxAgeMs - 1))
    s.writeDraft('m2', 'c', '{')
    s.pruneDrafts(now)
    expect(s.readDraft('m1', 'a')).not.toBeNull()
    expect(s.readDraft('m2', 'b')).toBeNull()
    expect(s.readDraft('m2', 'c')).toBeNull()
    expect(store.getItem('theme')).toBe('dark')
  })

  it('clears every draft at sign out and writes none after', async () => {
    const store = memoryStorage()
    store.setItem('theme', 'dark')
    const s = await load(store)
    s.writeDraft('m1', 'a', draft(now))
    s.writeDraft('m2', 'b', draft(now))
    s.clearDrafts()
    s.writeDraft('m1', 'a', draft(now))
    expect(store.length).toBe(1)
    expect(store.getItem('theme')).toBe('dark')
  })
})
