import { describe, expect, it } from 'vitest'
import {
  actionWord,
  badgeWord,
  reasonWords,
} from '../../../src/features/inbox/words'

// Spec 0007, AC-5: the words of an inbox item's badge, reason and button.

const now = new Date('2026-10-03T10:00:00Z')
// 08.12 on 3 October in Oslo.
const today = new Date('2026-10-03T06:12:00Z')
// 23.59 on 2 October in Oslo, 21.59 UTC.
const lateYesterday = new Date('2026-10-02T21:59:00Z')

describe('badgeWord (AC-5)', () => {
  it('says "Forfalt for 1 dag" for one day over', () => {
    expect(badgeWord({ kind: 'overdue', tone: 'danger', days: 1 })).toBe(
      'Forfalt for 1 dag',
    )
  })

  it('says "Forfalt for {n} dager" for more days', () => {
    expect(badgeWord({ kind: 'overdue', tone: 'danger', days: 3 })).toBe(
      'Forfalt for 3 dager',
    )
  })

  it('says "Frist i dag" when the due date is today', () => {
    expect(
      badgeWord({
        kind: 'due',
        tone: 'warning',
        dueOn: '2026-10-03',
        today: true,
        days: 0,
      }),
    ).toBe('Frist i dag')
  })

  it('names the due day when it is later', () => {
    expect(
      badgeWord({
        kind: 'due',
        tone: 'warning',
        dueOn: '2026-10-10',
        today: false,
        days: 7,
      }),
    ).toBe('Frist 10. oktober')
  })

  it('says "Nytt" and "Under behandling" for open cases without a near due date', () => {
    expect(badgeWord({ kind: 'new', tone: 'info' })).toBe('Nytt')
    expect(badgeWord({ kind: 'handling', tone: 'neutral' })).toBe(
      'Under behandling',
    )
  })
})

describe('reasonWords (AC-5)', () => {
  it('tells the owner who reported a new case and that it waits for them', () => {
    expect(
      reasonWords(
        { kind: 'new_mine', reporterName: 'Kari Lærer', at: today },
        now,
        'deviation',
      ),
    ).toBe('Meldt av Kari Lærer i dag kl. 08.12. Venter på din vurdering.')
  })

  it('tells a deputy lead that nobody has taken the case yet', () => {
    expect(
      reasonWords(
        { kind: 'new_unowned', reporterName: 'Kari Lærer', at: today },
        now,
        'deviation',
      ),
    ).toBe('Meldt av Kari Lærer i dag kl. 08.12. Ingen har tatt den ennå.')
  })

  it('leaves out the name when the reporter has none', () => {
    expect(reasonWords({ kind: 'new_mine', at: today }, now, 'deviation')).toBe(
      'Meldt i dag kl. 08.12. Venter på din vurdering.',
    )
    expect(
      reasonWords({ kind: 'new_unowned', at: today }, now, 'deviation'),
    ).toBe('Meldt i dag kl. 08.12. Ingen har tatt den ennå.')
  })

  it('treats an empty reporter name as no name', () => {
    expect(
      reasonWords(
        { kind: 'new_mine', reporterName: '', at: today },
        now,
        'deviation',
      ),
    ).toBe('Meldt i dag kl. 08.12. Venter på din vurdering.')
  })

  it('says since when a case has been under behandling', () => {
    expect(
      reasonWords(
        { kind: 'handling', at: today, step: 'in_progress' },
        now,
        'follow_up',
      ),
    ).toBe('Under behandling siden i dag kl. 08.12.')
  })

  it("names the step's task when the step has one", () => {
    expect(
      reasonWords(
        { kind: 'handling', at: today, step: 'correcting' },
        now,
        'tea_deviation',
      ),
    ).toBe('Rett opplysningen i TSK.')
    expect(
      reasonWords(
        { kind: 'handling', at: today, step: 'handling' },
        now,
        'deviation',
      ),
    ).toBe('Belys saken og skriv konklusjonen.')
  })

  it('reads a report at 23.59 Oslo time as "i går" just after midnight, with the clock in UTC', () => {
    const justAfterMidnight = new Date('2026-10-02T22:01:00Z')
    expect(
      reasonWords(
        { kind: 'new_mine', reporterName: 'Kari Lærer', at: lateYesterday },
        justAfterMidnight,
        'deviation',
      ),
    ).toBe('Meldt av Kari Lærer i går kl. 23.59. Venter på din vurdering.')
  })
})

