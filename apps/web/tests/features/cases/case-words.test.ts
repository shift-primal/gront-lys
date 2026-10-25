import { describe, expect, it } from 'vitest'
import type {
  CasePageData,
  TimelineLine,
} from '../../../src/features/cases/actions'
import {
  actorName,
  caseBadgeWord,
  caseErrorText,
  controlMove,
  eventWords,
  leftCase,
  memberName,
  moveLabel,
  movesTo,
  nextStepLine,
  submitLines,
} from '../../../src/features/cases/case-words'

// Spec 0007, AC-9 to AC-11 and AC-14: the words of the case page. Expected strings are the ones
// the spec's timeline table and verify steps name.

const kari = '11111111-1111-4111-8111-111111111111'
const ola = '22222222-2222-4222-8222-222222222222'
const gone = '33333333-3333-4333-8333-333333333333'
const names: CasePageData['names'] = {
  [kari]: 'Kari Lærer',
  [ola]: 'Ola Leder',
}

function line(fields: Partial<TimelineLine> = {}): TimelineLine {
  return {
    id: 'e1',
    at: new Date('2026-10-03T08:00:00Z'),
    kind: 'created',
    actor: { kind: 'member', memberId: kari },
    redacted: false,
    ...fields,
  }
}

function page(fields: Partial<CasePageData> = {}): CasePageData {
  return {
    reference: 'AVV-1',
    caseId: '44444444-4444-4444-8444-444444444444',
    version: 1,
    type: 'deviation',
    title: 'Glemte speilet',
    stage: 'new',
    step: 'reported',
    ownerMemberId: ola,
    events: [],
    entrySections: [],
    people: [],
    seenEventId: undefined,
    olderBeforeEventId: undefined,
    offered: { case: [], moves: [], description: false, sendToControl: false },
    names,
    viewerIsReporter: false,
    links: [],
    canSpawn: false,
    canRedact: false,
    canPrint: false,
    canEscalate: false,
    today: '2026-10-03',
    now: new Date('2026-10-03T10:00:00Z'),
    ...fields,
  }
}

const words = (fields: Partial<TimelineLine>) =>
  eventWords(line(fields), 'deviation', names)

describe('memberName', () => {
  it('names a member the page knows', () => {
    expect(memberName(names, kari)).toBe('Kari Lærer')
  })

  it('reads a member without a name as "Tidligere medlem"', () => {
    expect(memberName(names, gone)).toBe('Tidligere medlem')
    expect(memberName({ [gone]: '' }, gone)).toBe('Tidligere medlem')
  })

  it('reads no member id as "Tidligere medlem"', () => {
    expect(memberName(names, undefined)).toBe('Tidligere medlem')
  })
})

describe('actorName', () => {
  it('names the member who acted', () => {
    expect(actorName({ kind: 'member', memberId: ola }, names)).toBe(
      'Ola Leder',
    )
  })

  it('hides a masked actor as "en kollega" (AC-14)', () => {
    expect(actorName({ kind: 'masked' }, names)).toBe('en kollega')
  })

  it('names the system as Grønt Lys', () => {
    expect(actorName({ kind: 'system' }, names)).toBe('Grønt Lys')
  })
})

