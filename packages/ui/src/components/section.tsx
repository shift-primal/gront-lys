import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { type UiStrings, useUiStrings } from '../strings'
import { Button } from './button'
import { InlineStatus } from './inline-status'
import { SectionBlock } from './section-block'

// What a save answers. The feature turns its server function's result into one of these, so Section never
// sees a server function: `stale` carries the other person's version (spec 0003) to show beside the input.
export type SectionSaveResult =
  | { readonly ok: true }
  | {
      readonly ok: false
      readonly kind: 'stale'
      readonly renderTheirs: () => ReactNode
    }
  | { readonly ok: false; readonly kind: 'error'; readonly message: string }

type SectionLabels = Pick<
  UiStrings,
  | 'edit'
  | 'save'
  | 'cancel'
  | 'saved'
  | 'saveFailed'
  | 'seeChanges'
  | 'keepMine'
  | 'conflict'
  | 'loading'
  | 'restored'
>

type Mode = 'reading' | 'editing' | 'saving' | 'conflict'

// A section with a read view and one save (spec 0005, AC-8). It owns only the mode, the focus and the status
// display; the feature owns the form fields and the call to the server. `renderEdit` must not hold its own
// `<form>`: Section wraps it in one, so Enter in a field saves.
// States: reading, editing, saving, saved (inline "Lagret"), error and conflict. On a conflict the user's
// input stays, and the person can see the other version or keep their own.
// `restored` (spec 0040, AC-2): the feature brought back a draft, so the section opens in edit
// without moving focus (no phone keyboard pops up), scrolls into view and says so.
export function Section({
  id,
  title,
  renderRead,
  renderEdit,
  isDirty,
  restored = false,
  onSave,
  onKeepMine,
  onCancel,
  labels,
}: {
  // An anchor a link can land on (`/laerere/<id>#helseattest`, spec 0022).
  readonly id?: string
  readonly title: string
  readonly renderRead: () => ReactNode
  readonly renderEdit: () => ReactNode
  readonly isDirty: boolean
  readonly restored?: boolean
  readonly onSave: () => Promise<SectionSaveResult>
  // Saves the input again against the version from the `stale` answer, and answers like `onSave`.
  readonly onKeepMine: () => Promise<SectionSaveResult>
  // The feature resets its form and refreshes the data, so the read view shows the current values.
  readonly onCancel: () => void
  readonly labels?: Partial<SectionLabels>
}) {
  const strings = { ...useUiStrings(), ...labels }
  const titleId = useId()
  const theirsId = useId()
  const [mode, setMode] = useState<Mode>('reading')
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const [theirs, setTheirs] = useState<(() => ReactNode) | undefined>(undefined)
  const [showTheirs, setShowTheirs] = useState(false)
  const fieldsRef = useRef<HTMLDivElement>(null)
  const editButtonRef = useRef<HTMLButtonElement>(null)
  const focusTarget = useRef<'first-field' | 'edit-button' | undefined>(
    undefined,
  )
  const busy = useRef(false)
  const blockRef = useRef<HTMLElement>(null)

  // A brought back draft opens the section once, where the person left it.
  useEffect(() => {
    if (!restored) return
    setMode((current) => (current === 'reading' ? 'editing' : current))
    blockRef.current?.scrollIntoView({ block: 'center' })
  }, [restored])

  // Focus follows the mode change only after React has drawn the new view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `mode` is the trigger; the target lives in a ref
  useEffect(() => {
    const target = focusTarget.current
    focusTarget.current = undefined
    if (target === 'edit-button') editButtonRef.current?.focus()
    if (target === 'first-field') {
      fieldsRef.current
        ?.querySelector<HTMLElement>(
          'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)',
        )
        ?.focus()
    }
  }, [mode])

  function startEditing() {
    setSaved(false)
    setError(undefined)
    focusTarget.current = 'first-field'
    setMode('editing')
  }

  function finish(result: SectionSaveResult) {
    busy.current = false
    if (result.ok) {
      setSaved(true)
      setError(undefined)
      setTheirs(undefined)
      setShowTheirs(false)
      focusTarget.current = 'edit-button'
      setMode('reading')
    } else if (result.kind === 'stale') {
      setError(undefined)
      setTheirs(() => result.renderTheirs)
      setMode('conflict')
    } else {
      setError(result.message)
      setMode('editing')
    }
  }

  async function run(action: () => Promise<SectionSaveResult>) {
    if (busy.current) return
    busy.current = true
    setMode('saving')
    setError(undefined)
    // A save that throws stays in edit with the failure line, so the person's input is kept and
    // nothing rejects into the `void run(…)` callers (issue 164).
    try {
      finish(await action())
    } catch {
      finish({ ok: false, kind: 'error', message: strings.saveFailed })
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (mode === 'conflict') return
    void run(onSave)
  }

  function cancel() {
    setError(undefined)
    setTheirs(undefined)
    setShowTheirs(false)
    focusTarget.current = 'edit-button'
    onCancel()
    setMode('reading')
  }

  const reading = mode === 'reading'
  const conflict = mode === 'conflict'
  const alertText = conflict ? strings.conflict : error

  return (
    <SectionBlock
      ref={blockRef}
      unfold={restored}
      id={id}
      title={title}
      titleId={titleId}
      data-mode={mode}
      data-dirty={isDirty || undefined}
      action={
        reading ? (
          <Button
            ref={editButtonRef}
            variant="ghost"
            aria-describedby={titleId}
            data-section-edit
            onClick={startEditing}
          >
            {strings.edit}
          </Button>
        ) : undefined
      }
    >
      {reading ? (
        renderRead()
      ) : (
        <form
          onSubmit={submit}
          aria-labelledby={titleId}
          aria-busy={mode === 'saving'}
          className="flex flex-col gap-4"
        >
          <div
            className={
              conflict && showTheirs ? 'grid gap-4 md:grid-cols-2' : ''
            }
          >
            <div ref={fieldsRef} className="min-w-0">
              {renderEdit()}
            </div>
            {conflict && showTheirs && theirs ? (
              <div
                id={theirsId}
                className="min-w-0 rounded-control border border-border-control p-4"
              >
                {theirs()}
              </div>
            ) : null}
          </div>
          {conflict ? (
            <div className="flex flex-wrap gap-3">
              <Button
                variant="secondary"
                aria-expanded={showTheirs}
                aria-controls={showTheirs ? theirsId : undefined}
                onClick={() => setShowTheirs((open) => !open)}
              >
                {strings.seeChanges}
              </Button>
              <Button onClick={() => void run(onKeepMine)}>
                {strings.keepMine}
              </Button>
              <Button variant="ghost" onClick={cancel}>
                {strings.cancel}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Button type="submit">{strings.save}</Button>
              <Button variant="secondary" onClick={cancel}>
                {strings.cancel}
              </Button>
            </div>
          )}
        </form>
      )}

      {/* Both live regions stay in the page, so a message put into them is announced. */}
      <InlineStatus tone={mode === 'saving' ? 'info' : 'ok'}>
        {mode === 'saving'
          ? strings.loading
          : saved && reading
            ? strings.saved
            : restored && !reading
              ? strings.restored
              : undefined}
      </InlineStatus>
      <InlineStatus tone="danger">{alertText}</InlineStatus>
    </SectionBlock>
  )
}
