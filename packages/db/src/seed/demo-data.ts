import type {
  DeviationCategory,
  DeviationConclusion,
  Severity,
} from '@gront-lys/core/cases'
import type {
  CompetenceKind,
  ContinuingEducationPart,
  EmploymentStatus,
} from '@gront-lys/core/people'
import type {
  ExecutionMethod,
  PlanLineKind,
  PlanPurpose,
} from '@gront-lys/core/planning'
import type {
  MemberRole,
  MemberStatus,
  SchoolStatus,
} from '@gront-lys/core/tenancy'

// The demo the seed fills in (spec 0017): plain values, every person made up, every address
// `@example.no`. Dates are days or months counted from the day the seed first runs. The first
// four schools and Ola, Kari, Nils and Per are spec 0012's edge cases; keep their story as is.

export type DemoAddress = {
  readonly street: string
  readonly postcode: string
  readonly city: string
}

export type DemoSchool = {
  readonly slug: string
  readonly name: string
  readonly orgNumber: string
  readonly status: SchoolStatus
  readonly info?: {
    readonly legalName: string
    readonly approvalReference: string
    readonly visit: DemoAddress
    readonly postal: DemoAddress
    readonly contactName: string
    readonly contactPhone: string
    readonly contactEmail: string
  }
}

export type DemoAccount = {
  readonly email: string
  readonly name: string
  readonly systemAdmin?: boolean
}

export type DemoMember = {
  readonly school: string
  // No email: a person without login, found by school and name.
  readonly email?: string
  readonly givenName: string
  readonly familyName: string
  readonly role: MemberRole
  readonly status: MemberStatus
  // The email of the member in the same school who sent the invite.
  readonly invitedBy?: string
}

export type DemoClass = {
  readonly school: string
  readonly classCode: string
  readonly offeredFromDays: number
  readonly teaConfirmedDays?: number
}

export type DemoCompetence = {
  readonly kind: CompetenceKind
  readonly description?: string
  readonly issuer?: string
  readonly validFromDays: number
  readonly validToDays?: number
}

export type DemoCard = {
  readonly school: string
  // Email, or "Given Family" for a person without login.
  readonly person: string
  readonly mobile?: string
  readonly employmentStatus: EmploymentStatus
  readonly employedFromDays: number
  readonly teachesTgk?: boolean
  readonly teachesTim?: boolean
  readonly teachesFirstAid?: boolean
  // Spec 0023: the approval period ends 31 December this many years after this year; none is
  // "Ikke registrert", and starts where the form would prefill it. Each etterutdanning part was
  // completed this many days from today.
  readonly periodEndsYears?: number
  readonly continuingEducation?: readonly {
    readonly part: ContinuingEducationPart
    readonly completedDays: number
  }[]
  readonly competences: readonly DemoCompetence[]
}

// A class authorisation (spec 0015). `validDays` is when the latest check's approval period ends,
// from today; none is a row still waiting for its first check. The school's faglig leder is the
// confirmer.
export type DemoAuthorisation = {
  readonly school: string
  // Email, or "Given Family" for a person without login.
  readonly person: string
  readonly classCode: string
  readonly validDays?: number
}

export type DemoCase = {
  // Turned into the case's fixed id, so a second run finds it.
  readonly key: string
  readonly school: string
  readonly reporter: string
  readonly title: string
  readonly text: string
  readonly category: DeviationCategory
  readonly severity?: Severity
  readonly classCode?: string
  readonly dueDays?: number
  readonly finalStep: 'reported' | 'handling' | 'closed'
  // Written by the faglig leder with the move.
  readonly note?: string
  // Saved by the faglig leder before the close; a close from handling needs it (spec 0018, AC-11).
  readonly conclusion?: DeviationConclusion
}

const year = 365

