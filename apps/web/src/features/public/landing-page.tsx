import { m } from '@gront-lys/i18n/messages'
import { buttonStyles } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { Icon } from '@gront-lys/ui/icon'
import {
  Calendar,
  ClipboardList,
  Flag,
  GraduationCap,
  History,
  ShieldCheck,
} from '@gront-lys/ui/icons'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { PageHeader } from '@gront-lys/ui/page-header'
import { SectionLabel } from '@gront-lys/ui/panel'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { Link } from '@tanstack/react-router'
import { PageFrame } from '#/features/shell/page-frame'
import { ContactEmail } from './legal'

const covers: readonly {
  readonly icon: typeof ClipboardList
  readonly title: () => string
  readonly text: () => string
}[] = [
  {
    icon: ClipboardList,
    title: () => m.public_cover_cases_title(),
    text: () => m.public_cover_cases_text(),
  },
  {
    icon: Flag,
    title: () => m.public_cover_tea_title(),
    text: () => m.public_cover_tea_text(),
  },
  {
    icon: GraduationCap,
    title: () => m.public_cover_teachers_title(),
    text: () => m.public_cover_teachers_text(),
  },
  {
    icon: Calendar,
    title: () => m.public_cover_plan_title(),
    text: () => m.public_cover_plan_text(),
  },
  {
    icon: History,
    title: () => m.public_cover_log_title(),
    text: () => m.public_cover_log_text(),
  },
  {
    icon: ShieldCheck,
    title: () => m.public_cover_privacy_title(),
    text: () => m.public_cover_privacy_text(),
  },
]

// `/` for a signed out visitor (spec 0027, AC-1): what Grønt Lys is, who it is for, how the
// data is handled and how to get in touch. Server rendered, with no data of its own. In the
// Sanntid shape (spec 0032, AC-24): what it covers as rows, the rest as hairline blocks.
export function LandingPage() {
  return (
    <PageFrame wide>
      <PageHeader
        size="public"
        title={m.public_landing_heading()}
        lead={m.public_landing_lead()}
        actions={
          <Link to="/logg-inn" className={cn(buttonStyles(), 'no-underline')}>
            {m.public_sign_in()}
          </Link>
        }
      />
      <section aria-labelledby="landing-covers">
        <SectionLabel id="landing-covers">
          {m.public_covers_title()}
        </SectionLabel>
        <ListRows>
          {covers.map((cover) => (
            <ListRow
              key={cover.title()}
              lead={
                <span className="text-text-muted">
                  <Icon icon={cover.icon} size="lg" />
                </span>
              }
              title={cover.title()}
              detail={cover.text()}
            />
          ))}
        </ListRows>
      </section>
      <div className="flex flex-col">
        <SectionBlock title={m.public_who_title()}>
          <p className="max-w-prose">{m.public_who_text()}</p>
        </SectionBlock>
        <SectionBlock title={m.public_data_title()}>
          <p className="max-w-prose">{m.public_data_text()}</p>
          <p className="max-w-prose">
            {m.public_data_read()}{' '}
            <Link to="/personvern">{m.privacy_nav()}</Link>
            {', '}
            <Link to="/vilkar">{m.terms_nav()}</Link>
            {` ${m.public_and()} `}
            <Link to="/databehandleravtale">{m.processing_nav()}</Link>.
          </p>
        </SectionBlock>
        <SectionBlock title={m.public_contact_title()}>
          <p className="max-w-prose">{m.public_contact_text()}</p>
          <div className="max-w-text">
            <ContactEmail />
          </div>
        </SectionBlock>
      </div>
    </PageFrame>
  )
}
