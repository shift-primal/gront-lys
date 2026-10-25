import { m } from '@gront-lys/i18n/messages'
import { type UiStrings, UiStringsProvider } from '@gront-lys/ui/strings'
import type { ReactNode } from 'react'

// The one place the fixed component words come from Paraglide (spec 0005, AC-11).
export function uiStrings(): UiStrings {
  return {
    required: m.ui_required(),
    close: m.ui_close(),
    loading: m.ui_loading(),
    notifications: m.ui_notifications(),
    edit: m.ui_edit(),
    save: m.ui_save(),
    cancel: m.ui_cancel(),
    saved: m.ui_saved(),
    saveFailed: m.ui_save_failed(),
    seeChanges: m.ui_see_changes(),
    keepMine: m.ui_keep_mine(),
    conflict: m.ui_conflict(),
    restored: m.draft_restored(),
    showPassword: m.ui_show_password(),
  }
}

export function UiStringsFromMessages({
  children,
}: {
  readonly children: ReactNode
}) {
  return <UiStringsProvider strings={uiStrings()}>{children}</UiStringsProvider>
}