export const demoSchools: readonly DemoSchool[] = [
  {
    slug: 'trafikkskole-nord',
    name: 'Trafikkskole Nord',
    orgNumber: '910000004',
    status: 'active',
    info: {
      legalName: 'Trafikkskole Nord AS',
      approvalReference: 'SVV 2019/104512',
      visit: { street: 'Storgata 41', postcode: '9008', city: 'Tromsø' },
      postal: { street: 'Postboks 512', postcode: '9255', city: 'Tromsø' },
      contactName: 'Line Strand',
      contactPhone: '+4777000101',
      contactEmail: 'post.nord@example.no',
    },
  },
  {
    slug: 'trafikkskole-sor',
    name: 'Trafikkskole Sør',
    orgNumber: '910000020',
    status: 'active',
    info: {
      legalName: 'Trafikkskole Sør AS',
      approvalReference: 'SVV 2016/88310',
      visit: {
        street: 'Markens gate 18',
        postcode: '4611',
        city: 'Kristiansand',
      },
      postal: {
        street: 'Markens gate 18',
        postcode: '4611',
        city: 'Kristiansand',
      },
      contactName: 'Ola Nordmann',
      contactPhone: '+4738000202',
      contactEmail: 'post.sor@example.no',
    },
  },
  {
    slug: 'trafikkskole-vest',
    name: 'Trafikkskole Vest',
    orgNumber: '910000012',
    status: 'suspended',
  },
  {
    slug: 'trafikkskole-ost',
    name: 'Trafikkskole Øst',
    orgNumber: '910000039',
    status: 'closed',
  },
  {
    slug: 'trafikkskole-midt',
    name: 'Trafikkskole Midt',
    orgNumber: '910000047',
    status: 'active',
    info: {
      legalName: 'Midt Trafikkopplæring AS',
      approvalReference: 'SVV 2021/30077',
      visit: {
        street: 'Kongens gate 7',
        postcode: '7011',
        city: 'Trondheim',
      },
      postal: {
        street: 'Postboks 77 Sentrum',
        postcode: '7401',
        city: 'Trondheim',
      },
      contactName: 'Erik Lunde',
      contactPhone: '+4773000303',
      contactEmail: 'post.midt@example.no',
    },
  },
  // No faglig leder yet, so the admin can show the leader invite live.
  {
    slug: 'trafikkskole-fjord',
    name: 'Trafikkskole Fjord',
    orgNumber: '910000055',
    status: 'active',
  },
]

export const demoAccounts: readonly DemoAccount[] = [
  { email: 'admin@example.no', name: 'Ingrid Solberg', systemAdmin: true },
  { email: 'drift@example.no', name: 'Henrik Dahl', systemAdmin: true },
  { email: 'ola@example.no', name: 'Ola Nordmann' },
  { email: 'kari@example.no', name: 'Kari Nordmann' },
  { email: 'nils@example.no', name: 'Nils Berg' },
  { email: 'silje@example.no', name: 'Silje Hauge' },
  { email: 'anders@example.no', name: 'Anders Lie' },
  { email: 'maria@example.no', name: 'Maria Bakke' },
  { email: 'line@example.no', name: 'Line Strand' },
  { email: 'emma@example.no', name: 'Emma Johansen' },
  { email: 'erik@example.no', name: 'Erik Lunde' },
  { email: 'ida@example.no', name: 'Ida Larsen' },
]

