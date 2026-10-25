import type {
  DeviationCategory,
  DeviationFinding,
  DeviationFoundBy,
  DeviationOutcome,
  DeviationPartyRole,
  FollowUpCategory,
  Severity,
  TeaCause,
  TeaErrorType,
  TeaFoundWhere,
} from '@gront-lys/core/cases'
import type {
  ExecutionMethod,
  PlanLineKind,
  PlanPurpose,
} from '@gront-lys/core/planning'
import type { DemoDay } from './demo-calendar.ts'

// The lived in demo year at Trafikkskole Nord (spec 0039): plain values, every person made up,
// every student an elevnummer. Each story item is a list of steps a person takes on their own day
// and time, written through the app's own flows. The words come from spec 0039's tables, checked
// by the faglig leder agent (2026-10-24); keep them free of names of students and of health
// details ("borte", "hadde forfall", never "syk").

export const storySchool = 'trafikkskole-nord'

// A step's moment: a story day and an Oslo time, "HH:MM".
export type DemoWhen = { readonly day: DemoDay; readonly time: string }

const ago = (daysAgo: number, time: string): DemoWhen => ({
  day: { daysAgo },
  time,
})
const inSeason = (month: number, day: number, time: string): DemoWhen => ({
  day: { year: 'season', month, day },
  time,
})
const fromJonas = (days: number, time: string): DemoWhen => ({
  day: { fromJonas: days },
  time,
})

// A person at Nord: an email, or "Given Family" for a person without login.
const silje = 'silje@example.no'
const kristian = 'kristian@example.no'
const anders = 'anders@example.no'
const maria = 'maria@example.no'
const jonas = 'jonas@example.no'
const line = 'line@example.no'
const ola = 'ola@example.no'
const per = 'Per Hansen'
const mats = 'Mats Eide'

export const storyLeader = silje

// The summer substitute, who has left by the time the story ends.
export const storySubstitute = mats

// A tiltak (spec 0019), made by the faglig leder, closed by its owner when `done` is set. Due in
// days from the day it is made, or on a story day.
export type DemoTiltak = (
  | { readonly dueInDays: number }
  | { readonly dueOn: DemoDay }
) & {
  readonly key: string
  readonly owner: string
  readonly title: string
  readonly category: FollowUpCategory
  readonly at: DemoWhen
  readonly text?: string
  readonly done?: { readonly at: DemoWhen; readonly note: string }
}

// A meeting (spec 0020), organised by the faglig leder. `held` moves it to held, writes the
// decisions (each with its tiltak), saves the minutes and closes it, then the receipts.
export type DemoMeeting = {
  readonly key: string
  readonly title: string
  readonly category: string
  readonly created: DemoWhen
  readonly date: DemoDay
  readonly startsAt: string
  readonly durationMinutes: number
  readonly place: string
  readonly purpose?: string
  readonly participants: readonly string[]
  readonly agenda: readonly string[]
  readonly held?: {
    readonly at: DemoWhen
    readonly summary: string
    readonly mainPoints?: string
    readonly conclusion?: string
    readonly decisions: readonly {
      readonly key: string
      readonly text: string
      readonly tiltak?: DemoTiltak
    }[]
    readonly receipts: readonly {
      readonly person: string
      readonly at: DemoWhen
    }[]
  }
}

export type DemoParty =
  | {
      readonly role: Extract<
        DeviationPartyRole,
        'affected_teacher' | 'other_teacher' | 'office'
      >
      readonly person: string
    }
  | {
      readonly role: Extract<DeviationPartyRole, 'student' | 'other'>
      readonly label: string
    }

// What the faglig leder does on a deviation, in order. Every step but `meeting` and `tiltak` is
// Silje's; a statement is written by her with who gave it.
export type DemoAvvikStep =
  | {
      readonly kind: 'move'
      readonly at: DemoWhen
      readonly to: 'handling' | 'closed'
      readonly note?: string
      readonly reason?: string
    }
  | { readonly kind: 'due'; readonly at: DemoWhen; readonly inDays: number }
  | {
      readonly kind: 'assess'
      readonly at: DemoWhen
      readonly text: string
      readonly finding: DeviationFinding
      readonly immediateAction: boolean
    }
  | {
      readonly kind: 'parties'
      readonly at: DemoWhen
      readonly parties: readonly DemoParty[]
    }
  | {
      readonly kind: 'statement'
      readonly at: DemoWhen
      readonly text: string
      readonly givenBy: DeviationPartyRole
    }
  | { readonly kind: 'note'; readonly at: DemoWhen; readonly text: string }
  | { readonly kind: 'restrict'; readonly at: DemoWhen }
  | {
      readonly kind: 'conclude'
      readonly at: DemoWhen
      readonly text: string
      readonly outcome: DeviationOutcome
    }
  | { readonly kind: 'tiltak'; readonly tiltak: DemoTiltak }
  | { readonly kind: 'meeting'; readonly meeting: DemoMeeting }

export type DemoAvvik = {
  readonly key: string
  readonly reporter: string
  readonly reported: DemoWhen
  readonly title: string
  readonly text: string
  readonly category: DeviationCategory
  readonly severity?: Severity
  readonly classCode?: string
  // "Når skjedde det?", in days before the report; none leaves it out.
  readonly occurredDaysBefore?: number
  readonly foundBy?: DeviationFoundBy
  readonly vehicle?: string
  readonly suggestedAffected?: string
  readonly steps: readonly DemoAvvikStep[]
}

