import type { MemberRole, SchoolAccess } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import { Badge, type BadgeTone } from '@gront-lys/ui/badge'
import { PageHeader } from '@gront-lys/ui/page-header'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@gront-lys/ui/table'
import { Link } from '@tanstack/react-router'
import { roleLabel } from './labels'

export type PickerSchool = {
  readonly slug: string
  readonly displayName: string
  readonly role: MemberRole
  readonly access: SchoolAccess | 'paused'
}

const accessBadge: Record<
  PickerSchool['access'],
  { tone: BadgeTone; label: () => string }
> = {
  full: { tone: 'ok', label: m.landing_access_full },
  paused: { tone: 'warning', label: m.landing_access_paused },
  read_only: { tone: 'info', label: m.landing_access_read_only },
}

// The plain words for a school's access, also used by the switcher in the account menu.
export function accessLabel(access: PickerSchool['access']): string {
  return accessBadge[access].label()
}

// /velg-skole: each school's name, the person's role there, and the paused or read only marker,
// linking to /s/<slug> (spec 0006, AC-16).
export function SchoolPicker({
  schools,
}: {
  readonly schools: readonly PickerSchool[]
}) {
  return (
    <>
      <PageHeader
        title={m.landing_picker_title()}
        lead={m.landing_picker_lead()}
      />
      <Table caption={m.landing_picker_caption()}>
        <TableHead>
          <TableRow>
            <TableHeaderCell>{m.landing_picker_school()}</TableHeaderCell>
            <TableHeaderCell>{m.landing_picker_role()}</TableHeaderCell>
            <TableHeaderCell>{m.landing_picker_state()}</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {schools.map((school) => {
            const badge = accessBadge[school.access]
            return (
              <TableRow key={school.slug}>
                <TableCell label={m.landing_picker_school()} header>
                  <Link
                    to="/s/$schoolSlug/innboks"
                    params={{ schoolSlug: school.slug }}
                  >
                    {school.displayName}
                  </Link>
                </TableCell>
                <TableCell label={m.landing_picker_role()}>
                  {roleLabel(school.role)}
                </TableCell>
                <TableCell label={m.landing_picker_state()}>
                  <Badge tone={badge.tone}>{badge.label()}</Badge>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </>
  )
}