// In order: an inviter comes before the members it invited.
export const demoMembers: readonly DemoMember[] = [
  // Spec 0012's edge cases.
  m('trafikkskole-nord', 'ola@example.no', 'Ola Nordmann', 'teacher'),
  m('trafikkskole-sor', 'ola@example.no', 'Ola Nordmann', 'faglig_leder'),
  {
    ...m('trafikkskole-sor', 'nils@example.no', 'Nils Berg', 'faglig_leder'),
    status: 'invited',
    invitedBy: 'ola@example.no',
  },
  m('trafikkskole-vest', 'ola@example.no', 'Ola Nordmann', 'teacher'),
  m('trafikkskole-nord', undefined, 'Per Hansen', 'teacher'),
  {
    ...m('trafikkskole-nord', 'kari@example.no', 'Kari Nordmann', 'office'),
    status: 'deactivated',
  },
  m('trafikkskole-ost', 'kari@example.no', 'Kari Nordmann', 'faglig_leder'),
  // The demo.
  m('trafikkskole-nord', 'silje@example.no', 'Silje Hauge', 'faglig_leder'),
  m('trafikkskole-nord', 'anders@example.no', 'Anders Lie', 'teacher'),
  m('trafikkskole-nord', 'maria@example.no', 'Maria Bakke', 'teacher'),
  m('trafikkskole-nord', 'line@example.no', 'Line Strand', 'office'),
  m('trafikkskole-sor', 'emma@example.no', 'Emma Johansen', 'teacher'),
  m('trafikkskole-sor', undefined, 'Tor Eriksen', 'teacher'),
  m('trafikkskole-midt', 'erik@example.no', 'Erik Lunde', 'faglig_leder'),
  m('trafikkskole-midt', 'ida@example.no', 'Ida Larsen', 'teacher'),
  m('trafikkskole-midt', undefined, 'Sander Berg', 'teacher'),
]

function m(
  school: string,
  email: string | undefined,
  name: string,
  role: MemberRole,
): DemoMember {
  const [givenName = '', familyName = ''] = name.split(' ')
  return {
    school,
    email,
    givenName,
    familyName,
    role,
    status: email ? 'active' : 'no_login',
  }
}

export const demoClasses: readonly DemoClass[] = [
  c('trafikkskole-nord', 'B', -6 * year, -6 * year + 14),
  c('trafikkskole-nord', 'B78', -4 * year, -4 * year + 10),
  c('trafikkskole-nord', 'BE', -3 * year, -3 * year + 21),
  c('trafikkskole-nord', 'A', -2 * year, -2 * year + 30),
  // Not yet seen in TEA, so the page shows "Ikke sett i TEA".
  c('trafikkskole-nord', 'C1', -20),
  c('trafikkskole-sor', 'B', -9 * year, -9 * year + 7),
  c('trafikkskole-sor', 'B96', -5 * year, -5 * year + 12),
  c('trafikkskole-sor', 'A2', -1 * year, -1 * year + 9),
  c('trafikkskole-midt', 'B', -4 * year, -4 * year + 5),
  c('trafikkskole-midt', 'BE', -2 * year, -2 * year + 18),
  c('trafikkskole-midt', 'C', -1 * year, -1 * year + 25),
]

function c(
  school: string,
  classCode: string,
  offeredFromDays: number,
  teaConfirmedDays?: number,
): DemoClass {
  return { school, classCode, offeredFromDays, teaConfirmedDays }
}

// Teaching first aid needs this, or the card warns "mangler godkjenning".
const firstAidInstructor: DemoCompetence = {
  kind: 'first_aid_instructor',
  description: 'Instruktør i førstehjelp',
  issuer: 'Norsk Folkehjelp',
  validFromDays: -2 * year,
  validToDays: 2 * year,
}

const teacherTraining = (years: number): DemoCompetence => ({
  kind: 'teacher_training',
  description: 'Trafikklærerutdanning',
  issuer: 'Nord universitet',
  validFromDays: -years * year,
})

