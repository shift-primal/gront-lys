import {
  type AuditArea,
  type AuditFilter,
  auditAreas,
  isFiltered,
} from '@gront-lys/core/audit'
import { m } from '@gront-lys/i18n/messages'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { Drawer } from '@gront-lys/ui/drawer'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { SlidersHorizontal } from '@gront-lys/ui/icons'
import { Input } from '@gront-lys/ui/input'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import { Switch } from '@gront-lys/ui/switch'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { typeLabel } from '#/features/cases/labels'
import type { AuditLine, AuditLogPage, AuditObject } from './actions'
import { auditFilterOf, auditSearchOf } from './search'
import {
  actionText,
  actorText,
  areaWords,
  auditTime,
  retentionText,
} from './words'

const linkStyle =
  'text-text underline underline-offset-2 visited:text-text break-words'

// /s/<slug>/logg (spec 0016, AC-1, AC-4): the school log, newest first, 50 a page with "Nyere" and
// "Eldre", filtered by person, area and dates, one row per entry (spec 0032, AC-11). For the active
// faglig leder only.
export function AuditLogView({
  schoolSlug,
  page,
}: {
  readonly schoolSlug: string
  readonly page: AuditLogPage
}) {
  const filtered = isFiltered(page.filter)
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.audit_title()} lead={m.audit_lead()} />
      <p>{retentionText(page.retention)}</p>
      <Filters schoolSlug={schoolSlug} page={page} />
      {!page.rangeReversed && page.entries.length > 0 ? (
        <ListRows aria-label={m.audit_caption()}>
          {page.entries.map((line) => (
            <AuditRow key={line.key} schoolSlug={schoolSlug} line={line} />
          ))}
        </ListRows>
      ) : filtered ? (
        <EmptyState
          heading={m.deviations_filter_empty_heading()}
          text={
            page.rangeReversed
              ? m.audit_range_reversed()
              : m.audit_filter_empty()
          }
          action={
            <Link
              to="/s/$schoolSlug/logg"
              params={{ schoolSlug }}
              search={{}}
              className={cn(
                buttonStyles({ variant: 'secondary' }),
                'no-underline',
              )}
            >
              {m.deviations_filter_reset()}
            </Link>
          }
        />
      ) : (
        // Opening the school records a read before this page loads, so an empty log with the reads
        // hidden says where they are.
        <p>{page.filter.reads ? m.audit_empty() : m.audit_empty_changes()}</p>
      )}
      {page.newerCursor || page.olderCursor ? (
        <nav
          aria-label={m.audit_paging_label()}
          className="flex flex-wrap items-center gap-3"
        >
          {page.newerCursor ? (
            <PageLink
              schoolSlug={schoolSlug}
              filter={page.filter}
              cursor={page.newerCursor}
            >
              {m.audit_newer()}
            </PageLink>
          ) : null}
          {page.olderCursor ? (
            <PageLink
              schoolSlug={schoolSlug}
              filter={page.filter}
              cursor={page.olderCursor}
            >
              {m.audit_older()}
            </PageLink>
          ) : null}
        </nav>
      ) : null}
    </div>
  )
}

// "Nyere" and "Eldre" keep the filters and move the page.
function PageLink({
  schoolSlug,
  filter,
  cursor,
  children,
}: {
  readonly schoolSlug: string
  readonly filter: Omit<AuditFilter, 'cursor'>
  readonly cursor: string
  readonly children: string
}) {
  return (
    <Link
      to="/s/$schoolSlug/logg"
      params={{ schoolSlug }}
      search={auditSearchOf({ ...filter, cursor })}
      className={buttonStyles({ variant: 'secondary' })}
    >
      {children}
    </Link>
  )
}

// "Vis innsyn" and "Filtrer (n)" (AC-4). The switch applies at once; "Person", "Område", "Fra" and
// "Til" sit in the Filtrer sheet, as in Saker (spec 0032, AC-15): a bottom sheet on a phone, a
// dialog from 1024px, applied on "Vis loggen". Each change is a new URL built on the URL as it is
// now, not on the page last loaded, and starts over on the first page. "Til" before "Fra" says so
// in the sheet and is not applied.
function Filters({
  schoolSlug,
  page,
}: {
  readonly schoolSlug: string
  readonly page: AuditLogPage
}) {
  const navigate = useNavigate()
  const { filter } = page
  const go = (change: Partial<AuditFilter>) =>
    void navigate({
      to: '/s/$schoolSlug/logg',
      params: { schoolSlug },
      search: (current) =>
        auditSearchOf({
          ...auditFilterOf(current),
          ...change,
          cursor: undefined,
        }),
    })
  return (
    <search
      aria-label={m.audit_filters_label()}
      className="flex items-center gap-4"
    >
      {/* The reads come behind a switch, so the changes come first; "Innsyn og tilgang" and a chosen
          person show them anyway. */}
      {filter.area === undefined && filter.person === undefined ? (
        <div className="min-w-0 flex-1">
          <Field
            layout="inline"
            label={m.audit_filter_reads()}
            hint={m.audit_filter_reads_hint()}
          >
            <Switch
              name="innsyn"
              checked={filter.reads === true}
              onChange={(e) => go({ reads: e.target.checked || undefined })}
            />
          </Field>
        </div>
      ) : null}
      <FilterSheet page={page} onApply={go} />
    </search>
  )
}

