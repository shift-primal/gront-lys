import { m } from '@gront-lys/i18n/messages'
import { Icon } from '@gront-lys/ui/icon'
import { ChevronRight } from '@gront-lys/ui/icons'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { PageHeader } from '@gront-lys/ui/page-header'
import { SectionLabel } from '@gront-lys/ui/panel'
import { Link } from '@tanstack/react-router'
import type { ShellSchool } from './app-shell'
import { navFor } from './nav'
import { useReportProblem } from './report-problem'

const chevron = (
  <span className="flex text-text-muted">
    <Icon icon={ChevronRight} />
  </span>
)

// Meny on a phone (spec 0032, AC-8): the role's groups as rows, plus Konto. It leaves out I dag and
// Saker, which have their own tabs.
export function MenuPage({ school }: { readonly school: ShellSchool }) {
  const openReport = useReportProblem()
  const groups = navFor(school.role).filter((group) => group.key !== 'top')
  return (
    <div>
      <PageHeader title={m.nav_menu_tab()} />
      {groups.map((group) => (
        <section key={group.key}>
          <SectionLabel>{group.label?.()}</SectionLabel>
          <ListRows>
            {group.items.map((item) => (
              <ListRow
                key={item.to}
                render={
                  <Link to={item.to} params={{ schoolSlug: school.slug }} />
                }
                title={item.label(school.role)}
                trail={chevron}
              />
            ))}
          </ListRows>
        </section>
      ))}
      <section>
        <SectionLabel>{m.nav_group_account()}</SectionLabel>
        <ListRows>
          <ListRow
            render={<Link to="/konto" />}
            title={m.nav_settings()}
            trail={chevron}
          />
          <ListRow
            onClick={openReport}
            title={m.support_report_open()}
            trail={chevron}
          />
        </ListRows>
      </section>
      <p className="mt-6 text-sm text-text-muted">{m.privacy_note()}</p>
    </div>
  )
}