export const demoCards: readonly DemoCard[] = [
  {
    school: 'trafikkskole-nord',
    person: 'silje@example.no',
    mobile: '+4791000001',
    employmentStatus: 'active',
    employedFromDays: -8 * year,
    teachesTgk: true,
    teachesFirstAid: true,
    periodEndsYears: 0,
    continuingEducation: [
      { part: 'general', completedDays: -300 },
      { part: 'mc', completedDays: -250 },
      { part: 'be', completedDays: -200 },
      { part: 'leader', completedDays: -150 },
    ],
    competences: [
      firstAidInstructor,
      teacherTraining(12),
      {
        kind: 'faglig_leder_training',
        description: 'Kurs for faglig leder',
        issuer: 'Statens vegvesen',
        validFromDays: -7 * year,
      },
    ],
  },
  {
    school: 'trafikkskole-nord',
    person: 'ola@example.no',
    mobile: '+4791000002',
    employmentStatus: 'active',
    employedFromDays: -5 * year,
    teachesTim: true,
    teachesFirstAid: true,
    periodEndsYears: 2,
    competences: [firstAidInstructor, teacherTraining(6)],
  },
  // Spec 0023: the period ends this year with the class A part and the health certificate
  // still owed, so the board shows yellow.
  {
    school: 'trafikkskole-nord',
    person: 'anders@example.no',
    mobile: '+4791000003',
    employmentStatus: 'active',
    employedFromDays: -3 * year,
    teachesTgk: true,
    teachesFirstAid: true,
    periodEndsYears: 0,
    continuingEducation: [{ part: 'general', completedDays: -100 }],
    competences: [
      firstAidInstructor,
      teacherTraining(4),
      {
        kind: 'class_extension',
        description: 'Utvidelse til klasse A',
        issuer: 'Nord universitet',
        validFromDays: -2 * year,
      },
    ],
  },
  // A substitute whose period ends this year with nothing delivered, and no first aid. No period
  // can end before 31 December 2026 (trafikklærerforskriften § 36). The old BE part shows under
  // "Annen registrert etterutdanning", since her BE has run out.
  {
    school: 'trafikkskole-nord',
    person: 'maria@example.no',
    mobile: '+4791000004',
    employmentStatus: 'substitute',
    employedFromDays: -1 * year,
    periodEndsYears: 0,
    continuingEducation: [{ part: 'be', completedDays: -800 }],
    competences: [teacherTraining(2)],
  },
  // Teaches first aid without the instructor competence: the card warns. No period end recorded.
  {
    school: 'trafikkskole-nord',
    person: 'Per Hansen',
    employmentStatus: 'active',
    employedFromDays: -10 * year,
    teachesFirstAid: true,
    competences: [
      teacherTraining(15),
      {
        kind: 'load_securing',
        description: 'Lastsikring for klasse C og CE',
        issuer: 'Statens vegvesen',
        validFromDays: -4 * year,
        validToDays: 1 * year,
      },
    ],
  },
  {
    school: 'trafikkskole-sor',
    person: 'ola@example.no',
    mobile: '+4791000002',
    employmentStatus: 'active',
    employedFromDays: -9 * year,
    teachesTgk: true,
    teachesFirstAid: true,
    periodEndsYears: 1,
    competences: [firstAidInstructor, teacherTraining(6)],
  },
  {
    school: 'trafikkskole-sor',
    person: 'emma@example.no',
    mobile: '+4791000005',
    employmentStatus: 'active',
    employedFromDays: -2 * year,
    teachesTim: true,
    teachesFirstAid: true,
    periodEndsYears: 3,
    competences: [
      firstAidInstructor,
      teacherTraining(3),
      {
        kind: 'be_b96',
        description: 'Opplæring for BE og B96',
        issuer: 'Trafikkskolenes Landsforbund',
        validFromDays: -1 * year,
      },
    ],
  },
  {
    school: 'trafikkskole-sor',
    person: 'Tor Eriksen',
    employmentStatus: 'active',
    employedFromDays: -6 * year,
    periodEndsYears: 2,
    competences: [teacherTraining(7)],
  },
  {
    school: 'trafikkskole-midt',
    person: 'erik@example.no',
    mobile: '+4791000006',
    employmentStatus: 'active',
    employedFromDays: -4 * year,
    teachesTgk: true,
    teachesFirstAid: true,
    periodEndsYears: 4,
    competences: [
      firstAidInstructor,
      teacherTraining(10),
      {
        kind: 'faglig_leder_training',
        description: 'Kurs for faglig leder',
        issuer: 'Statens vegvesen',
        validFromDays: -4 * year,
      },
    ],
  },
  {
    school: 'trafikkskole-midt',
    person: 'ida@example.no',
    mobile: '+4791000007',
    employmentStatus: 'active',
    employedFromDays: -1 * year,
    teachesFirstAid: true,
    periodEndsYears: 2,
    competences: [firstAidInstructor, teacherTraining(1)],
  },
  {
    school: 'trafikkskole-midt',
    person: 'Sander Berg',
    employmentStatus: 'substitute',
    employedFromDays: -200,
    periodEndsYears: 3,
    competences: [teacherTraining(5)],
  },
]

