import { m } from '@gront-lys/i18n/messages'
import { buttonStyles } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { cn } from '@gront-lys/ui/cn'
import { IconTile } from '@gront-lys/ui/icon-tile'
import {
  Calendar,
  ClipboardList,
  Flag,
  GraduationCap,
  History,
  ShieldCheck,
} from '@gront-lys/ui/icons'
import { PageHeader } from '@gront-lys/ui/page-header'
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
// data is handled and how to get in touch. Server rendered, with no data of its own.
export function LandingPage() {
  return (
    <PageFrame wide>
      <PageHeader
        title={m.public_landing_heading()}
        lead={m.public_landing_lead()}
        actions={
          <Link to="/logg-inn" className={cn(buttonStyles(), 'no-underline')}>
            {m.public_sign_in()}
          </Link>
        }
      />
      <section aria-labelledby="landing-covers" className="flex flex-col gap-4">
        <h2 id="landing-covers" className="text-xl font-semibold">
          {m.public_covers_title()}
        </h2>
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {covers.map((cover) => (
            <li key={cover.title()} className="flex">
              <Card className="flex w-full flex-col gap-3">
                <IconTile icon={cover.icon} />
                <h3 className="font-semibold">{cover.title()}</h3>
                <p className="text-text-muted">{cover.text()}</p>
              </Card>
            </li>
          ))}
        </ul>
      </section>
      <section
        aria-labelledby="landing-who"
        className="flex max-w-text flex-col gap-2"
      >
        <h2 id="landing-who" className="text-xl font-semibold">
          {m.public_who_title()}
        </h2>
        <p>{m.public_who_text()}</p>
      </section>
      <section
        aria-labelledby="landing-data"
        className="flex max-w-text flex-col gap-2"
      >
        <h2 id="landing-data" className="text-xl font-semibold">
          {m.public_data_title()}
        </h2>
        <p>{m.public_data_text()}</p>
        <p>
          {m.public_data_read()}{' '}
          <Link to="/personvern" className="underline underline-offset-2">
            {m.privacy_nav()}
          </Link>
          {', '}
          <Link to="/vilkar" className="underline underline-offset-2">
            {m.terms_nav()}
          </Link>
          {` ${m.public_and()} `}
          <Link
            to="/databehandleravtale"
            className="underline underline-offset-2"
          >
            {m.processing_nav()}
          </Link>
          .
        </p>
      </section>
      <section
        aria-labelledby="landing-contact"
        className="flex max-w-text flex-col gap-2"
      >
        <h2 id="landing-contact" className="text-xl font-semibold">
          {m.public_contact_title()}
        </h2>
        <p>{m.public_contact_text()}</p>
        <ContactEmail />
      </section>
    </PageFrame>
  )
}