describe('eventWords (AC-9, the timeline table)', () => {
  it('words the case lines', () => {
    expect(words({ kind: 'created' })).toBe('Meldte avviket')
    expect(words({ kind: 'section_saved' })).toBe('Oppdaterte beskrivelsen')
    expect(words({ kind: 'closed' })).toBe('Lukket saken')
  })

  it('reads one submit as one line: the sections typed on the form fold into it', () => {
    const at = (ms: number) => new Date(Date.UTC(2026, 9, 25, 8, 0, 0, ms))
    const created = line({ id: 'c', kind: 'created', at: at(0) })
    // Stamped as inserted, a moment after the case.
    const first = line({
      id: 's1',
      kind: 'section_saved',
      sectionKey: 'description',
      at: at(2),
    })
    const second = line({
      id: 's2',
      kind: 'section_saved',
      sectionKey: 'parties',
      at: at(3),
    })
    const moved = line({ id: 'm', kind: 'step_changed', at: at(400) })
    const edit = line({ id: 's3', kind: 'section_saved', at: at(500) })
    const split = submitLines([edit, moved, second, first, created])
    expect(split.lines.map((l) => l.id)).toEqual(['s3', 'm', 'c'])
    expect(split.firstWrites.map((l) => l.id)).toEqual(['s2', 's1'])
  })

  it('keeps a later edit, or one by someone else, as its own line', () => {
    const at = (s: number) => new Date(Date.UTC(2026, 9, 25, 8, 0, s))
    const created = line({ id: 'c', kind: 'created', at: at(0) })
    const other = line({
      id: 'o',
      kind: 'section_saved',
      at: at(1),
      actor: { kind: 'system' },
    })
    expect(submitLines([other, created]).firstWrites).toEqual([])
    const late = line({ id: 'l', kind: 'section_saved', at: at(30) })
    expect(submitLines([late, created]).firstWrites).toEqual([])
    // A quick edit of the section written with the report is a second line of it.
    const ms = (n: number) => new Date(created.at.getTime() + n)
    const written = line({
      id: 'w',
      kind: 'section_saved',
      sectionKey: 'description',
      at: ms(1),
    })
    const quick = line({
      id: 'q',
      kind: 'section_saved',
      sectionKey: 'description',
      at: ms(600),
    })
    expect(
      submitLines([quick, written, created]).lines.map((l) => l.id),
    ).toEqual(['q', 'c'])
  })

  it('says a follow up was created, not reported (spec 0019)', () => {
    expect(eventWords(line({ kind: 'created' }), 'follow_up', names)).toBe(
      'Opprettet tiltaket',
    )
  })

  it('names the step a case moved to (AC-10)', () => {
    expect(words({ kind: 'step_changed', to: 'handling' })).toBe(
      'Flyttet saken til Under behandling',
    )
  })

  it('carries the reason of a cancel and a reopen (AC-11)', () => {
    expect(words({ kind: 'cancelled', reason: 'Meldt to ganger' })).toBe(
      'Avbrøt saken: Meldt to ganger',
    )
    expect(words({ kind: 'reopened', reason: 'Ny info' })).toBe(
      'Åpnet saken igjen: Ny info',
    )
  })

  it('words a cancelled meeting as "Avlyste møtet" (spec 0020, AC-7)', () => {
    expect(
      eventWords(
        line({ kind: 'cancelled', reason: 'Sykdom i ledelsen' }),
        'meeting',
        names,
      ),
    ).toBe('Avlyste møtet: Sykdom i ledelsen')
    expect(
      nextStepLine(
        page({
          type: 'meeting',
          reference: 'MØT-1',
          stage: 'cancelled',
          step: 'cancelled',
        }),
      ),
    ).toBe('Møtet er avlyst.')
  })

  it('shows the text of a note (AC-10)', () => {
    expect(words({ kind: 'note_added', text: 'Snakket med eleven' })).toBe(
      'Notat: Snakket med eleven',
    )
  })

  it('words a severity change from none to a level (AC-12)', () => {
    expect(words({ kind: 'severity_changed', to: 'high' })).toBe(
      'Endret alvorlighet fra Ikke satt til Høy',
    )
    expect(
      words({ kind: 'severity_changed', from: 'low', to: 'critical' }),
    ).toBe('Endret alvorlighet fra Lav til Kritisk')
  })

  it('words a category change, from none on an older case (spec 0018, AC-1)', () => {
    expect(
      words({ kind: 'category_changed', from: 'near_miss', to: 'equipment' }),
    ).toBe('Endret hva slags fra Nestenulykke til Annet utstyr i stykker')
    expect(words({ kind: 'category_changed', to: 'other' })).toBe(
      'Endret hva slags fra Ikke satt til Annet',
    )
  })

  it('reads a severity value it does not know as "Ikke satt"', () => {
    expect(
      words({ kind: 'severity_changed', from: 'enorm', to: 'medium' }),
    ).toBe('Endret alvorlighet fra Ikke satt til Middels')
  })

  it('names the new owner, or a former member (AC-12)', () => {
    expect(words({ kind: 'owner_changed', to: ola })).toBe(
      'Ga saken til Ola Leder',
    )
    expect(words({ kind: 'owner_changed', to: gone })).toBe(
      'Ga saken til Tidligere medlem',
    )
  })

  it('words a first due date and a moved one with its reason (AC-12)', () => {
    expect(words({ kind: 'due_set', to: '2026-10-10' })).toBe(
      'Satte frist 10. oktober',
    )
    expect(
      words({
        kind: 'due_changed',
        from: '2026-10-10',
        to: '2026-10-17',
        reason: 'Venter på svar',
      }),
    ).toBe('Flyttet fristen fra 10. oktober til 17. oktober: Venter på svar')
  })

  it('reads a cleared due date as "Ingen frist" (AC-12)', () => {
    expect(
      words({
        kind: 'due_changed',
        from: '2026-10-10',
        reason: 'Ikke aktuelt',
      }),
    ).toBe('Flyttet fristen fra 10. oktober til Ingen frist: Ikke aktuelt')
  })

  // Issue 237: "Fristen ble fjernet" read as tampering on a signed printout.
  it('says why a derived due date ended, with the date it was', () => {
    const ended = (fields: Partial<TimelineLine>) =>
      eventWords(
        line({
          kind: 'due_changed',
          from: '2026-10-05',
          derived: true,
          ...fields,
        }),
        'tea_deviation',
        names,
      )
    expect(ended({ ended: 'corrected' })).toBe(
      'Rettingen er registrert i TSK. Fristen var 5. oktober.',
    )
    expect(ended({ ended: 'reported' })).toBe(
      'Opplæringen er meldt inn i TSK, så saken har ingen frist lenger. Fristen var 5. oktober.',
    )
    expect(ended({})).toBe(
      'Fristen 5. oktober er avsluttet. Beregnet fra opplæringsdatoen.',
    )
  })

  it('reads every other kind as "Endret saken" (AC-15)', () => {
    for (const kind of [
      'title_changed',
      'class_changed',
      'audience_changed',
    ] as const) {
      expect(words({ kind }), kind).toBe('Endret saken')
    }
    // An entry of a section with no words of its own.
    expect(words({ kind: 'entry_added', sectionKey: 'nowhere' })).toBe(
      'Endret saken',
    )
  })

  it('words entries, shares, saved sections and people by section and role (spec 0018)', () => {
    expect(words({ kind: 'entry_added', sectionKey: 'facts' })).toBe(
      'La til et faktum',
    )
    expect(words({ kind: 'entry_added', sectionKey: 'statements' })).toBe(
      'La til en uttalelse',
    )
    expect(words({ kind: 'entry_shared', sectionKey: 'facts' })).toBe(
      'Delte en linje med berørt lærer',
    )
    expect(words({ kind: 'entry_unshared', sectionKey: 'statements' })).toBe(
      'Sluttet å dele en linje med berørt lærer',
    )
    expect(words({ kind: 'section_saved', sectionKey: 'description' })).toBe(
      'Oppdaterte beskrivelsen',
    )
    expect(words({ kind: 'section_saved', sectionKey: 'conclusion' })).toBe(
      'Oppdaterte konklusjonen',
    )
    expect(
      words({ kind: 'person_added', memberId: kari, role: 'affected' }),
    ).toBe('La til Kari Lærer som berørt lærer')
    expect(
      words({ kind: 'person_removed', memberId: kari, role: 'affected' }),
    ).toBe('Fjernet Kari Lærer som berørt lærer')
    expect(
      words({ kind: 'person_added', memberId: gone, role: 'reporter' }),
    ).toBe('Meldt av Tidligere medlem')
  })

  it('reads a redacted line as "Innhold fjernet", whatever its kind (AC-9)', () => {
    expect(
      words({ kind: 'note_added', text: 'Elevens navn', redacted: true }),
    ).toBe('Innhold fjernet')
    expect(
      words({ kind: 'cancelled', reason: 'Elevens navn', redacted: true }),
    ).toBe('Innhold fjernet')
  })
})