// Nord fills every inbox group; Sør and Midt get one open case each.
export const demoCases: readonly DemoCase[] = [
  {
    key: 'nord-morkekjoring',
    school: 'trafikkskole-nord',
    reporter: 'anders@example.no',
    title: 'Tre elever i bilen på mørkekjøringsdemonstrasjonen',
    text: 'Mørkekjøringsdemonstrasjonen i går kveld ble kjørt med tre elever i bilen fordi en elev byttet tid i siste liten. Forskriften tillater høyst to i bilen. Elevene må få den delen på nytt.',
    category: 'broken_routine',
    severity: 'high',
    classCode: 'B',
    dueDays: 3,
    finalStep: 'reported',
  },
  {
    key: 'nord-sjekkliste-bane',
    school: 'trafikkskole-nord',
    reporter: 'ola@example.no',
    title: 'Sjekklisten før sikkerhetskurs på bane manglet',
    text: 'Sjekklisten for bil og utstyr før sikkerhetskurs på bane var ikke fylt ut. Kurset ble gjennomført, men vi må sikre at listen brukes hver gang.',
    category: 'broken_routine',
    severity: 'medium',
    classCode: 'B',
    dueDays: -5,
    finalStep: 'handling',
    note: 'Ny sjekkliste er laget. Tar den opp på neste lærermøte.',
  },
  {
    key: 'nord-dobbeltpedal',
    school: 'trafikkskole-nord',
    reporter: 'maria@example.no',
    title: 'Slakk bremsepedal på dobbeltpedal i bil 3',
    text: 'Dobbeltpedalen på passasjersiden i bil 3 føles slakk og tar sent. Bilen er satt bort til den er sjekket.',
    category: 'equipment',
    severity: 'critical',
    dueDays: 20,
    finalStep: 'handling',
    note: 'Bilen er bestilt inn på verksted.',
  },
  {
    key: 'nord-tea-registrering',
    school: 'trafikkskole-nord',
    reporter: 'line@example.no',
    title: 'Gjennomført obligatorisk kurs ble ikke registrert i TEA i tide',
    text: 'Et gjennomført trinn 2 kurs ble registrert i TEA etter fem dager i stedet for innen fire. Registreringen er nå på plass.',
    category: 'broken_routine',
    severity: 'low',
    finalStep: 'closed',
    note: 'Rutinen for registrering er gjennomgått med kontoret.',
    conclusion: {
      text: 'Registreringen kom en dag for sent fordi kontoret ventet på kursbeviset. Kontoret registrerer nå samme dag som kurset er ferdig.',
      outcome: 'confirmed',
    },
  },
  {
    key: 'nord-timeplan-tgk',
    school: 'trafikkskole-nord',
    reporter: 'silje@example.no',
    title: 'Dobbeltbooket klasserom til trafikalt grunnkurs',
    text: 'To grupper på trafikalt grunnkurs var satt opp i samme rom samme kveld. Den ene gruppen ble flyttet.',
    category: 'other',
    finalStep: 'reported',
  },
  {
    key: 'sor-mc-bane',
    school: 'trafikkskole-sor',
    reporter: 'emma@example.no',
    title: 'MC-elev veltet på banen under bremseøvelse',
    text: 'Elev 2291 veltet i lav fart under bremseøvelsen på banen. Kjeglene sto for tett etter at vi la om øvelsen, og ingen sjekket oppsettet før vi startet. Øvelsen ble stoppet.',
    category: 'broken_routine',
    severity: 'medium',
    classCode: 'A2',
    dueDays: 10,
    finalStep: 'reported',
  },
  {
    key: 'midt-glatt-ovingsbane',
    school: 'trafikkskole-midt',
    reporter: 'ida@example.no',
    title: 'Glatt underlag på øvingsplassen',
    text: 'Øvingsplassen var islagt ved oppstart av morgentimene og var ikke strødd. Vi ventet med manøvrering til det var strødd.',
    category: 'near_miss',
    severity: 'medium',
    dueDays: 7,
    finalStep: 'handling',
    note: 'Avtale om strøing før klokken sju er på plass.',
  },
]

