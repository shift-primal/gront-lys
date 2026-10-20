import { m } from '@gront-lys/i18n/messages'
import { Icon } from '@gront-lys/ui/icon'
import { CircleAlert } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PageHeader } from '@gront-lys/ui/page-header'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@gront-lys/ui/table'
import type { ReactNode } from 'react'
import { PageFrame } from '#/features/shell/page-frame'
import { operator } from './operator'
import { dpaVersion, legalText, legalUpdatedOn } from './pages'

// The frame of the three legal pages (spec 0027): the title, the date and version line, and
// while the text is a draft, the notice that says so (AC-7).
export function LegalPage({
  title,
  lead,
  showVersion = false,
  children,
}: {
  readonly title: string
  readonly lead: string
  readonly showVersion?: boolean
  readonly children: ReactNode
}) {
  return (
    <PageFrame>
      <PageHeader title={title} lead={lead} />
      <p className="text-sm text-text-muted">
        {m.legal_updated({ date: legalUpdatedOn ?? m.legal_not_dated() })}
        {showVersion
          ? ` · ${m.legal_version({ version: dpaVersion ?? m.legal_version_draft() })}`
          : null}
      </p>
      {legalText === 'draft' ? (
        <InlineStatus tone="warning">{m.legal_draft_notice()}</InlineStatus>
      ) : null}
      {children}
    </PageFrame>
  )
}

export function LegalSection({
  id,
  title,
  children,
}: {
  readonly id: string
  readonly title: string
  readonly children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  )
}

export function Bullets({ items }: { readonly items: readonly string[] }) {
  return (
    <ul className="flex list-disc flex-col gap-1 pl-6">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

// What is still missing, legal text from the lawyer (#120) or a fact the operator fills in: an
// icon and the word "Mangler", never colour alone (AC-7). A span, so it fits in a table cell.
export function Missing({ children }: { readonly children: string }) {
  return (
    <span className="flex items-start gap-2 rounded-control border border-warning-bd bg-warning-bg px-3 py-2 text-sm text-warning">
      <span className="mt-0.5 flex">
        <Icon icon={CircleAlert} size="sm" />
      </span>
      <span className="min-w-0">
        <span className="font-semibold">{m.legal_missing()}</span> {children}
      </span>
    </span>
  )
}

// The operator's facts where a page names them; each unset one is a "Mangler" box.
export function OperatorFacts() {
  return (
    <dl className="flex flex-col gap-1">
      <OperatorFact label={m.legal_operator_name()} value={operator.name} />
      <OperatorFact
        label={m.legal_operator_org_number()}
        value={operator.orgNumber}
      />
      <OperatorFact label={m.legal_operator_email()} value={operator.email} />
    </dl>
  )
}

function OperatorFact({
  label,
  value,
}: {
  readonly label: string
  readonly value: string | undefined
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <dt className="font-semibold">{label}:</dt>
      <dd className="min-w-0">
        {value ?? (
          <Missing>{m.legal_missing_operator({ fact: label })}</Missing>
        )}
      </dd>
    </div>
  )
}

export function ContactEmail() {
  return operator.email ? (
    <a href={`mailto:${operator.email}`}>{operator.email}</a>
  ) : (
    <Missing>{m.legal_missing_email()}</Missing>
  )
}

const processors = [
  {
    name: () => m.legal_processor_neon_name(),
    task: () => m.legal_processor_neon_task(),
    where: () => m.legal_processor_neon_where(),
  },
  {
    name: () => m.legal_processor_railway_name(),
    task: () => m.legal_processor_railway_task(),
    where: () => m.legal_processor_railway_where(),
  },
  {
    name: () => m.legal_processor_sentry_name(),
    task: () => m.legal_processor_sentry_task(),
    where: () => m.legal_processor_sentry_where(),
  },
  {
    name: () => m.legal_processor_mailjet_name(),
    task: () => m.legal_processor_mailjet_task(),
    where: () => m.legal_processor_mailjet_where(),
  },
  {
    name: () => m.legal_processor_cloudflare_name(),
    task: () => m.legal_processor_cloudflare_task(),
    where: () => m.legal_processor_cloudflare_where(),
  },
] as const

// Every processor with what it does, where and on what transfer basis (AC-5). The basis
// waits on the lawyer, so each row says so.
export function ProcessorTable() {
  return (
    <Table caption={m.legal_processors_caption()}>
      <TableHead>
        <TableRow>
          <TableHeaderCell>{m.legal_col_processor()}</TableHeaderCell>
          <TableHeaderCell>{m.legal_col_task()}</TableHeaderCell>
          <TableHeaderCell>{m.legal_col_where()}</TableHeaderCell>
          <TableHeaderCell>{m.legal_col_basis()}</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {processors.map((p) => (
          <TableRow key={p.name()}>
            <TableCell label={m.legal_col_processor()} header>
              {p.name()}
            </TableCell>
            <TableCell label={m.legal_col_task()}>{p.task()}</TableCell>
            <TableCell label={m.legal_col_where()}>{p.where()}</TableCell>
            <TableCell label={m.legal_col_basis()}>
              <Missing>{m.legal_missing_transfer_basis()}</Missing>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

// The periods of AC-6, the same as the code enforces and the art. 30 record states.
export function AccountRetention() {
  return (
    <Bullets
      items={[
        m.legal_keep_account(),
        m.legal_keep_session(),
        m.legal_keep_trusted_browser(),
        m.legal_keep_account_events(),
        m.legal_keep_email_delivery(),
        m.legal_keep_invite(),
        m.legal_keep_backup(),
      ]}
    />
  )
}

export function SchoolRetention() {
  return (
    <Bullets
      items={[
        m.legal_keep_school_active(),
        m.legal_keep_leaver(),
        m.legal_keep_closed_school(),
        m.legal_keep_school_log(),
        m.legal_keep_backup(),
      ]}
    />
  )
}