describe('a TEA deviation’s words (spec 0021)', () => {
  it('counts the four day chip in days, and words a backfill in place of red (AC-5)', () => {
    const due = (days: number) =>
      ({
        kind: 'due',
        tone: 'warning',
        dueOn: '2026-10-05',
        today: days === 0,
        days,
      }) as const
    const tea = (b: Parameters<typeof caseBadgeWord>[0]) =>
      caseBadgeWord(b, 'tea_deviation')
    expect(tea(due(3))).toBe('3 dager igjen')
    expect(tea(due(1))).toBe('1 dag igjen')
    expect(tea(due(0))).toBe('Frist i dag')
    const overdue = { kind: 'overdue', tone: 'danger', days: 2 } as const
    expect(tea(overdue)).toBe('2 dager over fristen')
    expect(tea({ ...overdue, days: 1 })).toBe('1 dag over fristen')
    // Core's backfill badge, neutral, in place of the red one.
    expect(tea({ kind: 'backfill', tone: 'neutral' })).toBe('Etterregistrering')
    expect(caseBadgeWord({ kind: 'backfill', tone: 'neutral' })).toBe(
      'Etterregistrering',
    )
    expect(tea({ kind: 'cancelled', tone: 'neutral' })).toBe('Avbrutt')
  })

  it('says a derived due date comes from the training date, with no reason (AC-5)', () => {
    expect(
      eventWords(
        line({ kind: 'due_set', to: '2026-10-05', derived: true }),
        'tea_deviation',
        names,
      ),
    ).toBe('Satte frist 5. oktober. Beregnet fra opplæringsdatoen.')
    expect(
      eventWords(
        line({ kind: 'due_changed', from: '2026-10-05', derived: true }),
        'tea_deviation',
        names,
      ),
    ).not.toContain('Begrunnelse')
  })

  it('hides a reason the viewer may not read (AC-13)', () => {
    expect(
      eventWords(
        line({ kind: 'cancelled', reasonHidden: true }),
        'tea_deviation',
        names,
      ),
    ).toContain('Begrunnelse skjult')
    expect(
      eventWords(
        line({ kind: 'step_changed', to: 'investigating', reasonHidden: true }),
        'tea_deviation',
        names,
      ),
    ).toContain('Begrunnelse skjult')
  })

  it('says a refused save lost the case, not a bare "Prøv igjen" (#129)', () => {
    expect(caseErrorText('not_found')).toBe(
      'Du har ikke lenger tilgang til saken. Last inn siden på nytt.',
    )
  })

  it('words a class the TEA report refused, and reads an unknown code as "try again" (#164)', () => {
    expect(caseErrorText('invalid_class')).toBe('Velg en av klassene i listen.')
    expect(caseErrorText('toString')).toBe('Kunne ikke lagre. Prøv igjen.')
    expect(caseErrorText('no_such_code')).toBe('Kunne ikke lagre. Prøv igjen.')
  })

  it('words the new refusals (AC-14)', () => {
    expect(caseErrorText('student_reference_invalid')).toBe(
      'Skriv elevnummeret, bare tall',
    )
    expect(caseErrorText('date_before_training')).toBe(
      'Datoen kan ikke være før opplæringen',
    )
    expect(caseErrorText('tsk_date_not_allowed')).toBe(
      'Opplæringen er ikke meldt inn, så den har ingen innmeldingsdato',
    )
    expect(caseErrorText('section_closed')).toBe(
      'Dette steget er ferdig. Send saken tilbake for å endre det.',
    )
    expect(caseErrorText('triage_not_tea')).toBe(
      'Meldingen er vurdert som ikke en TEA-feil. Avbryt saken med en begrunnelse.',
    )
    expect(caseErrorText('verification_failed')).toBe(
      'Kontrollen viser at det fortsatt er feil. Send saken tilbake til retting.',
    )
  })
})

