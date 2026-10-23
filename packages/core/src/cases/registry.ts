import { type CaseTypeDefinition, stepRoles } from './define.ts'
import { deviation } from './types/deviation.ts'
import { followUp } from './types/follow-up.ts'
import { hospitering } from './types/hospitering.ts'
import { meeting } from './types/meeting.ts'
import { teaDeviation } from './types/tea-deviation.ts'
import { type CaseStage, caseAudiences, casePersonRoles } from './values.ts'

export type CaseTypeRegistry = Readonly<Record<string, CaseTypeDefinition>>

export type CaseTypeCheck =
  | { readonly ok: true; readonly value: CaseTypeDefinition }
  | { readonly ok: false; readonly error: readonly string[] }

// Keys end up in generated SQL and in Paraglide message keys.
const keyPattern = /^[a-z][a-z0-9_]*$/
const prefixPattern = /^[A-ZÆØÅ]{2,4}$/
const stageRank: Record<CaseStage, number> = {
  new: 0,
  in_progress: 1,
  closed: 2,
  cancelled: 2,
}

export function validateCaseType(
  def: CaseTypeDefinition,
  others: readonly CaseTypeDefinition[] = Object.values(caseTypes),
): CaseTypeCheck {
  const steps = Object.entries(def.steps)
  const stageOf = (key: string): CaseStage | undefined => def.steps[key]?.stage
  const inStage = (stage: CaseStage) =>
    steps.filter(([, s]) => s.stage === stage)
  const rivals = others.filter((o) => o !== def && o.key !== def.key)
  // An audience the type can mean: a leader, the owner, everyone, or one of its person roles.
  const knownAudience = (a: string) =>
    a === 'leader' ||
    a === 'owner' ||
    a === 'everyone' ||
    // The school's active faglig leder (spec 0021, AC-8).
    a === 'faglig_leder' ||
    ((casePersonRoles as readonly string[]).includes(a) &&
      (def.personRoles as readonly string[]).includes(a))

  const moveProblems = steps.flatMap(([from, step]) =>
    step.next.flatMap((to): string[] => {
      const target = stageOf(to)
      if (!target) return [`${from} moves to unknown step ${to}`]
      if (step.stage === 'closed' || step.stage === 'cancelled') {
        return [`${from} is ${step.stage}, only reopen leaves it`]
      }
      if (target === 'cancelled')
        return [
          `${from} moves into cancelled step ${to}, only cancel goes there`,
        ]
      if (stageRank[target] < stageRank[step.stage]) {
        return [`${from} moves back to an earlier stage (${to})`]
      }
      return []
    }),
  )

  const problems = [
    !keyPattern.test(def.key) && `key ${def.key} is not snake_case`,
    ...steps
      .filter(([key]) => !keyPattern.test(key))
      .map(([key]) => `step ${key} is not snake_case`),
    ...Object.keys(def.sections)
      .filter((key) => !keyPattern.test(key))
      .map((key) => `section ${key} is not snake_case`),
    others.some((o) => o !== def && o.key === def.key) &&
      `key ${def.key} is used by another type`,
    !prefixPattern.test(def.prefix) &&
      `prefix ${def.prefix} is not 2 to 4 capital letters`,
    rivals.some((o) => o.prefix === def.prefix) &&
      `prefix ${def.prefix} is used by another type`,
    stageOf(def.initialStep) !== 'new' &&
      `initial step ${def.initialStep} is not a step in new`,
    // A function picks its step from the case (spec 0020, AC-7); `reopen` checks that it names one.
    typeof def.reopenStep === 'string' &&
      stageOf(def.reopenStep) !== 'in_progress' &&
      `reopen step ${def.reopenStep} is not a step in in_progress`,
    inStage('cancelled').length !== 1 &&
      'there must be exactly one step in cancelled',
    inStage('closed').length === 0 && 'there is no step in closed',
    !def.personRoles.includes('reporter') &&
      'reporter is missing from personRoles',
    ...moveProblems,
    !(caseAudiences as readonly string[]).includes(def.defaultAudience) &&
      `default audience ${def.defaultAudience} is unknown`,
    def.creators.length === 0 && 'no role may create it',
    ...Object.entries(def.sections).flatMap(([key, section]): string[] => {
      const covered = (w: string) =>
        section.readers.includes('everyone') ||
        (section.readers as readonly string[]).includes(w)
      return [
        ...[...section.readers, ...section.writers]
          .filter((a) => !knownAudience(a))
          .map((a) => `section ${key} names unknown audience ${a}`),
        ...section.writers
          .filter((w) => !covered(w))
          .map((w) => `section ${key} has writer ${w} outside its readers`),
        ...(section.shareTo && section.kind !== 'entries'
          ? [`section ${key} shares, but only entries sections can`]
          : []),
        ...(section.shareTo && !def.personRoles.includes(section.shareTo)
          ? [`section ${key} shares to ${section.shareTo}, not a person role`]
          : []),
      ]
    }),
    ...def.categories
      .filter((key) => !keyPattern.test(key))
      .map((key) => `category ${key} is not snake_case`),
    new Set(def.categories).size !== def.categories.length &&
      'a category is listed twice',
    def.fields.category === 'absent' &&
      def.categories.length > 0 &&
      'category is absent, but categories are listed',
    def.fields.category !== 'absent' &&
      def.categories.length === 0 &&
      `category is ${def.fields.category}, but no categories are listed`,
    ...def.reasonRequired
      .filter(({ from, to }) => !def.steps[from]?.next.includes(to))
      .map(
        ({ from, to }) =>
          `reasonRequired names ${from} to ${to}, which is not a move`,
      ),
    ...def.sectionRequired.flatMap(({ from, to, section }): string[] => [
      ...(def.steps[from]?.next.includes(to)
        ? []
        : [`sectionRequired names ${from} to ${to}, which is not a move`]),
      ...(def.sections[section]?.kind === 'document'
        ? []
        : [
            `sectionRequired names ${section}, which is not a document section`,
          ]),
    ]),
    ...Object.entries(def.stepMovers ?? {}).flatMap(
      ([step, movers]): string[] => [
        ...(def.steps[step] ? [] : [`stepMovers names unknown step ${step}`]),
        ...((movers ?? []) as readonly string[])
          .filter((a) => !knownAudience(a))
          .map((a) => `stepMovers for ${step} names unknown audience ${a}`),
        ...((movers ?? []).length === 0
          ? [`stepMovers for ${step} lets nobody move`]
          : []),
      ],
    ),
    // `can` checks a create's category only when it has one, so a narrowed creator on an
    // optional category could create a case with none (issue 161).
    def.creatorCategories !== undefined &&
      def.fields.category !== 'required' &&
      `creatorCategories is set, but category is ${def.fields.category}`,
    ...Object.entries(def.creatorCategories ?? {}).flatMap(
      ([role, categories]): string[] => [
        ...((def.creators as readonly string[]).includes(role)
          ? []
          : [`creatorCategories names ${role}, which is not a creator`]),
        ...(categories ?? [])
          .filter((c) => !def.categories.includes(c))
          .map(
            (c) => `creatorCategories for ${role} names unknown category ${c}`,
          ),
        ...((categories ?? []).length === 0
          ? [`creatorCategories for ${role} lets it create nothing`]
          : []),
      ],
    ),
    def.refusePastDue === true &&
      def.fields.due === 'absent' &&
      'refusePastDue is set, but due is absent',
    // A derived field is computed (spec 0021, AC-2, AC-5): only the title and the due date can be.
    def.fields.title !== 'required' &&
      def.fields.title !== 'derived' &&
      `title is ${def.fields.title}, but a case always has one`,
    ...(['severity', 'class', 'category'] as const)
      .filter((field) => def.fields[field] === 'derived')
      .map((field) => `${field} is derived, but only title and due can be`),
    def.fields.due === 'derived' &&
      def.derivedDue === undefined &&
      'due is derived, but there is no derivedDue',
    def.fields.due !== 'derived' &&
      def.derivedDue !== undefined &&
      `derivedDue is set, but due is ${def.fields.due}`,
    def.fields.due === 'derived' &&
      def.refusePastDue === true &&
      'refusePastDue is set, but due is derived',
    ...Object.entries(def.sectionSteps ?? {}).flatMap(
      ([section, sectionSteps]): string[] => [
        ...(Object.hasOwn(def.sections, section)
          ? []
          : [`sectionSteps names unknown section ${section}`]),
        ...((sectionSteps ?? []) as readonly string[])
          .filter((step) => !def.steps[step])
          .map(
            (step) => `sectionSteps for ${section} names unknown step ${step}`,
          ),
        ...((sectionSteps ?? []).length === 0
          ? [`sectionSteps for ${section} names no step`]
          : []),
        // A frozen step is written at only by a section that says so (spec 0021, AC-9).
        ...((sectionSteps ?? []) as readonly string[])
          .filter((step) => frozenStage(def.steps[step]?.stage))
          .filter(() => def.sections[section]?.writableWhenFrozen !== true)
          .map(
            (step) =>
              `sectionSteps for ${section} names ${step}, but it is not writableWhenFrozen`,
          ),
      ],
    ),
    ...Object.entries(def.sections)
      .filter(([, section]) => section.writableWhenFrozen === true)
      .filter(
        ([key]) =>
          !(stepsOf(def.sectionSteps, key) ?? []).some((step) =>
            frozenStage(def.steps[step]?.stage),
          ),
      )
      .map(
        ([key]) =>
          `section ${key} is writableWhenFrozen, but its sectionSteps name no closed or cancelled step`,
      ),
    def.sectionRequiredSinceEntry === true &&
      def.sectionRequired.length === 0 &&
      'sectionRequiredSinceEntry is set, but no move needs a section',
    def.categoryCheck !== undefined &&
      def.categories.length === 0 &&
      'categoryCheck is set, but there are no categories',
    // Spec 0026, AC-12: the audiences a case may have, the roles only flows set, and the role
    // that never leads its own case.
    ...(def.allowedAudiences ?? [])
      .filter((a) => !(caseAudiences as readonly string[]).includes(a))
      .map((a) => `allowedAudiences names unknown audience ${a}`),
    def.allowedAudiences !== undefined &&
      def.allowedAudiences.length === 0 &&
      'allowedAudiences allows no audience',
    def.allowedAudiences !== undefined &&
      !def.allowedAudiences.includes(def.defaultAudience) &&
      `default audience ${def.defaultAudience} is not in allowedAudiences`,
    ...(def.flowRoles ?? []).flatMap((role): string[] => [
      ...(def.personRoles.includes(role)
        ? []
        : [`flowRoles names ${role}, which is not a person role`]),
      ...(role === 'reporter' ? ['flowRoles names reporter'] : []),
      ...(stepRoles(def).includes(role)
        ? [`flowRoles names ${role}, which is a step role`]
        : []),
    ]),
    def.observedNotLeader !== undefined &&
      !def.personRoles.includes(def.observedNotLeader) &&
      `observedNotLeader names ${def.observedNotLeader}, which is not a person role`,
    ...(def.spawns ?? []).flatMap((key): string[] => [
      ...(key === def.key ? [`spawns names the type itself`] : []),
      ...(key !== def.key && !others.some((o) => o.key === key)
        ? [`spawns names unknown type ${key}`]
        : []),
    ]),
  ].filter((p): p is string => typeof p === 'string')

  return problems.length === 0
    ? { ok: true, value: def }
    : { ok: false, error: problems }
}

