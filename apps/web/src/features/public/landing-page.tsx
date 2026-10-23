import { teaDeviation } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { BrandMark } from '@gront-lys/ui/brand-mark'
import { buttonStyles } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { Countdown } from '@gront-lys/ui/countdown'
import { FactsStrip } from '@gront-lys/ui/facts-strip'
import { type CaseKind, KindBadge } from '@gront-lys/ui/kind-badge'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { PAGE_TITLE_ID } from '@gront-lys/ui/page-header'
import { ProgressBar } from '@gront-lys/ui/progress'
import { RouteLine } from '@gront-lys/ui/route-line'
import { StatusBand } from '@gront-lys/ui/status-band'
import { Timeline } from '@gront-lys/ui/timeline'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { badgeCode } from '#/features/cases/case-row'
import { stepLabel } from '#/features/cases/labels'
import { PageFrame } from '#/features/shell/page-frame'
import { ContactEmail } from './legal'
import { operator } from './operator'

const CONTACT_ID = 'kontakt'

const steps: readonly {
  readonly title: () => string
  readonly text: () => string
}[] = [
  {
    title: () => m.public_start_contact_title(),
    text: () => m.public_start_contact_text(),
  },
  {
    title: () => m.public_start_setup_title(),
    text: () => m.public_start_setup_text(),
  },
  {
    title: () => m.public_start_invite_title(),
    text: () => m.public_start_invite_text(),
  },
]

const teaSteps = Object.keys(teaDeviation.steps)
  .filter((step) => step !== 'cancelled')
  .map((key) => ({ key, label: stepLabel('tea_deviation', key) }))

// `/` for a signed out visitor (spec 0027, AC-1): what Grønt Lys is, who it is for, how the data
// is handled and how to get in touch. Server rendered, with no data of its own. A tour of the
// product: every promise sits beside the real part that keeps it, built from `@gront-lys/ui` with a
// made up school and cases, each marked as an example so it never claims a user.
export function LandingPage() {
  return (
    <PageFrame bare>
      <Hero />
      <Tour
        title={m.public_job_morning_title()}
        text={m.public_job_morning_text()}
      >
        <PhoneToday />
      </Tour>
      <Tour
        title={m.public_job_incident_title()}
        text={m.public_job_incident_text()}
        flip
      >
        <TeaRecord />
      </Tour>
      <Tour title={m.public_job_year_title()} text={m.public_job_year_text()}>
        <PlanExample />
      </Tour>
      <Tour
        title={m.public_job_inspection_title()}
        text={m.public_job_inspection_text()}
        flip
      >
        <LogExample />
      </Tour>
      <DataBand />
      <StartBand />
    </PageFrame>
  )
}

