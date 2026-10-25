import type { OfferedClass } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button } from '@gront-lys/ui/button'
import { Field } from '@gront-lys/ui/field'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { Switch } from '@gront-lys/ui/switch'
import { useState } from 'react'
import { dayText } from '#/features/cases/labels'
import { draftKeys } from '#/features/drafts/keys'
import { useDraftReopen } from '#/features/drafts/use-draft-reopen'
import { AddClassDialog, RemoveDialog, TeaDialog } from './class-dialogs'

type Wanted =
  | { readonly kind: 'add' }
  | { readonly kind: 'tea' | 'remove'; readonly row: OfferedClass }

type Dialogs = Wanted & { readonly key: number }

// "Klasser skolen tilbyr" (spec 0011, AC-10 to AC-14): the current classes with their TEA state,
// and the earlier periods behind a switch.
export function ClassesSection({
  schoolSlug,
  classes,
  addable,
  today,
  readOnly,
}: {
  readonly schoolSlug: string
  readonly classes: readonly OfferedClass[]
  readonly addable: readonly { readonly code: string; readonly label: string }[]
  readonly today: string
  readonly readOnly: boolean
}) {
  const [showEarlier, setShowEarlier] = useState(false)
  // A new key per opening, so a dialog starts fresh without a flash while it closes.
  const [dialog, setDialog] = useState<Dialogs | undefined>()
  const [open, setOpen] = useState(false)
  const current = classes.filter((c) => c.removedOn === undefined)
  const earlier = classes.filter((c) => c.removedOn !== undefined)

  function show(next: Wanted) {
    setDialog({ ...next, key: (dialog?.key ?? 0) + 1 })
    setOpen(true)
  }

  // A dialog with a draft opens again after a reload (spec 0040, AC-4).
  useDraftReopen(
    draftKeys.classDialogs(),
    ([kind, id]) => {
      const row = current.find((c) => c.id === id)
      if (kind === 'add' && addable.length > 0) show({ kind: 'add' })
      else if ((kind === 'tea' || kind === 'remove') && row) {
        show({ kind, row })
      } else return false
      return true
    },
    !readOnly,
  )

  return (
    <SectionBlock
      title={m.schoolinfo_classes_heading()}
      action={
        readOnly ? undefined : (
          <Button variant="ghost" onClick={() => show({ kind: 'add' })}>
            {m.schoolinfo_classes_add()}
          </Button>
        )
      }
    >
      {current.length === 0 ? (
        <p>{m.schoolinfo_classes_empty()}</p>
      ) : (
        <ul
          aria-label={m.schoolinfo_classes_list()}
          className="flex flex-col divide-y divide-border border-y border-border"
        >
          {current.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <span className="font-medium">{row.label}</span>
                <span className="text-sm text-text-muted">
                  {m.schoolinfo_class_from({
                    date: dayText(row.offeredFrom, true),
                  })}
                </span>
                <span>
                  {row.teaConfirmedOn ? (
                    <Badge tone="ok">
                      {m.schoolinfo_class_tea_seen({
                        date: dayText(row.teaConfirmedOn, true),
                      })}
                    </Badge>
                  ) : (
                    <Badge tone="warning">{m.schoolinfo_class_tea_not()}</Badge>
                  )}
                </span>
              </div>
              {readOnly ? null : (
                <div className="flex flex-wrap gap-3">
                  {/* A class already seen in TEA only needs the date changed now and then. */}
                  <Button
                    variant={row.teaConfirmedOn ? 'ghost' : 'secondary'}
                    aria-label={m.schoolinfo_class_tea_action_for({
                      class: row.label,
                    })}
                    onClick={() => show({ kind: 'tea', row })}
                  >
                    {m.schoolinfo_class_tea_action()}
                  </Button>
                  <Button
                    variant="secondary"
                    aria-label={m.schoolinfo_class_remove_for({
                      class: row.label,
                    })}
                    onClick={() => show({ kind: 'remove', row })}
                  >
                    {m.schoolinfo_class_remove()}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {earlier.length > 0 ? (
        <Field layout="inline" label={m.schoolinfo_classes_show_earlier()}>
          <Switch
            name="showEarlier"
            checked={showEarlier}
            onChange={(e) => setShowEarlier(e.target.checked)}
          />
        </Field>
      ) : null}
      {showEarlier ? (
        <ul
          aria-label={m.schoolinfo_classes_earlier_list()}
          className="flex flex-col divide-y divide-border border-y border-border"
        >
          {earlier.map((row) => (
            <li key={row.id} className="flex flex-col gap-1 py-3">
              <span className="font-medium">{row.label}</span>
              <span className="text-sm text-text-muted">
                {m.schoolinfo_class_period({
                  from: dayText(row.offeredFrom, true),
                  to: dayText(row.removedOn ?? row.offeredFrom, true),
                })}
              </span>
              <span className="text-sm text-text-muted">
                {m.schoolinfo_class_reason({ reason: row.removalReason ?? '' })}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {readOnly || !dialog ? null : dialog.kind === 'add' ? (
        <AddClassDialog
          key={dialog.key}
          schoolSlug={schoolSlug}
          today={today}
          open={open}
          onOpenChange={setOpen}
          options={addable}
        />
      ) : dialog.kind === 'tea' ? (
        <TeaDialog
          key={dialog.key}
          schoolSlug={schoolSlug}
          today={today}
          open={open}
          onOpenChange={setOpen}
          row={dialog.row}
        />
      ) : (
        <RemoveDialog
          key={dialog.key}
          schoolSlug={schoolSlug}
          today={today}
          open={open}
          onOpenChange={setOpen}
          row={dialog.row}
        />
      )}
    </SectionBlock>
  )
}
