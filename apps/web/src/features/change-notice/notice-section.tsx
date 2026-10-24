import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { buttonStyles } from '@gront-lys/ui/button'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { Link } from '@tanstack/react-router'

export type NoticeSummary = {
  readonly started: boolean
  readonly count: number
  readonly overdue: number
}

// "Endringsmelding til Statens vegvesen" on the Skolen page (spec 0038, AC-7): how many changes
// wait, the worst badge, and the way to the page.
export function NoticeSection({
  schoolSlug,
  notice,
}: {
  readonly schoolSlug: string
  readonly notice: NoticeSummary
}) {
  return (
    <SectionBlock title={m.notice_section_heading()}>
      <div className="flex flex-col items-start gap-3 pb-4">
        {!notice.started ? (
          <Badge tone="warning">{m.notice_section_not_started()}</Badge>
        ) : notice.count === 0 ? (
          <p>{m.notice_section_none()}</p>
        ) : (
          <div className="flex flex-col items-start gap-2">
            {notice.overdue > 0 ? (
              <Badge tone="danger">
                {notice.overdue === 1
                  ? m.notice_section_overdue_one()
                  : m.notice_section_overdue_many({
                      count: String(notice.overdue),
                    })}
              </Badge>
            ) : null}
            <Badge tone="warning">
              {notice.count === 1
                ? m.notice_section_count_one()
                : m.notice_section_count_many({ count: String(notice.count) })}
            </Badge>
          </div>
        )}
        <Link
          to="/s/$schoolSlug/skole/endringsmelding"
          params={{ schoolSlug }}
          className={buttonStyles({ variant: 'secondary' })}
        >
          {m.notice_section_open()}
        </Link>
      </div>
    </SectionBlock>
  )
}