// A follow up the faglig leder gave a teacher (spec 0019), so "Tiltak" and the teacher's inbox
// show one. Written by the school's faglig leder.
export type DemoFollowUp = {
  readonly key: string
  readonly school: string
  readonly owner: string
  readonly title: string
  readonly dueDays: number
}

export const demoFollowUps: readonly DemoFollowUp[] = [
  {
    key: 'nord-tiltak-kryssovelse',
    school: 'trafikkskole-nord',
    owner: 'anders@example.no',
    title: 'Mer kryssøving før førerprøven',
    dueDays: 14,
  },
]

// A faglig leder's own hospitering (spec 0026), planned by the school's faglig leder for a teacher
// `daysAgo` days before the run, moved to "Gjennomført, skrives" and with the observation written,
// so the observed teacher has their reflection and the joint closing still to write.
export type DemoHospitering = {
  readonly key: string
  readonly school: string
  readonly observed: string
  readonly title: string
  readonly daysAgo: number
  readonly classCode: string
  readonly purpose: string
  readonly observation: string
}

export const demoHospiteringer: readonly DemoHospitering[] = [
  {
    key: 'nord-hospitering-kjoretime',
    school: 'trafikkskole-nord',
    observed: 'maria@example.no',
    title: 'Faglig leders hospitering',
    daysAgo: 2,
    classCode: 'B',
    purpose:
      'Se hvordan trafikalt grunnkurs følges opp i de første kjøretimene.',
    observation:
      'Timen hadde et tydelig mål, og eleven fikk prøve krysset tre ganger før oppsummeringen.',
  },
]

// The annual plan of the current Oslo year (spec 0025), made by the school's faglig leder with
// a line per teacher and one guidance recorded, so "Årsplan" shows a planned, a done and (from
// July) an overdue line. Teachers are named as in `demoMembers`; a line `thisMonth` falls in the
// month the seed runs.
export type DemoPlanLine = {
  readonly key: string
  readonly teacher: string
  readonly kind: PlanLineKind
  readonly classCode: string | undefined
  readonly topic: string
  readonly when: 'thisMonth' | 'first_half' | 'second_half'
  readonly purpose: PlanPurpose
  // A guidance recorded on the line, `daysAgo` days before the run (never before 1 January).
  readonly done?: {
    readonly method: ExecutionMethod
    readonly note: string
    readonly daysAgo: number
  }
}

export type DemoPlan = {
  readonly key: string
  readonly school: string
  readonly method: string
  readonly lines: readonly DemoPlanLine[]
}

export const demoPlans: readonly DemoPlan[] = [
  {
    key: 'nord-arsplan',
    school: 'trafikkskole-nord',
    method:
      'Nye lærere får veiledningssamtale og hospitering i timen første halvår. Erfarne lærere får én kontroll i året, med gjennomgang av elevdokumentasjon.',
    lines: [
      {
        key: 'anders',
        teacher: 'Anders Lie',
        kind: 'both',
        classCode: 'B',
        topic: 'Kjøring i by, trinn 3',
        when: 'thisMonth',
        purpose: 'routine',
        done: {
          method: 'conversation',
          note: 'Gikk gjennom trinn 3 og kjøring i rundkjøring. Avtalt hospitering neste måned.',
          daysAgo: 3,
        },
      },
      {
        key: 'maria',
        teacher: 'Maria Bakke',
        kind: 'control',
        classCode: undefined,
        topic: 'Gjennomgang av elevdokumentasjon',
        when: 'first_half',
        purpose: 'routine',
      },
      {
        key: 'per',
        teacher: 'Per Hansen',
        kind: 'guidance',
        classCode: 'B',
        topic: 'Oppfølging av ny lærer',
        when: 'second_half',
        purpose: 'new_teacher',
      },
    ],
  },
]