export const storyAvvik: readonly DemoAvvik[] = [
  {
    key: 'nord-nestenulykke-rodt',
    reporter: jonas,
    reported: ago(6, '15:50'),
    title: 'Måtte bremse med dobbeltpedalen i kryss',
    text: 'Elev 3388 på tidlig trinn 2 kjørte mot rødt i krysset Storgata og Grønnegata. Jeg bremset med dobbeltpedalen. Ruta gikk gjennom sentrum i ettermiddagsrushet.',
    category: 'near_miss',
    severity: 'medium',
    classCode: 'B',
    occurredDaysBefore: 0,
    foundBy: 'own_observation',
    steps: [
      { kind: 'move', at: ago(5, '07:40'), to: 'handling' },
      {
        kind: 'assess',
        at: ago(5, '07:45'),
        text: 'Ruta var for krevende for en elev tidlig i trinn 2. Ikke elevens feil, men valg av rute.',
        finding: 'guidance_need',
        immediateAction: false,
      },
      {
        kind: 'tiltak',
        tiltak: {
          key: 'nord-tiltak-ruter-trinn2',
          owner: jonas,
          title: 'Gå gjennom ruter for trinn 2 med Silje',
          category: 'training_guidance',
          at: ago(5, '07:50'),
          dueInDays: 8,
        },
      },
    ],
  },
  {
    key: 'nord-bremselys-bil2',
    reporter: anders,
    reported: ago(24, '08:10'),
    title: 'Bremselys virker ikke på bil 2',
    text: 'Bremselyset bak til venstre virker ikke. Bilen står til det er fikset.',
    category: 'vehicle_incident',
    severity: 'medium',
    occurredDaysBefore: 0,
    foundBy: 'own_observation',
    vehicle: 'Bil 2',
    steps: [
      {
        kind: 'move',
        at: ago(24, '12:05'),
        to: 'handling',
        note: 'Line har bestilt verksted i morgen.',
      },
      {
        kind: 'conclude',
        at: ago(23, '16:20'),
        text: 'Pæra er byttet på verkstedet. Bilen er i bruk igjen.',
        outcome: 'confirmed',
      },
      { kind: 'move', at: ago(23, '16:21'), to: 'closed' },
    ],
  },
  {
    key: 'nord-dobbeltpedal-bil3',
    reporter: maria,
    reported: ago(2, '07:55'),
    title: 'Slakk dobbeltpedal i bil 3',
    text: 'Dobbeltpedalen på passasjersiden er slakk og tar sent. Jeg har brukt bil 4 i dag. Bil 3 bør ikke brukes før den er sjekket.',
    category: 'vehicle_incident',
    severity: 'critical',
    occurredDaysBefore: 0,
    foundBy: 'own_observation',
    vehicle: 'Bil 3',
    steps: [
      {
        kind: 'move',
        at: ago(2, '09:30'),
        to: 'handling',
        note: 'Bil 3 er tatt ut av bruk. Line flytter timene.',
      },
      { kind: 'due', at: ago(2, '09:31'), inDays: 2 },
      {
        kind: 'assess',
        at: ago(2, '09:35'),
        text: 'En slakk dobbeltpedal er en fare for elev og lærer. Bilen brukes ikke før verkstedet har sjekket den.',
        finding: 'deviation',
        immediateAction: true,
      },
    ],
  },
  {
    key: 'nord-forstehjelp-tgk',
    reporter: line,
    reported: ago(41, '10:15'),
    title: 'Førstehjelp på trafikalt grunnkurs uten godkjent instruktør',
    text: 'Førstehjelpsdelen på trafikalt grunnkurs i går ble holdt av Per, fordi Silje var borte. Per har ikke instruktørgodkjenning i førstehjelp.',
    category: 'broken_routine',
    severity: 'high',
    occurredDaysBefore: 1,
    foundBy: 'office_report',
    steps: [
      { kind: 'move', at: ago(40, '07:35'), to: 'handling' },
      {
        kind: 'parties',
        at: ago(40, '07:40'),
        parties: [
          { role: 'other', label: 'Per Hansen, lærer' },
          { role: 'student', label: '8 elever på kurset' },
        ],
      },
      {
        kind: 'assess',
        at: ago(40, '07:50'),
        text: 'Førstehjelpsdelen kan bare gis av en person med instruktørgodkjenning. Timene teller ikke.',
        finding: 'deviation',
        immediateAction: true,
      },
      {
        kind: 'note',
        at: ago(40, '07:55'),
        text: 'De åtte elevene meldes ikke inn med fullført trafikalt grunnkurs før de har tatt førstehjelpsdelen på nytt.',
      },
      {
        kind: 'tiltak',
        tiltak: {
          key: 'nord-tiltak-ny-forstehjelp',
          owner: silje,
          title:
            'Meld de åtte elevene på førstehjelpsdelen på neste trafikale grunnkurs',
          category: 'training_guidance',
          at: ago(39, '12:10'),
          dueInDays: 14,
          done: {
            at: ago(30, '20:15'),
            note: 'Alle åtte tok førstehjelpsdelen på kurset i går, med godkjent instruktør.',
          },
        },
      },
      {
        kind: 'tiltak',
        tiltak: {
          key: 'nord-tiltak-per-instruktor',
          owner: silje,
          title: 'Meld Per på instruktørkurs i førstehjelp',
          category: 'training_guidance',
          at: ago(39, '12:15'),
          dueInDays: 59,
        },
      },
      {
        kind: 'conclude',
        at: ago(29, '07:30'),
        text: 'Elevene tok førstehjelpsdelen på nytt på det neste ordinære trafikale grunnkurset, med godkjent instruktør, og er meldt inn etter det. Per underviser ikke førstehjelp før han har godkjenningen.',
        outcome: 'confirmed',
      },
      { kind: 'move', at: ago(29, '07:31'), to: 'closed' },
    ],
  },
  {
    key: 'nord-elevliste-epost',
    reporter: line,
    reported: ago(68, '13:40'),
    title: 'Elevliste sendt til feil mottaker',
    text: 'Elevlista til trafikalt grunnkurs (navn og telefonnummer til 12 elever) ble sendt til feil mottaker i adressefeltet, en foresatt.',
    category: 'other',
    severity: 'high',
    occurredDaysBefore: 0,
    foundBy: 'office_report',
    steps: [
      { kind: 'restrict', at: ago(68, '14:05') },
      {
        kind: 'move',
        at: ago(68, '14:10'),
        to: 'handling',
        note: 'Har ringt mottakeren, som har slettet e-posten og bekreftet det skriftlig.',
      },
      {
        kind: 'assess',
        at: ago(68, '14:20'),
        text: 'Brudd på personopplysningssikkerheten, vurdert etter GDPR art. 33 innen 72 timer. Hva: navn og telefonnummer til 12 elever, ingen fødselsnummer og ingen særlige kategorier. Mottaker: én foresatt vi kjenner, som slettet e-posten samme dag og bekreftet det skriftlig. Ingen tegn til at lista er sendt videre. Sannsynlighet for skade: lav. Følge om den likevel spres: uønskede oppringninger. Samlet: sannsynligvis ingen risiko for elevenes rettigheter og friheter. Hadde vi vært i tvil, skulle bruddet vært meldt til Datatilsynet.',
        finding: 'deviation',
        immediateAction: true,
      },
      {
        kind: 'statement',
        at: ago(67, '09:00'),
        text: 'Jeg valgte feil navn i adressefeltet. Lista var lagt ved som fil.',
        givenBy: 'office',
      },
      {
        kind: 'tiltak',
        tiltak: {
          key: 'nord-tiltak-elevlister',
          owner: line,
          title:
            'Send elevlister bare fra skolens administrasjonssystem, aldri som vedlegg',
          category: 'process_change',
          at: ago(67, '09:15'),
          dueInDays: 14,
          done: {
            at: ago(60, '15:00'),
            note: 'Gjort. Elevlister sendes nå bare fra administrasjonssystemet.',
          },
        },
      },
      {
        kind: 'conclude',
        at: ago(66, '07:45'),
        text: 'Etter risikovurderingen i saken vil bruddet sannsynligvis ikke medføre risiko for elevene (GDPR art. 33 nr. 1). Derfor ikke meldt til Datatilsynet. Hva som skjedde, virkningene, vurderingen og tiltaket er dokumentert her (art. 33 nr. 5). Elevene varsles ikke, siden art. 34 bare gjelder høy risiko.',
        outcome: 'confirmed',
      },
      { kind: 'move', at: ago(66, '07:46'), to: 'closed' },
    ],
  },
  {
    key: 'nord-klage-maria',
    reporter: line,
    reported: ago(33, '11:20'),
    title: 'Forelder klager på tonen i en kjøretime',
    text: 'En forelder ringte og sa at læreren kjeftet på eleven under kjøretimen i går, og at eleven gruer seg til neste time.',
    category: 'other',
    severity: 'medium',
    occurredDaysBefore: 1,
    foundBy: 'office_report',
    suggestedAffected: maria,
    steps: [
      { kind: 'restrict', at: ago(32, '07:30') },
      { kind: 'move', at: ago(32, '07:31'), to: 'handling' },
      {
        kind: 'meeting',
        meeting: {
          key: 'nord-mote-maria-klage',
          title: 'Samtale om en klage',
          category: 'clarification',
          created: ago(32, '07:40'),
          date: { daysAgo: 30 },
          startsAt: '15:30',
          durationMinutes: 30,
          place: 'Kontoret',
          participants: [maria],
          agenda: ['Hva skjedde i timen', 'Hvordan vi svarer forelderen'],
          held: {
            at: ago(30, '16:10'),
            summary:
              'Maria forklarte at eleven kjørte for fort inn mot et gangfelt, og at hun sa fra tydelig.',
            decisions: [],
            receipts: [{ person: maria, at: ago(30, '19:05') }],
          },
        },
      },
      {
        kind: 'statement',
        at: ago(28, '08:00'),
        text: 'Jeg sa fra tydelig fordi vi var på vei inn mot et gangfelt i for høy fart. Jeg tok det opp med eleven etter timen.',
        givenBy: 'affected_teacher',
      },
      {
        kind: 'conclude',
        at: ago(28, '08:10'),
        text: 'Silje har snakket med eleven og forelderen. Klagen gjaldt en tydelig beskjed i en farlig situasjon. Ikke grunnlag for å si at Maria opptrådte feil.',
        outcome: 'not_confirmed',
      },
      { kind: 'move', at: ago(28, '08:11'), to: 'closed' },
    ],
  },
  {
    key: 'nord-vikar-be',
    reporter: silje,
    reported: inSeason(7, 1, '07:30'),
    title: 'Vikar kjørte BE-time uten BE-godkjenning',
    text: 'Mats kjørte en BE-time i går da Anders var borte. Mats er ikke godkjent for BE.',
    category: 'broken_routine',
    severity: 'high',
    classCode: 'BE',
    occurredDaysBefore: 1,
    foundBy: 'routine_control',
    steps: [
      { kind: 'move', at: inSeason(7, 1, '07:35'), to: 'handling' },
      {
        kind: 'parties',
        at: inSeason(7, 1, '07:40'),
        parties: [{ role: 'other', label: 'Mats Eide, vikar' }],
      },
      {
        kind: 'assess',
        at: inSeason(7, 1, '07:45'),
        text: 'Læreren var ikke godkjent for klassen.',
        finding: 'deviation',
        immediateAction: false,
      },
      {
        kind: 'conclude',
        at: inSeason(7, 3, '16:30'),
        text: 'Timen var vanlig øvingskjøring, ikke obligatorisk opplæring, men ble gitt av en lærer uten BE-godkjenning. Eleven fikk ny time med Anders. Kontoret sjekker godkjenningene før en vikar settes opp.',
        outcome: 'confirmed',
      },
      { kind: 'move', at: inSeason(7, 3, '16:31'), to: 'closed' },
    ],
  },
  {
    key: 'nord-bane-kjegler',
    reporter: kristian,
    reported: inSeason(6, 12, '18:30'),
    title: 'MC-elev veltet på banen under bremseøvelse',
    text: 'MC-elev veltet i lav fart under bremseøvelsen på banen. Kjeglene sto for tett etter at vi la om øvelsen, og ingen sjekket oppsettet før vi startet. Øvelsen ble stoppet.',
    category: 'broken_routine',
    severity: 'medium',
    classCode: 'A2',
    occurredDaysBefore: 0,
    foundBy: 'own_observation',
    steps: [
      { kind: 'move', at: inSeason(6, 13, '07:30'), to: 'handling' },
      {
        kind: 'meeting',
        meeting: {
          key: 'nord-mote-bane',
          title: 'Gjennomgang etter velt på banen',
          category: 'debrief',
          created: inSeason(6, 13, '07:40'),
          date: { year: 'season', month: 6, day: 15 },
          startsAt: '16:00',
          durationMinutes: 45,
          place: 'Øvingsbanen',
          participants: [kristian, anders],
          agenda: [
            'Hva skjedde under bremseøvelsen',
            'Oppsett av kjegler når øvelsen legges om',
          ],
          held: {
            at: inSeason(6, 15, '17:00'),
            summary:
              'Kjeglene ble flyttet da øvelsen ble lagt om, og ingen gikk over oppsettet før start. Eleven var ikke skadet.',
            decisions: [
              {
                key: 'sjekkliste',
                text: 'Vi lager en sjekkliste for oppsett av banen, som brukes før hver banedag og når en øvelse legges om.',
                tiltak: {
                  key: 'nord-tiltak-sjekkliste-bane',
                  owner: kristian,
                  title:
                    'Sjekkliste for oppsett av bane, brukes før hver banedag',
                  category: 'process_change',
                  at: inSeason(6, 15, '17:05'),
                  dueInDays: 7,
                  done: {
                    at: inSeason(6, 20, '19:00'),
                    note: 'Sjekklisten henger i containeren ved banen og ligger i delt mappe.',
                  },
                },
              },
            ],
            receipts: [
              { person: kristian, at: inSeason(6, 15, '21:00') },
              { person: anders, at: inSeason(6, 16, '07:15') },
            ],
          },
        },
      },
      {
        kind: 'conclude',
        at: inSeason(6, 21, '08:00'),
        text: 'Rutinen for oppsett ble ikke fulgt da øvelsen ble lagt om. Sjekklisten brukes nå før hver banedag.',
        outcome: 'confirmed',
      },
      { kind: 'move', at: inSeason(6, 21, '08:01'), to: 'closed' },
    ],
  },
  {
    key: 'nord-dobbeltbooking',
    reporter: line,
    reported: ago(15, '09:05'),
    title: 'Bil 1 booket til to timer samtidig',
    text: 'Bil 1 var booket til to timer samtidig. Eleven måtte vente 40 minutter.',
    category: 'other',
    severity: 'low',
    occurredDaysBefore: 0,
    foundBy: 'office_report',
    steps: [
      {
        kind: 'move',
        at: ago(15, '15:30'),
        to: 'closed',
        reason: 'Feil i bookingen, rettet. Ingen videre tiltak.',
      },
    ],
  },
  {
    key: 'nord-kurs-for-trinn3',
    reporter: anders,
    reported: ago(1, '16:45'),
    title: 'Sikkerhetskurs på veg booket før trinnvurdering i trinn 3',
    text: 'Elev 3150 er booket på sikkerhetskurs på veg denne uka, men trinnvurderingen i trinn 3 er ikke gjort. Kurset må ikke starte før den er gjort og meldt inn.',
    category: 'broken_routine',
    severity: 'medium',
    classCode: 'B',
    foundBy: 'own_observation',
    steps: [{ kind: 'due', at: ago(1, '20:30'), inDays: 3 }],
  },
]

