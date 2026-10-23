import type { OfferedClass, SchoolInfo } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { PageHeader } from '@gront-lys/ui/page-header'
import { ClassesSection } from './classes-section'
import {
  AddressSection,
  ContactSection,
  IdentitySection,
} from './school-sections'

// /s/<slug>/skole (spec 0011): the school's legal details, addresses and contact, one section at
// a time, then the classes it offers. For the active faglig leder only (AC-1).
export function SchoolInfoPage({
  schoolSlug,
  info,
  classes,
  addableClasses,
  today,
  readOnly,
}: {
  readonly schoolSlug: string
  readonly info: SchoolInfo
  readonly classes: readonly OfferedClass[]
  readonly addableClasses: readonly {
    readonly code: string
    readonly label: string
  }[]
  readonly today: string
  readonly readOnly: boolean
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.schoolinfo_title()} lead={m.schoolinfo_lead()} />
      {/* One block after the other, sharing their hairlines. */}
      <div className="flex flex-col">
        <IdentitySection
          schoolSlug={schoolSlug}
          info={info}
          readOnly={readOnly}
        />
        <AddressSection
          schoolSlug={schoolSlug}
          info={info}
          readOnly={readOnly}
          kind="visit"
        />
        <AddressSection
          schoolSlug={schoolSlug}
          info={info}
          readOnly={readOnly}
          kind="postal"
        />
        <ContactSection
          schoolSlug={schoolSlug}
          info={info}
          readOnly={readOnly}
        />
        <ClassesSection
          schoolSlug={schoolSlug}
          classes={classes}
          addable={addableClasses}
          today={today}
          readOnly={readOnly}
        />
      </div>
    </div>
  )
}
