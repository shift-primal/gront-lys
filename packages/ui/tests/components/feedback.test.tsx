import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { InlineStatus } from '../../src/components/inline-status'
import { Tabs, TabsList, TabsPanel, TabsTab } from '../../src/components/tabs'
import { type UiStrings, UiStringsProvider } from '../../src/strings'

const strings: UiStrings = {
  required: 'REQ',
  close: 'CLOSE',
  loading: 'LOADING',
  notifications: 'NOTIFICATIONS',
  edit: 'EDIT',
  save: 'SAVE',
  cancel: 'CANCEL',
  saved: 'SAVED',
  seeChanges: 'SEE',
  keepMine: 'KEEP',
}

function html(node: ReactNode) {
  return renderToStaticMarkup(
    <UiStringsProvider strings={strings}>{node}</UiStringsProvider>,
  )
}

describe('InlineStatus', () => {
  it('announces success politely and an error at once', () => {
    expect(html(<InlineStatus tone="ok">Done</InlineStatus>)).toContain(
      'role="status"',
    )
    expect(html(<InlineStatus tone="danger">Failed</InlineStatus>)).toContain(
      'role="alert"',
    )
    expect(html(<InlineStatus tone="warning">Soon</InlineStatus>)).toContain(
      'role="status"',
    )
  })

  it('shows an icon next to the words, hidden from screen readers', () => {
    const out = html(<InlineStatus tone="danger">Failed</InlineStatus>)
    expect(out).toContain('aria-hidden="true"')
    expect(out).toContain('Failed')
  })

  it('keeps the live region in the page when there is no message yet', () => {
    const out = html(<InlineStatus tone="ok" />)
    expect(out).toContain('role="status"')
    expect(out).not.toContain('<p')
  })
})

describe('Tabs', () => {
  it('names the tab list', () => {
    const out = html(
      <Tabs defaultValue="a">
        <TabsList label="Visning">
          <TabsTab value="a">A</TabsTab>
        </TabsList>
        <TabsPanel value="a">Panel</TabsPanel>
      </Tabs>,
    )
    expect(out).toContain('role="tablist"')
    expect(out).toContain('aria-label="Visning"')
  })
})
