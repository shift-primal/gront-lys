import { m } from '@gront-lys/i18n/messages'
import { Icon } from '@gront-lys/ui/icon'
import { CircleUser, LogOut, ShieldCheck, User } from '@gront-lys/ui/icons'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@gront-lys/ui/menu'
import { useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { amISystemAdmin } from '#/features/account/system-admin'
import { signOut } from '#/features/auth/client'

// Asked once per page load: every sign in and sign out loads the page in full, so the answer
// never outlives the account it was asked for.
let adminOnce: Promise<boolean> | undefined

function isAdmin(): Promise<boolean> {
  adminOnce ??= amISystemAdmin({ data: {} })
    .then((answer) => answer.ok && answer.value)
    .catch(() => {
      adminOnce = undefined
      return false
    })
  return adminOnce
}

// The signed in person's menu in the top bar: Konto and Logg ut (spec 0006, AC-6), and
// Administrasjon for a system admin only (spec 0008, AC-16).
export function AccountMenu({
  side = 'bottom',
  align = 'end',
}: {
  readonly side?: 'top' | 'bottom'
  readonly align?: 'start' | 'end'
}) {
  const router = useRouter()
  const [admin, setAdmin] = useState(false)

  useEffect(() => {
    let live = true
    void isAdmin().then((yes) => {
      if (live) setAdmin(yes)
    })
    return () => {
      live = false
    }
  }, [])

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
        {admin ? (
          <MenuItem onClick={() => void router.navigate({ to: '/admin' })}>
            <Icon icon={ShieldCheck} />
            {m.account_menu_admin()}
          </MenuItem>
        ) : null}
        <MenuItem onClick={() => void signOut()}>
          <Icon icon={LogOut} />
          {m.sign_out()}
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}
