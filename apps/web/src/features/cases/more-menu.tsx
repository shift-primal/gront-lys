import { reasonForm } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Textarea } from '@gront-lys/ui/input'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@gront-lys/ui/menu'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { CasePrintDialog } from '#/features/print/case-print-dialog'
import type { PrintNotice } from '#/features/print/notice'
import type { CasePageData } from './actions'
import { caseErrorText } from './case-words'
import { fieldMessage } from './form-errors'
import { type CancelWords, cancelWords } from './labels'
import { useCaseDialogDraft } from './section-draft'
import { moveCase } from './server'

type Kind = 'cancel' | 'reopen'

const reopenWords: CancelWords = {
  action: () => m.case_reopen(),
  warning: () => m.case_reopen_warning(),
  done: () => m.case_moved_reopened(),
}

// A meeting is cancelled with "Avlys møtet" (spec 0020, AC-7), every other case "Avbryt saken".
function wordsOf(kind: Kind, type: string): CancelWords {
  return kind === 'cancel' ? cancelWords(type) : reopenWords
}

// "Flere valg" (spec 0007, AC-11): cancel an open case or reopen a closed or cancelled one, each
// with a reason that shows on the timeline. Only the moves `offeredActions` lists appear. On a
// deviation its leaders also find "Opprett tiltak" here (spec 0019, AC-10) and "Ta opp i møte"
// (spec 0020, AC-13), open or closed, and "Last ned PDF" (spec 0036, AC-11), which opens on its
// own when a refused printout sends `printNotice` back.
export function MoreMenu({
  page,
  schoolSlug,
  printNotice,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
  readonly printNotice: PrintNotice | undefined
}) {
  const kinds = (['cancel', 'reopen'] as const).filter((kind) =>
    page.offered.case.includes(kind),
  )
  const [open, setOpen] = useState<Kind | 'print' | undefined>(
    page.canPrint && printNotice ? 'print' : undefined,
  )
  const navigate = useNavigate()
  if (
    kinds.length === 0 &&
    !page.canSpawn &&
    !page.canEscalate &&
    !page.canPrint
  )
    return null
  return (
    <>
      <Menu>
        <MenuTrigger variant="secondary">{m.case_more()}</MenuTrigger>
        <MenuContent align="end">
          {page.canSpawn ? (
            <MenuItem
              onClick={() =>
                void navigate({
                  to: '/s/$schoolSlug/meld/tiltak',
                  params: { schoolSlug },
                  search: { fra: page.caseId },
                })
              }
            >
              {m.case_spawn_follow_up()}
            </MenuItem>
          ) : null}
          {page.canEscalate ? (
            <MenuItem
              onClick={() =>
                void navigate({
                  to: '/s/$schoolSlug/meld/mote',
                  params: { schoolSlug },
                  search: { fra: page.caseId },
                })
              }
            >
              {m.case_escalate_meeting()}
            </MenuItem>
          ) : null}
          {kinds.map((kind) => (
            <MenuItem key={kind} onClick={() => setOpen(kind)}>
              {wordsOf(kind, page.type).action()}
            </MenuItem>
          ))}
          {page.canPrint ? (
            <MenuItem onClick={() => setOpen('print')}>
              {m.print_download()}
            </MenuItem>
          ) : null}
        </MenuContent>
      </Menu>
      {page.canPrint ? (
        <CasePrintDialog
          open={open === 'print'}
          onOpenChange={(next) => setOpen(next ? 'print' : undefined)}
          schoolSlug={schoolSlug}
          reference={page.reference}
          notice={printNotice}
        />
      ) : null}
      {kinds.map((kind) => (
        <ReasonDialog
          key={kind}
          kind={kind}
          open={open === kind}
          onOpenChange={(next) => setOpen(next ? kind : undefined)}
          page={page}
          schoolSlug={schoolSlug}
        />
      ))}
    </>
  )
}

function ReasonDialog({
  kind,
  open,
  onOpenChange,
  page,
  schoolSlug,
}: {
  readonly kind: Kind
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  const router = useRouter()
  const [failure, setFailure] = useState<string | undefined>()
  const words = wordsOf(kind, page.type)
  const label = words.action()

  const form = useForm({
    defaultValues: { reason: '' },
    validators: { onSubmit: reasonForm },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      try {
        const answer = await moveCase({
          data: {
            slug: schoolSlug,
            caseId: page.caseId,
            seenEventId: page.seenEventId,
            expectedVersion: draft.base(),
            to: kind,
            reason: reasonForm.parse(value).reason,
          },
        })
        if (!answer.ok) {
          setFailure(caseErrorText(answer.error))
          // The page takes the newer version and its lines, so trying again goes through.
          if (answer.error === 'stale') {
            draft.againstNewest()
            await router.invalidate()
          }
          return
        }
        onOpenChange(false)
        form.reset()
        toast({ title: words.done() })
        await router.invalidate()
      } catch {
        setFailure(m.case_error_failed())
      }
    },
  })

  // The reason survives a reload, and the dialog opens again with it (spec 0040).
  const draft = useCaseDialogDraft<number>({
    page,
    dialog: kind,
    form,
    open,
    onOpen: () => onOpenChange(true),
    base: page.version,
  })

  return (
    <form.Subscribe
      selector={(s) => [s.isSubmitting, s.values.reason.trim() !== ''] as const}
    >
      {([busy, dirty]) => (
        <Dialog
          open={open}
          onOpenChange={(next) => {
            if (next) setFailure(undefined)
            onOpenChange(next)
          }}
          title={label}
          description={words.warning()}
          holdsUnsavedInput={dirty}
          footer={
            <>
              <Button variant="secondary" onClick={() => onOpenChange(false)}>
                {m.ui_cancel()}
              </Button>
              <Button
                variant={kind === 'cancel' ? 'danger' : 'primary'}
                onClick={() => void form.handleSubmit()}
                disabled={busy}
              >
                {busy ? m.case_move_busy() : label}
              </Button>
            </>
          }
        >
          <InlineStatus tone="info">
            {draft.restored ? m.draft_restored() : undefined}
          </InlineStatus>
          <form.Field name="reason">
            {(field) => (
              <Field
                label={m.case_field_reason()}
                hint={m.case_field_reason_hint()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Textarea
                  name={field.name}
                  rows={3}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <InlineStatus tone="danger">{failure}</InlineStatus>
        </Dialog>
      )}
    </form.Subscribe>
  )
}