// A TEA error (spec 0021, spec 0035): reported, then fixed in TSK by its corrector (the teacher
// who held the lesson or the faglig leder, never the office), who sends it to the faglig leder,
// who closes it.
export type DemoTea = {
  readonly key: string
  readonly reporter: string
  readonly reported: DemoWhen
  // The words of the error type, for the title the app builds.
  readonly errorWords: string
  readonly category: TeaErrorType
  readonly classCode: string
  readonly training: DemoDay
  readonly tskReported?: DemoDay
  readonly studentReference: string
  // The teacher who held the lesson, and the course or stage.
  readonly teacher?: string
  readonly course?: string
  readonly foundWhere: TeaFoundWhere
  readonly text: string
  readonly start?: { readonly at: DemoWhen; readonly corrector: string }
  readonly correction?: {
    readonly at: DemoWhen
    readonly action: string
    readonly registered: DemoDay
  }
  readonly investigation?: {
    readonly at: DemoWhen
    readonly cause: TeaCause
    readonly text: string
  }
  readonly close?: DemoWhen
  readonly finalReport?: { readonly at: DemoWhen; readonly text: string }
}

export const storyTea: readonly DemoTea[] = [
  {
    key: 'nord-tea-trinn2-jonas',
    reporter: line,
    reported: ago(3, '09:20'),
    errorWords: 'Ikke meldt inn',
    category: 'not_registered',
    classCode: 'B',
    training: { daysAgo: 8 },
    studentReference: '3311',
    teacher: jonas,
    course: 'Trinnvurdering trinn 2',
    foundWhere: 'other',
    text: 'Moren ringte fordi eleven ikke får bestilt sikkerhetskurs på bane. Trinnvurderingen i trinn 2 står ikke i TSK.',
    start: { at: ago(3, '12:00'), corrector: jonas },
  },
  {
    key: 'nord-tea-dato-bane',
    reporter: anders,
    reported: ago(2, '17:10'),
    errorWords: 'Feil dato',
    category: 'wrong_date',
    classCode: 'B',
    training: { daysAgo: 9 },
    tskReported: { daysAgo: 8 },
    studentReference: '3140',
    teacher: anders,
    course: 'Sikkerhetskurs på bane',
    foundWhere: 'reporting',
    text: 'Kurset ble flyttet en uke på grunn av været, men står i TSK med den planlagte datoen.',
    start: { at: ago(1, '07:30'), corrector: anders },
    correction: {
      at: ago(1, '18:00'),
      action: 'Rettet datoen i TSK til dagen kurset ble holdt.',
      registered: { daysAgo: 1 },
    },
  },
  {
    key: 'nord-tea-veg-forfall',
    reporter: maria,
    reported: ago(5, '15:30'),
    errorWords: 'Feil kurs eller trinn',
    category: 'wrong_course',
    classCode: 'B',
    training: { daysAgo: 12 },
    tskReported: { daysAgo: 11 },
    studentReference: '2960',
    teacher: maria,
    course: 'Sikkerhetskurs på veg',
    foundWhere: 'reporting',
    text: 'Sikkerhetskurs på veg registrert som gjennomført, men eleven hadde forfall på landeveisdelen. Den må tas igjen før førerprøven.',
    start: { at: ago(4, '07:40'), corrector: maria },
  },
  {
    key: 'nord-tea-feil-elev',
    reporter: silje,
    reported: ago(18, '07:35'),
    errorWords: 'Registrert på feil elev',
    category: 'wrong_student',
    classCode: 'B',
    training: { daysAgo: 22 },
    tskReported: { daysAgo: 21 },
    studentReference: '3051',
    teacher: anders,
    course: 'Trinnvurdering trinn 3',
    foundWhere: 'tea_check',
    text: 'Trinnvurderingen er registrert på en elev med nesten samme elevnummer.',
    start: { at: ago(18, '07:40'), corrector: silje },
    correction: {
      at: ago(18, '12:10'),
      action:
        'Fjernet registreringen på feil elev og registrerte den på riktig elev.',
      registered: { daysAgo: 18 },
    },
    investigation: {
      at: ago(18, '12:20'),
      cause: 'human_error',
      text: 'To elever med nesten likt elevnummer. Nummeret ble ikke sjekket mot elevmappa.',
    },
    close: ago(17, '07:30'),
    finalReport: {
      at: ago(17, '07:32'),
      text: 'Rettet i TSK samme dag. Vi sjekker elevnummeret mot elevmappa før vi melder inn.',
    },
  },
  {
    key: 'nord-tea-dobbelt',
    reporter: silje,
    reported: ago(11, '07:30'),
    errorWords: 'Registrert dobbelt',
    category: 'duplicate',
    classCode: 'BE',
    training: { daysAgo: 13 },
    tskReported: { daysAgo: 12 },
    studentReference: '3067',
    teacher: anders,
    course: 'Trinnvurdering trinn 2',
    foundWhere: 'tea_check',
    text: 'Trinnvurderingen i trinn 2 står to ganger i TSK.',
    start: { at: ago(11, '07:35'), corrector: anders },
    correction: {
      at: ago(10, '16:40'),
      action: 'Slettet den doble registreringen.',
      registered: { daysAgo: 10 },
    },
    close: ago(9, '07:30'),
  },
  {
    key: 'nord-tea-a2',
    reporter: kristian,
    reported: inSeason(8, 21, '19:00'),
    errorWords: 'Ikke meldt inn',
    category: 'not_registered',
    classCode: 'A2',
    training: { year: 'season', month: 8, day: 14 },
    studentReference: '2938',
    teacher: kristian,
    course: 'Sikkerhetskurs i presis kjøreteknikk',
    foundWhere: 'reporting',
    text: 'Banedagen sist uke ble ikke meldt inn i TSK.',
    start: { at: inSeason(8, 21, '19:05'), corrector: kristian },
    correction: {
      at: inSeason(8, 21, '19:20'),
      action: 'Meldt inn i TSK.',
      registered: { year: 'season', month: 8, day: 21 },
    },
    investigation: {
      at: inSeason(8, 22, '07:30'),
      cause: 'human_error',
      text: 'Banedagen ble avsluttet sent, og innmeldingen ble glemt.',
    },
    close: inSeason(8, 22, '07:40'),
    finalReport: {
      at: inSeason(8, 22, '07:42'),
      text: 'Meldt inn en uke etter banedagen, etter fristen på fire dager. Eleven hadde ikke startet neste trinn. Innmelding gjøres nå før vi forlater banen.',
    },
  },
  {
    key: 'nord-tea-ny',
    reporter: anders,
    reported: ago(0, '16:30'),
    errorWords: 'Registrert på feil elev',
    category: 'wrong_student',
    classCode: 'BE',
    training: { daysAgo: 1 },
    tskReported: { daysAgo: 1 },
    studentReference: '3402',
    teacher: anders,
    course: 'Trinnvurdering trinn 2',
    foundWhere: 'reporting',
    text: 'Jeg registrerte trinnvurderingen på feil elev i går. Den riktige eleven har 3402.',
  },
]

