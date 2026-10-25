import {
  decisionEntryForm,
  deviationPartyRoles,
  factCorrectionForm,
  factEntryForm,
  statementEntryForm,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { cn } from '@gront-lys/ui/cn'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { Plus } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Textarea } from '@gront-lys/ui/input'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { Select } from '@gront-lys/ui/select'
import { Timeline } from '@gront-lys/ui/timeline'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { Link, useRouter } from '@tanstack/react-router'
import { useId, useState } from 'react'
import { z } from 'zod'
import { draftKeys } from '#/features/drafts/keys'
import { useDraft } from '#/features/drafts/use-draft'
import type {
  CasePageData,
  DecisionData,
  EntriesData,
  EntryData,
} from './actions'
import { actorName, caseErrorText } from './case-words'
import { fieldMessage } from './form-errors'
import { partyRoleLabels, sectionLabel, whenText } from './labels'
import { RedactDialog, RedactedNote } from './redact-dialog'
import { addCaseEntry, shareCaseEntry } from './server'

// The words that differ between "Fakta", "Uttalelser", a follow up's "Fremdrift", a meeting's
// "Vedtak" and a hospitering's "Faktiske rettelser".
const entryWords: Readonly<
  Record<string, { readonly add: () => string; readonly field: () => string }>
> = {
  facts: {
    add: () => m.case_entry_add_facts(),
    field: () => m.case_field_entry_facts(),
  },
  statements: {
    add: () => m.case_entry_add_statements(),
    field: () => m.case_field_entry_statements(),
  },
  progress: {
    add: () => m.case_entry_add_progress(),
    field: () => m.case_field_entry_progress(),
  },
  decisions: {
    add: () => m.case_entry_add_decisions(),
    field: () => m.case_field_entry_decisions(),
  },
  // A TEA deviation's "Sluttrapport" (spec 0021, AC-9).
  final_report: {
    add: () => m.tea_entry_add_final_report(),
    field: () => m.tea_field_final_report(),
  },
  // A hospitering's (spec 0026, AC-3): the observed teacher's corrections, never the observation.
  fact_corrections: {
    add: () => m.case_entry_add_fact_corrections(),
    field: () => m.case_field_entry_fact_corrections(),
  },
}

// Who a share reaches: the affected teacher, or a TEA deviation's reporter (spec 0021, AC-9).
const shareWords = {
  affected: {
    field: () => m.case_field_share(),
    shared: () => m.case_entry_shared(),
    share: () => m.case_entry_share(),
    done: () => m.case_entry_shared_done(),
  },
  reporter: {
    field: () => m.tea_field_share_reporter(),
    shared: () => m.tea_entry_shared_reporter(),
    share: () => m.tea_entry_share_reporter(),
    done: () => m.tea_entry_shared_reporter_done(),
  },
} as const

type EntryValues = {
  text: string
  givenBy: unknown
  share: boolean
  needsFollowUp: boolean
}

const statementValidator: z.ZodType<unknown, EntryValues> = statementEntryForm
  .omit({ id: true })
  .extend({ needsFollowUp: z.boolean() })
// A fact has no `givenBy`; the field stays empty and is never sent.
const factValidator: z.ZodType<unknown, EntryValues> = factEntryForm
  .omit({ id: true })
  .extend({ givenBy: z.unknown(), needsFollowUp: z.boolean() })
// A hospitering's correction (spec 0026, AC-3) is shorter than a fact.
const correctionValidator: z.ZodType<unknown, EntryValues> =
  factCorrectionForm.extend({
    givenBy: z.unknown(),
    share: z.boolean(),
    needsFollowUp: z.boolean(),
  })
// A decision (spec 0020, AC-4) says whether it needs a follow up; it has no `givenBy` or share.
const decisionValidator: z.ZodType<unknown, EntryValues> = decisionEntryForm
  .omit({ id: true })
  .extend({ givenBy: z.unknown(), share: z.boolean() })