describe('caseBadgeWord', () => {
  it('says "Lukket" and "Avbrutt" for a finished case (AC-6, AC-11)', () => {
    expect(caseBadgeWord({ kind: 'closed', tone: 'ok' })).toBe('Lukket')
    expect(caseBadgeWord({ kind: 'cancelled', tone: 'neutral' })).toBe(
      'Avbrutt',
    )
  })

  it('uses the inbox words for an open case', () => {
    expect(caseBadgeWord({ kind: 'new', tone: 'info' })).toBe('Nytt')
    expect(caseBadgeWord({ kind: 'overdue', tone: 'danger', days: 2 })).toBe(
      'Forfalt for 2 dager',
    )
  })
})

describe('nextStepLine', () => {
  it('tells the faglig leder a new case waits for them (AC-9)', () => {
    expect(
      nextStepLine(
        page({
          offered: {
            case: [],
            moves: [
              { to: 'handling', stage: 'in_progress', needsReason: false },
              { to: 'closed', stage: 'closed', needsReason: true },
            ],
            description: false,
            sendToControl: false,
          },
        }),
      ),
    ).toBe('Venter på din vurdering.')
  })

  it('tells the reporter the faglig leder follows it up, when they may not move it (AC-14)', () => {
    expect(nextStepLine(page())).toBe(
      'Saken er meldt, og faglig leder følger den opp.',
    )
  })

  it('words a case under behandling, closed and cancelled', () => {
    expect(nextStepLine(page({ stage: 'in_progress', step: 'handling' }))).toBe(
      'Saken er under behandling.',
    )
    expect(nextStepLine(page({ stage: 'closed', step: 'closed' }))).toBe(
      'Saken er lukket.',
    )
    expect(nextStepLine(page({ stage: 'cancelled', step: 'cancelled' }))).toBe(
      'Saken er avbrutt.',
    )
  })
})

