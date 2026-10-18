import { describe, expect, it } from 'vitest'
import {
  meetingFiltersOf,
  meetingFiltersPlain,
  meetingListSearch,
  meetingSearchOf,
  meetingTabWords,
} from '../../../src/features/meetings/list-words'

const memberId = '0199a1b2-0000-7000-8000-00000000000a'

// Spec 0020, AC-14: the URL of "Møter". Every default is left out, a bad value falls back to its
// default, and a status of the other tab goes once the tab changes.
describe('the meeting list URL', () => {
  it('reads the plain list as "Kommende" with no filter', () => {
    expect(meetingFiltersOf({})).toEqual({ tab: 'kommende' })
    expect(meetingListSearch({})).toEqual({
      fane: undefined,
      status: undefined,
      deltaker: undefined,
      category: undefined,
    })
  })

  it('round trips "Tidligere" with its status, a participant and a kind', () => {
    const raw = {
      fane: 'tidligere',
      status: 'closed',
      deltaker: memberId,
      category: 'guidance',
    }
    expect(meetingFiltersOf(raw)).toEqual({
      tab: 'tidligere',
      status: 'closed',
      participant: memberId,
      category: 'guidance',
    })
    expect(meetingListSearch(raw)).toEqual(raw)
  })

  it('drops a bad value and a status of the other tab', () => {
    expect(
      meetingListSearch({
        fane: 'snart',
        status: 'closed',
        deltaker: 'Per',
        category: 'near_miss',
      }),
    ).toEqual({
      fane: undefined,
      status: undefined,
      deltaker: undefined,
      category: undefined,
    })
    expect(
      meetingSearchOf({ tab: 'kommende', status: 'cancelled' }).status,
    ).toBeUndefined()
    expect(meetingListSearch({ deltaker: 'meg' }).deltaker).toBe('meg')
  })

  it('tells a plain tab from a filtered one', () => {
    expect(meetingFiltersPlain({ tab: 'tidligere' })).toBe(true)
    // A status the tab does not have filters nothing.
    expect(meetingFiltersPlain({ tab: 'tidligere', status: 'planned' })).toBe(
      true,
    )
    expect(meetingFiltersPlain({ tab: 'kommende', status: 'held' })).toBe(false)
    expect(meetingFiltersPlain({ tab: 'kommende', participant: 'meg' })).toBe(
      false,
    )
    expect(
      meetingFiltersPlain({ tab: 'kommende', category: 'all_staff' }),
    ).toBe(false)
  })

  it('names both tabs', () => {
    expect(meetingTabWords.kommende()).toBe('Kommende')
    expect(meetingTabWords.tidligere()).toBe('Tidligere')
  })
})
