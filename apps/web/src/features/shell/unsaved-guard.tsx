import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { useBlocker } from '@tanstack/react-router'

// Leaving the page with unsaved input asks first (spec 0005, AC-8): the router's blocker drives our Dialog,
// and the browser's own prompt covers closing the tab. A click outside does not close it, so a stray click
// cannot answer for the person.
export function UnsavedGuard({ when }: { readonly when: boolean }) {
  const blocker = useBlocker({
    shouldBlockFn: () => when,
    enableBeforeUnload: () => when,
    withResolver: true,
  })
  return (
    <Dialog
      open={blocker.status === 'blocked'}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.()
      }}
      title={m.unsaved_title()}
      description={m.unsaved_text()}
      holdsUnsavedInput
      footer={
        <>
          <Button variant="secondary" onClick={() => blocker.proceed?.()}>
            {m.unsaved_leave()}
          </Button>
          <Button onClick={() => blocker.reset?.()}>{m.unsaved_stay()}</Button>
        </>
      }
    />
  )
}