describe('actionWord (AC-5)', () => {
  it('says "Vurder" for a new case and "Behandle" for one under behandling', () => {
    expect(actionWord('vurder')).toBe('Vurder')
    expect(actionWord('behandle')).toBe('Behandle')
  })
})

describe('"Til kontroll" (spec 0019, AC-8)', () => {
  it('has its own badge, reason and button', () => {
    expect(badgeWord({ kind: 'for_control', tone: 'info' })).toBe(
      'Til kontroll',
    )
    expect(
      reasonWords({ kind: 'for_control', at: today }, now, 'deviation'),
    ).toBe('Sendt til deg for kontroll i dag kl. 08.12.')
    expect(actionWord('kontroller')).toBe('Kontroller')
  })
})

describe('reasonWords per case type (#129)', () => {
  it('says a new follow up was created and waits for its owner to start', () => {
    expect(
      reasonWords(
        { kind: 'new_mine', reporterName: 'Kari Lærer', at: today },
        now,
        'follow_up',
      ),
    ).toBe(
      'Opprettet av Kari Lærer i dag kl. 08.12. Venter på at du starter arbeidet.',
    )
    expect(reasonWords({ kind: 'new_mine', at: today }, now, 'follow_up')).toBe(
      'Opprettet i dag kl. 08.12. Venter på at du starter arbeidet.',
    )
  })

  it('says a TEA deviation waits for the check in TEA, not that it was sent to you', () => {
    expect(
      reasonWords({ kind: 'for_control', at: today }, now, 'tea_deviation'),
    ).toBe('Venter på kontroll i TEA siden i dag kl. 08.12.')
  })
})

describe('meetings in the inbox (spec 0020, AC-12)', () => {
  it('has badges, reasons and buttons for an invitation, a receipt and a planned meeting', () => {
    expect(badgeWord({ kind: 'invited', tone: 'info' })).toBe('Invitert')
    expect(badgeWord({ kind: 'confirm_minutes', tone: 'warning' })).toBe(
      'Ikke bekreftet',
    )
    expect(badgeWord({ kind: 'planned', tone: 'neutral' })).toBe('Planlagt')
    expect(
      reasonWords({ kind: 'invited', dueOn: '2026-10-12' }, now, 'meeting'),
    ).toMatch(/^Du er invitert til møtet 12\. oktober/)
    expect(
      reasonWords({ kind: 'invited', dueOn: undefined }, now, 'meeting'),
    ).toBe('Du er invitert til møtet.')
    expect(
      reasonWords(
        { kind: 'meeting_planned', dueOn: '2026-10-12' },
        now,
        'meeting',
      ),
    ).toMatch(/^Du har planlagt møtet 12\. oktober/)
    expect(
      reasonWords(
        { kind: 'meeting_planned', dueOn: undefined },
        now,
        'meeting',
      ),
    ).toBe('Du har planlagt møtet.')
    expect(
      reasonWords({ kind: 'confirm_minutes', at: today }, now, 'meeting'),
    ).toBe('Bekreft at du har lest referatet.')
    expect(actionWord('apne')).toBe('Åpne')
    expect(actionWord('bekreft')).toBe('Bekreft')
  })
})

describe('a hospitering in the inbox (spec 0026, AC-6)', () => {
  it('words its reasons, badge and button', () => {
    expect(
      reasonWords(
        { kind: 'hospitering_due', dueOn: '2026-10-03' },
        now,
        'hospitering',
      ),
    ).toMatch(/Flytt til gjennomført\.$/)
    expect(
      reasonWords(
        { kind: 'hospitering_planned', dueOn: undefined },
        now,
        'hospitering',
      ),
    ).toBe('Hospitering planlagt.')
    expect(
      reasonWords({ kind: 'write_observation', at: today }, now, 'hospitering'),
    ).toBe('Skriv observasjonen.')
    expect(
      reasonWords({ kind: 'write_reflection', at: today }, now, 'hospitering'),
    ).toBe('Skriv refleksjonen.')
    expect(
      reasonWords({ kind: 'joint_closing', at: today }, now, 'hospitering'),
    ).toBe('Skriv felles avslutning.')
    expect(badgeWord({ kind: 'write', tone: 'warning' })).toBe('Skriv')
    expect(actionWord('skriv')).toBe('Skriv')
  })
})