// The headline and both ways in, one column, then I dag as the faglig leder sees it on a desk,
// sidebar and all. The page keeps one ground under the header band, so the header stays its own
// layer; green is for the buttons, the status band and the lens only.
function Hero() {
  return (
    <div className="px-gutter pt-14 pb-16 lg:pt-24 lg:pb-24">
      <div className="mx-auto w-full max-w-page">
        <h1
          id={PAGE_TITLE_ID}
          className="text-display font-bold leading-tight tracking-heading"
        >
          <span className="block">{m.public_landing_heading_now()}</span>{' '}
          <span className="block text-text-muted">
            {m.public_landing_heading_done()}
          </span>
        </h1>
        <p className="mt-6 max-w-text text-lg text-text-muted">
          {m.public_landing_lead()}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          {/* Straight to an email once the address is known; until then to the closing band. */}
          <a
            href={
              operator.email ? `mailto:${operator.email}` : `#${CONTACT_ID}`
            }
            className={cn(buttonStyles(), 'no-underline')}
          >
            {m.public_contact_title()}
          </a>
          <Link
            to="/logg-inn"
            className={cn(
              buttonStyles({ variant: 'secondary' }),
              'no-underline',
            )}
          >
            {m.public_sign_in()}
          </Link>
        </div>
        <figure
          aria-label={m.public_example_label()}
          className="mt-14 lg:mt-20"
        >
          <Screen>
            <AppBar />
            <div className="flex">
              <FakeSidebar />
              <div className="min-w-0 flex-1 px-gutter pt-5 pb-6">
                <p className="mb-4 text-2xl font-semibold tracking-heading">
                  {m.public_example_title()}
                </p>
                <StatusBand
                  tone="ok"
                  stateLabel={m.today_state_ok()}
                  lead={m.today_lead_ok()}
                />
                <NesteLabel count={3} />
                <ListRows>
                  <ExampleRow
                    kind="tea"
                    reference={m.public_example_tea_ref()}
                    title={m.public_example_tea_title()}
                    meta={m.public_example_tea_meta()}
                    trail={
                      <Countdown
                        tone="neutral"
                        prefix={m.countdown_in()}
                        value="9"
                        unit={m.countdown_days()}
                        text={m.public_example_tea_countdown()}
                      />
                    }
                  />
                  <ExampleRow
                    kind="avv"
                    reference={m.public_example_avv_ref()}
                    title={m.public_example_avv_title()}
                    meta={m.public_example_avv_meta()}
                    trail={
                      <Countdown
                        tone="neutral"
                        prefix={m.countdown_in()}
                        value="12"
                        unit={m.countdown_days()}
                        text={m.public_example_avv_countdown()}
                      />
                    }
                  />
                  <ExampleRow
                    kind="plan"
                    reference={m.kind_plan_code()}
                    title={m.public_example_plan_title()}
                    meta={m.public_example_plan_meta()}
                    trail={
                      <Countdown
                        tone="neutral"
                        prefix={m.countdown_deadline()}
                        value={m.public_example_plan_date()}
                        text={m.public_example_plan_countdown()}
                      />
                    }
                  />
                </ListRows>
              </div>
            </div>
          </Screen>
          <figcaption className="mt-4 max-w-prose text-sm text-text-muted">
            {m.public_example_caption()}
          </figcaption>
        </figure>
      </div>
    </div>
  )
}

// A window onto the app: the page's ground inside a hairline frame, lifted off the band under it.
function Screen({
  narrow = false,
  children,
}: {
  readonly narrow?: boolean
  readonly children: ReactNode
}) {
  return (
    <div
      className={cn(
        'w-full overflow-hidden rounded-overlay border border-border bg-bg text-text shadow-overlay',
        narrow && 'mx-auto max-w-sm',
      )}
    >
      {children}
    </div>
  )
}

// The app's header band as the faglig leder sees it, marked as an example. A picture of the
// header, so screen readers skip it; the figure's name says what it shows.
function AppBar() {
  return (
    <div
      aria-hidden
      className="flex items-center gap-2.5 border-b border-head-border bg-head px-gutter py-2.5 text-head-text"
    >
      <BrandMark />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-bold leading-tight tracking-heading">
          {m.app_name()}
        </span>
        <span className="block truncate text-sm text-head-text-muted">
          {m.public_example_school()}
        </span>
      </span>
      <Badge tone="info">{m.public_example_tag()}</Badge>
    </div>
  )
}

// The sidebar from 1024px, drawn, not working: the leader's groups with I dag current.
function FakeSidebar() {
  const groups: readonly (readonly [string | undefined, readonly string[]])[] =
    [
      [undefined, [m.nav_today(), m.nav_cases()]],
      [
        m.nav_group_plan(),
        [m.nav_annual_plan(), m.nav_teachers(), m.nav_meetings()],
      ],
      [m.nav_group_school(), [m.nav_school(), m.nav_audit_log()]],
    ]
  return (
    <div
      aria-hidden
      className="hidden w-sidebar shrink-0 border-r border-border bg-surface px-4 py-5 lg:block"
    >
      <span className="flex min-h-10 w-full items-center justify-center gap-2 rounded-control bg-meld px-4 font-semibold text-on-meld">
        {m.nav_meld()}
      </span>
      {groups.map(([label, items]) => (
        <div key={label ?? 'top'}>
          {label ? (
            <p className="mx-3 mt-5 mb-1.5 text-xs font-bold uppercase tracking-label text-text-muted">
              {label}
            </p>
          ) : (
            <div className="mt-4" />
          )}
          {items.map((item) => {
            const current = item === m.nav_today()
            return (
              <span
                key={item}
                className={cn(
                  'flex min-h-10 items-center justify-between gap-3 rounded-control border-(length:--w-outline) px-3',
                  current
                    ? 'border-primary font-bold text-primary'
                    : 'border-transparent font-medium',
                )}
              >
                {item}
                {current ? (
                  <span className="min-w-6 rounded-badge bg-text px-1.5 text-center text-label font-bold text-surface tabular-nums">
                    3
                  </span>
                ) : null}
              </span>
            )
          })}
        </div>
      ))}
    </div>
  )
}

