import { m } from '@gront-lys/i18n/messages'
import { Avatar, initialsOf } from '@gront-lys/ui/avatar'
import { BrandMark } from '@gront-lys/ui/brand-mark'
import { Button } from '@gront-lys/ui/button'
import { Countdown } from '@gront-lys/ui/countdown'
import { Disclosure } from '@gront-lys/ui/disclosure'
import { Fold } from '@gront-lys/ui/fold'
import { Icon } from '@gront-lys/ui/icon'
import { ChevronRight, Plus } from '@gront-lys/ui/icons'
import { type CaseKind, KindBadge } from '@gront-lys/ui/kind-badge'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { PaneHint } from '@gront-lys/ui/pane-hint'
import { Panel, SectionLabel } from '@gront-lys/ui/panel'
import { SkeletonRows } from '@gront-lys/ui/skeleton'
import { StatusBand } from '@gront-lys/ui/status-band'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { Group } from './group'

const kinds: readonly (readonly [CaseKind, string])[] = [
  ['avv', 'AVV 4'],
  ['tea', 'TEA 3'],
  ['til', 'TIL 2'],
  ['hos', 'HOS 1'],
  ['mot', 'MØT 5'],
  ['plan', 'PLAN'],
]

// The styleguide's Group pads by 24px; rows bleed by the page gutter, so they get a column padded by it.
function Gutter({ children }: { readonly children: ReactNode }) {
  return <div className="-mx-6 px-gutter">{children}</div>
}

// The Sanntid parts (spec 0032, AC-28): every new component in each of its states.
export function SanntidGroup() {
  const [leaving, setLeaving] = useState(false)
  return (
    <Group title={m.styleguide_sanntid()}>
      <div className="flex flex-wrap items-center gap-3">
        <BrandMark />
        {kinds.map(([kind, code]) => (
          <KindBadge key={code} kind={kind} code={code} />
        ))}
        <Avatar initials={initialsOf(m.styleguide_person())} size="sm" />
        <Avatar initials={initialsOf(m.styleguide_person())} />
        <Avatar initials={initialsOf(m.styleguide_person())} size="lg" />
        <Button variant="meld" iconOnly aria-label={m.nav_meld()}>
          <Icon icon={Plus} />
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-6">
        <Countdown
          tone="danger"
          prefix={m.countdown_deadline()}
          value="3"
          unit={m.countdown_over()}
          text={m.styleguide_countdown_over()}
        />
        <Countdown
          tone="warning"
          prefix={m.countdown_deadline()}
          value={m.countdown_today()}
          text={m.styleguide_countdown_today()}
        />
        <Countdown
          tone="warning"
          prefix={m.countdown_in()}
          value="5"
          unit={m.countdown_days()}
          text={m.styleguide_countdown_days()}
        />
        <Countdown
          tone="neutral"
          prefix={m.countdown_deadline()}
          value={m.styleguide_countdown_date_value()}
          text={m.styleguide_countdown_date()}
        />
        <Countdown
          tone="muted"
          value={m.countdown_none()}
          text={m.countdown_none()}
        />
        <Countdown
          tone="muted"
          value={m.countdown_backfill()}
          text={m.countdown_backfill()}
        />
      </div>
      <Gutter>
        <StatusBand
          tone="ok"
          stateLabel={m.today_state_ok()}
          lead={m.today_lead_ok()}
        />
        <StatusBand
          tone="warning"
          stateLabel={m.today_state_warning()}
          lead={m.styleguide_band_warning()}
          counts={m.styleguide_band_counts()}
        />
        <StatusBand
          tone="danger"
          stateLabel={m.today_state_danger()}
          lead={m.today_lead_overdue_one()}
          counts={m.styleguide_band_counts()}
          action={
            <a href="#styleguide-rows" className="font-semibold">
              {m.today_gaps_link_yellow({ count: 2 })}
            </a>
          }
        />
        <SectionLabel
          id="styleguide-rows"
          aside={m.today_neste_count({ count: 3 })}
        >
          {m.today_neste()}
        </SectionLabel>
        <ListRows>
          <ListRow
            onClick={() => setLeaving(true)}
            reference="TEA-3"
            lead={<KindBadge kind="tea" code="TEA 3" />}
            title={m.styleguide_kind_title()}
            meta={m.styleguide_kind_meta()}
            trail={
              <Countdown
                tone="danger"
                prefix={m.countdown_deadline()}
                value="1"
                unit={m.countdown_over_one()}
                text={m.styleguide_countdown_over()}
              />
            }
            leaving={leaving}
          />
          <ListRow
            onClick={() => {}}
            selected
            lead={<KindBadge kind="avv" code="AVV 4" />}
            title={m.styleguide_row_selected()}
            meta={m.styleguide_kind_meta()}
            trail={
              <Countdown
                tone="warning"
                prefix={m.countdown_in()}
                value="5"
                unit={m.countdown_days()}
                text={m.styleguide_countdown_days()}
              />
            }
          />
          <ListRow
            onClick={() => {}}
            lead={
              <Avatar initials={initialsOf(m.styleguide_person())} size="sm" />
            }
            title={m.styleguide_person()}
            meta={m.styleguide_person_meta()}
            trail={
              <span className="flex text-text-muted">
                <Icon icon={ChevronRight} />
              </span>
            }
          />
          <ListRow title={m.today_neste_empty()} />
        </ListRows>
        <div className="mt-6">
          <Fold
            title={m.today_senere()}
            meta={m.today_senere_meta({ count: 2 })}
          >
            <ListRows nested>
              <ListRow
                onClick={() => {}}
                lead={<KindBadge kind="mot" code="MØT 5" />}
                title={m.styleguide_row_meeting()}
                meta={m.styleguide_kind_meta()}
                trail={
                  <Countdown
                    tone="neutral"
                    prefix={m.countdown_date()}
                    value={m.styleguide_countdown_date_value()}
                    text={m.styleguide_countdown_date()}
                  />
                }
              />
            </ListRows>
          </Fold>
          <Fold title={m.styleguide_fold_open()} defaultOpen>
            <p className="px-gutter pt-2 text-text-muted">
              {m.styleguide_fold_text()}
            </p>
          </Fold>
        </div>
        <Panel label={m.styleguide_panel()}>
          <p>{m.styleguide_fold_text()}</p>
          <Disclosure summary={m.readiness_why()}>
            <p>{m.styleguide_fold_text()}</p>
          </Disclosure>
        </Panel>
        <div className="mt-6">
          <SkeletonRows />
        </div>
        <PaneHint>{m.styleguide_pane_hint()}</PaneHint>
      </Gutter>
    </Group>
  )
}
