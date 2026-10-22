import { m } from '@gront-lys/i18n/messages'
import { Avatar, initialsOf } from '@gront-lys/ui/avatar'
import { type BadgeTone, toneIcons } from '@gront-lys/ui/badge'
import { buttonStyles } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { cn } from '@gront-lys/ui/cn'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { IconTile } from '@gront-lys/ui/icon-tile'
import * as icons from '@gront-lys/ui/icons'
import { Clock, Flag, Inbox, TriangleAlert } from '@gront-lys/ui/icons'
import { ProgressBar, Segments } from '@gront-lys/ui/progress'
import { Radio, RadioGroup } from '@gront-lys/ui/radio-group'
import { StatTile } from '@gront-lys/ui/stat-tile'
import { Timeline } from '@gront-lys/ui/timeline'
import { ToggleChip } from '@gront-lys/ui/toggle-chip'
import { useRouteContext } from '@tanstack/react-router'
import { type CSSProperties, useEffect, useState } from 'react'
import { StatusBadge, statusWord } from '#/features/status/status-badge'
import { Group } from './group'

const tones: readonly BadgeTone[] = [
  'ok',
  'warning',
  'danger',
  'info',
  'neutral',
]

// Token names are code, shown as they are written in tokens.css.
const swatches = [
  'bg',
  'surface',
  'text',
  'text-muted',
  'border',
  'border-control',
  'hover',
  'note',
  'primary',
  'on-primary',
  'meld',
  'focus',
  'head',
  'head-text',
  'mark-tile',
  'lens',
  'ok',
  'ok-bg',
  'ok-bd',
  'warning',
  'warning-bg',
  'warning-bd',
  'danger',
  'danger-bg',
  'danger-bd',
  'info',
  'info-bg',
  'info-bd',
  'kind-avv',
  'kind-tea',
  'kind-til',
  'kind-hos',
  'kind-mot',
  'kind-plan',
] as const

// Each swatch reads its value from the page, so it shows the colour of the current theme.
export function ColoursGroup() {
  const theme = useRouteContext({ from: '__root__', select: (c) => c.theme })
  const [values, setValues] = useState<Record<string, string>>({})
  // biome-ignore lint/correctness/useExhaustiveDependencies: a theme change is what makes the values change
  useEffect(() => {
    const style = getComputedStyle(document.documentElement)
    setValues(
      Object.fromEntries(
        swatches.map((name) => [
          name,
          style.getPropertyValue(`--c-${name}`).trim(),
        ]),
      ),
    )
  }, [theme])
  return (
    <Group title={m.styleguide_colours()}>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {swatches.map((name) => (
          <li key={name} className="flex items-center gap-3">
            <span
              aria-hidden
              className="size-10 shrink-0 rounded-control border border-border bg-(--swatch)"
              style={{ '--swatch': `var(--c-${name})` } as CSSProperties}
            />
            <span className="flex min-w-0 flex-col text-sm">
              <code className="truncate">--c-{name}</code>
              <span className="text-text-muted">{values[name]}</span>
            </span>
          </li>
        ))}
      </ul>
    </Group>
  )
}

export function StatusGroup() {
  return (
    <Group title={m.styleguide_badges()}>
      <div className="flex flex-wrap gap-3">
        {tones.map((tone) => (
          <StatusBadge key={tone} tone={tone} />
        ))}
      </div>
      <p className="max-w-text text-text-muted">{m.styleguide_status_rule()}</p>
    </Group>
  )
}

const typeScale = [
  ['text-xs', '12 px'],
  ['text-label', '13 px'],
  ['text-sm', '14 px'],
  ['text-base', '16 px'],
  ['text-lg', '18 px'],
  ['text-xl', '22 px'],
  ['text-2xl', '26 px'],
  ['text-3xl', '32 px'],
] as const

export function TypeGroup() {
  return (
    <Group title={m.styleguide_type()}>
      <ul className="flex flex-col gap-2">
        {typeScale.map(([size, px]) => (
          <li key={size} className="flex items-baseline gap-4">
            <span className="w-14 shrink-0 text-sm text-text-muted">{px}</span>
            <span className={size}>{m.styleguide_type_sample()}</span>
          </li>
        ))}
      </ul>
      <h3 className="text-lg">{m.styleguide_focus()}</h3>
      <p className="max-w-text text-text-muted">{m.styleguide_focus_text()}</p>
      {/* A picture of the ring, not a control, so it never takes focus or a name from the real buttons. */}
      <div className="flex flex-wrap gap-3">
        <span
          className={cn(
            buttonStyles({ variant: 'primary' }),
            'cursor-default outline-3 outline-offset-2 outline-focus outline-solid',
          )}
        >
          {m.styleguide_focus_sample()}
        </span>
        <span
          className={cn(
            buttonStyles({ variant: 'secondary' }),
            'cursor-default outline-3 outline-offset-2 outline-focus outline-solid',
          )}
        >
          {m.styleguide_focus_sample()}
        </span>
      </div>
    </Group>
  )
}