// "Neste" over the rows, as I dag labels it; a picture of the label, so not a heading here.
function NesteLabel({ count }: { readonly count: number }) {
  return (
    <p className="mt-6 mb-2.5 flex items-baseline justify-between gap-2 text-label font-bold uppercase tracking-label text-text-muted">
      <span>{m.today_neste()}</span>
      <span className="text-sm font-medium normal-case tracking-normal">
        {m.today_neste_count({ count })}
      </span>
    </p>
  )
}

function ExampleRow({
  kind,
  reference,
  title,
  meta,
  trail,
}: {
  readonly kind: CaseKind
  readonly reference: string
  readonly title: string
  readonly meta: string
  readonly trail: ReactNode
}) {
  return (
    <ListRow
      reference={reference}
      lead={<KindBadge kind={kind} code={badgeCode(reference)} />}
      title={title}
      meta={meta}
      trail={trail}
    />
  )
}

// I dag on a phone, a deadline close: the band turns amber and the countdowns with it.
function PhoneToday() {
  return (
    <figure aria-label={m.public_example_soon_label()}>
      <Screen narrow>
        <AppBar />
        <div className="px-gutter pb-5">
          <StatusBand
            tone="warning"
            stateLabel={m.today_state_warning()}
            lead={m.today_lead_soon_one()}
          />
          <NesteLabel count={2} />
          <ListRows>
            <ExampleRow
              kind="tea"
              reference={m.public_example_soon_tea_ref()}
              title={m.public_example_soon_tea_title()}
              meta={m.public_example_soon_tea_meta()}
              trail={
                <Countdown
                  tone="warning"
                  prefix={m.countdown_deadline()}
                  value={m.countdown_tomorrow()}
                  text={m.public_example_soon_tea_countdown()}
                />
              }
            />
            <ExampleRow
              kind="mot"
              reference={m.public_example_meeting_ref()}
              title={m.public_example_meeting_title()}
              meta={m.public_example_meeting_meta()}
              trail={
                <Countdown
                  tone="warning"
                  prefix={m.countdown_in()}
                  value="3"
                  unit={m.countdown_days()}
                  text={m.public_example_meeting_countdown()}
                />
              }
            />
          </ListRows>
        </div>
      </Screen>
    </figure>
  )
}

// A TEA deviation as its record shows it: the head, the facts, the route line at "Retting i TSK".
function TeaRecord() {
  return (
    <figure aria-label={m.public_example_record_label()}>
      <Screen>
        <div className="flex flex-col gap-5 px-gutter pt-5 pb-6">
          <div className="flex flex-wrap items-center gap-3">
            <KindBadge
              kind="tea"
              code={badgeCode(m.public_example_tea_ref())}
            />
            <span className="text-sm font-semibold text-text-muted">
              {m.case_type_tea_deviation()}
            </span>
          </div>
          <p className="-mt-2 text-2xl font-semibold leading-tight tracking-heading">
            {m.public_example_tea_title()}
          </p>
          <FactsStrip
            facts={[
              {
                label: m.case_fact_due(),
                value: m.public_example_record_due(),
                sub: m.public_example_record_due_date(),
              },
              { label: m.case_fact_owner(), value: m.role_faglig_leder() },
              {
                label: m.case_fact_step(),
                value: m.case_section_tea_deviation_correction(),
              },
            ]}
          />
          <RouteLine
            label={m.case_route_label()}
            steps={teaSteps}
            current="correcting"
          />
          <p className="max-w-prose">{m.case_next_tea_correcting()}</p>
        </div>
      </Screen>
    </figure>
  )
}

