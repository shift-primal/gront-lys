import { m } from '@gront-lys/i18n/messages'
import { Icon } from '@gront-lys/ui/icon'
import { Moon, Sun, SunMoon } from '@gront-lys/ui/icons'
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

const icons = { light: Sun, dark: Moon, system: SunMoon } as const

// The chosen theme and how to choose one. The choice is the `theme` cookie; the root re-renders so
// it never snaps back (spec 0005, AC-3).
export function useThemeChoice(): readonly [
  ThemeChoice,
  (value: unknown) => void,
] {
  const router = useRouter()
  const theme = useRouteContext({ from: '__root__', select: (c) => c.theme })

  function choose(value: unknown) {
    if (!isChoice(value)) return
    // biome-ignore lint/suspicious/noDocumentCookie: the theme cookie is set in the browser on purpose, no server round trip
    document.cookie = themeCookie(value, location.protocol === 'https:')
    void router.invalidate()
  }

  return [theme ?? 'system', choose]
}

// An icon button that opens Lys, Mørk or System, for pages with no account menu (signed out).
// Signed in, Tema sits in the account menu (spec 0032, AC-5).
export function ThemeMenu({
  side = 'bottom',
  align = 'end',
}: {
  readonly side?: 'top' | 'bottom'
  readonly align?: 'start' | 'end'
}) {
  const [theme, choose] = useThemeChoice()

  return (
    <Menu>
      <MenuTrigger variant="ghost" iconOnly aria-label={m.theme_menu_button()}>
        <Icon icon={icons[theme]} />
      </MenuTrigger>
      <MenuContent side={side} align={align}>
        <MenuRadioGroup
          aria-label={m.theme_menu_label()}
          value={theme}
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
