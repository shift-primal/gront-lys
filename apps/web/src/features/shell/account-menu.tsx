import { m } from '@gront-lys/i18n/messages'
import { Icon } from '@gront-lys/ui/icon'
import { CircleUser, LogOut, User } from '@gront-lys/ui/icons'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@gront-lys/ui/menu'
import { useRouter } from '@tanstack/react-router'
import { signOut } from '#/features/auth/client'

// The signed in person's menu in the top bar: Konto and Logg ut (spec 0006, AC-6).
export function AccountMenu({
  side = 'bottom',
  align = 'end',
}: {
  readonly side?: 'top' | 'bottom'
  readonly align?: 'start' | 'end'
}) {
  const router = useRouter()
  return (
    <Menu>
      <MenuTrigger variant="ghost" iconOnly aria-label={m.account_menu()}>
        <Icon icon={CircleUser} />
      </MenuTrigger>
      <MenuContent side={side} align={align}>
        <MenuItem onClick={() => void router.navigate({ to: '/konto' })}>
          <Icon icon={User} />
          {m.account_menu_account()}
        </MenuItem>
        <MenuItem onClick={() => void signOut()}>
          <Icon icon={LogOut} />
          {m.sign_out()}
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}
