import { describe, expect, it } from 'vitest'
import {
  demoAuthorisations,
  demoCards,
  demoCases,
  demoDeputyAreas,
  demoMembers,
} from '../../src/seed/demo-data.ts'
import {
  storyAvvik,
  storyHospiteringer,
  storyJonasLines,
  storyMeetings,
  storyPlans,
  storySchool,
  storyTea,
  storyTiltak,
} from '../../src/seed/demo-story.ts'

const story = {
  storyAvvik,
  storyTea,
  storyTiltak,
  storyMeetings,
  storyHospiteringer,
  storyPlans,
  storyJonasLines,
}

const nord = demoMembers.filter((m) => m.school === storySchool)
const personOf = (m: (typeof demoMembers)[number]) =>
  m.email ?? `${m.givenName} ${m.familyName}`
const memberOf = (person: string) => nord.find((m) => personOf(m) === person)

// Every value under one of `keys`, anywhere in the story.
function valuesAt(value: unknown, keys: ReadonlySet<string>): unknown[] {
  if (Array.isArray(value)) return value.flatMap((v) => valuesAt(v, keys))
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([k, v]) => [
    ...(keys.has(k) ? (Array.isArray(v) ? v : [v]) : []),
    ...valuesAt(v, keys),
  ])
}

const people = new Set([
  'reporter',
  'owner',
  'teacher',
  'corrector',
  'observed',
  'coObserver',
  'coPresent',
  'suggestedAffected',
  'participants',
  'person',
])

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(strings)
  if (typeof value !== 'object' || value === null) return []
  return Object.values(value).flatMap(strings)
}

describe('the lived in demo year (spec 0039)', () => {
  it('names only members of Nord, and acts only as people who can sign in (AC-4, AC-13)', () => {
    for (const who of valuesAt(story, people)) {
      expect(memberOf(String(who)), String(who)).toBeDefined()
    }
    // Reporters, owners, correctors and the observed write in the app.
    const actors = new Set(['reporter', 'owner', 'corrector', 'observed'])
    for (const who of valuesAt(story, actors)) {
      expect(memberOf(String(who))?.status, String(who)).toBe('active')
    }
  })

  it('never hands a TEA fix to the office (AC-9)', () => {
    for (const tea of storyTea) {
      const corrector = tea.start?.corrector
      if (corrector)
        expect(memberOf(corrector)?.role, tea.key).not.toBe('office')
    }
  })

  it('has unique keys, apart from the spec 0017 cases', () => {
    const keys = [
      ...demoCases.map((c) => c.key),
      ...valuesAt(story, new Set(['key'])).map(String),
    ].filter((k) => k.startsWith('nord-'))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('names students only by a four digit elevnummer, and holds no health words (AC-1, AC-8)', () => {
    for (const tea of storyTea) expect(tea.studentReference).toMatch(/^\d{4}$/)
    const texts = strings(story)
    for (const text of texts) {
      for (const n of text.matchAll(/[Ee]lev(?:en)?\s+(\S+)/g)) {
        expect(n[1], text).not.toMatch(/^[A-ZÆØÅ]/)
      }
      for (const n of text.matchAll(/elev(?:nummer)?\s+(\d+)/gi)) {
        expect(n[1], text).toMatch(/^\d{4}$/)
      }
      expect(text, text).not.toMatch(
        /\b(syk\w*|sykmeld\w*|lege\w*|diagnose\w*|medisin\w*)\b/i,
      )
    }
  })

  it('gives Kristian the MC area and an A and A2 cover to his period end, and Silje no A (AC-5)', () => {
    expect(memberOf('kristian@example.no')?.role).toBe('deputy_lead')
    expect(demoDeputyAreas).toEqual([
      expect.objectContaining({
        school: storySchool,
        person: 'kristian@example.no',
        area: 'mc',
      }),
    ])
    const held = (person: string) =>
      demoAuthorisations
        .filter((a) => a.school === storySchool && a.person === person)
        .map((a) => [a.classCode, a.validDays])
    expect(held('kristian@example.no')).toEqual([
      ['A', 'periodEnd'],
      ['A2', 'periodEnd'],
    ])
    expect(held('silje@example.no').map(([code]) => code)).not.toContain('A')
    expect(
      demoCards.find((c) => c.person === 'kristian@example.no')
        ?.periodEndsYears,
    ).toBe(0)
  })

  it('closes last year with one gap reason, and moves one of this year’s lines (AC-6, AC-7)', () => {
    const [last, now] = storyPlans
    expect(last?.close).toBeDefined()
    expect(last?.lines.filter((l) => l.gapReason)).toHaveLength(1)
    expect(now?.close).toBeUndefined()
    expect(now?.lines.filter((l) => l.change)).toHaveLength(1)
    expect(
      storyJonasLines.every((l) => l.added?.reason.includes('<dato>')),
    ).toBe(true)
  })
})