describe('moveLabel and movesTo (AC-10)', () => {
  const start = {
    to: 'handling',
    stage: 'in_progress',
    needsReason: false,
  } as const
  const close = { to: 'closed', stage: 'closed', needsReason: false } as const

  it('says "Start behandling" for the move into handling', () => {
    expect(moveLabel(page(), start)).toBe('Start behandling')
    expect(movesTo(start)).toBe('other')
  })

  it('says "Lukk uten behandling" to close a new case', () => {
    expect(moveLabel(page(), { ...close, needsReason: true })).toBe(
      'Lukk uten behandling',
    )
    expect(movesTo(close)).toBe('closed')
  })

  it('says "Lukk saken" to close a case under behandling, also while its conclusion is missing (spec 0018, AC-11)', () => {
    const handling = page({ stage: 'in_progress', step: 'handling' })
    expect(moveLabel(handling, close)).toBe('Lukk saken')
    expect(
      moveLabel(handling, { ...close, missingSection: 'conclusion' }),
    ).toBe('Lukk saken')
    expect(movesTo(close)).toBe('closed')
  })

  it('words a move by its stage, never by reading the registry', () => {
    expect(
      moveLabel(page(), { to: 'nowhere', stage: 'new', needsReason: false }),
    ).toBe('Endret saken')
    expect(movesTo({ to: 'nowhere', stage: 'new', needsReason: false })).toBe(
      'other',
    )
  })
})

describe('caseErrorText', () => {
  it('words each refusal a case write can give', () => {
    expect(caseErrorText('stale')).toBe(
      'Noen andre har endret saken mens du skrev.',
    )
    expect(caseErrorText('forbidden')).toBe(
      'Du har ikke lov til å gjøre dette med saken.',
    )
    expect(caseErrorText('owner_not_active')).toBe(
      'Personen er ikke lenger aktiv i skolen. Velg en annen.',
    )
    expect(caseErrorText('reason_required')).toBe(
      'Skriv hvorfor fristen flyttes.',
    )
    expect(caseErrorText('section_required')).toBe(
      'Noe må skrives i saken før den kan gå videre. Last siden på nytt for å se hva.',
    )
    expect(caseErrorText('read_only')).toBe(
      'Skolen er bare åpen for lesing nå.',
    )
    expect(caseErrorText('invalid_category')).toBe(
      'Velg en av typene i listen.',
    )
    expect(caseErrorText('date_in_future')).toBe(
      'Datoen kan ikke være frem i tid.',
    )
    expect(caseErrorText('member_not_found')).toBe(
      'Personen er ikke lenger aktiv i skolen. Velg en annen.',
    )
  })

  it('tells you a frozen case or a move that no longer fits has moved on', () => {
    const movedOn = 'Saken er allerede flyttet videre. Last siden på nytt.'
    expect(caseErrorText('case_frozen')).toBe(movedOn)
    expect(caseErrorText('invalid_transition')).toBe(movedOn)
  })

  it('asks you to try again for anything unexpected, never showing the code', () => {
    expect(caseErrorText('id_conflict')).toBe('Kunne ikke lagre. Prøv igjen.')
    expect(caseErrorText('')).toBe('Kunne ikke lagre. Prøv igjen.')
  })
})