// The tiltak that come from no case.
export const storyTiltak: readonly DemoTiltak[] = [
  {
    key: 'nord-tiltak-svv-jonas',
    owner: silje,
    title: 'Melde Jonas som ny lærer til Statens vegvesen',
    category: 'documentation',
    at: fromJonas(-10, '20:00'),
    dueInDays: 7,
    done: { at: fromJonas(-8, '12:30'), note: 'Meldt.' },
  },
  {
    key: 'nord-tiltak-etterutdanning',
    owner: kristian,
    title: 'Fullføre etterutdanning for klassegruppe A og A2 før 31. desember',
    category: 'training_guidance',
    at: ago(40, '20:30'),
    text: 'Godkjenningsperioden til Kristian går ut 31. desember. Delen for klassegruppe A og A2 mangler, og uten den kan han ikke undervise MC fra nyttår, og skolen mister faglig medansvarlig for MC. Kurset bør være ferdig i god tid, så attesten rekker å komme.',
    dueOn: { year: 'this', month: 12, day: 1 },
  },
]

const allTeachers = [kristian, anders, maria, jonas, ola, line]

export const storyMeetings: readonly DemoMeeting[] = [
  {
    key: 'nord-larermote',
    title: 'Lærermøte',
    category: 'all_staff',
    created: ago(60, '20:00'),
    date: { daysAgo: 50 },
    startsAt: '18:00',
    durationMinutes: 90,
    place: 'Klasserommet',
    participants: allTeachers,
    agenda: [
      'Ny lærer Jonas',
      'Sjekkliste for bane',
      'Innmelding i TSK samme dag',
      'Godkjenninger før vikarer settes opp',
      'Etterutdanning før 31. desember',
    ],
    held: {
      at: ago(50, '20:00'),
      summary:
        'Jonas ble ønsket velkommen. Sjekklisten for bane brukes før hver banedag. TSK skal meldes inn samme dag som timen. Alle sjekker når etterutdanningen deres må være ferdig.',
      decisions: [
        {
          key: 'tsk',
          text: 'Læreren som har hatt timen melder den inn i TSK samme dag.',
          tiltak: {
            key: 'nord-tiltak-tsk-samme-dag',
            owner: anders,
            title: 'Melde inn i TSK samme dag som timen',
            category: 'process_change',
            at: ago(50, '20:05'),
            dueInDays: 14,
            done: {
              at: ago(36, '17:00'),
              note: 'Gjort hver dag de siste to ukene.',
            },
          },
        },
        {
          key: 'godkjenninger',
          text: 'Kontoret får en oversikt over hvem som er godkjent for hvilke klasser.',
          tiltak: {
            key: 'nord-tiltak-oversikt-godkjenninger',
            owner: silje,
            title:
              'Lage oversikt over hvem som er godkjent for hvilke klasser, til kontoret',
            category: 'documentation',
            at: ago(50, '20:10'),
            dueInDays: 7,
            done: {
              at: ago(45, '12:00'),
              note: 'Oversikten er skrevet ut og henger på kontoret.',
            },
          },
        },
      ],
      receipts: [
        { person: anders, at: ago(49, '07:20') },
        { person: kristian, at: ago(49, '21:10') },
        { person: line, at: ago(48, '08:30') },
      ],
    },
  },
  {
    key: 'nord-larermote-neste',
    title: 'Lærermøte',
    category: 'all_staff',
    created: ago(3, '20:30'),
    date: { daysAgo: -12 },
    startsAt: '18:00',
    durationMinutes: 90,
    place: 'Klasserommet',
    participants: allTeachers,
    agenda: [
      'Planen for resten av året',
      'Mørkekjøring',
      'Ruter for trinn 2 (fra avviket med rødt lys)',
    ],
  },
]

