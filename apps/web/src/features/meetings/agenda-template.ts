import type { MeetingCategory } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'

// The starting agenda of each kind of meeting (spec 0020, AC-6), as Paraglide messages
// `meeting_agenda_<category>_<n>`. They live in code; a settings page for them comes later.
export const agendaTemplates: Readonly<
  Record<MeetingCategory, readonly (() => string)[]>
> = {
  guidance: [
    () => m.meeting_agenda_guidance_1(),
    () => m.meeting_agenda_guidance_2(),
    () => m.meeting_agenda_guidance_3(),
    () => m.meeting_agenda_guidance_4(),
  ],
  follow_up: [
    () => m.meeting_agenda_follow_up_1(),
    () => m.meeting_agenda_follow_up_2(),
    () => m.meeting_agenda_follow_up_3(),
    () => m.meeting_agenda_follow_up_4(),
  ],
  debrief: [
    () => m.meeting_agenda_debrief_1(),
    () => m.meeting_agenda_debrief_2(),
    () => m.meeting_agenda_debrief_3(),
    () => m.meeting_agenda_debrief_4(),
  ],
  clarification: [
    () => m.meeting_agenda_clarification_1(),
    () => m.meeting_agenda_clarification_2(),
    () => m.meeting_agenda_clarification_3(),
    () => m.meeting_agenda_clarification_4(),
  ],
  escalated_deviation: [
    () => m.meeting_agenda_escalated_deviation_1(),
    () => m.meeting_agenda_escalated_deviation_2(),
    () => m.meeting_agenda_escalated_deviation_3(),
    () => m.meeting_agenda_escalated_deviation_4(),
  ],
  all_staff: [
    () => m.meeting_agenda_all_staff_1(),
    () => m.meeting_agenda_all_staff_2(),
    () => m.meeting_agenda_all_staff_3(),
  ],
  other: [() => m.meeting_agenda_other_1(), () => m.meeting_agenda_other_2()],
}

export type AgendaRow = {
  id: string
  text: string
  ownerMemberId: string
}

// The template's items for a kind, each with a new id from `newId` (the form's, so a repeated
// create sends the same ones); none for no kind or an unknown one.
export function agendaFromTemplate(
  category: string,
  newId: () => string,
): AgendaRow[] {
  const template = Object.hasOwn(agendaTemplates, category)
    ? agendaTemplates[category as MeetingCategory]
    : []
  return template.map((text) => ({
    id: newId(),
    text: text(),
    ownerMemberId: '',
  }))
}