function FilterSheet({
  page,
  onApply,
}: {
  readonly page: AuditLogPage
  readonly onApply: (change: Partial<AuditFilter>) => void
}) {
  const { filter } = page
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(filter)
  const count = [filter.person, filter.area, filter.from, filter.to].filter(
    (value) => value !== undefined,
  ).length
  const reversed =
    draft.from !== undefined && draft.to !== undefined && draft.to < draft.from
  return (
    <>
      <div className="ms-auto shrink-0">
        <Button
          variant="secondary"
          aria-label={
            count > 0 ? m.saker_filter_count_label({ count }) : undefined
          }
          onClick={() => {
            // Seeded from the address, not the loaded log: right after a reset link
            // the old log is still on screen until its reload ends, and would bring
            // the old filters back.
            setDraft(auditFilterOf(router.latestLocation.search))
            setOpen(true)
          }}
        >
          <Icon icon={SlidersHorizontal} />
          {count > 0 ? m.saker_filter_count({ count }) : m.saker_filter()}
        </Button>
      </div>
      <Drawer
        open={open}
        onOpenChange={setOpen}
        title={m.audit_filters_label()}
        side="bottom"
      >
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault()
            if (reversed) return
            setOpen(false)
            onApply({
              person: draft.person,
              area: draft.area,
              from: draft.from,
              to: draft.to,
            })
          }}
        >
          <Field label={m.audit_filter_person()}>
            <Select
              name="person"
              value={draft.person ?? ''}
              onChange={(e) =>
                setDraft({ ...draft, person: e.target.value || undefined })
              }
            >
              <option value="">{m.audit_filter_person_all()}</option>
              {page.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={m.audit_filter_area()}>
            <Select
              name="omrade"
              value={draft.area ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  area: (e.target.value || undefined) as AuditArea | undefined,
                })
              }
            >
              <option value="">{m.audit_area_all()}</option>
              {auditAreas.map((a) => (
                <option key={a} value={a}>
                  {areaWords[a]()}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-6 sm:grid-cols-2">
            <Field label={m.audit_filter_from()}>
              <Input
                type="date"
                name="fra"
                value={draft.from ?? ''}
                onChange={(e) =>
                  setDraft({ ...draft, from: e.target.value || undefined })
                }
              />
            </Field>
            <Field
              label={m.audit_filter_to()}
              error={reversed ? m.audit_range_reversed() : undefined}
            >
              <Input
                type="date"
                name="til"
                value={draft.to ?? ''}
                onChange={(e) =>
                  setDraft({ ...draft, to: e.target.value || undefined })
                }
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              onClick={() =>
                setDraft({
                  ...draft,
                  person: undefined,
                  area: undefined,
                  from: undefined,
                  to: undefined,
                })
              }
            >
              {m.saker_filter_reset()}
            </Button>
            <Button type="submit">{m.audit_filter_apply()}</Button>
          </div>
        </form>
      </Drawer>
    </>
  )
}

function AuditRow({
  schoolSlug,
  line,
}: {
  readonly schoolSlug: string
  readonly line: AuditLine
}) {
  // What happened, then when and who; what it happened to, linked where it has a page.
  return (
    <ListRow
      title={actionText(line)}
      meta={
        <>
          <time dateTime={line.at} className="tabular-nums">
            {auditTime(line.at)}
          </time>
          {` · ${actorText(line.actor)}`}
        </>
      }
      detail={
        <>
          {`${m.audit_col_object()}: `}
          <ObjectLink schoolSlug={schoolSlug} object={line.object} />
        </>
      }
    />
  )
}

// The object, linked where a page exists (AC-1): a teacher card, a case, a printed plan or the
// approvals (spec 0036, AC-16), the change notice (spec 0038), or "Skolen".
function ObjectLink({
  schoolSlug,
  object,
}: {
  readonly schoolSlug: string
  readonly object: AuditObject
}) {
  if (object.kind === 'school') {
    return (
      <Link
        to="/s/$schoolSlug/skole"
        params={{ schoolSlug }}
        className={linkStyle}
      >
        {m.audit_object_school()}
      </Link>
    )
  }
  if (object.kind === 'plan') {
    return (
      <Link
        to="/s/$schoolSlug/arsplan"
        params={{ schoolSlug }}
        search={{ ar: object.year }}
        className={linkStyle}
      >
        {m.audit_object_plan({ year: String(object.year) })}
      </Link>
    )
  }
  if (object.kind === 'approvals') {
    return (
      <Link
        to="/s/$schoolSlug/laerere/godkjenninger"
        params={{ schoolSlug }}
        className={linkStyle}
      >
        {m.audit_object_approvals()}
      </Link>
    )
  }
  if (object.kind === 'notice') {
    return (
      <Link
        to="/s/$schoolSlug/skole/endringsmelding"
        params={{ schoolSlug }}
        className={linkStyle}
      >
        {m.audit_object_notice()}
      </Link>
    )
  }
  if (object.kind === 'case') {
    return (
      <Link
        to="/s/$schoolSlug/saker/$reference"
        params={{ schoolSlug, reference: object.reference }}
        className={linkStyle}
      >
        {m.audit_object_case({
          type: typeLabel(object.type),
          number: String(object.number),
        })}
      </Link>
    )
  }
  if (!object.name) return <>{m.audit_deleted_user()}</>
  if (!object.hasCard) return <>{object.name}</>
  return (
    <Link
      to="/s/$schoolSlug/laerere/$memberId"
      params={{ schoolSlug, memberId: object.memberId }}
      className={linkStyle}
    >
      {object.name}
    </Link>
  )
}