// A faglig leder's own hospitering (spec 0026), planned and observed by Silje, with Kristian
// along in the MC classes, then counted on its plan line.
export type DemoHosp = {
  readonly key: string
  readonly title: string
  readonly observed: string
  readonly coObserver?: string
  readonly created: DemoWhen
  readonly date: DemoDay
  readonly startsAt: string
  readonly classCode: string
  readonly arena: 'driving' | 'course'
  readonly purpose: string
  readonly observation?: { readonly at: DemoWhen; readonly text: string }
  readonly reflection?: { readonly at: DemoWhen; readonly text: string }
  readonly joint?: {
    readonly at: DemoWhen
    readonly text: string
    readonly nextSteps?: string
  }
  readonly close?: DemoWhen
  // The plan line it ticks: its key in `storyPlans`, and the note.
  readonly count?: {
    readonly line: string
    readonly at: DemoWhen
    readonly note: string
  }
}

export const storyHospiteringer: readonly DemoHosp[] = [
  {
    key: 'nord-hosp-jonas',
    title: 'Hospitering i kjøretime',
    observed: jonas,
    created: fromJonas(5, '20:00'),
    date: { fromJonas: 18 },
    startsAt: '10:00',
    classCode: 'B',
    arena: 'driving',
    purpose:
      'Første hospitering for ny lærer: førsamtale, mål for timen og elevens egenvurdering.',
    observation: {
      at: fromJonas(18, '12:00'),
      text: 'God førsamtale med tydelig mål for timen. Jonas ga mange beskjeder underveis og lite rom for at eleven vurderte seg selv. Oppsummeringen var kort.',
    },
    reflection: {
      at: fromJonas(18, '19:30'),
      text: 'Enig i at jeg snakket mye. Eleven var usikker, så jeg ble ekstra tydelig. Jeg skal prøve flere spørsmål neste gang.',
    },
    joint: {
      at: fromJonas(19, '15:45'),
      text: 'Vi er enige om at Jonas bruker flere spørsmål og lar eleven vurdere seg selv før oppsummeringen.',
      nextSteps: 'Ny hospitering i trinn 3 innen tre måneder.',
    },
    close: fromJonas(19, '15:50'),
    count: {
      line: 'jonas-ny',
      at: fromJonas(19, '15:55'),
      note: 'Hospitering i kjøretime trinn 2, 45 min, med førsamtale og felles avslutning.',
    },
  },
  {
    key: 'nord-hosp-anders-mc',
    title: 'Hospitering på banekurs',
    observed: anders,
    coObserver: kristian,
    created: inSeason(5, 25, '20:00'),
    date: { year: 'season', month: 6, day: 4 },
    startsAt: '09:00',
    classCode: 'A',
    arena: 'course',
    purpose: 'Sikkerhetskurs i presis kjøreteknikk, klasse A.',
    observation: {
      at: inSeason(6, 4, '16:00'),
      text: 'Bremseøvelsene godt gjennomført, refleksjonsdelen for kort.',
    },
    reflection: {
      at: inSeason(6, 5, '20:00'),
      text: 'Vi hadde dårlig tid etter lunsj. Jeg setter av mer tid til refleksjon neste kurs.',
    },
    joint: {
      at: inSeason(6, 6, '15:30'),
      text: 'Anders setter av 15 minutter til refleksjon etter øvelsene.',
    },
    close: inSeason(6, 6, '15:35'),
    count: {
      line: 'anders-mc',
      at: inSeason(6, 6, '15:40'),
      note: 'Hospitering på sikkerhetskurs i presis kjøreteknikk, klasse A. Silje og Kristian til stede.',
    },
  },
  {
    key: 'nord-hosp-maria',
    title: 'Hospitering i kjøretime',
    observed: maria,
    created: ago(9, '20:00'),
    date: { daysAgo: 2 },
    startsAt: '13:00',
    classCode: 'B',
    arena: 'driving',
    purpose: 'Trinn 2: kjøring i boligområde og elevens egenvurdering.',
    observation: {
      at: ago(2, '15:00'),
      text: 'Timen hadde et tydelig mål, og eleven fikk prøve krysset tre ganger før oppsummeringen. Eleven fikk selv si hva som gikk bra.',
    },
  },
]