describe('control words (spec 0019, AC-6)', () => {
  const back = {
    to: 'in_progress',
    stage: 'in_progress',
    needsReason: true,
  } as const
  const close = { to: 'closed', stage: 'closed', needsReason: false } as const
  const inControl = page({
    type: 'follow_up',
    reference: 'TIL-1',
    stage: 'in_progress',
    step: 'for_control',
  })

  it('names the two moves out of control "Godkjenn og lukk" and "Send tilbake"', () => {
    expect(controlMove(inControl, close)).toBe('approve')
    expect(controlMove(inControl, back)).toBe('send_back')
    expect(moveLabel(inControl, close)).toBe('Godkjenn og lukk')
    expect(moveLabel(inControl, back)).toBe('Send tilbake')
    // Closing straight from work stays "Lukk saken" (AC-7).
    const working = { ...inControl, step: 'in_progress' }
    expect(controlMove(working, close)).toBeUndefined()
    expect(moveLabel(working, close)).toBe('Lukk saken')
  })

  it('reads a repeated move out of control that answers not_found as having left the case', () => {
    expect(leftCase(inControl, close, 'not_found')).toBe(true)
    expect(leftCase(inControl, back, 'not_found')).toBe(true)
    // Any other refusal, and a not_found on any other move, stays a refusal.
    expect(leftCase(inControl, close, 'stale')).toBe(false)
    expect(
      leftCase({ ...inControl, step: 'in_progress' }, close, 'not_found'),
    ).toBe(false)
    expect(leftCase(page({ step: 'in_progress' }), close, 'not_found')).toBe(
      false,
    )
  })

  it('tells the movers what to do and everyone else that it waits for the controller', () => {
    expect(
      nextStepLine({
        ...inControl,
        offered: { ...inControl.offered, moves: [back, close] },
      }),
    ).toBe(
      'Tiltaket er sendt til kontroll. Godkjenn og lukk det, eller send det tilbake med det som må gjøres.',
    )
    expect(nextStepLine(inControl)).toBe(
      'Tiltaket er sendt til kontroll og venter på kontrolløren.',
    )
  })

  it('words the controller on the timeline and the owner refusal', () => {
    expect(
      eventWords(
        line({ kind: 'person_added', memberId: kari, role: 'controller' }),
        'follow_up',
        names,
      ),
    ).toBe('Satte Kari Lærer som kontrollør')
    expect(
      eventWords(
        line({ kind: 'person_removed', memberId: kari, role: 'controller' }),
        'follow_up',
        names,
      ),
    ).toBe('Kari Lærer er ikke lenger kontrollør')
    expect(
      eventWords(
        line({
          kind: 'step_changed',
          from: 'for_control',
          to: 'in_progress',
          reason: 'Legg ved referatet',
        }),
        'follow_up',
        names,
      ),
    ).toBe('Sendte tiltaket tilbake: Legg ved referatet')
    expect(
      eventWords(
        line({ kind: 'closed', from: 'for_control', to: 'closed' }),
        'follow_up',
        names,
      ),
    ).toBe('Godkjente og lukket tiltaket')
    expect(
      eventWords(
        line({ kind: 'closed', from: 'in_progress', to: 'closed' }),
        'follow_up',
        names,
      ),
    ).toBe('Lukket saken')
    expect(caseErrorText('controller_is_owner')).toBe(
      'Den ansvarlige kan ikke kontrollere sitt eget tiltak.',
    )
  })
})

