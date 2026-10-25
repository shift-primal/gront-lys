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
  DeputyArea,
  MemberRole,
  MemberStatus,
  SchoolStatus,
} from '@gront-lys/core/tenancy'
import type { DemoDay } from './demo-calendar.ts'
import { matsEmployment } from './demo-story.ts'

// The demo the seed fills in (spec 0017): plain values, every person made up, every address
// `@example.no`. Dates are days or months counted from the day the seed first runs. The first
// four schools and Ola, Kari, Nils and Per are spec 0012's edge cases; keep their story as is.
// Nord's year of cases, plans and meetings is the story in `demo-story.ts` (spec 0039).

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
  // Days from today, or a story day (spec 0039).
  readonly employedFrom: number | DemoDay
  readonly employedTo?: DemoDay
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
// from today, or `periodEnd` the member's approval period end (spec 0039); none is a row still
// waiting for its first check. The school's faglig leder is the confirmer, on `checkedOn` (60 days
// ago when unset).
export type DemoAuthorisation = {
  readonly school: string
  // Email, or "Given Family" for a person without login.
  readonly person: string
  readonly classCode: string
  readonly validDays?: number | 'periodEnd'
  readonly checkedOn?: DemoDay
}

// A deputy area (spec 0015) assigned this many days ago, its practice confirmed by the school's
// faglig leder. Written on the owner connection, since the app always assigns today (spec 0039).
export type DemoDeputyArea = {
  readonly school: string
  readonly person: string
  readonly area: DeputyArea
  readonly assignedDays: number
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
  { email: 'kristian@example.no', name: 'Kristian Moen' },
  { email: 'jonas@example.no', name: 'Jonas Moe' },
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
  // Spec 0039: the MC medansvarlig, a new teacher, and the summer substitute who has left.
  m('trafikkskole-nord', 'kristian@example.no', 'Kristian Moen', 'deputy_lead'),
  m('trafikkskole-nord', 'jonas@example.no', 'Jonas Moe', 'teacher'),
  m('trafikkskole-nord', undefined, 'Mats Eide', 'teacher'),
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
  c('trafikkskole-nord', 'A2', -3 * year, -3 * year + 30),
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
  issuer: 'Norsk Førstehjelpsråd',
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
    employedFrom: -14 * year,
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
      teacherTraining(24),
      {
        kind: 'faglig_leder_training',
        description: 'Kurs for faglig leder',
        issuer: 'Statens vegvesen',
        validFromDays: -14 * year,
      },
    ],
  },
  {
    school: 'trafikkskole-nord',
    person: 'ola@example.no',
    mobile: '+4791000002',
    employmentStatus: 'active',
    employedFrom: -5 * year,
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
    employedFrom: -11 * year,
    teachesTgk: true,
    teachesFirstAid: true,
    periodEndsYears: 0,
    continuingEducation: [{ part: 'general', completedDays: -100 }],
    competences: [
      firstAidInstructor,
      teacherTraining(11),
      {
        kind: 'class_extension',
        description: 'Utvidelse til klasse A',
        issuer: 'Nord universitet',
        validFromDays: -2 * year,
      },
    ],
  },
  // A substitute whose period ends this year with nothing delivered, and no first aid. No period
  // can end before 31 December 2026 (trafikklærerforskriften § 36), so her BE waits for its
  // first check (spec 0039, AC-5).
  {
    school: 'trafikkskole-nord',
    person: 'maria@example.no',
    mobile: '+4791000004',
    employmentStatus: 'substitute',
    employedFrom: -1 * year,
    periodEndsYears: 0,
    continuingEducation: [{ part: 'be', completedDays: -800 }],
    competences: [teacherTraining(2)],
  },
  // Teaches first aid without the instructor competence: the card warns. No period end recorded.
  {
    school: 'trafikkskole-nord',
    person: 'Per Hansen',
    employmentStatus: 'active',
    employedFrom: -10 * year,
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
  // Spec 0039: the MC medansvarlig, whose period ends this year with the MC part still owed.
  {
    school: 'trafikkskole-nord',
    person: 'kristian@example.no',
    mobile: '+4791000008',
    employmentStatus: 'active',
    employedFrom: -7 * year,
    periodEndsYears: 0,
    continuingEducation: [{ part: 'general', completedDays: -420 }],
    competences: [
      teacherTraining(9),
      {
        kind: 'class_extension',
        description: 'Utvidelse til klasse A',
        issuer: 'Nord universitet',
        validFromDays: -6 * year,
      },
    ],
  },
  // A new teacher, from Jonas's start day, fresh from his training.
  {
    school: 'trafikkskole-nord',
    person: 'jonas@example.no',
    mobile: '+4791000009',
    employmentStatus: 'active',
    employedFrom: { fromJonas: 0 },
    periodEndsYears: 5,
    competences: [
      {
        kind: 'teacher_training',
        description: 'Trafikklærerutdanning',
        issuer: 'Nord universitet',
        validFromDays: -120,
      },
    ],
  },
  // The MC summer substitute: inserted as a substitute, then `left` once the story is written.
  {
    school: 'trafikkskole-nord',
    person: 'Mats Eide',
    employmentStatus: 'substitute',
    employedFrom: matsEmployment.from,
    employedTo: matsEmployment.to,
    periodEndsYears: 2,
    competences: [
      teacherTraining(5),
      {
        kind: 'class_extension',
        description: 'Utvidelse til klasse A',
        issuer: 'Nord universitet',
        validFromDays: -4 * year,
      },
    ],
  },
  {
    school: 'trafikkskole-sor',
    person: 'ola@example.no',
    mobile: '+4791000002',
    employmentStatus: 'active',
    employedFrom: -9 * year,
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
    employedFrom: -2 * year,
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
    employedFrom: -6 * year,
    periodEndsYears: 2,
    competences: [teacherTraining(7)],
  },
  {
    school: 'trafikkskole-midt',
    person: 'erik@example.no',
    mobile: '+4791000006',
    employmentStatus: 'active',
    employedFrom: -4 * year,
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
    employedFrom: -1 * year,
    teachesFirstAid: true,
    periodEndsYears: 2,
    competences: [firstAidInstructor, teacherTraining(1)],
  },
  {
    school: 'trafikkskole-midt',
    person: 'Sander Berg',
    employmentStatus: 'substitute',
    employedFrom: -200,
    periodEndsYears: 3,
    competences: [teacherTraining(5)],
  },
]

