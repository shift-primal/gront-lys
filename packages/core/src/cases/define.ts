import type { z } from 'zod'
import type { MemberRole } from '../tenancy/values.ts'
import type { CaseError, CaseEvent, CaseState } from './case.ts'
import {
  type Audience,
  type CasePersonRole,
  type CaseStage,
  casePersonRoles,
  type DueEnd,
  type SectionKind,
} from './values.ts'

// `derived`: core computes the value and nobody types it (spec 0021, AC-2, AC-5): a TEA
// deviation's title is built by the edge at create and never changed, its due date comes from the
// type's `derivedDue`.
export type FieldRule = 'required' | 'optional' | 'absent' | 'derived'

export const defaultOwners = ['faglig_leder', 'creator'] as const
export type DefaultOwner = (typeof defaultOwners)[number]

export type StepDefinition<Step extends string> = {
  readonly stage: CaseStage
  readonly next: readonly Step[]
}

// Who, among those who see a case, reads or writes a part of it (spec 0004): a leader of the
// case, its owner, a person on it in a role, or everyone who sees it. `faglig_leder` is the
// school's active faglig leder only, never a deputy, whatever the area or audience (spec 0021,
// AC-8).
export type CaseAudience =
  | 'leader'
  | 'owner'
  | 'everyone'
  | 'faglig_leder'
  | CasePersonRole

export type SectionDefinition = {
  readonly kind: SectionKind
  readonly schema: z.ZodType<Record<string, unknown>>
  readonly readers: readonly CaseAudience[]
  // Always covered by `readers`, so nobody writes what they cannot read.
  readonly writers: readonly CaseAudience[]
  // Entries sections only: a leader who may write the section shares single entries with the
  // people in this role, the `affected` teacher of a deviation or the `reporter` of a TEA
  // deviation's final report (spec 0021, AC-9).
  readonly shareTo?: 'affected' | 'reporter'
  // Written on a closed or cancelled case too, at the frozen steps its `sectionSteps` lists (spec
  // 0021, AC-9: a TEA deviation's final report after it closed).
  readonly writableWhenFrozen?: boolean
}

// The saved content of a case's document sections by key, as `derivedDue` and `deriveSection`
// read them (spec 0021, AC-5, AC-6).
export type SectionContents = Readonly<
  Record<string, Readonly<Record<string, unknown>> | undefined>
>

export type CaseTypeDefinition<
  Step extends string = string,
  Section extends string = string,