function frozenStage(stage: CaseStage | undefined): boolean {
  return stage === 'closed' || stage === 'cancelled'
}

function stepsOf(
  sectionSteps: CaseTypeDefinition['sectionSteps'],
  key: string,
): readonly string[] | undefined {
  const steps: Readonly<Record<string, readonly string[] | undefined>> =
    sectionSteps ?? {}
  return Object.hasOwn(steps, key) ? steps[key] : undefined
}

// A broken declaration is a bug, so it stops the process at boot.
export function registerCaseTypes(
  defs: readonly CaseTypeDefinition[],
): CaseTypeRegistry {
  const problems = defs.flatMap((def) => {
    const check = validateCaseType(def, defs)
    return check.ok ? [] : check.error.map((p) => `${def.key}: ${p}`)
  })
  if (problems.length > 0) {
    throw new Error(`Invalid case types:\n${problems.join('\n')}`)
  }
  return Object.fromEntries(defs.map((def) => [def.key, def]))
}

// Add a new type here, then run `pnpm db:generate` for the CHECKs it changes.
const registered = [
  deviation,
  followUp,
  meeting,
  teaDeviation,
  hospitering,
] as const

export type CaseTypeKey = (typeof registered)[number]['key']

export const caseTypes: CaseTypeRegistry = registerCaseTypes(registered)