// Spec 0019, AC-9: a link line names the other case as "Koblede saker" does.
describe('link lines', () => {
  it('words the follow up made from a deviation on both cases', () => {
    expect(
      eventWords(
        line({
          kind: 'link_added',
          link: {
            reference: 'TIL-3',
            direction: 'incoming',
            kind: 'created_from',
            type: 'follow_up',
          },
        }),
        'deviation',
        names,
      ),
    ).toBe('Tiltak TIL-3 laget herfra')
    expect(
      eventWords(
        line({
          kind: 'link_added',
          link: {
            reference: 'AVV-2',
            direction: 'outgoing',
            kind: 'created_from',
            type: 'deviation',
          },
        }),
        'follow_up',
        names,
      ),
    ).toBe('Laget fra AVV-2')
  })

  // Spec 0020, AC-13: a meeting made from a deviation names itself as a meeting there.
  it('words the meeting made from a deviation by its own type', () => {
    expect(
      eventWords(
        line({
          kind: 'link_added',
          link: {
            reference: 'MØT-1',
            direction: 'incoming',
            kind: 'created_from',
            type: 'meeting',
          },
        }),
        'deviation',
        names,
      ),
    ).toBe('Møte MØT-1 laget herfra')
  })

  it('falls back when the other case is not on the page', () => {
    expect(eventWords(line({ kind: 'link_added' }), 'deviation', names)).toBe(
      eventWords(line({ kind: 'title_changed' }), 'deviation', names),
    )
  })

  it('words a refused spawn', () => {
    expect(caseErrorText('cannot_spawn')).toBe(
      'Det kan ikke lages tiltak fra denne saken.',
    )
  })
})

describe('meeting words (spec 0020, AC-1, AC-14)', () => {
  it('words a meeting badge by its date: today, soon, "Referat mangler" once past, never "Forfalt"', () => {
    expect(
      caseBadgeWord(
        {
          kind: 'due',
          tone: 'warning',
          dueOn: '2026-10-03',
          today: true,
          days: 0,
        },
        'meeting',
      ),
    ).toBe('Møte i dag')
    expect(
      caseBadgeWord(
        {
          kind: 'due',
          tone: 'warning',
          dueOn: '2026-10-05',
          today: false,
          days: 2,
        },
        'meeting',
      ),
    ).toMatch(/^Møte 5\. oktober/)
    expect(
      caseBadgeWord({ kind: 'overdue', tone: 'danger', days: 2 }, 'meeting'),
    ).toBe('Referat mangler')
  })

  it('names a meeting by its step: Planlagt, Gjennomført, Avlyst, Lukket', () => {
    expect(caseBadgeWord({ kind: 'new', tone: 'info' }, 'meeting')).toBe(
      'Planlagt',
    )
    expect(
      caseBadgeWord({ kind: 'handling', tone: 'neutral' }, 'meeting'),
    ).toBe('Gjennomført, referat skrives')
    expect(
      caseBadgeWord({ kind: 'cancelled', tone: 'neutral' }, 'meeting'),
    ).toBe('Avlyst')
    expect(caseBadgeWord({ kind: 'closed', tone: 'ok' }, 'meeting')).toBe(
      'Lukket',
    )
  })

  it('tells the organiser to mark the meeting held, and anyone else who follows it up', () => {
    const planned = page({
      type: 'meeting',
      reference: 'MØT-1',
      step: 'planned',
    })
    expect(
      nextStepLine({
        ...planned,
        offered: {
          case: [],
          moves: [{ to: 'held', stage: 'in_progress', needsReason: false }],
          description: false,
          sendToControl: false,
        },
      }),
    ).toBe('Møtet er planlagt. Marker det som gjennomført når det er holdt.')
    expect(nextStepLine(planned)).toBe(
      'Møtet er planlagt, og den som organiserer det følger det opp.',
    )
    expect(
      nextStepLine(
        page({ type: 'meeting', stage: 'in_progress', step: 'held' }),
      ),
    ).toBe('Møtet er holdt, og referatet skrives.')
  })

  it('words a meeting with no participant', () => {
    expect(caseErrorText('participant_required')).toBe(
      'Velg minst én deltaker.',
    )
  })
})