// Two of Nord's cases from spec 0017, beside its story (spec 0039); Sør and Midt get one open
// case each.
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
// BE ready, A and A2 "Må fikses" from October (Kristian is their only cover, and his MC part is
// missing with his period ending 31 December: issue 238), C1 "Må fikses" (nobody covers it, and it
// is not in TEA). Silje holds no A: the
// school teaches MC through its medansvarlig (spec 0039, AC-5). Maria's BE waits for its check,
// and Mats's were checked before his first bane day. Sør lacks cover for A2; Midt is ready.
// Silje checked Mats's approvals a week before his first bane day (spec 0039, AC-4).
const matsChecked: DemoDay = { year: 'season', month: 5, day: 25 }

export const demoAuthorisations: readonly DemoAuthorisation[] = [
  a('trafikkskole-nord', 'silje@example.no', 'B', 3 * year),
  a('trafikkskole-nord', 'silje@example.no', 'BE', 2 * year),
  a('trafikkskole-nord', 'kristian@example.no', 'A', 'periodEnd'),
  a('trafikkskole-nord', 'kristian@example.no', 'A2', 'periodEnd'),
  a('trafikkskole-nord', 'anders@example.no', 'B', 4 * year),
  a('trafikkskole-nord', 'anders@example.no', 'BE', 4 * year),
  a('trafikkskole-nord', 'anders@example.no', 'A', 3 * year),
  a('trafikkskole-nord', 'maria@example.no', 'B', 2 * year),
  a('trafikkskole-nord', 'maria@example.no', 'BE'),
  a('trafikkskole-nord', 'jonas@example.no', 'B', 5 * year),
  a('trafikkskole-nord', 'ola@example.no', 'B', 3 * year),
  a('trafikkskole-nord', 'Per Hansen', 'B', 1 * year),
  a('trafikkskole-nord', 'Per Hansen', 'C1'),
  {
    ...a('trafikkskole-nord', 'Mats Eide', 'A', 2 * year),
    checkedOn: matsChecked,
  },
  {
    ...a('trafikkskole-nord', 'Mats Eide', 'A2', 2 * year),
    checkedOn: matsChecked,
  },
  {
    ...a('trafikkskole-nord', 'Mats Eide', 'B', 2 * year),
    checkedOn: matsChecked,
  },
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

// Kristian has held MC for two years (spec 0039, AC-5).
export const demoDeputyAreas: readonly DemoDeputyArea[] = [
  {
    school: 'trafikkskole-nord',
    person: 'kristian@example.no',
    area: 'mc',
    assignedDays: 2 * year,
  },
]

function a(
  school: string,
  person: string,
  classCode: string,
  validDays?: number | 'periodEnd',
): DemoAuthorisation {
  return validDays === undefined
    ? { school, person, classCode }
    : { school, person, classCode, validDays }
}