// TEA deviations a teacher reported (spec 0021), one at each step, so "Meld TEA-avvik", the case
// page, its step sections and the leader's inbox show them with their four day chips. The faglig
// leder works each one up to its `step`, saving every step's section on the way (AC-7). The title
// is built as the app builds it, from the error type, the class and the training date, never the
// elevnummer.
export type DemoTeaDeviation = {
  readonly key: string
  readonly school: string
  readonly reporter: string
  // The words of the error type, for the title.
  readonly errorWords: string
  readonly category:
    | 'not_registered'
    | 'wrong_date'
    | 'wrong_student'
    | 'wrong_course'
    | 'duplicate'
  readonly classCode: string
  // The training was this many days before the seed runs.
  readonly trainingDaysAgo: number
  // It was reported in TSK this many days before the seed runs (a content error); none when the
  // training was never reported.
  readonly tskReportedDaysAgo?: number
  readonly studentReference: string
  readonly foundWhere: 'reporting' | 'tea_check'
  readonly text: string
  readonly step: 'reported' | 'correcting' | 'verifying' | 'closed'
  // Who fixes it in TSK from "Start retting" (spec 0035, AC-2); the reporter when left out.
  readonly corrector?: string
  // The optional parts the faglig leder adds at "Til faglig leder" (spec 0035, AC-6).
  readonly parts?: readonly (
    | 'investigation'
    | 'notification'
    | 'verification'
  )[]
  // A closed case's final report entry, shared with the reporter.
  readonly finalReport?: string
}

export const demoTeaDeviations: readonly DemoTeaDeviation[] = [
  {
    key: 'nord-tea-ikke-meldt',
    school: 'trafikkskole-nord',
    reporter: 'anders@example.no',
    errorWords: 'Ikke meldt inn',
    category: 'not_registered',
    classCode: 'B',
    trainingDaysAgo: 2,
    studentReference: '40213',
    foundWhere: 'reporting',
    text: 'Trinn 2-timen ble ikke meldt inn i TSK etter kjøringen. Oppdaget da jeg skulle melde inn neste time.',
    step: 'reported',
  },
  {
    key: 'nord-tea-feil-dato',
    school: 'trafikkskole-nord',
    reporter: 'anders@example.no',
    errorWords: 'Feil dato',
    category: 'wrong_date',
    classCode: 'B',
    trainingDaysAgo: 9,
    tskReportedDaysAgo: 8,
    studentReference: '40188',
    foundWhere: 'tea_check',
    text: 'Mørkekjøringen står med feil dato i TSK.',
    step: 'correcting',
    // The office fixes it (spec 0035, AC-2).
    corrector: 'line@example.no',
  },
  {
    key: 'nord-tea-feil-elev',
    school: 'trafikkskole-nord',
    reporter: 'anders@example.no',
    errorWords: 'Registrert på feil elev',
    category: 'wrong_student',
    classCode: 'B',
    trainingDaysAgo: 6,
    tskReportedDaysAgo: 5,
    studentReference: '40231',
    foundWhere: 'reporting',
    text: 'Sikkerhetskurs på bane ble registrert på en annen elev med samme etternavn.',
    step: 'correcting',
  },
  {
    key: 'nord-tea-dobbelt',
    school: 'trafikkskole-nord',
    reporter: 'anders@example.no',
    errorWords: 'Registrert dobbelt',
    category: 'duplicate',
    classCode: 'B',
    trainingDaysAgo: 12,
    tskReportedDaysAgo: 11,
    studentReference: '40102',
    foundWhere: 'tea_check',
    text: 'Trinn 2-timen står to ganger i TSK.',
    step: 'verifying',
    corrector: 'line@example.no',
    parts: ['notification'],
  },
  {
    key: 'nord-tea-feil-kurs',
    school: 'trafikkskole-nord',
    reporter: 'anders@example.no',
    errorWords: 'Feil kurs eller trinn',
    category: 'wrong_course',
    classCode: 'B',
    trainingDaysAgo: 14,
    tskReportedDaysAgo: 12,
    studentReference: '40077',
    foundWhere: 'tea_check',
    text: 'Timen er meldt inn som trinn 2, men var trinn 3.',
    step: 'verifying',
  },
  {
    key: 'nord-tea-lukket',
    school: 'trafikkskole-nord',
    reporter: 'anders@example.no',
    errorWords: 'Ikke meldt inn',
    category: 'not_registered',
    classCode: 'B',
    trainingDaysAgo: 20,
    studentReference: '40050',
    foundWhere: 'reporting',
    text: 'Glattkjøringen ble ikke meldt inn.',
    step: 'closed',
    parts: ['investigation', 'verification'],
    finalReport:
      'Opplæringen er meldt inn i TSK og kontrollert i TEA. Rutinen for innmelding samme dag er gått gjennom med lærerne.',
  },
]