// One line in a year's plan (spec 0025): added when the plan is made, or later with a reason;
// changed once with a reason; carried out on fixed days. `season` keeps a line only in the plan
// of the season year.
export type DemoPlanLine = {
  readonly key: string
  readonly teacher: string
  readonly kind: PlanLineKind
  readonly classCode?: string
  readonly topic: string
  readonly when: 'month' | 'months' | 'first_half' | 'second_half'
  readonly fromMonth: number
  readonly toMonth?: number
  readonly purpose: PlanPurpose
  readonly only?: 'season'
  readonly added?: { readonly at: DemoWhen; readonly reason: string }
  readonly change?: {
    readonly at: DemoWhen
    readonly fromMonth: number
    readonly reason: string
  }
  readonly executions?: readonly {
    readonly at: DemoWhen
    readonly method: ExecutionMethod
    readonly note: string
    // The medansvarlig present, for an MC line.
    readonly coPresent?: string
  }[]
  // Why it was not carried out, when the year is closed without it.
  readonly gapReason?: string
}

export type DemoPlanYear = {
  readonly key: string
  readonly year: 'last' | 'this'
  readonly made: DemoWhen
  readonly method: string
  readonly lines: readonly DemoPlanLine[]
  readonly close?: DemoWhen
}

const method =
  'Nye lærere får veiledningssamtale første uke, hospitering i kjøretime første måned og ny hospitering innen tre måneder. Erfarne lærere får minst én kontroll i året, enten hospitering i timen eller gjennomgang av elevmapper sammen med læreren (trinnvurderinger, tilrådninger og signaturer), og en samtale etterpå. Jeg er selv til stede i all veiledning og kontroll. I klasse A og A2 er faglig medansvarlig med i det meste, og alltid i det som gjelder klassen. Det som gjøres skrives inn samme dag, med dato og hva vi så og avtalte.'