// Where a decision stands (spec 0020, AC-8), on its chain's current entry: an open one offers
// "Opprett tiltak" to a viewer who may make a follow up from the meeting (`canSpawn`, a leader of
// it) and hints "Be faglig leder opprette tiltak" to anyone else; a settled one names its follow
// up when the viewer can see it, and says one is made when they cannot.
function DecisionStatus({
  page,
  schoolSlug,
  decision,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
  readonly decision: DecisionData | undefined
}) {
  if (!decision) return null
  if (decision.linked) {
    return (
      <p className="text-sm">
        {decision.followUpReference ? (
          <>
            {m.meeting_decision_follow_up_made()}{' '}
            <Link
              to="/s/$schoolSlug/saker/$reference"
              params={{ schoolSlug, reference: decision.followUpReference }}
            >
              {decision.followUpReference}
            </Link>
          </>
        ) : (
          m.meeting_decision_follow_up_made()
        )}
      </p>
    )
  }
  if (!decision.open) return null
  if (!page.canSpawn) {
    return (
      <p className="text-sm text-text-muted">
        {m.meeting_decision_ask_leader()}
      </p>
    )
  }
  return (
    <div>
      <Link
        to="/s/$schoolSlug/meld/tiltak"
        params={{ schoolSlug }}
        search={{ fra: page.caseId, vedtak: decision.rootId }}
        className={cn(buttonStyles({ variant: 'secondary' }), 'no-underline')}
      >
        <Icon icon={Plus} />
        {m.case_spawn_follow_up()}
      </Link>
    </div>
  )
}

// The first words of an entry, for "Du retter: …".
function excerpt(text: string | undefined): string {
  const words = (text ?? '').trim()
  return words.length > 60 ? `${words.slice(0, 60)}…` : words
}

