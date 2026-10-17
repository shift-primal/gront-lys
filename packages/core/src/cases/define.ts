import type { z } from 'zod'
import type { MemberRole } from '../tenancy/values.ts'
import {
  type Audience,
  type CasePersonRole,
  type CaseStage,
  casePersonRoles,
  type SectionKind,
} from './values.ts'

export type FieldRule = 'required' | 'optional' | 'absent'

export const defaultOwners = ['faglig_leder', 'creator'] as const
export type DefaultOwner = (typeof defaultOwners)[number]

export type StepDefinition<Step extends string> = {
  readonly stage: CaseStage
  readonly next: readonly Step[]
}

// Who, among those who see a case, reads or writes a part of it (spec 0004): a leader of the
// case, its owner, a person on it in a role, or everyone who sees it.
export type CaseAudience = 'leader' | 'owner' | 'everyone' | CasePersonRole

export type SectionDefinition = {
  readonly kind: SectionKind
  readonly schema: z.ZodType<Record<string, unknown>>
  readonly readers: readonly CaseAudience[]
  // Always covered by `readers`, so nobody writes what they cannot read.
  readonly writers: readonly CaseAudience[]
  // Entries sections only: a leader may share single entries with the `affected` people.
  readonly shareTo?: 'affected'
}

export type CaseTypeDefinition<
  Step extends string = string,
  Section extends string = string,
> = {
  readonly key: string
  readonly prefix: string
  // Step keys are inferred from `steps` alone, so a typo elsewhere is a type error.
  readonly steps: { readonly [K in Step]: StepDefinition<NoInfer<Step>> }
  readonly initialStep: NoInfer<Step>
  readonly reopenStep: NoInfer<Step>
  // Moves the type wants explained.
  readonly reasonRequired: readonly {
    readonly from: NoInfer<Step>
    readonly to: NoInfer<Step>
  }[]
  // Moves that need a saved `document` section first (spec 0018, AC-11), such as a conclusion
  // before a deviation closes from handling. A redacted snapshot still counts as saved.
  readonly sectionRequired: readonly {
    readonly from: NoInfer<Step>
    readonly to: NoInfer<Step>
    readonly section: NoInfer<Section>
  }[]
  // The category keys a case of this type may carry (spec 0018, AC-1), possibly none. They
  // generate the `case_file_type_category` CHECK and the UI's words.
  readonly categories: readonly string[]
  readonly fields: {
    readonly severity: FieldRule
    readonly class: FieldRule
    readonly due: FieldRule
    // `absent` exactly when `categories` is empty.
    readonly category: FieldRule
  }
  readonly personRoles: readonly CasePersonRole[]
  // Who owns a new case the input names no owner for, and who counts as the default owner in the
  // create check (`ownerIsDefault`, spec 0004 AC-8): the school's active faglig leder (else the
  // creator), or the creator (spec 0019, AC-2; spec 0020, AC-2: follow ups and meetings).
  readonly defaultOwner: DefaultOwner
  // Per step, the audiences who may move a case out of it (spec 0019, AC-6). At a step listed
  // here this list replaces the leader-or-owner rule for `changeStep`; cancel and reopen stay
  // leaders only. A step left out keeps the rule.
  readonly stepMovers?: {
    readonly [K in NoInfer<Step>]?: readonly CaseAudience[]
  }
  // Whether a new case nobody has taken yet lands in a leader's inbox as "vurder" (spec 0007,
  // AC-3). True when left out; a follow up always has its owner, so it says false (spec 0019,
  // AC-8).
  readonly inboxLeadersSeeNew?: boolean
  // The types a case of this type can be the source of, through "create from" (spec 0019,
  // AC-10): a deviation spawns follow ups. None when left out; never the type itself.
  readonly spawns?: readonly string[]
  // Roles that may create a case of this type.
  readonly creators: readonly MemberRole[]
  // Per creator role, the only categories that role may create (spec 0020, AC-2): office plans
  // staff meetings and "other" only. A creator not listed may create every category; `can`
  // enforces it on the create action's `category`.
  readonly creatorCategories?: Partial<Record<MemberRole, readonly string[]>>
  // A new case may not be due before today in Europe/Oslo (`due_in_past`, spec 0019 AC-2); a
  // later move to a past date with a reason stays allowed (spec 0003). A meeting leaves it out,
  // since one may be recorded after it was held (spec 0020, AC-3).
  readonly refusePastDue?: boolean
  readonly defaultAudience: Audience
  readonly notesReaders: readonly CaseAudience[]
  // Who sees every person on the case; anyone else sees only their own place on it.
  readonly peopleReaders: readonly CaseAudience[]
  readonly sections: Readonly<Record<Section, SectionDefinition>>
}

// Labels never live here: the UI reads Paraglide messages keyed by type, step and section.
export function defineCaseType<
  const Step extends string,
  const Section extends string,
>(def: CaseTypeDefinition<Step, Section>): CaseTypeDefinition<Step, Section> {
  return def
}

// The person roles a type's `stepMovers` names (spec 0019, AC-6), for one step or for any: a
// place on a case held only while it sits at that step, such as the controller in `for_control`.
// Only the flow that enters the step sets it (`sendToControl`), leaving the step removes it, and
// no plain person change may add or remove it.
export function stepRoles(
  def: Pick<CaseTypeDefinition, 'stepMovers'>,
  step?: string,
): readonly CasePersonRole[] {
  const movers = def.stepMovers ?? {}
  const audiences = Object.entries(movers).flatMap(([key, list]) =>
    step === undefined || key === step ? (list ?? []) : [],
  )
  return casePersonRoles.filter((role) => audiences.includes(role))
}