// The annual plan for guidance and control: how far the year has come, and its lines.
function PlanExample() {
  const lines = [
    {
      title: m.public_example_line_1(),
      meta: m.public_example_line_1_meta(),
      done: true,
    },
    {
      title: m.public_example_line_2(),
      meta: m.public_example_line_2_meta(),
      done: true,
    },
    {
      title: m.public_example_line_3(),
      meta: m.public_example_line_3_meta(),
      done: false,
    },
  ]
  return (
    <figure aria-label={m.public_example_plan_label()}>
      <Screen>
        <div className="px-gutter pt-5 pb-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-2xl font-semibold tracking-heading">
              {m.public_example_plan_heading()}
            </p>
            <p className="text-sm text-text-muted tabular-nums">
              {m.public_example_plan_progress()}
            </p>
          </div>
          <div className="mt-3 mb-5">
            <ProgressBar
              value={4}
              max={6}
              label={m.public_example_plan_progress()}
              size="md"
            />
          </div>
          <ListRows>
            {lines.map((line) => (
              <ListRow
                key={line.title}
                lead={<KindBadge kind="plan" code={m.kind_plan_code()} />}
                title={line.title}
                meta={line.meta}
                trail={
                  <Badge tone={line.done ? 'ok' : 'info'}>
                    {line.done ? m.plan_status_done() : m.plan_status_planned()}
                  </Badge>
                }
              />
            ))}
          </ListRows>
        </div>
      </Screen>
    </figure>
  )
}

// A case's history: who did what and when, kept for the inspector.
function LogExample() {
  const entries = [
    [m.public_example_log_1_meta(), m.public_example_log_1()],
    [m.public_example_log_2_meta(), m.public_example_log_2()],
    [m.public_example_log_3_meta(), m.public_example_log_3()],
    [m.public_example_log_4_meta(), m.public_example_log_4()],
  ] as const
  return (
    <figure aria-label={m.public_example_log_label()}>
      <Screen>
        <div className="px-gutter pt-5 pb-6">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <KindBadge
              kind="tea"
              code={badgeCode(m.public_example_tea_ref())}
            />
            <span className="font-semibold">{m.case_history_heading()}</span>
          </div>
          <Timeline
            items={entries.map(([meta, text]) => ({ id: meta, meta, text }))}
          />
        </div>
      </Screen>
    </figure>
  )
}

// One stop of the tour: the promise beside the part that keeps it, sides swapping from 1024px.
function Tour({
  title,
  text,
  flip = false,
  children,
}: {
  readonly title: string
  readonly text: string
  readonly flip?: boolean
  readonly children: ReactNode
}) {
  return (
    <Section label={title}>
      <div className={cn('lg:col-span-5', flip && 'lg:order-last')}>
        <h2 className="text-balance text-3xl font-bold leading-tight tracking-heading">
          {title}
        </h2>
        <p className="mt-4 max-w-prose text-lg text-text-muted">{text}</p>
      </div>
      <div className="min-w-0 lg:col-span-7">{children}</div>
    </Section>
  )
}