// "Fakta" and "Uttalelser" (spec 0018, AC-7; spec 0003): entries are never edited, a mistake is
// corrected by a new entry pointing back. A leader shares single entries with the affected
// teacher, who sees only those (spec 0004, AC-12). A meeting's "Vedtak" (spec 0020, AC-4) works
// the same way, each decision saying whether it needs a follow up; a correction starts from the
// corrected decision's answer, and may keep or change it.
export function EntriesSection({
  page,
  schoolSlug,
  section,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
  readonly section: EntriesData
}) {
  const router = useRouter()
  const titleId = useId()
  const title = sectionLabel(page.type, section.key)
  const [failure, setFailure] = useState<string | undefined>()
  const [correcting, setCorrecting] = useState<EntryData | undefined>()
  const [busyShare, setBusyShare] = useState<string | undefined>()
  // The entry "Fjern innhold" was pressed on (spec 0024, AC-2).
  const [redacting, setRedacting] = useState<string | undefined>()
  // A new id for each entry, so a double submit adds one. Made when the form starts and kept in
  // its draft, so a submit after a reload adds one too (spec 0040, AC-3).
  const [entryId, setEntryId] = useState<string>(() => crypto.randomUUID())
  const statements = section.key === 'statements'
  const decisions = section.key === 'decisions'
  const words = entryWords[section.key]
  const shares = shareWords[section.shareTo ?? 'affected']
  // A TEA deviation's entries go through its own server function (spec 0021, AC-9).
  // The decision whose current entry this is; none for an older entry of its chain.
  const decisionOf = (id: string): DecisionData | undefined =>
    decisions ? page.decisions?.find((d) => d.eventId === id) : undefined

  const form = useForm({
    defaultValues: {
      text: '',
      givenBy: '',
      share: false,
      needsFollowUp: false,
    } as EntryValues,
    validators: {
      onSubmit: statements
        ? statementValidator
        : decisions
          ? decisionValidator
          : section.key === 'fact_corrections'
            ? correctionValidator
            : factValidator,
    },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const text = value.text.trim()
      try {
        const answer = await addCaseEntry({
          data: {
            slug: schoolSlug,
            caseId: page.caseId,
            seenEventId: page.seenEventId,
            id: entryId,
            key: section.key,
            content: statements
              ? { text, givenBy: value.givenBy }
              : decisions
                ? { text, needsFollowUp: value.needsFollowUp }
                : { text },
            share: section.canShare && value.share ? true : undefined,
            correctsEventId: correcting?.id,
          },
        })
        if (!answer.ok) {
          setFailure(caseErrorText(answer.error))
          return
        }
        setEntryId(crypto.randomUUID())
        setCorrecting(undefined)
        form.reset()
        await router.invalidate()
      } catch {
        setFailure(m.case_entry_failed())
      }
    },
  })

  // An entry typed but not added yet, and the entry it corrects, survive a reload (spec 0040).
  const draft = useDraft<{
    readonly correctsEventId?: string
    readonly entryId?: string
  }>({
    formKey: draftKeys.caseEntries(page.caseId, section.key),
    form,
    base: { correctsEventId: correcting?.id, entryId },
    enabled: section.canAdd,
    follow: true,
    onRestore: (at) => {
      setCorrecting(section.entries.find((e) => e.id === at?.correctsEventId))
      if (typeof at?.entryId === 'string') setEntryId(at.entryId)
    },
  })

  async function share(entry: EntryData, shared: boolean) {
    setFailure(undefined)
    setBusyShare(entry.id)
    try {
      const answer = await shareCaseEntry({
        data: {
          slug: schoolSlug,
          caseId: page.caseId,
          seenEventId: page.seenEventId,
          key: section.key,
          entryEventId: entry.id,
          shared,
        },
      })
      if (!answer.ok) {
        setFailure(caseErrorText(answer.error))
        return
      }
      toast({
        title: shared ? shares.done() : m.case_entry_unshared_done(),
      })
      await router.invalidate()
    } catch {
      setFailure(m.case_error_failed())
    } finally {
      setBusyShare(undefined)
    }
  }

  const empty = section.readsAll
    ? m.case_entries_empty()
    : m.case_entries_shared_empty()

  return (
    <SectionBlock title={title} titleId={titleId} unfold={draft.restored}>
      {section.readsAll ? null : (
        <p className="text-text-muted">{m.case_entries_shared_lead()}</p>
      )}
      {section.key === 'final_report' && section.canAdd ? (
        <p className="text-sm text-text-muted">{m.tea_final_report_lead()}</p>
      ) : null}
      {section.key === 'fact_corrections' ? (
        <p className="text-sm text-text-muted">
          {m.hospitering_fact_corrections_lead()}
        </p>
      ) : null}
      {section.entries.length === 0 ? (
        <p>{empty}</p>
      ) : (
        <Timeline
          items={section.entries.map((entry) => ({
            id: entry.id,
            meta: m.case_event_meta({
              when: whenText(entry.at, page.now),
              who: actorName(entry.actor, page.names),
            }),
            text: (
              <div className="flex flex-col gap-2">
                {entry.correctsEventId ? (
                  <p className="text-sm text-text-muted">
                    {m.case_entry_corrects()}
                  </p>
                ) : null}
                <p className="whitespace-pre-wrap break-words">
                  {entry.redacted ? m.case_event_redacted() : entry.text}
                </p>
                {entry.redaction ? (
                  <RedactedNote
                    redaction={entry.redaction}
                    page={page}
                    names={page.names}
                  />
                ) : null}
                {entry.givenBy && !entry.redacted ? (
                  <p className="text-sm text-text-muted">
                    {m.case_entry_given_by({
                      who: partyRoleLabels[entry.givenBy](),
                    })}
                  </p>
                ) : null}
                {decisions && entry.needsFollowUp && !entry.redacted ? (
                  <div>
                    <Badge tone="warning">
                      {m.meeting_decision_follow_up()}
                    </Badge>
                  </div>
                ) : null}
                {entry.shared ? (
                  <div>
                    <Badge tone="info">{shares.shared()}</Badge>
                  </div>
                ) : null}
                <DecisionStatus
                  page={page}
                  schoolSlug={schoolSlug}
                  decision={decisionOf(entry.id)}
                />
                {((!entry.redacted || section.correctsRedacted) &&
                  (section.canShare || section.canAdd)) ||
                (page.canRedact && entry.redactable) ? (
                  <div className="flex flex-wrap gap-2">
                    {section.canShare && !entry.redacted ? (
                      <Button
                        variant="secondary"
                        disabled={busyShare === entry.id}
                        onClick={() => void share(entry, !entry.shared)}
                      >
                        {entry.shared ? m.case_entry_unshare() : shares.share()}
                      </Button>
                    ) : null}
                    {section.canAdd ? (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setCorrecting(entry)
                          setEntryId(crypto.randomUUID())
                          if (decisions) {
                            form.setFieldValue(
                              'needsFollowUp',
                              entry.needsFollowUp ?? false,
                            )
                          }
                        }}
                      >
                        {m.case_entry_correct()}
                      </Button>
                    ) : null}
                    {page.canRedact && entry.redactable ? (
                      <Button
                        variant="ghost"
                        onClick={() => setRedacting(entry.id)}
                      >
                        {m.case_redact()}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ),
          }))}
        />
      )}
      {section.canAdd ? (
        <form
          aria-label={words?.add() ?? title}
          className="flex flex-col gap-6 border-t border-border pt-4"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <h3 className="font-semibold">{words?.add() ?? title}</h3>
          <InlineStatus tone="info">
            {draft.restored ? m.draft_restored() : undefined}
          </InlineStatus>
          {correcting ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 text-sm">
                {m.case_entry_correcting({ text: excerpt(correcting.text) })}
              </p>
              <Button variant="ghost" onClick={() => setCorrecting(undefined)}>
                {m.case_entry_correcting_cancel()}
              </Button>
            </div>
          ) : null}
          <form.Field name="text">
            {(field) => (
              <Field
                label={words?.field() ?? title}
                hint={m.case_hint_health()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Textarea
                  name={field.name}
                  rows={4}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          {statements ? (
            <form.Field name="givenBy">
              {(field) => (
                <Field
                  label={m.case_field_given_by()}
                  error={fieldMessage(field.state.meta.errors)}
                  required
                >
                  <Select
                    name={field.name}
                    value={String(field.state.value ?? '')}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  >
                    <option value="">{m.case_choose()}</option>
                    {deviationPartyRoles.map((role) => (
                      <option key={role} value={role}>
                        {partyRoleLabels[role]()}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </form.Field>
          ) : null}
          {decisions ? (
            <form.Field name="needsFollowUp">
              {(field) => (
                <Field
                  label={m.meeting_decision_field_follow_up()}
                  hint={m.meeting_decision_hint_follow_up()}
                  layout="inline"
                >
                  <Checkbox
                    name={field.name}
                    checked={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.checked)}
                  />
                </Field>
              )}
            </form.Field>
          ) : null}
          {section.canShare ? (
            <form.Field name="share">
              {(field) => (
                <Field label={shares.field()} layout="inline">
                  <Checkbox
                    name={field.name}
                    checked={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.checked)}
                  />
                </Field>
              )}
            </form.Field>
          ) : null}
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(busy) => (
              <div>
                <Button type="submit" disabled={busy}>
                  {busy ? m.case_entry_busy() : m.case_entry_save()}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      ) : null}
      <InlineStatus tone="danger">{failure}</InlineStatus>
      {page.canRedact ? (
        <RedactDialog
          eventId={redacting}
          onClose={() => setRedacting(undefined)}
          page={page}
          schoolSlug={schoolSlug}
        />
      ) : null}
    </SectionBlock>
  )
}
