import { z } from 'zod'

// These arrays also generate the database CHECK constraints, so both sides stay in step.
export const caseStages = ['new', 'in_progress', 'closed', 'cancelled'] as const
export const severities = ['low', 'medium', 'high', 'critical'] as const
export const caseEventKinds = [
  'created',
  'step_changed',
  'closed',
  'cancelled',
  'reopened',
  'title_changed',
  'severity_changed',
  'owner_changed',
  'class_changed',
  'due_set',
  'due_changed',
  'note_added',
  'entry_added',
  'section_saved',
  'person_added',
  'person_removed',
  'audience_changed',
  'entry_shared',
  'entry_unshared',
  'category_changed',
  // A link to another case, written on both cases (spec 0019, AC-9).
  'link_added',
  'link_removed',
  // A participant confirms reading one version of a meeting's minutes (spec 0020, AC-11).
  'minutes_read',
] as const
// Kinds whose body is free text, so a redaction clears the body too.
export const redactableKinds = [
  'created',
  'title_changed',
  'note_added',
  'entry_added',
  'section_saved',
] as const
// Kinds the database refuses without a reason, unless the reason was redacted, or, for a due
// change, it is derived (spec 0021, AC-5: `derived: true` in its body).
export const reasonKinds = ['due_changed', 'reopened', 'cancelled'] as const
export const actorKinds = ['member', 'system'] as const
// Why a derived due date ended, on the `due_changed` that clears it (issue 237): the fix was
// registered, or the case turned out to have no deadline.
export const dueEnds = ['corrected', 'reported'] as const
export type DueEnd = (typeof dueEnds)[number]
export const casePersonRoles = [
  'reporter',
  'affected',
  'participant',
  'observer',
  'observed',
  // Checks a follow up's work and closes it or sends it back (spec 0019, AC-6).
  'controller',
  // Fixes a TEA deviation in TSK while it is at `correcting` (spec 0035, AC-2).
  'corrector',
] as const
// How two cases are linked (spec 0003, spec 0019, AC-9): a follow up made from a deviation, or
// two related cases (#27).
export const caseLinkKinds = ['created_from', 'related'] as const
export const sectionKinds = ['document', 'entries'] as const
// Who sees a case beyond its leaders and people (spec 0004): nobody else, the deputy for its
// area, or also every teacher and deputy.
export const caseAudiences = ['restricted', 'standard', 'team'] as const

export const caseStageSchema = z.enum(caseStages)
export const severitySchema = z.enum(severities)
export const caseEventKindSchema = z.enum(caseEventKinds)
export const casePersonRoleSchema = z.enum(casePersonRoles)
export const caseAudienceSchema = z.enum(caseAudiences)

export type CaseStage = z.infer<typeof caseStageSchema>
export type Severity = z.infer<typeof severitySchema>
export type CaseEventKind = z.infer<typeof caseEventKindSchema>
export type RedactableKind = (typeof redactableKinds)[number]
export type ActorKind = (typeof actorKinds)[number]
export type CasePersonRole = z.infer<typeof casePersonRoleSchema>
export type CaseLinkKind = (typeof caseLinkKinds)[number]
export type SectionKind = (typeof sectionKinds)[number]
export type Audience = z.infer<typeof caseAudienceSchema>

// `jsonb` and `text` refuse U+0000 (22P05), so every free text schema refuses it first.
export function caseText(max: number) {
  return z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((s) => !s.includes('\u0000'), { message: 'no NUL characters' })
}

export const caseTitleSchema = caseText(200)
export const caseReasonSchema = caseText(1000)
export const noteTextSchema = caseText(4000)

export function isFrozen(stage: CaseStage): boolean {
  return stage === 'closed' || stage === 'cancelled'
}

const day = z.iso.date()
const id = z.uuid()
const change = <T extends z.ZodType>(value: T) =>
  z.strictObject({ from: value.optional(), to: value.optional() })
const content = z.strictObject({ content: z.record(z.string(), z.unknown()) })
const person = z.strictObject({ memberId: id, role: casePersonRoleSchema })
const stepMove = z.strictObject({ from: z.string(), to: z.string() })

// The shape of `case_event.body` per kind; applyCaseChange parses every body before insert.
export const caseEventBodySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('created'),
    body: z.strictObject({
      title: z.string(),
      step: z.string(),
      severity: severitySchema.optional(),
      classCode: z.string().optional(),
      dueOn: day.optional(),
      // Absent on events written before spec 0018, and for a type with no categories.
      category: z.string().optional(),
      ownerMemberId: id,
      // Absent on events written before spec 0004, which read as `standard`.
      audience: caseAudienceSchema.optional(),
    }),
  }),
  z.object({
    kind: z.enum(['step_changed', 'closed', 'cancelled', 'reopened']),
    body: stepMove,
  }),
  z.object({
    kind: z.literal('title_changed'),
    body: z.strictObject({ from: z.string(), to: z.string() }),
  }),
  z.object({
    kind: z.literal('severity_changed'),
    body: change(severitySchema),
  }),
  z.object({ kind: z.literal('class_changed'), body: change(z.string()) }),
  z.object({ kind: z.literal('category_changed'), body: change(z.string()) }),
  // `derived` marks a due date core computed from the case (spec 0021, AC-5), never typed: it
  // needs no reason, and the timeline says "Beregnet fra opplæringsdatoen".
  z.object({
    kind: z.enum(['due_set', 'due_changed']),
    body: z.strictObject({
      from: day.optional(),
      to: day.optional(),
      derived: z.literal(true).optional(),
      ended: z.enum(dueEnds).optional(),
    }),
  }),
  z.object({
    kind: z.literal('owner_changed'),
    body: z.strictObject({ from: id, to: id }),
  }),
  z.object({
    kind: z.literal('note_added'),
    body: z.strictObject({ text: z.string() }),
  }),
  z.object({ kind: z.enum(['entry_added', 'section_saved']), body: content }),
  z.object({ kind: z.enum(['person_added', 'person_removed']), body: person }),
  z.object({
    kind: z.literal('audience_changed'),
    body: z.strictObject({ from: caseAudienceSchema, to: caseAudienceSchema }),
  }),
  z.object({
    kind: z.enum(['entry_shared', 'entry_unshared']),
    body: z.strictObject({ entryEventId: id }),
  }),
  // The other case and the link's kind; no reason, not redactable. A follow up made from a
  // meeting decision also names the decision's chain root (spec 0020, AC-9).
  z.object({
    kind: z.enum(['link_added', 'link_removed']),
    body: z.strictObject({
      caseId: id,
      kind: z.enum(caseLinkKinds),
      sourceEventId: id.optional(),
    }),
  }),
  // The minutes version read (spec 0020, AC-11); no reason, not redactable.
  z.object({
    kind: z.literal('minutes_read'),
    body: z.strictObject({ sectionVersion: z.number().int().min(1) }),
  }),
])

export type CaseEventBody = z.infer<typeof caseEventBodySchema>