export const caseTypeKeys = registered.map((t) => t.key) as [
  CaseTypeKey,
  ...CaseTypeKey[],
]

// The (type, step, stage) triples the case_file_type_step CHECK is generated from.
export const caseTypeSteps: readonly (readonly [string, string, CaseStage])[] =
  registered.flatMap((t) =>
    Object.entries(t.steps).map(
      ([step, s]) => [t.key, step, (s as { stage: CaseStage }).stage] as const,
    ),
  )

// The (type, category) pairs the case_file_type_category CHECK is generated from (spec 0018).
export const caseTypeCategories: readonly (readonly [string, string])[] =
  registered.flatMap((t) =>
    t.categories.map((category) => [t.key, category] as const),
  )

export function caseTypeOf(
  key: string,
  types: CaseTypeRegistry = caseTypes,
): CaseTypeDefinition {
  const def = types[key]
  // The type CHECK keeps unknown types out of the database, so this is a bug.
  if (!def) throw new Error(`Unknown case type ${key}`)
  return def
}

export function caseReference(
  type: string,
  number: number,
  types: CaseTypeRegistry = caseTypes,
): string {
  return `${caseTypeOf(type, types).prefix}-${number}`
}

// A prefix in any letter case, a dash (or the space the kind badge shows, spec 0032 AC-12), then 1
// to 9 digits with no leading zero, so the number always fits the integer column (spec 0007, AC-9).
const referencePattern = /^([a-zæøå]{2,4})[- ]([1-9][0-9]{0,8})$/i

// `AVV-17` (or `avv-17`, or `AVV 17`) to its type and number. Anything else is nothing, never an
// error.
export function parseReference(
  text: string,
  types: CaseTypeRegistry = caseTypes,
): { readonly type: string; readonly number: number } | undefined {
  const match = referencePattern.exec(text)
  if (!match?.[1] || !match[2]) return undefined
  const prefix = match[1].toUpperCase()
  const def = Object.values(types).find((t) => t.prefix === prefix)
  return def ? { type: def.key, number: Number(match[2]) } : undefined
}