describe('caseErrorText for a meeting (spec 0020, AC-2, AC-7 to AC-10)', () => {
  it('words the date, decision and owner refusals', () => {
    expect(caseErrorText('meeting_in_future')).toBe('Møtet er ikke holdt ennå.')
    expect(caseErrorText('invalid_source')).toBe(
      'Vedtaket kan ikke få et nytt tiltak.',
    )
    expect(caseErrorText('owner_category_mismatch')).toBe(
      'Ta over som ansvarlig før du endrer hva slags møte det er.',
    )
    // A refused move knows no count, so it names none.
    expect(caseErrorText('decisions_open')).toBe(
      'Opprett tiltak for vedtakene som trenger det før møtet lukkes.',
    )
    expect(caseErrorText('owner_category_mismatch_owner')).toBe(
      'Denne personen kan ikke være ansvarlig for denne typen møte.',
    )
    expect(caseErrorText('field_not_allowed')).toBe(
      'Dette kan ikke endres her.',
    )
  })
})

describe('read receipt words (spec 0020, AC-11, AC-12)', () => {
  it('words a receipt on the timeline with the version read', () => {
    expect(
      eventWords(line({ kind: 'minutes_read', version: 2 }), 'meeting', names),
    ).toBe('Bekreftet at referatet er lest (versjon 2).')
    expect(eventWords(line({ kind: 'minutes_read' }), 'meeting', names)).toBe(
      'Bekreftet at referatet er lest.',
    )
  })

  it('words the inbox badges a meeting may carry', () => {
    expect(caseBadgeWord({ kind: 'planned', tone: 'neutral' }, 'meeting')).toBe(
      'Planlagt',
    )
    expect(caseBadgeWord({ kind: 'invited', tone: 'info' }, 'meeting')).toBe(
      'Invitert',
    )
    expect(
      caseBadgeWord({ kind: 'confirm_minutes', tone: 'warning' }, 'meeting'),
    ).toBe('Ikke bekreftet')
  })
})

describe('nextStepLine on a TEA deviation', () => {
  const moves = {
    case: [],
    moves: [
      {
        to: 'verifying',
        stage: 'in_progress',
        needsReason: false,
        missingSection: 'correction',
      },
    ],
    description: false,
    sendToControl: false,
  } as const

  it('says what the step asks of the one who moves it', () => {
    expect(
      nextStepLine(
        page({
          type: 'tea_deviation',
          stage: 'in_progress',
          step: 'correcting',
          offered: moves,
        }),
      ),
    ).toBe(
      'Rett opplysningen i TSK, og skriv under Retting i TSK hva som ble rettet og når.',
    )
  })

  it('names the next move once the step is written', () => {
    expect(
      nextStepLine(
        page({
          type: 'tea_deviation',
          stage: 'in_progress',
          step: 'correcting',
          offered: {
            ...moves,
            moves: [
              { to: 'verifying', stage: 'in_progress', needsReason: false },
            ],
          },
        }),
      ),
    ).toBe('Lagret. Neste steg: «Send til faglig leder».')
  })

  // "Meldt" and "Til faglig leder" ask for no section, so "Lagret" never shows there (spec 0035).
  it('says who fixes it at reported, and what is left at verifying', () => {
    expect(
      nextStepLine(
        page({
          type: 'tea_deviation',
          stage: 'new',
          step: 'reported',
          offered: {
            ...moves,
            moves: [
              { to: 'correcting', stage: 'in_progress', needsReason: false },
            ],
          },
        }),
      ),
    ).toMatch(/^Velg hvem som retter i TSK/)
    expect(
      nextStepLine(
        page({
          type: 'tea_deviation',
          stage: 'in_progress',
          step: 'verifying',
          offered: {
            ...moves,
            moves: [{ to: 'closed', stage: 'closed', needsReason: false }],
          },
        }),
      ),
    ).toMatch(/^Se over rettingen, og lukk saken\./)
  })

  it('keeps the plain line for someone who cannot move it', () => {
    expect(
      nextStepLine(
        page({
          type: 'tea_deviation',
          stage: 'in_progress',
          step: 'correcting',
        }),
      ),
    ).toBe('Saken er under behandling.')
  })
})
