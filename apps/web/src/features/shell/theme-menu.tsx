import { m } from '@gront-lys/i18n/messages'
import { Icon } from '@gront-lys/ui/icon'
import { SunMoon } from '@gront-lys/ui/icons'
import {
  Menu,
  MenuContent,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from '@gront-lys/ui/menu'
import { useRouteContext, useRouter } from '@tanstack/react-router'
import { type ThemeChoice, themeCookie } from './theme-cookie'

function isChoice(value: unknown): value is ThemeChoice {
  return value === 'light' || value === 'dark' || value === 'system'
}

// Lys, Mørk or System. The choice is the `theme` cookie; the root re-renders so it never snaps back (spec 0005, AC-3).
export function ThemeMenu({
  side = 'bottom',
  align = 'end',
}: {
  readonly side?: 'top' | 'bottom'
  readonly align?: 'start' | 'end'
}) {
  const router = useRouter()
  const theme = useRouteContext({ from: '__root__', select: (c) => c.theme })

  function choose(value: unknown) {
    if (!isChoice(value)) return
    // biome-ignore lint/suspicious/noDocumentCookie: the theme cookie is set in the browser on purpose, no server round trip
    document.cookie = themeCookie(value, location.protocol === 'https:')
    void router.invalidate()
  }

  return (
    <Menu>
      <MenuTrigger variant="ghost">
        <Icon icon={SunMoon} />
        {m.theme_menu_button()}
      </MenuTrigger>
      <MenuContent side={side} align={align}>
        <MenuRadioGroup
          aria-label={m.theme_menu_label()}
          value={theme ?? 'system'}
          onValueChange={choose}
        >
          <MenuRadioItem value="light">{m.theme_light()}</MenuRadioItem>
          <MenuRadioItem value="dark">{m.theme_dark()}</MenuRadioItem>
          <MenuRadioItem value="system">{m.theme_system()}</MenuRadioItem>
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  )
}
