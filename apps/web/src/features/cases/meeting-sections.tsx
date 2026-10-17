import type { MeetingPlan } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Card } from '@gront-lys/ui/card'
import { DescriptionList } from '@gront-lys/ui/description-list'
import type { DocumentData } from './actions'
import { sectionLabel } from './labels'

// A meeting's "Tid og sted" (spec 0020, AC-4): the time, the length, where and what for, as
// "Nytt møte" saved them. The date is "Dato" in "Ansvar og frist". Changing the time or moving the
// meeting comes with "Flytt møtet" (spec 0020, build task 3), so this is a read view for now.
export function MeetingPlanSection({
  doc,
}: {
  readonly doc: DocumentData<MeetingPlan>
}) {
  const plan = doc.content
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-xl">{sectionLabel('meeting', 'plan')}</h2>
      <DescriptionList
        items={[
          {
            term: m.meeting_plan_time(),
            detail: plan?.startsAt ?? m.meeting_plan_none(),
          },
          {
            term: m.meeting_plan_duration(),
            detail: plan
              ? m.meeting_plan_duration_value({
                  minutes: plan.durationMinutes,
                })
              : m.meeting_plan_none(),
          },
          {
            term: m.meeting_plan_place(),
            detail: (
              <span className="break-words">
                {plan?.place ?? m.meeting_plan_none()}
              </span>
            ),
          },
          {
            term: m.meeting_plan_purpose(),
            detail: (
              <span className="break-words whitespace-pre-line">
                {plan?.purpose ?? m.meeting_plan_none()}
              </span>
            ),
          },
        ]}
      />
    </Card>
  )
}
