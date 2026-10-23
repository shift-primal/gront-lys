import { m } from '@gront-lys/i18n/messages'
import { SectionLabel } from '@gront-lys/ui/panel'
import { Link } from '@tanstack/react-router'
import type { PersonRowView } from '#/features/readiness/actions'
import { gapText, statusWord } from '#/features/readiness/words'

// What the readiness board says about this person, on their card (spec 0032, one answer): each gap,
// linked to the fold that fixes it when the fix is on this card, under the head's "Må fikses" or
// "Bør sjekkes" chip. Only the faglig leder gets it, as only they see the board.
export function CardReadiness({
  schoolSlug,
  person,
}: {
  readonly schoolSlug: string
  readonly person: PersonRowView
}) {
  if (person.gaps.length === 0) return null
  return (
    <section aria-labelledby="card-readiness" className="flex flex-col gap-2">
      <SectionLabel id="card-readiness">
        {m.teachers_card_readiness()}
      </SectionLabel>
      <ul className="flex flex-col gap-1.5">
        {person.gaps.map((gap) => (
          <li key={`${gap.kind}-${gap.classLabel ?? ''}-${gap.date ?? ''}`}>
            <span className="sr-only">{statusWord(gap.tone)}: </span>
            {gap.fix?.kind === 'card' ? (
              <Link
                to="/s/$schoolSlug/laerere/$memberId"
                params={{ schoolSlug, memberId: person.memberId }}
                search
                hash={gap.fix.section}
              >
                {gapText(gap)}
              </Link>
            ) : (
              gapText(gap)
            )}
          </li>
        ))}
      </ul>
      <Link
        to="/s/$schoolSlug/laerere/klasser"
        params={{ schoolSlug }}
        className="self-start text-sm"
      >
        {m.teachers_card_readiness_board()}
      </Link>
    </section>
  )
}
