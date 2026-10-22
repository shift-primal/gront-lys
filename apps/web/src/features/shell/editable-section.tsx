import { Section } from '@gront-lys/ui/section'
import type { ComponentProps } from 'react'
import { UnsavedReport } from './unsaved-scope'

// The `Section` every feature page uses: the same section, plus the leave page check while input is unsaved
// (one check for a whole record inside an `UnsavedScope`).
export function EditableSection(props: ComponentProps<typeof Section>) {
  return (
    <>
      <Section {...props} />
      <UnsavedReport dirty={props.isDirty} />
    </>
  )
}