// The accounts spec 0014 AC-4 holds to two factor: system admins and active faglige ledere.
export function needsTwoFactor(email: string): boolean {
  const account = demoAccounts.find((a) => a.email === email)
  return (
    account?.systemAdmin === true ||
    demoMembers.some(
      (member) =>
        member.email === email &&
        member.role === 'faglig_leder' &&
        member.status === 'active',
    )
  )
}

// The readiness board (spec 0022) shows one class of each tone at Trafikkskole Nord: B, B78 and
// BE ready, A "Bør sjekkes" (Silje's cover runs out within 90 days), C1 "Må fikses" (nobody covers
// it, and it is not in TEA). Maria's BE has run out and Ola's B waits for its check. Sør lacks
// cover for A2; Midt is ready.
export const demoAuthorisations: readonly DemoAuthorisation[] = [
  a('trafikkskole-nord', 'silje@example.no', 'B', 3 * year),
  a('trafikkskole-nord', 'silje@example.no', 'BE', 2 * year),
  a('trafikkskole-nord', 'silje@example.no', 'A', 60),
  a('trafikkskole-nord', 'anders@example.no', 'B', 4 * year),
  a('trafikkskole-nord', 'anders@example.no', 'A', 3 * year),
  a('trafikkskole-nord', 'maria@example.no', 'B', 2 * year),
  a('trafikkskole-nord', 'maria@example.no', 'BE', -30),
  a('trafikkskole-nord', 'ola@example.no', 'B'),
  a('trafikkskole-nord', 'Per Hansen', 'B', 1 * year),
  a('trafikkskole-sor', 'ola@example.no', 'B', 3 * year),
  a('trafikkskole-sor', 'ola@example.no', 'BE', 3 * year),
  a('trafikkskole-sor', 'emma@example.no', 'B', 2 * year),
  a('trafikkskole-sor', 'emma@example.no', 'A2', 2 * year),
  a('trafikkskole-sor', 'Tor Eriksen', 'B96', 1 * year),
  a('trafikkskole-midt', 'erik@example.no', 'B', 4 * year),
  a('trafikkskole-midt', 'erik@example.no', 'BE', 4 * year),
  a('trafikkskole-midt', 'erik@example.no', 'C', 2 * year),
  a('trafikkskole-midt', 'ida@example.no', 'B', 3 * year),
  a('trafikkskole-midt', 'ida@example.no', 'C', 2 * year),
  a('trafikkskole-midt', 'Sander Berg', 'BE', 1 * year),
]

function a(
  school: string,
  person: string,
  classCode: string,
  validDays?: number,
): DemoAuthorisation {
  return validDays === undefined
    ? { school, person, classCode }
    : { school, person, classCode, validDays }
}
