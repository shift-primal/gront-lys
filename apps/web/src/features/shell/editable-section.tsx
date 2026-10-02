import { Section } from '@gront-lys/ui/section'
import type { ComponentProps } from 'react'
import { UnsavedGuard } from './unsaved-guard'

// The `Section` every feature page uses: the same section, plus the leave page check while input is unsaved.
export function EditableSection(props: ComponentProps<typeof Section>) {
  return (
    <>
      <Section {...props} />
      <UnsavedGuard when={props.isDirty} />
    </>
  )
}