const thisDay = (month: number, day: number, time: string): DemoWhen => ({
  day: { year: 'this', month, day },
  time,
})
const lastDay = (month: number, day: number, time: string): DemoWhen => ({
  day: { year: 'last', month, day },
  time,
})

// Mats's line, in the plan of the season year.
const matsLine = (at: (m: number, d: number, t: string) => DemoWhen) =>
  ({
    key: 'mats-mc',
    teacher: mats,
    kind: 'guidance',
    classCode: 'A2',
    topic: 'Sommervikar MC: oppstart og første banedag',
    when: 'month',
    fromMonth: 6,
    purpose: 'new_teacher',
    only: 'season',
    added: { at: at(5, 20, '20:00'), reason: 'Sommervikar fra 1. juni.' },
    executions: [
      {
        at: at(6, 3, '17:00'),
        method: 'lesson_observation',
        note: 'Oppstartsamtale og første banedag. Silje og Kristian til stede.',
        coPresent: kristian,
      },
    ],
  }) as const satisfies DemoPlanLine

export const storyPlans: readonly DemoPlanYear[] = [
  {
    key: 'nord-plan-last',
    year: 'last',
    made: lastDay(1, 9, '20:00'),
    method,
    lines: [
      {
        key: 'anders',
        teacher: anders,
        kind: 'both',
        classCode: 'B',
        topic: 'Gjennomgang av elevmapper og hospitering i kjøretime',
        when: 'first_half',
        fromMonth: 1,
        purpose: 'routine',
        executions: [
          {
            at: lastDay(4, 14, '15:00'),
            method: 'records_review',
            note: 'Gikk gjennom elevmappene til 8 elever sammen med Anders. Trinnvurderingene var signert og begrunnet.',
          },
        ],
      },
      {
        key: 'maria',
        teacher: maria,
        kind: 'guidance',
        classCode: 'B',
        topic:
          'Ny vikar: læreplanen for trinn 2 og hvordan vi gjør trinnvurdering',
        when: 'month',
        fromMonth: 11,
        purpose: 'new_teacher',
        executions: [
          {
            at: lastDay(11, 20, '16:00'),
            method: 'conversation',
            note: 'Veiledningssamtale med Maria første måned. Gikk gjennom læreplanen for trinn 2 og skjemaet for trinnvurdering.',
          },
        ],
      },
      {
        key: 'per',
        teacher: per,
        kind: 'control',
        classCode: 'B',
        topic: 'Gjennomgang av elevmapper',
        when: 'month',
        fromMonth: 3,
        purpose: 'routine',
        executions: [
          {
            at: lastDay(3, 11, '14:30'),
            method: 'records_review',
            note: 'Kontroll av elevmapper, 10 elever, sammen med Per. To mangler signatur på trinnvurdering trinn 2.',
          },
        ],
      },
      {
        key: 'per-hosp',
        teacher: per,
        kind: 'control',
        classCode: 'B',
        topic: 'Hospitering trinn 3',
        when: 'month',
        fromMonth: 11,
        purpose: 'routine',
        gapReason:
          'Per var borte i november og desember. Hospiteringen er satt opp igjen i årets plan.',
      },
      {
        key: 'ola',
        teacher: ola,
        kind: 'control',
        classCode: 'B',
        topic: 'Hospitering i kjøretime trinn 3',
        when: 'month',
        fromMonth: 6,
        purpose: 'routine',
        executions: [
          {
            at: lastDay(6, 3, '12:00'),
            method: 'lesson_observation',
            note: 'Hospitering i kjøretime trinn 3, 45 min. Tydelige mål og god oppsummering.',
          },
        ],
      },
      {
        key: 'kristian',
        teacher: kristian,
        kind: 'guidance',
        classCode: 'A2',
        topic: 'Banedagene i klasse A2',
        when: 'month',
        fromMonth: 6,
        purpose: 'routine',
        executions: [
          {
            at: lastDay(6, 10, '17:30'),
            method: 'lesson_observation',
            note: 'Fulgte banedagen sammen med Kristian. Kristian viste oppsettet av bremseøvelsene. Godt gjennomført.',
          },
        ],
      },
      matsLine(lastDay),
    ],
    close: lastDay(12, 12, '19:40'),
  },
  {
    key: 'nord-plan-this',
    year: 'this',
    made: thisDay(1, 8, '20:15'),
    method,
    lines: [
      {
        key: 'anders-mapper',
        teacher: anders,
        kind: 'control',
        classCode: 'B',
        topic: 'Gjennomgang av elevmapper, trinn 2 og 3',
        when: 'month',
        fromMonth: 3,
        purpose: 'routine',
        executions: [
          {
            at: thisDay(3, 18, '15:30'),
            method: 'records_review',
            note: 'Gikk gjennom elevmappene til 10 elever sammen med Anders. Alle trinnvurderinger signert. To tilrådninger var ikke begrunnet; avtalt å skrive begrunnelse fra nå.',
          },
        ],
      },
      {
        key: 'anders-mc',
        teacher: anders,
        kind: 'both',
        classCode: 'A',
        topic: 'Sikkerhetskurs i presis kjøreteknikk, klasse A',
        when: 'month',
        fromMonth: 6,
        purpose: 'routine',
      },
      {
        key: 'maria-mapper',
        teacher: maria,
        kind: 'control',
        topic: 'Gjennomgang av elevmapper',
        when: 'first_half',
        fromMonth: 1,
        purpose: 'routine',
      },
      {
        key: 'per-trinn4',
        teacher: per,
        kind: 'guidance',
        classCode: 'B',
        topic: 'Sikkerhetskurs på veg, trinn 4',
        when: 'month',
        fromMonth: 4,
        purpose: 'routine',
        change: {
          at: thisDay(4, 2, '07:45'),
          fromMonth: 10,
          reason: 'Per er borte i april og mai.',
        },
      },
      {
        key: 'ola-hosp',
        teacher: ola,
        kind: 'control',
        classCode: 'B',
        topic: 'Hospitering i kjøretime trinn 3',
        when: 'second_half',
        fromMonth: 7,
        purpose: 'routine',
        executions: [
          {
            at: thisDay(9, 9, '13:00'),
            method: 'lesson_observation',
            note: 'Hospitering i kjøretime trinn 3, elev 3255, 45 min. God førsamtale med tydelig mål. Ola snakket mye under kjøringen; lite rom for elevens egen vurdering. Avtalt: flere spørsmål, mindre instruksjon.',
          },
        ],
      },
      {
        key: 'kristian-bane',
        teacher: kristian,
        kind: 'guidance',
        classCode: 'A2',
        topic:
          'Elevaktivitet, refleksjon og egenvurdering i banekurset, og føring i opplæringskort',
        when: 'month',
        fromMonth: 6,
        purpose: 'routine',
        executions: [
          {
            at: thisDay(6, 5, '17:00'),
            method: 'lesson_observation',
            note: 'Fulgte banedagen sammen med Kristian. Kristian viste oppsettet av bremseøvelsene. Refleksjonen etter øvelsene var for kort; avtalt å sette av 15 minutter til den.',
          },
        ],
      },
      matsLine(thisDay),
    ],
  },
]