// What happens to the school's data, as facts the way a record shows them: a capital label over
// each value, a hairline between them.
function DataBand() {
  const facts = [
    [m.public_data_fact_where_label(), m.public_data_fact_where()],
    [m.public_data_fact_owner_label(), m.public_data_fact_owner()],
    [m.public_data_fact_students_label(), m.public_data_fact_students()],
    [m.public_data_fact_roles_label(), m.public_data_fact_roles()],
  ] as const
  return (
    <Section labelledBy="landing-data">
      <div className="lg:col-span-5">
        <h2
          id="landing-data"
          className="text-balance text-3xl font-bold leading-tight tracking-heading"
        >
          {m.public_data_title()}
        </h2>
        <p className="mt-4 max-w-prose text-lg text-text-muted">
          {m.public_data_text()}
        </p>
        <p className="mt-4 text-text-muted">
          {m.public_data_read()} <Link to="/personvern">{m.privacy_nav()}</Link>
          {', '}
          <Link to="/vilkar">{m.terms_nav()}</Link>
          {` ${m.public_and()} `}
          <Link to="/databehandleravtale">{m.processing_nav()}</Link>.
        </p>
      </div>
      <dl className="grid border-y border-border sm:grid-cols-2 lg:col-span-7">
        {facts.map(([label, value], index) => (
          <div
            key={label}
            className={cn(
              'border-border py-5 sm:px-6',
              index > 0 && 'border-t',
              index === 1 && 'sm:border-t-0',
              index % 2 === 1 && 'sm:border-l',
              index % 2 === 0 && 'sm:ps-0',
            )}
          >
            <dt className="text-label font-bold uppercase tracking-label text-text-muted">
              {label}
            </dt>
            <dd className="mt-1.5 text-xl font-semibold leading-tight tracking-heading">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

// The close, on the panel colour so the page ends on a band of its own: how a school gets started, as stops on a line running
// down beside the steps, the visitor standing at the first one, which holds the way to get in
// touch. The anchor "Ta kontakt" in the hero leads here.
function StartBand() {
  return (
    <section
      id={CONTACT_ID}
      aria-labelledby="landing-start"
      className="scroll-mt-4 border-t border-border bg-surface px-gutter py-16 lg:py-24"
    >
      <div className="mx-auto grid w-full max-w-page gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          <h2
            id="landing-start"
            className="text-balance text-3xl font-bold leading-tight tracking-heading"
          >
            {m.public_start_title()}
          </h2>
          <p className="mt-4 max-w-prose text-lg text-text-muted">
            {m.public_contact_text()}
          </p>
          <p className="mt-6 text-text-muted">
            {m.public_start_have_account()}{' '}
            <Link to="/logg-inn" className="font-semibold">
              {m.public_sign_in()}
            </Link>
          </p>
        </div>
        <ol className="lg:col-span-7">
          {steps.map((step, index) => (
            <li key={step.title()} className="group flex min-w-0 gap-5">
              <div aria-hidden className="flex flex-col items-center pt-1">
                <span
                  className={cn(
                    'block size-(--size-stop) shrink-0 rounded-full border-4',
                    index === 0
                      ? 'border-text bg-surface ring-2 ring-text ring-offset-2 ring-offset-surface'
                      : 'border-border bg-bg',
                  )}
                />
                <span className="mt-2 w-(--w-route) flex-1 bg-border group-last:hidden" />
              </div>
              <div className="min-w-0 pb-10 group-last:pb-0">
                <h3 className="text-xl font-semibold leading-tight tracking-heading">
                  {step.title()}
                </h3>
                <p className="mt-2 max-w-prose text-lg text-text-muted">
                  {step.text()}
                </p>
                {index === 0 ? (
                  <div className="mt-5 max-w-text">
                    {operator.email ? (
                      <a
                        href={`mailto:${operator.email}`}
                        className={cn(buttonStyles(), 'no-underline')}
                      >
                        {operator.email}
                      </a>
                    ) : (
                      <ContactEmail />
                    )}
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

// A section between the two bands: the page's ground, a hairline on top, and the twelve columns
// the tour, the data and the close share from 1024px.
function Section({
  label,
  labelledBy,
  children,
}: {
  readonly label?: string
  readonly labelledBy?: string
  readonly children: ReactNode
}) {
  return (
    <section
      aria-label={label}
      aria-labelledby={labelledBy}
      className="border-t border-border px-gutter py-16 lg:py-24"
    >
      <div className="mx-auto grid w-full max-w-page items-center gap-10 lg:grid-cols-12 lg:gap-16">
        {children}
      </div>
    </section>
  )
}