export function SurfacesGroup() {
  return (
    <Group title={m.styleguide_surfaces()}>
      <div className="flex flex-col gap-4 bg-bg p-4">
        <span className="text-sm text-text-muted">
          {m.styleguide_surface_page()}
        </span>
        <Card>
          <span className="text-sm text-text-muted">
            {m.styleguide_surface_card()}
          </span>
          <div className="mt-3 border border-border bg-surface p-4 shadow-overlay">
            <span className="text-sm text-text-muted">
              {m.styleguide_surface_raised()}
            </span>
          </div>
        </Card>
      </div>
    </Group>
  )
}

function Chips() {
  const [chosen, setChosen] = useState<BadgeTone | 'all'>('all')
  const counts: Record<BadgeTone, number> = {
    danger: 3,
    warning: 5,
    info: 2,
    neutral: 4,
    ok: 0,
  }
  const shown: readonly BadgeTone[] = ['danger', 'warning', 'info', 'neutral']
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="sr-only">{m.styleguide_chips_label()}</legend>
      <div className="flex flex-wrap gap-2">
        <ToggleChip
          pressed={chosen === 'all'}
          onPressedChange={() => setChosen('all')}
          count={14}
        >
          {m.styleguide_chip_all()}
        </ToggleChip>
        {shown.map((tone) => (
          <ToggleChip
            key={tone}
            pressed={chosen === tone}
            onPressedChange={(on) => setChosen(on ? tone : 'all')}
            count={counts[tone]}
          >
            {statusWord[tone]()}
          </ToggleChip>
        ))}
      </div>
    </fieldset>
  )
}

export function ScreenPatternsGroup() {
  return (
    <Group title={m.styleguide_screens()}>
      <Chips />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatTile
          tone="danger"
          label={m.status_danger()}
          value={3}
          sub={m.styleguide_stat_danger_sub()}
        />
        <StatTile
          tone="warning"
          label={m.status_warning()}
          value={5}
          sub={m.styleguide_stat_warning_sub()}
        />
        <StatTile
          tone="info"
          label={m.status_info()}
          value={2}
          sub={m.styleguide_stat_info_sub()}
        />
        <StatTile
          tone="ok"
          label={m.status_ok()}
          value={44}
          sub={m.styleguide_stat_ok_sub()}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {tones.map((tone) => (
          <IconTile key={tone} icon={toneIcons[tone]} tone={tone} size="lg" />
        ))}
      </div>
      <Card className="flex flex-wrap items-start gap-3">
        <IconTile icon={Flag} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-xs text-text-muted">
            {m.styleguide_kind_meta()}
          </span>
          <span className="font-semibold">{m.styleguide_kind_title()}</span>
        </div>
        <StatusBadge tone="danger" />
      </Card>
      <div className="flex max-w-text flex-col gap-2">
        <ProgressBar value={15} max={21} label={m.styleguide_progress()} />
        <span className="text-sm text-text-muted">
          {m.styleguide_progress()}
        </span>
      </div>
      <div className="flex max-w-text flex-col gap-2 border border-warning-bd bg-warning-bg p-4">
        <span className="inline-flex items-center gap-2 font-semibold text-warning">
          <Icon icon={Clock} />
          {m.styleguide_tea_line()}
        </span>
        <Segments total={4} filled={3} />
      </div>
      <div className="flex items-center gap-3">
        <Avatar initials={initialsOf(m.styleguide_person())} size="lg" />
        <div className="flex flex-col">
          <span className="font-semibold">{m.styleguide_person()}</span>
          <span className="text-sm text-text-muted">
            {m.styleguide_person_meta()}
          </span>
        </div>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Timeline
          items={[
            {
              id: '1',
              meta: m.styleguide_history_1_meta(),
              text: m.styleguide_history_1(),
            },
            {
              id: '2',
              meta: m.styleguide_history_2_meta(),
              text: m.styleguide_history_2(),
            },
          ]}
        />
        <DescriptionList
          items={[
            { term: m.styleguide_facts_owner(), detail: m.styleguide_person() },
            {
              term: m.styleguide_facts_due(),
              detail: m.styleguide_facts_due_value(),
            },
          ]}
        />
      </div>
      <Field layout="group" label={m.styleguide_type_legend()}>
        <RadioGroup
          name="deviation-type"
          variant="cards"
          defaultValue="general"
        >
          <Radio
            value="general"
            label={m.styleguide_type_general()}
            description={m.styleguide_type_general_line()}
          />
          <Radio
            value="tea"
            label={m.styleguide_type_tea()}
            description={m.styleguide_type_tea_line()}
          />
        </RadioGroup>
      </Field>
      <div className="flex items-center gap-2">
        <IconTile icon={Inbox} />
        <IconTile icon={TriangleAlert} tone="warning" />
      </div>
    </Group>
  )
}

// Icon names are code, shown as Lucide writes them.
export function IconsGroup() {
  return (
    <Group title={m.styleguide_icons()}>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        {Object.entries(icons).map(([name, icon]) => (
          <li key={name} className="flex items-center gap-2 text-sm">
            <Icon icon={icon} />
            <code className="truncate">{name}</code>
          </li>
        ))}
      </ul>
    </Group>
  )
}
