import type { MemberRole } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import { Icon } from '@gront-lys/ui/icon'
import { ChevronRight } from '@gront-lys/ui/icons'
import { KindBadge } from '@gront-lys/ui/kind-badge'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import { meldKindsFor } from './kinds'

// /s/<slug>/meld (spec 0032, AC-19): "Hva har skjedd?", the kinds this member may create as rows,
// each opening its short form.
export function MeldPage({
  schoolSlug,
  role,
}: {
  readonly schoolSlug: string
  readonly role: MemberRole
}) {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={m.meld_title()} lead={m.meld_lead()} />
      <nav aria-label={m.meld_choices()}>
        <ListRows>
          {meldKindsFor(role).map((kind) => (
            <ListRow
              key={kind.path}
              render={<Link to={kind.path} params={{ schoolSlug }} />}
              lead={<KindBadge kind={kind.kind} code={kind.code} />}
              title={kind.title()}
              meta={kind.meta()}
              trail={
                <span className="flex text-text-muted">
                  <Icon icon={ChevronRight} />
                </span>
              }
            />
          ))}
        </ListRows>
      </nav>
    </div>
  )
}
