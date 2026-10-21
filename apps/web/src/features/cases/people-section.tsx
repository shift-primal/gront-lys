import { caseTypeOf } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Select } from '@gront-lys/ui/select'
import { toast } from '@gront-lys/ui/toast'
import { useRouter } from '@tanstack/react-router'
import { useId, useState } from 'react'
import type { CasePageData } from './actions'
import { caseErrorText, memberName } from './case-words'
import { ChangeHospiteringPeopleButton } from './hospitering-flow'
import { personRoleLabel } from './labels'
import { changeCasePerson } from './server'

type Pending = { readonly memberId: string; readonly add: boolean }

// "Personer" (spec 0018, AC-5): who is on the case, as the viewer may see it. Leaders and the
// owner add or remove the affected teacher, from the list or from the reporter's suggestion, and
// confirm first, since the affected teacher then sees the case and everything shared with them.
export function PeopleSection({
  page,
  schoolSlug,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  const router = useRouter()
  const titleId = useId()
  const [choice, setChoice] = useState('')
  const [pending, setPending] = useState<Pending | undefined>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  // Only the affected teacher is added or removed here, on a type that has one (spec 0020: a
  // meeting's participants are chosen on "Nytt møte").
  const hasAffected = caseTypeOf(page.type).personRoles.includes('affected')
  const canAdd = page.offered.case.includes('addPerson') && hasAffected
  const canRemove = page.offered.case.includes('removePerson') && hasAffected
  const affected = new Set(
    page.people.filter((p) => p.role === 'affected').map((p) => p.memberId),
  )
  const choices = (page.teacherOptions ?? []).filter((t) => !affected.has(t.id))
  const suggested = page.suggestedAffected

  if (!canAdd && page.people.length === 0) return null

  const nameOf = (memberId: string) =>
    (page.teacherOptions ?? []).find((t) => t.id === memberId)?.name ??
    memberName(page.names, memberId)

  async function confirm() {
    if (!pending) return
    setBusy(true)
    setFailure(undefined)
    try {
      const answer = await changeCasePerson({
        data: {
          slug: schoolSlug,
          caseId: page.caseId,
          seenEventId: page.seenEventId,
          memberId: pending.memberId,
          role: 'affected',
          add: pending.add,
        },
      })
      if (!answer.ok) {
        setFailure(caseErrorText(answer.error))
        return
      }
      const name = nameOf(pending.memberId)
      toast({
        title: pending.add
          ? m.case_people_added({ name })
          : m.case_people_removed({ name }),
      })
      setPending(undefined)
      setChoice('')
      await router.invalidate()
    } catch {
      setFailure(m.case_error_failed())
    } finally {
      setBusy(false)
    }
  }

  function ask(next: Pending) {
    setFailure(undefined)
    setPending(next)
  }

  const pendingName = pending ? nameOf(pending.memberId) : ''

  return (
    <Card
      role="region"
      aria-labelledby={titleId}
      className="flex flex-col gap-4"
    >
      <h2 id={titleId} className="text-xl">
        {m.case_people_heading()}
      </h2>
      {suggested ? (
        <div className="flex flex-col gap-2 rounded-control border border-border-control p-3">
          <p>{m.case_suggested_affected({ name: nameOf(suggested) })}</p>
          <div>
            <Button
              variant="secondary"
              onClick={() => ask({ memberId: suggested, add: true })}
            >
              {m.case_suggested_add()}
            </Button>
          </div>
        </div>
      ) : null}
      {page.people.length === 0 ? (
        <p>{m.case_people_none()}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {page.people.map((person) => (
            <li
              key={`${person.memberId}.${person.role}`}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <span className="min-w-0">
                <span className="font-medium">
                  {memberName(page.names, person.memberId)}
                </span>
                <span className="text-text-muted">
                  {' · '}
                  {personRoleLabel(person.role, page.type)}
                </span>
              </span>
              {canRemove && person.role === 'affected' ? (
                <Button
                  variant="ghost"
                  aria-label={m.case_people_remove_label({
                    name: memberName(page.names, person.memberId),
                  })}
                  onClick={() => ask({ memberId: person.memberId, add: false })}
                >
                  {m.case_people_remove()}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canAdd && choices.length > 0 ? (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <Field label={m.case_people_add_label()}>
              <Select
                name="affected"
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
              >
                <option value="">{m.case_people_add_none()}</option>
                {choices.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Button
            variant="secondary"
            disabled={!choice}
            onClick={() => ask({ memberId: choice, add: true })}
          >
            {m.case_people_add()}
          </Button>
        </div>
      ) : null}
      {/* A hospitering's observer and observed (spec 0026, AC-4). */}
      <ChangeHospiteringPeopleButton page={page} schoolSlug={schoolSlug} />
      <InlineStatus tone="danger">{pending ? undefined : failure}</InlineStatus>
      <Dialog
        open={pending !== undefined}
        onOpenChange={(open) => {
          if (!open) setPending(undefined)
        }}
        title={
          pending?.add
            ? m.case_people_add_title()
            : m.case_people_remove_title()
        }
        description={
          pending?.add
            ? m.case_people_add_confirm({ name: pendingName })
            : m.case_people_remove_confirm({ name: pendingName })
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setPending(undefined)}>
              {m.ui_cancel()}
            </Button>
            <Button onClick={() => void confirm()} disabled={busy}>
              {busy
                ? m.case_move_busy()
                : pending?.add
                  ? m.case_people_add_title()
                  : m.case_people_remove()}
            </Button>
          </>
        }
      >
        <InlineStatus tone="danger">{failure}</InlineStatus>
      </Dialog>
    </Card>
  )
}
