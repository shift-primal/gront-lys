import { m } from '@gront-lys/i18n/messages'
import { Callout } from '@gront-lys/ui/callout'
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
      <PageHeader size="public" title={title} lead={lead} />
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
    // Prose keeps to the reading measure (`--width-prose`), so a line never runs past 65 signs.
    <section aria-labelledby={id} className="flex flex-col gap-3 *:max-w-prose">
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

// What is still missing, legal text from the lawyer (issue 120) or a fact the operator fills
// in (AC-7). A span, so it fits in a table cell.
export function Missing({ children }: { readonly children: string }) {
  return <Callout label={m.legal_missing()}>{children}</Callout>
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
    basis: () => m.legal_basis_dpf(),
  },
  {
    name: () => m.legal_processor_railway_name(),
    task: () => m.legal_processor_railway_task(),
    where: () => m.legal_processor_railway_where(),
    basis: () => m.legal_basis_dpf(),
  },
  {
    name: () => m.legal_processor_sentry_name(),
    task: () => m.legal_processor_sentry_task(),
    where: () => m.legal_processor_sentry_where(),
    basis: () => m.legal_basis_dpf(),
  },
  {
    name: () => m.legal_processor_mailjet_name(),
    task: () => m.legal_processor_mailjet_task(),
    where: () => m.legal_processor_mailjet_where(),
    basis: () => m.legal_basis_eu(),
  },
  {
    name: () => m.legal_processor_cloudflare_name(),
    task: () => m.legal_processor_cloudflare_task(),
    where: () => m.legal_processor_cloudflare_where(),
    basis: () => m.legal_basis_dpf(),
  },
] as const

// Every processor with what it does, where and on what transfer basis (AC-5).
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
            <TableCell label={m.legal_col_basis()}>{p.basis()}</TableCell>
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
        m.legal_keep_email_queue(),
        m.legal_keep_sign_in_limit(),
        m.legal_keep_reset_link(),
        m.legal_keep_invite(),
        m.legal_keep_problem_report(),
        m.legal_keep_backup(),
        m.legal_keep_restore_history(),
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
        m.legal_keep_restore_history(),
      ]}
    />
  )
}