// Jonas's lines, in the plan of the year he starts. Their `fromMonth` counts months from his
// start month (1 is the month after), capped at December; "<dato>" is his start day.
export const storyJonasLines: readonly DemoPlanLine[] = [
  {
    key: 'jonas-ny',
    teacher: jonas,
    kind: 'both',
    classCode: 'B',
    topic: 'Ny lærer: læreplanen for trinn 2, trinnvurdering og ruter',
    when: 'month',
    fromMonth: 1,
    purpose: 'new_teacher',
    added: { at: fromJonas(-7, '20:00'), reason: 'Ny lærer fra <dato>.' },
    executions: [
      {
        at: fromJonas(2, '15:00'),
        method: 'conversation',
        note: 'Veiledningssamtale første uke. Gikk gjennom læreplanen for trinn 2, hvordan vi gjør trinnvurdering her, og hvilke ruter vi bruker.',
      },
    ],
  },
  {
    key: 'jonas-oppfolging',
    teacher: jonas,
    kind: 'control',
    classCode: 'B',
    topic: 'Ny hospitering, trinn 3',
    when: 'month',
    fromMonth: 2,
    purpose: 'new_teacher',
    added: { at: fromJonas(-7, '20:05'), reason: 'Ny lærer fra <dato>.' },
  },
]

// Mats's employment in the season year (spec 0039, AC-4).
export const matsEmployment = {
  from: { year: 'season', month: 6, day: 1 },
  to: { year: 'season', month: 8, day: 15 },
} as const satisfies Readonly<Record<string, DemoDay>>
