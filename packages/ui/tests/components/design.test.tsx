import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Avatar, initialsOf } from '../../src/components/avatar'
import { DescriptionList } from '../../src/components/description-list'
import { Field } from '../../src/components/field'
import { IconTile } from '../../src/components/icon-tile'
import { ProgressBar, Segments } from '../../src/components/progress'
import { Radio, RadioGroup } from '../../src/components/radio-group'
import { StatTile } from '../../src/components/stat-tile'
import { Timeline } from '../../src/components/timeline'
import { ToggleChip } from '../../src/components/toggle-chip'
import { Inbox } from '../../src/icons'
import { UiStringsProvider } from '../../src/strings'
import { strings } from './strings'

function html(node: ReactNode) {
  return renderToStaticMarkup(
    <UiStringsProvider strings={strings}>{node}</UiStringsProvider>,
  )
}

describe('ToggleChip', () => {
  it('is a toggle button that says whether it is pressed', () => {
    const off = html(
      <ToggleChip pressed={false} onPressedChange={() => {}}>
        Forfalt
      </ToggleChip>,
    )
    expect(off).toContain('type="button"')
    expect(off).toContain('aria-pressed="false"')
    expect(off).not.toContain('<svg')
  })

  it('fills with the primary colour and weight 600 when pressed, so it is not colour alone (spec 0032)', () => {
    const on = html(
      <ToggleChip pressed onPressedChange={() => {}} count={3}>
        Forfalt
      </ToggleChip>,
    )
    expect(on).toContain('aria-pressed="true"')
    expect(on).toContain('bg-primary')
    expect(on).toContain('text-on-primary')
    expect(on).toContain('font-semibold')
    expect(on).toContain('>3<')
  })

  it('shows a count of 0 rather than hiding it', () => {
    expect(
      html(
        <ToggleChip pressed={false} onPressedChange={() => {}} count={0}>
          Alle
        </ToggleChip>,
      ),
    ).toContain('>0<')
  })
})

describe('Avatar', () => {
  it('is hidden from screen readers, since the name sits next to it', () => {
    const out = html(<Avatar initials="KS" size="lg" />)
    expect(out).toContain('aria-hidden="true"')
    expect(out).toContain('size-14')
    expect(out).toContain('KS')
  })

  it.each([
    ['Kari Solberg', 'KS'],
    ['  anne  marie  lie ', 'AL'],
    ['Øystein', 'Ø'],
    ['', ''],
  ])('takes the initials of %j', (name, initials) => {
    expect(initialsOf(name)).toBe(initials)
  })
})

describe('IconTile', () => {
  it('uses the tone fill, the bright border and the text shade', () => {
    const out = html(<IconTile icon={Inbox} tone="danger" size="lg" />)
    expect(out).toContain('bg-danger-bg')
    expect(out).toContain('border-danger-bd')
    expect(out).toContain('text-danger')
    expect(out).toContain('rounded-control')
    expect(out).toContain('aria-hidden="true"')
  })

  it('is a plain 36px tile by default', () => {
    const out = html(<IconTile icon={Inbox} />)
    expect(out).toContain('size-9')
    expect(out).toContain('bg-bg')
  })
})

describe('ProgressBar', () => {
  it('is a named progressbar with its numbers', () => {
    const out = html(
      <ProgressBar value={15} max={21} label="15 av 21 gjennomført" />,
    )
    expect(out).toContain('role="progressbar"')
    expect(out).toContain('aria-label="15 av 21 gjennomført"')
    expect(out).toContain('aria-valuenow="15"')
    expect(out).toContain('aria-valuemax="21"')
  })

  it.each([
    [5, 0, '--share:0%'],
    [-1, 4, '--share:0%'],
    [9, 4, '--share:100%'],
    [1, 4, '--share:25%'],
  ])(
    'keeps the fill between 0 and 100 (value %i of %i)',
    (value, max, width) => {
      expect(html(<ProgressBar value={value} max={max} label="x" />)).toContain(
        width,
      )
    },
  )
})

describe('Segments', () => {
  it('fills the used steps with the bright tone and hides itself from screen readers', () => {
    const out = html(<Segments total={4} filled={3} />)
    expect(out.match(/bg-warning-bd/g)).toHaveLength(3)
    expect(out.match(/bg-border/g)).toHaveLength(1)
    expect(out).toContain('aria-hidden="true"')
  })
})

describe('StatTile', () => {
  it('is one button with the tone icon, the label, the number and the sub line', () => {
    const out = html(
      <StatTile tone="danger" label="Forfalt" value={3} sub="Må ordnes nå" />,
    )
    expect(out).toContain('type="button"')
    expect(out).toContain('<svg')
    expect(out).toContain('text-danger')
    expect(out).toContain('tabular-nums')
    expect(out).toContain('>3<')
    expect(out).toContain('Må ordnes nå')
    expect(out).not.toContain('shadow')
  })
})

describe('Timeline', () => {
  it('is an ordered list with when and who above what happened', () => {
    const out = html(
      <Timeline
        items={[
          { id: '1', meta: '29. sep · Kari', text: 'Avviket ble meldt.' },
          { id: '2', meta: '30. sep · Ola', text: 'Saken ble tatt.' },
        ]}
      />,
    )
    expect(out.startsWith('<ol')).toBe(true)
    expect(out.match(/<li/g)).toHaveLength(2)
    expect(out.indexOf('29. sep')).toBeLessThan(out.indexOf('30. sep'))
  })
})

describe('DescriptionList', () => {
  it('pairs each term with its detail', () => {
    const out = html(
      <DescriptionList
        items={[
          { term: 'Ansvarlig', detail: 'Kari' },
          { term: 'Frist', detail: '3. okt' },
        ]}
      />,
    )
    expect(out).toContain('<dl')
    expect(out).toContain('<dt class="text-sm text-text-muted">Ansvarlig</dt>')
    expect(out.match(/<dd/g)).toHaveLength(2)
  })
})

describe('RadioGroup cards', () => {
  it('shows each choice as a card with a title and a line, selected by border and tint', () => {
    const out = html(
      <Field layout="group" label="Type">
        <RadioGroup variant="cards" defaultValue="tea">
          <Radio
            value="general"
            label="Generelt avvik"
            description="Noe gikk galt på skolen"
          />
          <Radio
            value="tea"
            label="TEA-avvik"
            description="Feil i registreringen i TEA"
          />
        </RadioGroup>
      </Field>,
    )
    expect(out).toContain('md:grid-cols-2')
    expect(out.match(/has-checked:border-checked/g)).toHaveLength(2)
    expect(out).toContain('Feil i registreringen i TEA')
    expect(out).toContain('checked=""')
  })
})
