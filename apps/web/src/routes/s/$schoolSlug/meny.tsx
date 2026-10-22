import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { MenuPage } from '#/features/shell/menu-page'
import { pageHead } from '#/features/shell/page-head'

export const Route = createFileRoute('/s/$schoolSlug/meny')({
  head: () => pageHead(m.nav_menu_tab()),
  component: Menu,
})

function Menu() {
  const { school } = Route.useRouteContext()
  if (!school) return null
  return <MenuPage school={school} />
}