> = {
  readonly key: string
  readonly prefix: string
  // What `dueOn` means (spec 0032, AC-13): a `deadline` to meet, or the `date` the case happens
  // on (a meeting, a hospitering). A countdown words a date as "dato", never "frist". Default
  // `deadline`.
  readonly dateKind?: 'deadline' | 'date'
  // Step keys are inferred from `steps` alone, so a typo elsewhere is a type error.
  readonly steps: { readonly [K in Step]: StepDefinition<NoInfer<Step>> }
  readonly initialStep: NoInfer<Step>
  // Where reopen lands: a step in `in_progress`, or a pure function of the case and today in
  // Europe/Oslo (spec 0020, AC-7: a meeting reopens to `planned` while its date is still ahead,
  // else to `held`; spec 0021, AC-7: a TEA deviation by the step it was cancelled at, from the
  // case's `trail`).
  readonly reopenStep:
    | NoInfer<Step>
    | ((state: CaseState, today: string) => NoInfer<Step>)
  // A type's own rule for a step move (spec 0020, AC-10), run by `changeStep` after
  // `section_required` and before `reason_required`. Pure: it gets the case, the target step and
  // the facts the edge loaded under the row lock for a type that declares it (the linked source
  // event ids and the entries of its entries sections), plus `now`; an error refuses the move.
  readonly stepCheck?: (
    state: CaseState,
    to: string,
    input: StepCheckInput,
  ) => CaseError | undefined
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
    // The move may also go ahead with a non blank reason instead of the section (spec 0026,
    // AC-5): a hospitering closes without a joint closing when someone says why. The move then
    // answers `reason_required` in place of `section_required`, and a reason sent while the
    // section is saved is dropped.
    readonly orReason?: boolean
  }[]
  // A rule's section that is written at the step being left must have a save made since the case
  // last entered that step (the latest `step_changed` or `reopened` into it, from the case's
  // `trail`), so an old save does not carry a move after a send back or a reopen (spec 0021,
  // AC-7). A rule's section written at another step counts when saved at any time.
  readonly sectionRequiredSinceEntry?: boolean
  // A type's own rule for a category change (spec 0021, AC-6), run by `changeFields` with the
  // saved document sections: a TEA deviation refuses `not_registered` while its report holds a
  // TSK date.
  readonly categoryCheck?: (input: {
    readonly category: string | undefined
    readonly sections: SectionContents
  }) => CaseError | undefined
  // The category keys a case of this type may carry (spec 0018, AC-1), possibly none. They
  // generate the `case_file_type_category` CHECK and the UI's words.
  readonly categories: readonly string[]
  readonly fields: {
    // `required` (the creator types it) or `derived` (spec 0021, AC-2: the edge builds it at
    // create, and `changeFields` refuses it after).
    readonly title: FieldRule
    readonly severity: FieldRule
    readonly class: FieldRule
    readonly due: FieldRule
    // `absent` exactly when `categories` is empty.
    readonly category: FieldRule
  }
  // With `fields.due` `derived` (spec 0021, AC-5): the due date from the case's category and its
  // saved document sections, or none. Pure; core runs it at create and after every section save,
  // category change and field change, in the same change.
  readonly derivedDue?: (input: {
    readonly category: string | undefined
    readonly sections: SectionContents
  }) => string | undefined
  // Why a derived due date ended, a short key stored as `ended` in the `due_changed` body that
  // clears it (issue 237), so the history can say why instead of "removed". Pure.
  readonly derivedDueEnd?: (input: {
    readonly category: string | undefined
    readonly sections: SectionContents
  }) => DueEnd
  // A type's own pass over a document section's content (spec 0021, AC-6), run by `saveSection`
  // and the create after the section's schema and before storing: what it returns is stored, so
  // values the server computes (such as a late flag) overwrite whatever a client sent. Pure.
  readonly deriveSection?: (
    key: string,
    content: Record<string, unknown>,
    ctx: {
      readonly category: string | undefined
      readonly sections: SectionContents
    },
  ) => Record<string, unknown>
  // Per section, the steps at which it may be written (spec 0021, AC-4); a save at any other step
  // is `section_closed`. A section left out may be written at every open step.
  readonly sectionSteps?: {
    readonly [K in NoInfer<Section>]?: readonly NoInfer<Step>[]
  }
  readonly personRoles: readonly CasePersonRole[]
  // Who owns a new case the input names no owner for, and who counts as the default owner in the
  // create check (`ownerIsDefault`, spec 0004 AC-8): the school's active faglig leder (else the
  // creator), or the creator (spec 0019, AC-2; spec 0020, AC-2: follow ups and meetings).
  readonly defaultOwner: DefaultOwner
  // Per step, the audiences who may move a case out of it (spec 0019, AC-6). At a step listed
  // here this list replaces the leader-or-owner rule for `changeStep`; cancel there, and reopen of
  // a case closed or cancelled from there, stay leaders only and also need one of these audiences
  // (spec 0021, AC-7: only the faglig leder cancels at `verifying`). A step left out keeps the
  // rule.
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
  // Whether a new case someone else reports emails the active faglig leder at once (spec 0037,
  // AC-1): the reports a leader must act on. Left out, it never does.
  readonly notifiesLeader?: true
  // Per creator role, the only categories that role may create (spec 0020, AC-2): office plans
  // staff meetings and "other" only. A creator not listed may create every category; `can`
  // enforces it on the create action's `category`.
  readonly creatorCategories?: Partial<Record<MemberRole, readonly string[]>>
  // A new case may not be due before today in Europe/Oslo (`due_in_past`, spec 0019 AC-2); a
  // later move to a past date with a reason stays allowed (spec 0003). A meeting leaves it out,
  // since one may be recorded after it was held (spec 0020, AC-3).
  readonly refusePastDue?: boolean
  readonly defaultAudience: Audience
  // The only audiences a case of this type may have (spec 0026, AC-12), on create and on
  // `changeAudience`; every audience when left out. A hospitering is never `team`.
  readonly allowedAudiences?: readonly Audience[]
  // Person roles only the type's own flows set (spec 0026, AC-4): `addPerson` and `removePerson`
  // refuse them as they refuse a step role. A hospitering's observer and observed.
  readonly flowRoles?: readonly CasePersonRole[]
  // A person in this role on a case is never a leader of it (spec 0026, AC-10), whatever their
  // own role and areas: a deputy lead observed in their own area does not lead their own
  // hospitering.
  readonly observedNotLeader?: CasePersonRole
  readonly notesReaders: readonly CaseAudience[]
  // `notes`: the reasons on step, close, cancel and reopen events show only to `notesReaders`;
  // anyone else sees the event with its reason hidden (spec 0021, AC-13). Left out, every viewer
  // of the case reads them.
  readonly reasonReaders?: 'notes'
  // Who sees every person on the case; anyone else sees only their own place on it.
  readonly peopleReaders: readonly CaseAudience[]
  readonly sections: Readonly<Record<Section, SectionDefinition>>
}

// What a type's entries sections hold for a check (spec 0020, AC-8): their `entry_added` events,
// corrections and redactions included, as `loadSectionEntries` reads them under the row lock.
export type SectionEntries = readonly CaseEvent[]

// The facts `stepCheck` gets besides the case: the `source_event_id`s linked to the case
// (`app_decision_linked`), the loaded entries and the server's clock.
export type StepCheckInput = {
  readonly links: readonly string[]
  readonly entries: SectionEntries
  readonly now: Date
}

// The part of `StepCheckInput` the edge loads; `now` comes from the action's context.
export type StepFacts = Omit<StepCheckInput, 'now'>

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
