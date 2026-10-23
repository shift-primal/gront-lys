import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Badge } from '../../src/components/badge'
import { EmptyState } from '../../src/components/empty-state'
import { SectionLabel } from '../../src/components/panel'
import { Section } from '../../src/components/section'
import { Skeleton } from '../../src/components/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../src/components/table'
import { UiStringsProvider } from '../../src/strings'
import { strings } from './strings'

function html(node: ReactNode) {
  return renderToStaticMarkup(
    <UiStringsProvider strings={strings}>{node}</UiStringsProvider>,
  )
}

describe('Badge', () => {
  it.each(['ok', 'warning', 'danger', 'info', 'neutral'] as const)(
    'shows an icon and the words for the %s tone',
    (tone) => {
      const out = html(<Badge tone={tone}>Words</Badge>)
      expect(out).toContain('<svg')
      expect(out).toContain('aria-hidden="true"')
      expect(out).toContain('Words')
    },
  )
})

describe('EmptyState', () => {
  it('shows a heading, a sentence and the action', () => {
    const out = html(
      <EmptyState
        heading="Tomt"
        text="Ingenting her."
        action={<a href="/">Gå</a>}
      />,
    )
    expect(out).toContain('<h2')
    expect(out).toContain('Ingenting her.')
    expect(out).toContain('<a href="/">Gå</a>')
  })
})

describe('Table', () => {
  const out = html(
    <Table caption="Lærere">
      <TableHead>
        <TableRow>
          <TableHeaderCell>Navn</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        <TableRow>
          <TableCell header label="Navn">
            Kari
          </TableCell>
          <TableCell label="Status">Ok</TableCell>
        </TableRow>
      </TableBody>
    </Table>,
  )

  it('names itself with a caption', () => {
    expect(out).toContain('<caption class="sr-only">Lærere</caption>')
  })

  it('puts a real label element in every cell, hidden from 768px', () => {
    expect(out).toContain(
      '<span class="text-sm font-medium text-text-muted md:hidden">Navn</span>',
    )
    expect(out).toContain(
      '<span class="text-sm font-medium text-text-muted md:hidden">Status</span>',
    )
  })

  it('makes the first cell the row header', () => {
    expect(out).toContain('scope="row"')
    expect(out).toContain('scope="col"')
  })

  it('hides the column headers below 768px, where the labels say the same', () => {
    expect(out).toContain('hidden md:table-header-group')
  })
})

describe('Skeleton', () => {
  it('announces "Laster" to screen readers only', () => {
    const out = html(<Skeleton />)
    expect(out).toContain('role="status"')
    expect(out).toContain('<span class="sr-only">LOADING</span>')
  })
})

describe('Section', () => {
  const props = {
    title: 'Om skolen',
    renderRead: () => <p>Leseverdi</p>,
    renderEdit: () => <input name="x" />,
    isDirty: false,
    onSave: () => Promise.resolve({ ok: true } as const),
    onKeepMine: () => Promise.resolve({ ok: true } as const),
    onCancel: () => {},
  }

  it('starts in the read view with a Rediger button that names its section', () => {
    const out = html(<Section {...props} />)
    expect(out).toContain('data-mode="reading"')
    expect(out).toContain('Leseverdi')
    expect(out).toContain('EDIT')
    // A `section` named by its heading is a region on its own.
    expect(out).toMatch(/<section aria-labelledby="([^"]+)"/)
    expect(out).not.toContain('<form')
  })

  it('keeps both live regions in the page before anything happens', () => {
    const out = html(<Section {...props} />)
    expect(out).toContain('role="status"')
    expect(out).toContain('role="alert"')
  })

  it('lets one use override a string by a prop', () => {
    const out = html(<Section {...props} labels={{ edit: 'Endre' }} />)
    expect(out).toContain('Endre')
    expect(out).not.toContain('EDIT')
  })
})

// Spec 0032 (design.md, SectionLabel): in flow the label keeps 28px above and 10px below; a
// `stacked` label sits in a gap column, so it drops both and keeps only a small lift.
describe('SectionLabel', () => {
  const classOf = (out: string) =>
    /<h2[^>]*class="([^"]*)"/.exec(out)?.[1]?.split(' ') ?? []

  it('keeps its own margins in flow', () => {
    const out = html(<SectionLabel id="linjer">Dine linjer</SectionLabel>)
    expect(classOf(out)).toEqual(expect.arrayContaining(['mt-7', 'mb-2.5']))
    expect(out).toContain('id="linjer"')
    expect(out).toContain('<span>Dine linjer</span>')
  })

  it('drops the margins a gap column would add to when stacked', () => {
    const out = html(
      <SectionLabel id="linjer" stacked>
        Dine linjer
      </SectionLabel>,
    )
    const names = classOf(out)
    expect(names).toContain('mt-1')
    expect(names).not.toContain('mt-7')
    expect(names.some((name) => name.startsWith('mb-'))).toBe(false)
    // Still the same heading, with the same name.
    expect(out).toMatch(/^<h2 id="linjer"/)
    expect(out).toContain('<span>Dine linjer</span>')
  })
})
