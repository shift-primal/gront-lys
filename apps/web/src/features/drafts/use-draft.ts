import { type AnyFormApi, useStore } from '@tanstack/react-form'
import { useCallback, useEffect, useRef, useState } from 'react'
import { decodeDraft, encodeDraft } from './draft'
import { useDraftMember } from './draft-scope'
import { readDraft, removeDraft, writeDraft } from './storage'

type Values = Readonly<Record<string, unknown>>

export type DraftState<B> = {
  // True from bringing a draft back until the form is saved or cancelled (back to its saved
  // values): a `Section` opens on it, a page or dialog shows the `draft_restored` line.
  readonly restored: boolean
  // What the save sends, read when it runs: the draft's `base` while a brought back draft is
  // open (the version it was typed against, so a newer save answers stale, AC-6), else the
  // form's own.
  readonly base: () => B
  // After a stale answer, "Behold mine" saves against the newest version: from here on `base`
  // is the form's own.
  readonly againstNewest: () => void
}

// Keeps a form's unsaved input in the browser (spec 0040). While the values differ from the
// form's defaults they are written on every change, and again when the page is hidden (a phone
// putting the tab away); back to the defaults (saved, cancelled) removes the draft (AC-5). On
// mount a fresh draft is laid over the form once (AC-1). Unmounting removes it: React unmounts
// on a move inside the app, after the leave check, but not on a reload (AC-5, AC-11).
// Outside a school, or when `enabled` is false (a form the page does not offer, AC-10), it does
// nothing.
export function useDraft<B = undefined>({
  formKey,
  form,
  base,
  enabled = true,
  onRestore,
}: {
  readonly formKey: string
  readonly form: AnyFormApi
  readonly base?: B
  readonly enabled?: boolean
  // For a form that keeps more than its values (the start a diff is made against).
  readonly onRestore?: (base: B) => void
}): DraftState<B> {
  const memberId = useDraftMember()
  const values = useStore(form.store, (s) => s.values as Values)
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const [restored, setRestored] = useState(false)
  const active = enabled && memberId !== undefined
  // The brought back base, until the form is saved or "Behold mine" moves past it.
  const kept = useRef<{ readonly base: B } | undefined>(undefined)
  const own = useRef(base as B)
  own.current = base as B
  // Stable: it reads the refs when it runs.
  const current = useCallback(
    () => (kept.current ? kept.current.base : own.current),
    [],
  )
  const latest = useRef(values)
  latest.current = values
  const ready = useRef(false)

  // Bring back a draft once, before the first write.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per form key; the form and its defaults are read as they are then
  useEffect(() => {
    if (!active) return
    const draft = decodeDraft<Values, B>(
      readDraft(memberId, formKey),
      form.options.defaultValues as Values,
      Date.now(),
    )
    if (draft) {
      // With its meta, so the form counts the field as changed before it is drawn (a closed
      // section has no fields mounted yet).
      for (const [name, value] of Object.entries(draft.values)) {
        form.setFieldValue(name, value, { dontValidate: true })
      }
      kept.current = { base: draft.base ?? (base as B) }
      onRestore?.(kept.current.base)
      setRestored(true)
    } else {
      removeDraft(memberId, formKey)
    }
    ready.current = true
    return () => {
      ready.current = false
      removeDraft(memberId, formKey)
    }
  }, [active, memberId, formKey])

  // Saved or cancelled: the brought back state ends with it.
  useEffect(() => {
    if (dirty || !restored) return
    kept.current = undefined
    setRestored(false)
  }, [dirty, restored])

  useEffect(() => {
    if (!active || !ready.current) return
    if (dirty) {
      writeDraft(memberId, formKey, encodeDraft(values, current(), Date.now()))
    } else {
      removeDraft(memberId, formKey)
    }
  }, [active, memberId, formKey, values, dirty, current])

  // The moment a phone puts the tab away, write once more so the last keystroke is kept.
  useEffect(() => {
    if (!active || !dirty) return
    const flush = () => {
      if (!ready.current) return
      writeDraft(
        memberId,
        formKey,
        encodeDraft(latest.current, current(), Date.now()),
      )
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [active, dirty, memberId, formKey, current])

  return {
    restored,
    base: current,
    againstNewest: () => {
      kept.current = undefined
    },
  }
}
